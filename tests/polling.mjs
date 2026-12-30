import assert from "node:assert/strict"
import {test} from "node:test"
import {pollDelay,startPolling} from "../lib/polling.ts"

function tab(t){
  const page=Object.assign(new EventTarget(),{hidden:false})
  globalThis.document=page
  t.after(()=>{delete globalThis.document})
  t.mock.timers.enable({apis:["setTimeout"]})
  return {
    visibility(hidden){
      page.hidden=hidden
      page.dispatchEvent(new Event("visibilitychange"))
    },
    async advance(ms){
      t.mock.timers.tick(ms)
      await Promise.resolve()
    },
  }
}

test("polling slows down for spectators and lobbies, preserving background presence for timed seats",()=>{
  for(const mode of ["poker","host","blackjack"])assert.equal(pollDelay(mode,false),1800)
  assert.equal(pollDelay("spectator",false),2500)
  assert.equal(pollDelay("lobby",false),10000)
  for(const mode of ["lobby","spectator","poker"])assert.equal(pollDelay(mode,true),null)
  assert.equal(pollDelay("host",true),5000)
  assert.equal(pollDelay("blackjack",true),12000)
  assert.ok(pollDelay("host",true,100)<16000)
  assert.ok(pollDelay("blackjack",true,100)<35000)
})

test("hidden lobby stops and refreshes immediately on return",async t=>{
  const {visibility,advance}=tab(t)
  let calls=0
  const stop=startPolling("lobby",async()=>{calls++})
  await advance(0)
  assert.equal(calls,1)
  visibility(true)
  await advance(300000)
  assert.equal(calls,1)
  visibility(false)
  await advance(0)
  assert.equal(calls,2)
  stop()
  visibility(true)
  visibility(false)
  await advance(60000)
  assert.equal(calls,2)
})

test("a hidden host keeps sending heartbeats without polling at the foreground rate",async t=>{
  const {visibility,advance}=tab(t)
  let calls=0
  const stop=startPolling("host",async()=>{calls++},{immediate:false})
  visibility(true)
  await advance(4999)
  assert.equal(calls,0)
  await advance(1)
  await advance(5000)
  assert.equal(calls,2)
  visibility(false)
  await advance(0)
  assert.equal(calls,3)
  stop()
})

test("slow requests serialize and visibility changes queue at most one fresh result",async t=>{
  const {visibility,advance}=tab(t)
  let calls=0
  const request=Promise.withResolvers()
  const stop=startPolling("blackjack",()=>{
    calls++
    return request.promise
  })
  await advance(0)
  visibility(true)
  visibility(false)
  visibility(true)
  visibility(false)
  await advance(60000)
  assert.equal(calls,1)
  request.resolve()
  await Promise.resolve()
  await advance(0)
  assert.equal(calls,2)
  await advance(1799)
  assert.equal(calls,2)
  await advance(1)
  assert.equal(calls,3)
  stop()
})

test("claiming a seat aborts a pending spectator poll without restarting it",async t=>{
  const {advance}=tab(t)
  const request=Promise.withResolvers()
  let signal,watches=0,syncs=0
  const stopWatch=startPolling("spectator",controller=>{
    watches++
    signal=controller
    return request.promise
  })
  await advance(0)
  stopWatch()
  assert.equal(signal.aborted,true)
  const stopPlay=startPolling("poker",async()=>{syncs++},{immediate:false})
  request.resolve()
  await Promise.resolve()
  await advance(1800)
  await advance(1800)
  assert.equal(watches,1)
  assert.equal(syncs,2)
  stopPlay()
})

test("failed requests back off to a ceiling and a success restores the normal interval",async t=>{
  const {advance}=tab(t)
  let calls=0
  const stop=startPolling("poker",async()=>++calls>=7)
  await advance(0)
  for(const delay of [3600,7200,14400,28800,30000,30000,1800]){
    const before=calls
    await advance(delay-1)
    assert.equal(calls,before)
    await advance(1)
    assert.equal(calls,before+1)
  }
  stop()
})

test("turn and deal deadlines wake the next poll once without spinning on an expired clock",async t=>{
  const {advance}=tab(t)
  let remaining=500,calls=0
  const stop=startPolling("poker",async()=>{calls++;remaining=-1},{immediate:false,wakeIn:()=>remaining})
  await advance(549)
  assert.equal(calls,0)
  await advance(1)
  assert.equal(calls,1)
  await advance(1799)
  assert.equal(calls,1)
  await advance(1)
  assert.equal(calls,2)
  stop()
})
