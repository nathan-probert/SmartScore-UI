"use client";

import { useEffect, useState } from "react";
import { Player } from "./Types";
import { LockedPick, ScheduleGame, findGame, hasStarted, toLockedPick } from "@/lib/lockedPicks";

interface LockInPicksModalProps {
  onClose: () => void;
  onLock: (picks: LockedPick[]) => void;
  // Players per Tims group, best first (same lists the group tables show)
  groups: { 1: Player[]; 2: Player[]; 3: Player[] };
  // SmartScore's picks, used as the defaults
  defaults: { 1?: Player; 2?: Player; 3?: Player };
  // Already-locked picks, when editing
  current?: LockedPick[];
  schedule: ScheduleGame[];
}

const GROUPS = [1, 2, 3] as const;

function shortName(name: string): string {
  const parts = name.split(" ");
  return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(-1)}` : name;
}

export function LockInPicksModal({ onClose, onLock, groups, defaults, current, schedule }: LockInPicksModalProps) {
  // The popup is mounted fresh each time it opens, so the dropdowns start
  // from the existing lock if there is one, otherwise SmartScore's picks.
  const [selected, setSelected] = useState<Record<1 | 2 | 3, number | undefined>>(() => {
    const initial = { 1: undefined, 2: undefined, 3: undefined } as Record<1 | 2 | 3, number | undefined>;
    for (const g of GROUPS) {
      initial[g] = current?.find((p) => p.tims === g)?.player_id ?? defaults[g]?.player_id ?? groups[g][0]?.player_id;
    }
    return initial;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // A locked pick whose game has started can't be swapped out (same as the
  // Tims challenge: picks close at puck drop). Its player may no longer be in
  // the Picks table either, so it's shown read-only from the saved lock.
  const lockedStarted = (g: 1 | 2 | 3) => {
    const pick = current?.find((p) => p.tims === g);
    return pick && hasStarted(findGame(schedule, pick.team_abbr)) ? pick : undefined;
  };

  const handleLock = () => {
    const picks: LockedPick[] = [];
    for (const g of GROUPS) {
      const frozen = lockedStarted(g);
      if (frozen) {
        picks.push(frozen);
        continue;
      }
      const player = groups[g].find((p) => p.player_id === selected[g]);
      if (player) picks.push(toLockedPick(player, g));
    }
    onLock(picks);
  };

  const canLock = GROUPS.every((g) => lockedStarted(g) || groups[g].some((p) => p.player_id === selected[g]));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-in-title"
    >
      <div
        className="w-full max-w-md rounded-xl bg-background border border-grey2 shadow-xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="lock-in-title" className="text-2xl font-bold text-center text-primary">Lock in your picks</h2>
        <p className="text-sm text-grey2 text-center mt-1">
          One player per group. We&apos;ll track them live tonight.
        </p>

        <div className="mt-5 flex flex-col gap-4">
          {GROUPS.map((g) => {
            const frozen = lockedStarted(g);
            return (
              <label key={g} className="flex flex-col gap-1">
                <span className="text-sm font-semibold">Group {g}</span>
                {frozen ? (
                  <div className="rounded-md border border-grey2 bg-grey5 px-3 py-2 text-base opacity-70">
                    {frozen.name} ({frozen.team_abbr || frozen.team_name}) · game started
                  </div>
                ) : (
                  <select
                    className="rounded-md border border-grey2 bg-grey5 px-3 py-2 text-base"
                    value={selected[g] ?? ""}
                    onChange={(e) => setSelected((s) => ({ ...s, [g]: Number(e.target.value) }))}
                  >
                    {groups[g].map((p) => (
                      <option key={p.player_id} value={p.player_id}>
                        {shortName(p.name)} ({p.team_abbr || p.team_name}) · {p.stat.toFixed(1)}%
                        {p.player_id === defaults[g]?.player_id ? " ★" : ""}
                        {p.injury_status === "INJURED" ? " ⚠" : ""}
                      </option>
                    ))}
                  </select>
                )}
              </label>
            );
          })}
        </div>
        <p className="text-xs text-grey2 mt-2">★ SmartScore&apos;s pick</p>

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
            onClick={handleLock}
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
