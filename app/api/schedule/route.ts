import { NextResponse } from "next/server";

// Cache upstream responses for 5 minutes — game times/logos rarely change,
// and it keeps us well under the NHL API's rate limits.
export const revalidate = 300;

interface NhlTeam {
  abbrev: string;
  logo?: string;
}

interface NhlGame {
  id: number;
  startTimeUTC: string;
  awayTeam: NhlTeam;
  homeTeam: NhlTeam;
}

export interface DayGame {
  id: number;
  startTimeUTC: string;
  awayAbbrev: string;
  awayLogo: string;
  homeAbbrev: string;
  homeLogo: string;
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

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const date = searchParams.get("date") || getTorontoDate();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "date must be YYYY-MM-DD" }, { status: 400 });
  }

  try {
    const res = await fetch(`https://api-web.nhle.com/v1/score/${date}`, {
      next: { revalidate: 300 },
    });
    if (!res.ok) {
      console.error("[schedule] NHL API error:", res.status);
      return NextResponse.json({ games: [] }, { status: 200 });
    }

    const data = await res.json();
    const games: DayGame[] = (data.games || [])
      .filter((g: NhlGame) => g.awayTeam?.logo && g.homeTeam?.logo)
      .map((g: NhlGame) => ({
        id: g.id,
        startTimeUTC: g.startTimeUTC,
        awayAbbrev: g.awayTeam.abbrev,
        awayLogo: g.awayTeam.logo as string,
        homeAbbrev: g.homeTeam.abbrev,
        homeLogo: g.homeTeam.logo as string,
      }));

    return NextResponse.json({ games });
  } catch (error) {
    console.error("[schedule] Error fetching NHL schedule:", error);
    return NextResponse.json({ games: [] }, { status: 200 });
  }
}
