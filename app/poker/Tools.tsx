import { type State } from "../../lib/engine.ts"
import { type Effect, playHits, silence, setVolume } from "../../lib/table-sound.ts"
import { Modal } from "./Dialog.tsx"
import { Avatar } from "./Identity.tsx"
import { type Panel } from "./types.ts"
import { useTableAudio } from "./useTableAudio.ts"
import { MessageCircle, VolumeX, Volume2, ChevronDown, Play } from "lucide-react"

const previews: [string, Effect][] = [
  ["Deal", "deal"],
  ["Flop", "board"],
  ["Check", "check"],
  ["Fold", "fold"],
  ["Call", "call"],
  ["Bet", "bet"],
  ["Raise", "raise"],
  ["All-in", "allin"],
  ["Win pot", "win"],
]

export function Tools({ table, open }: { table: State; open: (panel: Panel) => void }) {
  const { mute, quiet, volume, volumeTo, options, show } = useTableAudio(table)
  return (
    <>
      {!table.spectator && (
        <button onClick={() => open("chat")}>
          <MessageCircle />
          Chat
        </button>
      )}
      <div className="volumeTools">
        <button
          className="icon"
          aria-pressed={mute}
          aria-label={mute ? "Enable sounds" : "Mute sounds"}
          title={mute ? "Enable sounds" : "Mute sounds"}
          onClick={() => {
            quiet(!mute)
            if (mute) void playHits([["call", 0, 1]])
          }}
        >
          {mute || !volume ? <VolumeX /> : <Volume2 />}
        </button>
        <button
          className="icon soundOptions"
          title="Sound settings"
          aria-label="Sound settings"
          onClick={() => {
            silence()
            show(true)
          }}
        >
          <ChevronDown />
        </button>
      </div>
      {options && (
        <Modal name="sounds" close={() => show(false)}>
          <label>
            Volume · {mute ? "Muted" : volume + "%"}
            <input
              type="range"
              min={0}
              max={100}
              value={volume}
              aria-label="Table volume"
              onChange={(event) => {
                const level = Number(event.target.value)
                if (mute && level) quiet(false)
                if (!level) quiet(true)
                volumeTo(level)
                setVolume(level)
              }}
            />
          </label>
          <div className="previewGrid">
            {previews.map(([label, effect]) => (
              <button
                key={effect}
                onClick={() => {
                  silence()
                  quiet(false)
                  void playHits(
                    effect === "deal"
                      ? [
                          ["deal", 0, 0.74],
                          ["deal", 98, 0.65],
                          ["deal", 202, 0.76],
                        ]
                      : effect === "board"
                        ? [
                            ["board", 0, 0.68],
                            ["board", 82, 0.68],
                            ["board", 164, 0.68],
                          ]
                        : [[effect, 0, effect === "win" ? 0.87 : 1]],
                  )
                }}
              >
                <Play />
                {label}
              </button>
            ))}
          </div>
          <small>Tap a sound to preview it and turn audio on.</small>
        </Modal>
      )}
      {!table.spectator && (
        <button className="icon" title="Change avatar" onClick={() => open("profile")}>
          <Avatar player={table.players.find((player) => player.id === table.me)!} />
        </button>
      )}
    </>
  )
}
