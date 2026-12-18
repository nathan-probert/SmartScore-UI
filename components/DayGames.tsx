"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { supabase } from "@/lib/supabase";
import { LineupStatus } from "@/components/LineupStatus";
import type { Player } from "@/components/Types";

// One row of the Schedule-{prod|dev} table the backend pipeline publishes
// each run (smartscore/utility.py put_schedule in the SmartScore repo).
interface ScheduleGame {
  date: string;
  game_id: number;
  start_time_utc: string;
  home_abbr: string;
  away_abbr: string;
}

// NHL's gamecenter page for a game, e.g.
// https://www.nhl.com/gamecenter/cgy-vs-det/2026/12/01/2026020436 --
// the lowercase team abbreviations, the game date, and the NHL game id
// the schedule row already carries. The same URL works before and after
// puck drop: nhl.com renders the pregame page until the game starts.
function gamecenterUrl(game: ScheduleGame): string {
  const away = game.away_abbr.toLowerCase();
  const home = game.home_abbr.toLowerCase();
  const date = game.date.replaceAll("-", "/");
  return `https://www.nhl.com/gamecenter/${away}-vs-${home}/${date}/${game.game_id}`;
}

// The site's "day" follows the backend pipeline, which runs on
// America/Toronto local time (en-CA formats as YYYY-MM-DD).
function getTorontoDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

// How often the "has this game started yet?" check refreshes while the page is open.
const STARTED_REFRESH_MS = 30_000;

export function DayGames({ players = [] }: { players?: Player[] }) {
  const [games, setGames] = useState<ScheduleGame[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const { theme } = useTheme();
  const isDarkMode = theme === "dark";

  useEffect(() => {
    const load = async () => {
      try {
        const table = process.env.NODE_ENV === "production" ? "Schedule-prod" : "Schedule-dev";
        const { data, error } = await supabase
          .from(table)
          .select("*")
          .eq("date", getTorontoDate())
          .order("start_time_utc");
        if (error) {
          console.error("Error fetching schedule:", error);
          return;
        }
        setGames((data as ScheduleGame[]) || []);
      } catch (error) {
        console.error("Error fetching schedule:", error);
      }
    };
    load();
  }, []);

  // Re-check "started" periodically so cards dim/undim without a page reload.
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), STARTED_REFRESH_MS);
    return () => clearInterval(interval);
  }, []);

  if (games.length === 0) return null;

  // Logos come straight from NHL's static asset CDN using the abbreviation
  // the schedule table stores - no API call involved. Dark theme uses the
  // dark variant for contrast. The CDN serves UPPERCASE codes only
  // ({TEAM}_light.svg / {TEAM}_dark.svg): lowercase requests 404 (every
  // code checked returns 200 uppercase, 404 lowercase), so the abbreviation
  // is uppercased here rather than trusted as-is.
  const logoSrc = (abbr: string) =>
    `https://assets.nhle.com/logos/nhl/svg/${abbr.toUpperCase()}_${isDarkMode ? "dark" : "light"}.svg`;

  return (
    <div className="flex flex-col items-center mt-8 px-4">
      <h2 className="text-lg md:text-xl font-bold text-primary">Today&apos;s Games</h2>
      <LineupStatus games={games} players={players} />
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 mt-3 w-full max-w-3xl">
        {games.map((game) => {
          const started = new Date(game.start_time_utc).getTime() <= now;
          const time = new Date(game.start_time_utc).toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          });
          return (
            <a
              key={game.game_id}
              href={gamecenterUrl(game)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${game.away_abbr} at ${game.home_abbr} at ${time}`}
              className={`flex flex-col items-center justify-center rounded-md p-2 gap-0.5 hover:opacity-80 ${started ? "bg-grey4 opacity-50" : "bg-grey5"}`}
            >
              {/* Started games are dimmed for readability but stay
                  clickable - nhl.com serves the live/final box score */}
              <div className="flex items-center gap-1.5">
                <img
                  src={logoSrc(game.away_abbr)}
                  alt={game.away_abbr}
                  className="w-8 h-8 sm:w-9 sm:h-9 object-contain"
                  loading="lazy"
                />
                <span className="text-[10px] sm:text-xs text-grey2 font-medium">vs</span>
                <img
                  src={logoSrc(game.home_abbr)}
                  alt={game.home_abbr}
                  className="w-8 h-8 sm:w-9 sm:h-9 object-contain"
                  loading="lazy"
                />
              </div>
              <span className="text-xs sm:text-sm text-grey2 font-medium">
                {time}
              </span>
            </a>
          );
        })}
      </div>
    </div>
  );
}
