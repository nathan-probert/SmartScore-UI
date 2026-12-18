"use client";

import type { Player } from "@/components/Types";

interface Game {
  home_abbr: string;
  away_abbr: string;
}

// A small one-line note under Today's Games: whether the projected lineups
// are in yet. Worked out from the Picks rows the page already loads: the
// backend sets lineup_status PROJECTED on a skater once the NHL.com lines
// article lists them on a forward line or D pair, and a game counts as in
// once both of its teams have such a player. The lineup watcher re-runs the
// pipeline whenever the article covers more games, so this follows the
// article within a few minutes.
export function LineupStatus({ games, players }: { games: Game[]; players: Player[] }) {
  if (games.length === 0 || players.length === 0) return null;

  const teamsWithLines = new Set(
    players
      .filter((p) => p.lineup_status === "PROJECTED" && p.team_abbr)
      .map((p) => (p.team_abbr as string).toUpperCase()),
  );
  const isIn = (g: Game) =>
    teamsWithLines.has(g.away_abbr.toUpperCase()) && teamsWithLines.has(g.home_abbr.toUpperCase());

  const total = games.length;
  const covered = games.filter(isIn).length;
  const missing = games.filter((g) => !isIn(g)).map((g) => `${g.away_abbr}-${g.home_abbr}`);
  const allIn = covered === total;

  const label = allIn
    ? "All lineups in"
    : covered === 0
      ? "Lineups not posted yet"
      : `Lineups in for ${covered}/${total} games`;
  const dot = allIn ? "bg-green-600" : covered > 0 ? "bg-yellow-500" : "bg-grey2";
  const title = allIn
    ? "Projected lines are in for every game today."
    : `Waiting on projected lines for ${missing.join(", ")}. Picks update as they come in.`;

  return (
    <div className="flex items-center gap-1.5 mt-1 text-xs text-grey2" title={title}>
      <span className={`inline-block w-2 h-2 rounded-full ${dot}`} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
