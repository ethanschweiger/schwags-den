import { IDLE_MINUTES } from "../../lib/idle.ts"
import { type Panel } from "./types.ts"
import { X } from "lucide-react"
import { type ReactNode, useRef, useEffect } from "react"

const title = {
  sounds: "Table sounds",
  name: "Your table name",
  help: "How to play",
  settings: "Table settings",
  players: "Players & stacks",
  stats: "Session stats",
  log: "Table history",
  invite: "Invite friends",
  leave: "Leave table",
  void: "Void this hand?",
  chat: "Table chat",
  profile: "Pick an avatar",
}

export function Modal({
  name,
  close,
  children,
}: {
  name: Exclude<Panel, "">
  close: () => void
  children: ReactNode
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = dialogRef.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={dialogRef}
      aria-label={title[name]}
      onCancel={close}
      onClick={(event) => {
        if (event.target === dialogRef.current) close()
      }}
    >
      <div className={"modal " + name}>
        <div className="row apart">
          <h2>{title[name]}</h2>
          <button type="button" className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Help() {
  return (
    <div className="helpText">
      <strong>Start a private game</strong>
      <p>
        Enter your private key under Host, then create a table. Share only its invite link or room
        code. In Players, give at least two players a stack of play chips.
      </p>
      <strong>Take a seat</strong>
      <p>
        Guests watch first. Choose an open seat on the table to play. If a hand is underway, you’ll
        join the next deal after the host sets your stack.
      </p>
      <strong>Idle tables</strong>
      <p>
        After {IDLE_MINUTES} minutes without player or host actions, the game and its history are
        cleared. Watching or leaving a tab open won’t keep a table active. During a break, use Keep
        table open when the warning appears.
      </p>
      <strong>Texas Hold’em</strong>
      <p>
        Use the best five cards from your two private cards and the board. You can play the board.
        Betting is no-limit.
      </p>
      <strong>Pot-limit Omaha</strong>
      <p>
        You get four, five or six cards. Use exactly two of them and three from the board. A pot
        raise equals calling, then raising by the pot after your call.
      </p>
      <strong>Pot-limit Badugi</strong>
      <p>
        Start with four private cards. Bet before the first draw and after each of three draws. Tap
        up to four cards to replace them, or stand pat to keep your hand. Draws start left of the
        button. All-in players still draw.
      </p>
      <p>
        Count the largest set of cards with different ranks and suits. Four beats three, three beats
        two, and two beats one. For equal lengths, compare from the highest card down. Lower wins,
        aces are low, and suits never break ties. A♠ 2♥ 3♦ 4♣ is the best hand.
      </p>
      <strong>Pot-limit 2–7 Triple Draw</strong>
      <p>
        You get five private cards. Bet before the first draw and after each of three draws. Stand
        pat or tap up to five cards to replace them. All-in players still draw. The lowest hand
        wins. Aces are always high, and pairs, straights and flushes count against you. The best
        hand is 7-5-4-3-2 in mixed suits. A-5-4-3-2 is ace high.
      </p>
      <strong>Actions & privacy</strong>
      <p>
        Check to pass, call to match, or fold to give up the pot. Raises are the total for the
        round. Drag your cards to reorder them privately. Click the eye on a card to show or hide
        it. Required reveals stay visible. At a contested showdown the final aggressor shows first,
        or the first live seat after the dealer if checked through. Later beaten hands muck. All
        winners at showdown must show.
      </p>
      <strong>Queue an action</strong>
      <p>
        While you wait, tap an action to queue it privately. Tap again to cancel or choose another
        to switch. Check cancels if someone bets. Check/Fold checks for free and folds to a bet.
        Fold stays queued through raises. Call cancels on any raise, even if you’re all-in for less.
      </p>
      <p>
        For a draw, select cards and tap Queue draw, or queue Stand pat with no cards selected.
        Changing your selection cancels the queue. Keep this tab connected. Queued actions clear on
        a pause, disconnect or new round.
      </p>
      <strong>Bomb pots & runouts</strong>
      <p>
        Everyone posts the bomb amount instead of blinds. Badugi and 2–7 go straight to the first
        draw, with a pot-limit betting round after each of three draws. Hold’em and Omaha start on
        the flop. Only these games can split the pot across two boards. When an all-in closes
        betting before the river, the host chooses one or two runs. Odd chips go to the first board,
        then clockwise from the button.
      </p>
      <strong>House rules</strong>
      <p>
        In 7–2, a sole Hold’em winner with seven-deuce offsuit shows both cards for a bounty from
        each dealt player. In Stand Up, win a pot outright to sit. The last standing pays everyone
        else. Payments are limited by available chips. A departing participant resets that round.
      </p>
      <strong>Hold’em and Omaha hand rankings</strong>
      <p>
        Straight flush, four of a kind, full house, flush, straight, three of a kind, two pair,
        pair, high card.
      </p>
    </div>
  )
}
