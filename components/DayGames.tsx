"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";

interface DayGame {
  id: number;
  startTimeUTC: string;
  awayAbbrev: string;
  awayLogo: string;
  homeAbbrev: string;
  homeLogo: string;
}

// How often the "has this game started yet?" check refreshes while the page is open.
const STARTED_REFRESH_MS = 30_000;

export function DayGames() {
  const [games, setGames] = useState<DayGame[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const { theme } = useTheme();
  const isDarkMode = theme === "dark";

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/schedule");
        if (!res.ok) return;
        const data = await res.json();
        setGames(data.games || []);
      } catch (error) {
        console.error("Error fetching schedule:", error);
      }
    };
    load();
  }, []);

  // Re-check "started" periodically so cards blur/unblur without a page reload.
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), STARTED_REFRESH_MS);
    return () => clearInterval(interval);
  }, []);

  if (games.length === 0) return null;

  // Dark theme uses the dark variant of the NHL logos for contrast.
  const logoSrc = (logo: string) => (isDarkMode ? logo.replace("light", "dark") : logo);

  return (
    <div className="flex flex-col items-center mt-8 px-4">
      <h2 className="text-lg md:text-xl font-bold text-primary">Today&apos;s Games</h2>
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 mt-3 w-full max-w-3xl">
        {games.map((game) => {
          const started = new Date(game.startTimeUTC).getTime() <= now;
          const time = new Date(game.startTimeUTC).toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          });
          return (
            <div
              key={game.id}
              className={`flex flex-col items-center justify-center rounded-md p-2 gap-0.5 ${started ? "bg-grey4 opacity-50" : "bg-grey5"}`}
            >
              {/* Started games are just dimmed so they stay readable */}
              <div className="flex items-center gap-1.5">
                <img
                  src={logoSrc(game.awayLogo)}
                  alt={game.awayAbbrev}
                  className="w-8 h-8 sm:w-9 sm:h-9 object-contain"
                  loading="lazy"
                />
                <span className="text-[10px] sm:text-xs text-grey2 font-medium">vs</span>
                <img
                  src={logoSrc(game.homeLogo)}
                  alt={game.homeAbbrev}
                  className="w-8 h-8 sm:w-9 sm:h-9 object-contain"
                  loading="lazy"
                />
              </div>
              <span className="text-xs sm:text-sm text-grey2 font-medium">
                {time}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
