import { HistoryPanel, Chat } from "./poker/Activity.tsx"
import { Modal, Help } from "./poker/Dialog.tsx"
import { Invite, Avatars } from "./poker/Identity.tsx"
import { Lobby } from "./poker/Lobby.tsx"
import { Players, Stats } from "./poker/Players.tsx"
import { Settings } from "./poker/Settings.tsx"
import { TableBoundary, Table } from "./poker/Table.tsx"
import { usePokerSession } from "./poker/usePokerSession.ts"
import { UserRound } from "lucide-react"

import { RoomDirectory } from "./poker/Directory.tsx"
import { pokerCode } from "../lib/rooms.ts"

export default function Page() {
  const code = new URLSearchParams(location.search).get("room")?.toUpperCase()
  return pokerCode(code) ? <RoomPage code={code} /> : <RoomDirectory />
}
function RoomPage({ code }: { code: string }) {
  const {
    table,
    panel,
    open,
    busy,
    toast,
    notify,
    online,
    watchName,
    send,
    submit,
    copy,
    recover,
    rename,
    offset,
  } = usePokerSession(code)
  return (
    <>
      {table ? (
        <TableBoundary key={table.code} recover={recover}>
          <Table
            table={table}
            watchName={watchName}
            busy={busy}
            online={online}
            notify={notify}
            send={send}
            open={open}
            offset={offset}
          />
        </TableBoundary>
      ) : (
        <Lobby invite={code} send={send} busy={busy} open={open} />
      )}
      {panel && (
        <Modal name={panel} close={() => open("")}>
          {panel === "help" && <Help />}
          {table && (
            <>
              {panel === "name" && table.spectator && (
                <form
                  className="vertical"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const name = String(new FormData(event.currentTarget).get("name") || "").trim()
                    if (!name) return
                    rename(name)
                  }}
                >
                  <label>
                    Your name
                    <div className="input">
                      <UserRound />
                      <input
                        name="name"
                        defaultValue={watchName}
                        required
                        maxLength={18}
                        autoComplete="off"
                      />
                    </div>
                  </label>
                  <button className="primary">Save name</button>
                </form>
              )}
              {panel === "players" && <Players table={table} submit={submit} send={send} />}
              {panel === "invite" && <Invite state={table} copy={copy} />}
              {panel === "settings" && <Settings table={table} submit={submit} />}
              {panel === "stats" && <Stats table={table} />}
              {panel === "log" && <HistoryPanel table={table} />}
              {panel === "chat" && <Chat table={table} send={send} />}
              {panel === "profile" && (
                <Avatars
                  current={table.players.find((player) => player.id === table.me)!.avatar}
                  choose={(avatar) => submit({ type: "avatar", avatar })}
                />
              )}
              {panel === "void" && (
                <>
                  <p>Every bet will be returned. This hand won’t count toward session stats.</p>
                  <button
                    className="danger"
                    onClick={() => submit({ type: "void", num: table.hand?.num })}
                  >
                    Void and refund bets
                  </button>
                </>
              )}
              {panel === "leave" &&
                (table.spectator ? (
                  <>
                    <p>You can return to watch or take a seat at any time.</p>
                    <button className="secondary" onClick={() => submit({ type: "leave" })}>
                      Stop watching
                    </button>
                  </>
                ) : table.me === table.host ? (
                  <>
                    <p>
                      Closing stops play and refunds any unfinished hand. You can reopen this table
                      from My tables.
                    </p>
                    <button onClick={() => open("stats")}>View stats</button>
                    <button className="danger" onClick={() => submit({ type: "close" })}>
                      End table for everyone
                    </button>
                  </>
                ) : (
                  <>
                    <p>
                      You’ll give up your seat. If you’re still in a hand, your turn will
                      automatically check or fold.
                    </p>
                    <button className="danger" onClick={() => submit({ type: "leave" })}>
                      Leave table
                    </button>
                  </>
                ))}
            </>
          )}
          {toast && (
            <div className="notice" role="status">
              {toast}
            </div>
          )}
        </Modal>
      )}
      {!panel && (toast || !online) && (
        <div className="notice" role="status">
          {toast || "Reconnecting…"}
        </div>
      )}
    </>
  )
}
