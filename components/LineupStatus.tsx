"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

// One row of Lineup-Status-{ENV}, rewritten every 15 minutes by the backend
// LineupWatch job (smartscore/lineup_watch.py in the SmartScore repo): how
// many of today's games the NHL.com projected-lineups article covers, and
// when the day's picks were locked.
interface LineupStatusRow {
  date: string;
  slate_games: number;
  covered_games: number;
  covered_teams: string[] | null;
  locked_at: string | null;
  updated_at: string;
}

interface Game {
  home_abbr: string;
  away_abbr: string;
}

const TABLE = process.env.NODE_ENV === "production" ? "Lineup-Status-prod" : "Lineup-Status-dev";

// The watcher ticks every 15 minutes, so re-reading more often adds nothing.
const REFRESH_MS = 5 * 60_000;

// A small one-line note under Today's Games: whether the projected lineups
// are in yet. The watcher only starts at 10 AM ET, so until today's first
// row exists the lineups simply haven't been posted.
export function LineupStatus({ date, games }: { date: string; games: Game[] }) {
  const [status, setStatus] = useState<LineupStatusRow | null>(null);

  useEffect(() => {
    const load = async () => {
      const { data, error } = await supabase.from(TABLE).select("*").eq("date", date).limit(1);
      if (error) {
        // Table missing (backend not deployed yet): show nothing rather than a wrong status.
        if (error.code !== "42P01" && error.code !== "PGRST205") {
          console.error("Error fetching lineup status:", error);
        }
        return;
      }
      setStatus(((data as LineupStatusRow[]) || [])[0] ?? null);
    };
    load();
    const interval = setInterval(load, REFRESH_MS);
    return () => clearInterval(interval);
  }, [date]);

  if (games.length === 0) return null;

  const total = status?.slate_games || games.length;
  const covered = status?.covered_games ?? 0;
  const allIn = covered >= total;
  const teams = new Set(status?.covered_teams ?? []);
  const missing = games
    .filter((g) => !(teams.has(g.away_abbr) && teams.has(g.home_abbr)))
    .map((g) => `${g.away_abbr}-${g.home_abbr}`);

  let label: string;
  if (allIn) label = "All lineups in";
  else if (covered === 0) label = "Lineups not posted yet";
  else label = `Lineups in for ${covered}/${total} games`;
  if (status?.locked_at && !allIn) label += " · picks locked";

  const dot = allIn ? "bg-green-600" : covered > 0 ? "bg-yellow-500" : "bg-grey2";
  const title = allIn
    ? "NHL.com has posted projected lines for every game today."
    : `Waiting on projected lines${missing.length ? ` for ${missing.join(", ")}` : ""}. Picks update as they come in.`;

  return (
    <div className="flex items-center gap-1.5 mt-1 text-xs text-grey2" title={title}>
      <span className={`inline-block w-2 h-2 rounded-full ${dot}`} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
