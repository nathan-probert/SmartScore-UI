import { supabase } from "@/lib/supabase";
import { Player } from "@/components/Types";

// ---------------------------------------------------------------------------
// Locked picks: the three players a visitor commits to for the day, kept in
// localStorage so they survive reloads (and the Picks table dropping players
// once their game starts). Everything needed to show the pick later is copied
// in here; nothing is looked up from Picks after locking.
// ---------------------------------------------------------------------------

export const LOCKED_PICKS_KEY = "smartscore-locked-picks";

export interface LockedPick {
  tims: 1 | 2 | 3;
  player_id: number;
  name: string;
  team_name: string;
  // NHL abbreviation ("TOR"); links the pick to its game. Null when the
  // Picks row predates the team_abbr column.
  team_abbr: string | null;
  stat: number;
}

export interface LockedPicks {
  version: 1;
  date: string; // the slate's YYYY-MM-DD (Picks.date), Toronto-local like the backend
  lockedAt: string;
  picks: LockedPick[];
}

// The site's "day" follows the backend pipeline, which runs on
// America/Toronto local time (en-CA formats as YYYY-MM-DD).
export function getTorontoDate(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function toLockedPick(player: Player, tims: 1 | 2 | 3): LockedPick {
  return {
    tims,
    player_id: player.player_id,
    name: player.name,
    team_name: player.team_name,
    team_abbr: player.team_abbr ? player.team_abbr.toUpperCase() : null,
    stat: player.stat,
  };
}

// Late games end around 1:30 AM Eastern, so a slate stays "current" until
// 6 AM the next morning: a lock made for Tuesday's games is still shown at
// 1 AM Wednesday, and dropped after that.
const SLATE_ROLLOVER_HOURS = 6;

export function currentSlateDate(now = Date.now()): string {
  return getTorontoDate(new Date(now - SLATE_ROLLOVER_HOURS * 3600_000));
}

// Only the current slate's lock is returned: an older one is dropped on read
// so the card resets for a new slate without any cleanup job.
export function loadLockedPicks(): LockedPicks | null {
  try {
    const raw = localStorage.getItem(LOCKED_PICKS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LockedPicks;
    if (parsed?.version !== 1 || !Array.isArray(parsed.picks)) return null;
    if (parsed.date < currentSlateDate()) {
      localStorage.removeItem(LOCKED_PICKS_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// ``date`` is the slate the picks belong to (the Picks rows' date), not the
// clock: locking at 3 AM for that evening's games still files them under it.
export function saveLockedPicks(picks: LockedPick[], date: string): LockedPicks {
  const value: LockedPicks = {
    version: 1,
    date,
    lockedAt: new Date().toISOString(),
    picks: [...picks].sort((a, b) => a.tims - b.tims),
  };
  try {
    localStorage.setItem(LOCKED_PICKS_KEY, JSON.stringify(value));
  } catch { /* localStorage unavailable: picks last for this page view only */ }
  return value;
}

export function clearLockedPicks(): void {
  try {
    localStorage.removeItem(LOCKED_PICKS_KEY);
  } catch { /* ignore */ }
}

// ---------------------------------------------------------------------------
// Game data: today's schedule (start times) and live game state.
// ---------------------------------------------------------------------------

const ENV = process.env.NODE_ENV === "production" ? "prod" : "dev";

// One row of Schedule-{ENV} (see DayGames).
export interface ScheduleGame {
  date: string;
  game_id: number;
  start_time_utc: string;
  home_abbr: string;
  away_abbr: string;
}

// One row of Live-Games-{ENV}, written by the backend live-scores job while
// games are on. scorer_ids holds one entry per goal (a player who scores
// twice appears twice).
export interface LiveGame {
  date: string;
  game_id: number;
  game_state: string; // NHL gameState: FUT, PRE, LIVE, CRIT, FINAL, OFF
  period: number | null;
  clock: string | null;
  in_intermission: boolean | null;
  home_abbr: string;
  away_abbr: string;
  home_score: number | null;
  away_score: number | null;
  scorer_ids: number[] | null;
  updated_at: string | null;
}

export async function fetchSchedule(date: string): Promise<ScheduleGame[]> {
  const { data, error } = await supabase.from(`Schedule-${ENV}`).select("*").eq("date", date);
  if (error) {
    console.error("Error fetching schedule:", error);
    return [];
  }
  return (data as ScheduleGame[]) || [];
}

export async function fetchLiveGames(date: string): Promise<LiveGame[]> {
  const { data, error } = await supabase.from(`Live-Games-${ENV}`).select("*").eq("date", date);
  if (error) {
    // Table missing (backend job not deployed yet) is expected: fall back to
    // schedule-only status.
    if (error.code !== "42P01" && error.code !== "PGRST205") {
      console.error("Error fetching live games:", error);
    }
    return [];
  }
  return (data as LiveGame[]) || [];
}

export function findGame<T extends { home_abbr: string; away_abbr: string }>(
  games: T[],
  teamAbbr: string | null,
): T | undefined {
  if (!teamAbbr) return undefined;
  const abbr = teamAbbr.toUpperCase();
  return games.find((g) => g.home_abbr.toUpperCase() === abbr || g.away_abbr.toUpperCase() === abbr);
}

export function hasStarted(game: ScheduleGame | undefined, now = Date.now()): boolean {
  return !!game && new Date(game.start_time_utc).getTime() <= now;
}

// ---------------------------------------------------------------------------
// Per-pick status
// ---------------------------------------------------------------------------

export type PickStatus =
  | { kind: "scored"; goals: number; final: boolean; live?: LiveGame }
  | { kind: "live"; live?: LiveGame }      // game on, no goal yet: still alive
  | { kind: "upcoming"; start?: string }   // game not started
  | { kind: "out"; live?: LiveGame }       // game over, no goal
  | { kind: "unknown" };                   // can't find the game

const FINAL_STATES = new Set(["FINAL", "OFF"]);
const LIVE_STATES = new Set(["LIVE", "CRIT"]);

export function pickStatus(
  pick: LockedPick,
  schedule: ScheduleGame[],
  live: LiveGame[],
  now = Date.now(),
): PickStatus {
  const liveGame = findGame(live, pick.team_abbr);
  const scheduled = findGame(schedule, pick.team_abbr);

  const goals = (liveGame?.scorer_ids || []).filter((id) => Number(id) === Number(pick.player_id)).length;
  const final = !!liveGame && FINAL_STATES.has(liveGame.game_state);

  if (goals > 0) return { kind: "scored", goals, final, live: liveGame };
  if (final) return { kind: "out", live: liveGame };
  if (liveGame && LIVE_STATES.has(liveGame.game_state)) return { kind: "live", live: liveGame };
  if (scheduled && !hasStarted(scheduled, now)) return { kind: "upcoming", start: scheduled.start_time_utc };
  if (scheduled) return { kind: "live", live: liveGame };
  return { kind: "unknown" };
}

export function scoreLine(game: LiveGame | undefined): string | null {
  if (!game || game.home_score == null || game.away_score == null) return null;
  const score = `${game.away_abbr} ${game.away_score} - ${game.home_score} ${game.home_abbr}`;
  if (FINAL_STATES.has(game.game_state)) return `${score} · Final`;
  if (!game.period) return score;
  const periodLabel = game.period <= 3 ? `P${game.period}` : game.period === 4 ? "OT" : "SO";
  if (game.in_intermission) return `${score} · End ${periodLabel}`;
  return `${score} · ${periodLabel}${game.clock ? ` ${game.clock}` : ""}`;
}

export function formatStartTime(startUtc: string): string {
  return new Date(startUtc).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

// One-line game summary for a team: the live score line once the backend has
// one ("MTL 1 - 2 TOR · P2 08:41", "... · Final"), otherwise the matchup and
// puck drop time ("CAR @ UTA · 9:00 PM"), or "· Started" once the clock is
// past puck drop but no score has been written yet.
export function gameSummary(
  teamAbbr: string | null | undefined,
  schedule: ScheduleGame[],
  live: LiveGame[],
  now = Date.now(),
): string | null {
  const liveGame = findGame(live, teamAbbr ?? null);
  if (liveGame && !["FUT", "PRE"].includes(liveGame.game_state)) {
    const line = scoreLine(liveGame);
    if (line) return line;
  }
  const game = findGame(schedule, teamAbbr ?? null);
  if (!game) return null;
  const matchup = `${game.away_abbr} @ ${game.home_abbr}`;
  return hasStarted(game, now) ? `${matchup} · Started` : `${matchup} · ${formatStartTime(game.start_time_utc)}`;
}
