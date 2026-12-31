import { HistoryPanel, Chat } from "./poker/Activity.tsx"
import { Modal, Help } from "./poker/Dialog.tsx"
import { Invite, Avatars } from "./poker/Identity.tsx"
import { Lobby } from "./poker/Lobby.tsx"
import { Players, Stats } from "./poker/Players.tsx"
import { Settings } from "./poker/Settings.tsx"
import { TableBoundary, Table } from "./poker/Table.tsx"
import { usePokerSession } from "./poker/usePokerSession.ts"
import { UserRound } from "lucide-react"

export default function Page() {
  const {
    s,
    allowed,
    invite,
    panel,
    open,
    busy,
    toast,
    online,
    watchName,
    send,
    submit,
    copy,
    recover,
    rename,
    offset,
  } = usePokerSession()
  return (
    <>
      {s ? (
        <TableBoundary key={s.code} recover={recover}>
          <Table s={s} watchName={watchName} busy={busy} send={send} open={open} offset={offset} />
        </TableBoundary>
      ) : (
        <Lobby allowed={allowed} key={invite} invite={invite} send={send} busy={busy} open={open} />
      )}
      {panel && (
        <Modal name={panel} close={() => open("")}>
          {panel === "help" && <Help />}
          {s && (
            <>
              {panel === "name" && s.spectator && (
                <form
                  className="vertical"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const name = String(new FormData(e.currentTarget).get("name") || "").trim()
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
              {panel === "players" && <Players s={s} submit={submit} send={send} />}
              {panel === "invite" && <Invite state={s} copy={copy} />}
              {panel === "settings" && <Settings s={s} submit={submit} />}
              {panel === "stats" && <Stats s={s} />}
              {panel === "log" && <HistoryPanel s={s} />}
              {panel === "chat" && <Chat s={s} send={send} />}
              {panel === "profile" && (
                <Avatars
                  current={s.players.find((p) => p.id === s.me)!.avatar}
                  choose={(avatar) => submit({ type: "avatar", avatar })}
                />
              )}
              {panel === "void" && (
                <>
                  <p>Every bet will be returned. This hand won’t count toward session stats.</p>
                  <button
                    className="danger"
                    onClick={() => submit({ type: "void", num: s.hand?.num })}
                  >
                    Void and refund bets
                  </button>
                </>
              )}
              {panel === "leave" &&
                (s.spectator ? (
                  <>
                    <p>You can return to watch or take a seat at any time.</p>
                    <button className="secondary" onClick={() => submit({ type: "leave" })}>
                      Stop watching
                    </button>
                  </>
                ) : s.me === s.host ? (
                  <>
                    <p>
                      Closing ends the game for everyone. Download your stats first if you want a
                      copy.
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
