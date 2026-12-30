import assert from "node:assert/strict"
import {createHash,randomBytes} from "node:crypto"
import {readFileSync} from "node:fs"
import {registerHooks} from "node:module"
import {DatabaseSync} from "node:sqlite"
import {test} from "node:test"
import {defaultConfig} from "../lib/shared.ts"

// Run the real Workers handlers against a private, in-memory SQLite database.
const hooks=registerHooks({resolve(id,context,next){
  if(id==="cloudflare:workers")return {shortCircuit:true,url:"data:text/javascript,export const env={}"}
  return next(id.startsWith(".")&&!id.endsWith(".ts")?id+".ts":id,context)
}})
const {env}=await import("cloudflare:workers")
const {POST:poker}=await import("../app/api/table/route.ts")
const {POST:blackjack}=await import("../app/api/blackjack/route.ts")
hooks.deregister()

const key="1".repeat(64),guest="2".repeat(64),owner=randomBytes(32).toString("hex")
env.SECONDARY_HOST_SHA256=createHash("sha256").update(owner).digest("hex")
const idle=30*60*1000, start=1800000000000
function setup(t){
  let time=start
  t.mock.method(Date,"now",()=>time)
  const sqlite=new DatabaseSync(":memory:")
  t.after(()=>sqlite.close())
  sqlite.exec(readFileSync(new URL("../migrations/0001_rooms.sql",import.meta.url),"utf8"))
  sqlite.exec(readFileSync(new URL("../migrations/0002_lobby.sql",import.meta.url),"utf8"))
  env.DB={
    prepare(sql){
      const stmt=sqlite.prepare(sql)
      let args=[]
      return {
        bind(...values){args=values;return this},
        first(){return stmt.get(...args)??null},
        run(){return {meta:stmt.run(...args)}}
      }
    }
  }
  async function post(handler,type,body={}){
    const response=await handler(new Request("https://test.invalid",{method:"POST",
      headers:{"Content-Type":"application/json"},body:JSON.stringify({key,type,...body})}))
    const data=await response.json()
    assert.ok(response.status<500,JSON.stringify(data.error))
    return {...data,status:response.status}
  }
  const play=(type,body)=>post(poker,type,body)
  const bj=(type,body)=>post(blackjack,type,body)
  const create=async()=>{
    const result=await play("create",{name:"Host",owner,config:defaultConfig})
    assert.ok(result.code,result.error)
    return result.code
  }
  return {play,bj,create,advance:ms=>{time+=ms},row:code=>sqlite.prepare("SELECT * FROM rooms WHERE code=?").get(code)}
}

test("Poker host heartbeats, restores, lobby and watching do not keep a table alive",async t=>{
  const {play,create,row,advance}=setup(t)
  const code=await create()
  advance(idle-1)
  const pulse=await play("sync",{code})
  assert.equal(pulse.code,code)
  assert.equal(pulse.idleUntil,start+idle)
  assert.equal((await play("restore",{owner,code,key:guest})).code,code)
  assert.equal((await play("watch",{code})).spectator,true)
  assert.equal((await play("lobby")).code,code)
  assert.equal(row(code).touched,start)
  advance(1)
  assert.equal((await play("lobby")).code,"")
  assert.equal(row(code),undefined)
})

test("An actual move extends poker's deadline, and closed history is preserved",async t=>{
  const {play,create,row,advance}=setup(t)
  const old=await create()
  assert.ok((await play("close",{code:old})).left)
  const history=row(old)
  const code=await create()
  advance(idle-1000)
  assert.equal((await play("join",{key:guest,code,position:1,name:"Guest"})).players.length,2)
  advance(1001)
  assert.equal((await play("lobby")).code,code)
  advance(idle-1001)
  const fresh=await create()
  assert.equal((await play("lobby")).code,fresh)
  assert.equal(row(code),undefined)
  assert.deepEqual(row(old),history)
})

for(const type of ["watch","join","sync","restore","seats","keep"]){
  test("A stale "+type+" request cannot reopen an idle poker room",async t=>{
    const {play,create,row,advance}=setup(t)
    const code=await create()
    advance(idle)
    const result=await play(type,{code,owner,key:type==="join"?guest:key,name:"Guest",position:1})
    assert.equal(result.status,410)
    assert.match(result.error,/idle/i)
    assert.equal(row(code),undefined)
    assert.equal((await play("sync",{code})).status,404)
  })
}

test("Blackjack heartbeats do not extend idle time, actions do, and poker stays independent",async t=>{
  const {bj,create,play,advance,row}=setup(t)
  const code=await create()
  const player=await bj("player",{name:"Jo"})
  advance(60000)
  const bet=await bj("bet",{amount:100,rev:player.rev})
  assert.equal(bet.seats[0].bet,100)
  advance(idle-60000)
  assert.equal((await play("lobby")).code,"")
  assert.equal(row(code),undefined)
  assert.equal((await bj("sync")).seats.length,1)
  const fresh=await create()
  advance(59999)
  assert.equal((await bj("sync")).seats.length,1)
  assert.equal(row("BLACKJACK").touched,start+60000)
  advance(1)
  const empty=await bj("sync")
  assert.equal(empty.cleared,true)
  assert.equal(empty.dealer,null)
  assert.deepEqual(empty.seats,[])
  assert.equal(empty.round,0)
  assert.ok(empty.rev>bet.rev)
  assert.equal((await bj("sync")).rev,empty.rev)
  assert.equal((await play("lobby")).code,fresh)
})

test("Only a seated player can explicitly keep a table open",async t=>{
  const {bj,play,create,row,advance}=setup(t)
  const code=await create()
  const {rev}=await bj("player",{name:"Jo"})
  advance(idle-1000)
  assert.ok((await play("keep",{code,key:guest})).error)
  assert.ok((await bj("keep",{rev,key:guest})).error)
  assert.equal(row(code).touched,start)
  assert.equal(row("BLACKJACK").touched,start)
  assert.equal((await play("keep",{code})).idleUntil,Date.now()+idle)
  assert.equal((await bj("keep",{rev})).idleUntil,Date.now()+idle)
  advance(1000)
  assert.equal((await play("lobby")).code,code)
  assert.equal((await bj("sync")).seats.length,1)
})

test("Repeated joins and rejected actions do not reset the idle clock",async t=>{
  const {play,create,row,advance}=setup(t)
  const code=await create()
  advance(idle-1)
  assert.equal((await play("join",{code})).idleUntil,start+idle)
  assert.ok((await play("deal",{code,num:0})).error)
  assert.equal(row(code).touched,start)
  advance(1)
  assert.equal((await play("lobby")).code,"")
})

test("Hosting requires a configured verifier and the matching private key",async t=>{
  const {play}=setup(t)
  const secondary=env.SECONDARY_HOST_SHA256
  t.after(()=>{
    delete env.HOST_SHA256
    env.SECONDARY_HOST_SHA256=secondary
  })
  delete env.SECONDARY_HOST_SHA256
  assert.equal((await play("lobby",{owner})).hostAllowed,false)
  assert.equal((await play("create",{owner,name:"Host",config:defaultConfig})).status,400)
  env.HOST_SHA256=secondary
  assert.equal((await play("lobby")).hostAllowed,false)
  assert.equal((await play("lobby",{owner:guest})).hostAllowed,false)
  assert.equal((await play("lobby",{owner})).hostAllowed,true)
  assert.ok((await play("create",{owner,name:"Host",config:defaultConfig})).code)
})
