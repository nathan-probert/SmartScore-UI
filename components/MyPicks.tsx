"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTheme } from "next-themes";
import { Player } from "./Types";
import { LockInPicksModal } from "./LockInPicksModal";
import {
  LiveGame,
  LockedPick,
  LockedPicks,
  PickStatus,
  ScheduleGame,
  clearLockedPicks,
  fetchLiveGames,
  fetchSchedule,
  currentSlateDate,
  loadLockedPicks,
  pickStatus,
  saveLockedPicks,
  gameSummary,
} from "@/lib/lockedPicks";

interface MyPicksProps {
  groups: { 1: Player[]; 2: Player[]; 3: Player[] };
  // Every player on today's slate (search pool for the lock-in popup)
  allPlayers: Player[];
  defaults: { 1?: Player; 2?: Player; 3?: Player };
}

// How often live status is re-read while a locked pick's game is on. The
// backend LiveGames job rewrites the table every 10 minutes; polling every 2
// means a fresh write shows up within a couple of minutes (each poll is one
// small Supabase read, no NHL call).
const LIVE_REFRESH_MS = 120_000;

const STATUS_STYLES: Record<PickStatus["kind"], { badge: string; row: string; label: string }> = {
  scored: { badge: "bg-green-600 text-white", row: "border-green-600", label: "Scored" },
  live: { badge: "bg-yellow-500 text-black", row: "border-yellow-500", label: "Live" },
  upcoming: { badge: "bg-grey4 text-white", row: "border-grey2", label: "Not started" },
  out: { badge: "bg-red-700 text-white", row: "border-grey2 opacity-50", label: "No goal" },
  unknown: { badge: "bg-grey4 text-white", row: "border-grey2", label: "—" },
};

export function MyPicks({ groups, allPlayers, defaults }: MyPicksProps) {
  // The page only renders this after its client-side data load, so
  // localStorage is available on first render (no SSR/hydration mismatch).
  const [locked, setLocked] = useState<LockedPicks | null>(() =>
    typeof window === "undefined" ? null : loadLockedPicks(),
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [schedule, setSchedule] = useState<ScheduleGame[]>([]);
  const [live, setLive] = useState<LiveGame[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const { theme } = useTheme();

  // The slate these picks belong to: the Picks rows' date, or the saved
  // lock's date once picks are locked (games can run past midnight).
  const pickDate = allPlayers[0]?.date;
  const slateDate = locked?.date || (pickDate ? pickDate.slice(0, 10) : currentSlateDate());

  useEffect(() => {
    fetchSchedule(slateDate).then(setSchedule);
  }, [slateDate]);

  const refreshLive = useCallback(
    () =>
      fetchLiveGames(slateDate).then((games) => {
        setLive(games);
        setNow(Date.now());
      }),
    [slateDate],
  );

  // Picks locked before the backend started publishing team_abbr (or from a
  // row that lacked it) can't be matched to a game. Fill the abbreviation in
  // from today's Picks row for the same player, which carries it.
  const picks = useMemo(
    () =>
      (locked?.picks || []).map((p) => {
        if (p.team_abbr) return p;
        const abbr = allPlayers.find((a) => Number(a.player_id) === Number(p.player_id))?.team_abbr;
        return abbr ? { ...p, team_abbr: abbr.toUpperCase() } : p;
      }),
    [locked, allPlayers],
  );

  const statuses = useMemo(
    () => picks.map((p) => pickStatus(p, schedule, live, now)),
    [picks, schedule, live, now],
  );

  // Keep polling while any locked pick can still change: game not over and
  // not already scored-and-final.
  const stillActive = statuses.some((s) => s.kind === "live" || s.kind === "upcoming" || (s.kind === "scored" && !s.final));
  const anyStarted = statuses.some((s) => s.kind !== "upcoming");

  useEffect(() => {
    if (!locked) return;
    refreshLive();
    if (!stillActive) return;
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") refreshLive();
    }, LIVE_REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && refreshLive();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [locked, stillActive, refreshLive]);

  // Keep the "x min ago" label current between polls.
  useEffect(() => {
    if (!locked) return;
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(tick);
  }, [locked]);

  // When the backend last refreshed the scores (newest Live-Games write for
  // the locked picks' games), not when this page last polled.
  const lastRefreshed = useMemo(() => {
    const times = live
      .filter((g) => picks.some((p) => p.team_abbr && (g.home_abbr === p.team_abbr || g.away_abbr === p.team_abbr)))
      .map((g) => (g.updated_at ? Date.parse(g.updated_at) : NaN))
      .filter((t) => !Number.isNaN(t));
    return times.length ? Math.max(...times) : null;
  }, [live, picks]);

  const refreshedLabel = (() => {
    if (lastRefreshed == null) return "Waiting for first score update";
    const minutes = Math.max(0, Math.floor((now - lastRefreshed) / 60_000));
    if (minutes < 1) return "Last refreshed just now";
    if (minutes < 60) return `Last refreshed ${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    return `Last refreshed ${hours} hr${hours > 1 ? "s" : ""} ago`;
  })();

  // Manual refresh feedback: spin while reading (at least briefly, so a fast
  // read still registers), then say "Checked" for a moment. The scores
  // themselves only change when the backend job writes (every 10 min).
  const [refreshState, setRefreshState] = useState<"idle" | "loading" | "done">("idle");
  const handleManualRefresh = async () => {
    setRefreshState("loading");
    await Promise.all([refreshLive(), new Promise((r) => setTimeout(r, 700))]);
    setRefreshState("done");
    setTimeout(() => setRefreshState("idle"), 2000);
  };

  const handleLock = (picks: LockedPick[]) => {
    setLocked(saveLockedPicks(picks, slateDate));
    setModalOpen(false);
  };

  const handleClear = () => {
    clearLockedPicks();
    setLocked(null);
  };

  // Anyone on today's slate can be locked in at any time, including after
  // their game has started (e.g. you picked earlier but only come back to
  // lock in mid-game), so editing is open whenever there are players.
  const hasChoices = allPlayers.length > 0;
  const canEdit = hasChoices && !!locked;

  const modal = modalOpen && (
    <LockInPicksModal
      onClose={() => setModalOpen(false)}
      onLock={handleLock}
      groups={groups}
      allPlayers={allPlayers}
      defaults={defaults}
      current={locked ? picks : undefined}
      schedule={schedule}
      live={live}
      now={now}
    />
  );

  if (!locked) {
    if (!hasChoices) return null;
    return (
      <div className="flex justify-center mt-10 mb-4">
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="rounded-full bg-primary px-6 py-2 text-lg font-semibold text-white shadow hover:opacity-90"
        >
          🔒 Lock in my picks
        </button>
        {modal}
      </div>
    );
  }

  const scoredCount = statuses.filter((s) => s.kind === "scored").length;
  const aliveCount = statuses.filter((s) => s.kind === "live" || s.kind === "upcoming").length;
  const summary =
    scoredCount > 0
      ? `🚨 ${scoredCount} of ${picks.length} scored!`
      : aliveCount > 0
        ? anyStarted
          ? `${aliveCount} still alive`
          : "Waiting for puck drop"
        : "No goals today";

  return (
    <div className="mt-12 mb-4 max-w-xl mx-auto px-2">
      <div className="flex items-baseline justify-between">
        <h2 className="text-2xl md:text-3xl font-bold">My Picks</h2>
        <span className={`text-lg font-semibold ${scoredCount > 0 ? "text-green-600" : "text-grey2"}`}>{summary}</span>
      </div>

      <ul className="mt-3 flex flex-col gap-2">
        {picks.map((pick, i) => {
          const status = statuses[i];
          const style = STATUS_STYLES[status.kind];
          const detail = gameSummary(pick.team_abbr, schedule, live, now);
          return (
            <li
              key={pick.tims}
              className={`flex items-center gap-3 rounded-lg border-2 bg-grey5 px-3 py-2 transition-opacity ${style.row}`}
            >
              {pick.team_abbr && (
                <img
                  src={`https://assets.nhle.com/logos/nhl/svg/${pick.team_abbr}_${theme === "dark" ? "dark" : "light"}.svg`}
                  alt={pick.team_abbr}
                  className="w-9 h-9 object-contain"
                  loading="lazy"
                />
              )}
              <div className="flex-1 min-w-0">
                <div className="font-semibold truncate">
                  <span className="text-grey2 mr-1">{pick.tims}.</span>
                  {pick.name}
                </div>
                <div className="text-xs text-grey2 truncate">{detail || pick.team_name}</div>
              </div>
              <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${style.badge} ${status.kind === "live" ? "animate-pulse" : ""}`}>
                {status.kind === "scored" && status.goals > 1 ? `Scored ×${status.goals}` : style.label}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="mt-2 flex items-center justify-between text-xs text-grey2">
        <span>{anyStarted ? refreshedLabel : "Live updates start at puck drop"}</span>
        <span className="flex gap-3">
          {/* Always offered once picks are locked, even before puck drop. */}
          <button
            type="button"
            className="inline-flex items-center gap-1 text-link hover:underline disabled:opacity-60 disabled:no-underline"
            onClick={handleManualRefresh}
            disabled={refreshState === "loading"}
            aria-live="polite"
          >
            <span className={refreshState === "loading" ? "inline-block animate-spin" : "inline-block"} aria-hidden="true">
              ↻
            </span>
            {refreshState === "loading" ? "Refreshing…" : refreshState === "done" ? "Checked" : "Refresh"}
          </button>
          {canEdit && (
            <button type="button" className="text-link hover:underline" onClick={() => setModalOpen(true)}>
              Change picks
            </button>
          )}
          {!anyStarted && (
            <button type="button" className="text-link hover:underline" onClick={handleClear}>
              Unlock
            </button>
          )}
        </span>
      </div>
      {modal}
    </div>
  );
}
