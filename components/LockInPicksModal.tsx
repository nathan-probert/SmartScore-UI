"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Player } from "./Types";
import { LiveGame, LockedPick, ScheduleGame, gameSummary, toLockedPick } from "@/lib/lockedPicks";

type Slot = 1 | 2 | 3;

interface LockInPicksModalProps {
  onClose: () => void;
  onLock: (picks: LockedPick[]) => void;
  // Players per Tims group, best first (same lists the group tables show)
  groups: Record<Slot, Player[]>;
  // Every player on today's slate, any group, including games already
  // started (the backend keeps them in Picks with tims 0)
  allPlayers: Player[];
  // SmartScore's picks, used as the defaults
  defaults: Partial<Record<Slot, Player>>;
  // Already-locked picks, when editing
  current?: LockedPick[];
  schedule: ScheduleGame[];
  live: LiveGame[];
  now: number;
}

const SLOTS = [1, 2, 3] as const;
const MAX_RESULTS = 8;

function normalize(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

interface PlayerPickerProps {
  slot: Slot;
  value: LockedPick | undefined;
  onChange: (pick: LockedPick) => void;
  groupPlayers: Player[];
  allPlayers: Player[];
  defaultId?: number;
  // Game line for a team: matchup + puck drop, or the live score
  gameFor: (teamAbbr: string | null | undefined) => string | null;
}

// One pick slot: shows the chosen player; tapping it opens a search box.
// With no query it lists the slot's Tims group; typing searches every player
// on the slate, so anyone can be locked in, even after their game started.
function PlayerPicker({ slot, value, onChange, groupPlayers, allPlayers, defaultId, gameFor }: PlayerPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const results = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return groupPlayers.slice(0, MAX_RESULTS);
    return allPlayers
      .filter((p) => normalize(`${p.name} ${p.team_name} ${p.team_abbr || ""}`).includes(q))
      .slice(0, MAX_RESULTS);
  }, [query, groupPlayers, allPlayers]);

  const choose = (player: Player) => {
    onChange(toLockedPick(player, slot));
    setOpen(false);
    setQuery("");
  };

  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-semibold">Pick {slot}</span>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center justify-between rounded-md border border-grey2 bg-grey5 px-3 py-2 text-left text-base"
        aria-expanded={open}
      >
        <span className="flex min-w-0 flex-col">
          {value ? (
            <>
              <span className="truncate">
                {value.name} <span className="text-grey2">({value.team_abbr || value.team_name})</span>
                {value.player_id === defaultId && " ★"}
              </span>
              {gameFor(value.team_abbr) && <span className="truncate text-xs text-grey2">{gameFor(value.team_abbr)}</span>}
            </>
          ) : (
            <span className="text-grey2">Choose a player</span>
          )}
        </span>
        <span className="text-grey2 ml-2">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div className="rounded-md border border-grey2 bg-background">
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search any player or team"
            className="w-full rounded-t-md border-b border-grey2 bg-grey5 px-3 py-2 text-base outline-none"
          />
          <ul className="max-h-60 overflow-y-auto">
            {results.length === 0 && <li className="px-3 py-2 text-sm text-grey2">No players found</li>}
            {results.map((p) => (
              <li key={p.player_id}>
                <button
                  type="button"
                  onClick={() => choose(p)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-grey5 ${p.player_id === value?.player_id ? "font-semibold text-primary" : ""}`}
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">
                      {p.name} <span className="text-grey2">({p.team_abbr || p.team_name})</span>
                      {p.player_id === defaultId && " ★"}
                      {p.injury_status === "INJURED" && " ⚠"}
                    </span>
                    {gameFor(p.team_abbr) && <span className="truncate text-xs text-grey2">{gameFor(p.team_abbr)}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-grey2">{p.stat.toFixed(1)}%</span>
                </button>
              </li>
            ))}
          </ul>
          {!query && <p className="px-3 py-1 text-xs text-grey2 border-t border-grey2">Group {slot} · type to search everyone</p>}
        </div>
      )}
    </div>
  );
}

export function LockInPicksModal({ onClose, onLock, groups, allPlayers, defaults, current, schedule, live, now }: LockInPicksModalProps) {
  const gameFor = (teamAbbr: string | null | undefined) => gameSummary(teamAbbr, schedule, live, now);

  // The popup is mounted fresh each time it opens, so each slot starts from
  // the existing lock if there is one, otherwise SmartScore's pick.
  const [selected, setSelected] = useState<Partial<Record<Slot, LockedPick>>>(() => {
    const initial: Partial<Record<Slot, LockedPick>> = {};
    for (const s of SLOTS) {
      const locked = current?.find((p) => p.tims === s);
      const fallback = defaults[s] || groups[s][0];
      initial[s] = locked || (fallback ? toLockedPick(fallback, s) : undefined);
    }
    return initial;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const picks = SLOTS.map((s) => selected[s]).filter((p): p is LockedPick => !!p);
  const duplicate = new Set(picks.map((p) => p.player_id)).size !== picks.length;
  const canLock = picks.length > 0 && !duplicate;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-in-title"
    >
      <div
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl bg-background border border-grey2 shadow-xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="lock-in-title" className="text-2xl font-bold text-center text-primary">Lock in your picks</h2>
        <p className="text-sm text-grey2 text-center mt-1">
          Defaults are our picks. Tap one to swap it for anyone playing today.
        </p>

        <div className="mt-5 flex flex-col gap-4">
          {SLOTS.map((s) => (
            <PlayerPicker
              key={s}
              slot={s}
              value={selected[s]}
              onChange={(pick) => setSelected((cur) => ({ ...cur, [s]: pick }))}
              groupPlayers={groups[s]}
              allPlayers={allPlayers}
              defaultId={defaults[s]?.player_id}
              gameFor={gameFor}
            />
          ))}
        </div>
        <p className="text-xs text-grey2 mt-2">★ SmartScore&apos;s pick</p>
        {duplicate && <p className="text-sm text-red-600 mt-2">Each pick needs to be a different player.</p>}

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-full border border-grey2 py-2 text-grey2 hover:text-foreground"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onLock(picks)}
            disabled={!canLock}
            className="flex-1 rounded-full bg-primary py-2 font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            🔒 Lock in my picks
          </button>
        </div>
      </div>
    </div>
  );
}
