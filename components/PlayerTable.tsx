import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Player } from "./Types";

interface PlayerTableProps {
  players: Player[];
  title?: string;
  /** true = show every stat column, false = show a simple summary */
  advanced?: boolean;
}

// Shared classes so every header/cell stays consistent
const TH_BASE =
  "group cursor-pointer relative text-md md:text-2xl text-grey2 px-4 py-2 bg-grey3 border border-grey2 text-center";
// Tooltips work with hover (desktop) and tap-to-toggle (touch). On mobile they
// render below the header and wrap — above the header gets clipped by the
// horizontal scroll container — while desktop keeps the single-line tooltip
// above the column, unchanged.
const TH_TOOLTIP =
  "absolute z-20 bg-black text-white text-xs md:text-sm p-2 rounded-lg top-full mt-2 md:-top-12 md:mt-0 w-max max-w-[16rem] md:max-w-none whitespace-normal md:whitespace-nowrap";

// Mobile-only horizontal alignment so tooltips anchored at the table edges
// aren't clipped by the viewport; desktop tooltips stay centred on the column.
const TOOLTIP_ALIGN: Record<"left" | "center" | "right", string> = {
  left: "left-0 translate-x-0 md:left-1/2 md:-translate-x-1/2",
  center: "left-1/2 -translate-x-1/2",
  right: "right-0 translate-x-0 md:right-auto md:left-1/2 md:-translate-x-1/2",
};

type StatColumn = {
  label: string;
  /** Shown only in advanced mode when true; columns without it show in simple mode too */
  advancedOnly?: boolean;
  tooltip: string;
  /** Mobile-only tooltip alignment; use for columns at the table edges */
  tooltipAlign?: keyof typeof TOOLTIP_ALIGN;
  render: (player: Player) => ReactNode;
};

// The name column is rendered separately because it is sticky,
// so this config only covers the scrollable stat columns.
const STAT_COLUMNS: StatColumn[] = [
  {
    label: "Team",
    tooltip: "The NHL team the player is on",
    render: (player) => player.team_name,
  },
  {
    label: "GPG",
    tooltip: "Season goals per game",
    render: (player) => player.gpg.toFixed(2),
  },
  {
    label: "5GPG",
    tooltip: "Goals per game over the player's last 5 games (recent form)",
    render: (player) => player.five_gpg.toFixed(2),
  },
  {
    label: "HGPG",
    advancedOnly: true,
    tooltip: "Historic goals per game, averaged over the player's last 3 seasons",
    render: (player) => player.hgpg.toFixed(2),
  },
  {
    label: "TGPG",
    advancedOnly: true,
    tooltip: "Goals per game scored by the player's team",
    render: (player) => player.tgpg.toFixed(2),
  },
  {
    label: "OTGA",
    advancedOnly: true,
    tooltip: "Goals against average of the opposing team's defence",
    render: (player) => player.otga.toFixed(2),
  },
  {
    label: "Line",
    advancedOnly: true,
    tooltip: "Projected forward line (F1 = 1st line … F4 = 4th line); D = defence",
    render: (player) =>
      player.lineup_position_group === "D" ? "D" : player.lineup_unit || "—",
  },
  {
    label: "PP",
    advancedOnly: true,
    tooltip: "Projected power-play unit (PP1 = 1st unit, more ice time)",
    render: (player) => {
      const pp = player.pp_unit;
      if (!pp) return "—";
      return pp.includes("2") ? "PP2" : "PP1";
    },
  },
  {
    label: "Opp",
    advancedOnly: true,
    tooltip: "The opposing team (from the opposing starting goalie's team)",
    render: (player) => player.opp_goalie_team || "—",
  },
  {
    label: "Opp Goalie",
    advancedOnly: true,
    tooltip: "Opposing team's projected starting goalie, with RotoWire confirmation status",
    render: (player) => {
      const name = player.opp_goalie_name;
      if (!name) return "—";
      const status = player.opp_goalie_status;
      return status && status !== "Unknown" ? `${name} (${status})` : name;
    },
  },
  {
    label: "Opp GAA",
    advancedOnly: true,
    tooltip: "Opposing goalie's goals-against average this season",
    render: (player) =>
      player.opp_goalie_gaa != null ? player.opp_goalie_gaa.toFixed(2) : "—",
  },
  {
    label: "Opp SV%",
    advancedOnly: true,
    tooltip: "Opposing goalie's save percentage this season",
    render: (player) => {
      const sv = player.opp_goalie_save_pct;
      if (sv == null) return "—";
      // Normalise: some sources report 0.915, the NHL API reports 91.5
      return (sv <= 1.5 ? sv * 100 : sv).toFixed(1);
    },
  },
  {
    label: "Opp Rec",
    advancedOnly: true,
    tooltip: "Opposing goalie's season record (W-L-OTL)",
    render: (player) => player.opp_goalie_record || "—",
  },
  {
    label: "Opp SO",
    advancedOnly: true,
    tooltip: "Opposing goalie's shutouts this season",
    render: (player) =>
      player.opp_goalie_shutouts != null ? String(player.opp_goalie_shutouts) : "—",
  },
  {
    label: "Opp GP",
    advancedOnly: true,
    tooltip: "Games played this season by the opposing goalie",
    tooltipAlign: "right",
    render: (player) =>
      player.opp_goalie_games_played != null
        ? String(player.opp_goalie_games_played)
        : "—",
  },
];

export function PlayerTable({ players, title, advanced = false }: PlayerTableProps) {
  // Tooltip pinned open by a tap; hover-only visibility is handled by CSS.
  const [openTooltip, setOpenTooltip] = useState<string | null>(null);

  const toggleTooltip = (id: string) =>
    setOpenTooltip((current) => (current === id ? null : id));

  // Close a pinned tooltip when tapping anywhere else or pressing Escape.
  useEffect(() => {
    if (!openTooltip) return;
    const close = () => setOpenTooltip(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenTooltip(null);
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [openTooltip]);

  const tooltipVisibility = (id: string) =>
    openTooltip === id ? "visible" : "invisible group-hover:visible";

  if (!players || players.length === 0) {
    return <div>No players found</div>;
  }

  const visibleColumns = advanced ? STAT_COLUMNS : STAT_COLUMNS.filter((c) => !c.advancedOnly);
  const lastCharacterId = title ? title.slice(-1) : "default-id";

  return (
    <div className="pt-10 pb-10" id={lastCharacterId}>
      <h1 className="text-center text-3xl md:text-4xl p-3">{title}</h1>
      <div className="md:overflow-visible overflow-x-auto">
        <table className="min-w-full table-auto border-spacing-0 border-separate">
          <thead>
            <tr>
              <th
                className="cursor-pointer sticky left-0 z-10 bg-grey3 text-md md:text-2xl text-grey2 w-1/5 md:px-4 md:py-2 border border-grey2 group"
                onClick={(event) => {
                  event.stopPropagation();
                  toggleTooltip("Name");
                }}
              >
                <button type="button" aria-expanded={openTooltip === "Name"} className="cursor-pointer">
                  Name
                </button>
                <span className={`${TH_TOOLTIP} ${TOOLTIP_ALIGN.left} ${tooltipVisibility("Name")}`}>Player Name</span>
              </th>
              <th
                className="group cursor-pointer text-md md:text-2xl text-grey2 px-4 py-2 bg-grey3 border border-grey2 text-center relative"
                onClick={(event) => {
                  event.stopPropagation();
                  toggleTooltip("%");
                }}
              >
                <button type="button" aria-expanded={openTooltip === "%"} className="cursor-pointer">
                  %
                </button>
                <span className={`${TH_TOOLTIP} ${TOOLTIP_ALIGN.left} ${tooltipVisibility("%")}`}>
                  SmartScore: the player&apos;s probability of scoring a goal in today&apos;s game
                  {advanced ? ", based on all the factors to the right" : ", based on the player's underlying performance factors"}
                </span>
              </th>
              {visibleColumns.map((column) => (
                <th
                  key={column.label}
                  className={TH_BASE}
                  onClick={(event) => {
                    event.stopPropagation();
                    toggleTooltip(column.label);
                  }}
                >
                  <button type="button" aria-expanded={openTooltip === column.label} className="cursor-pointer">
                    {column.label}
                  </button>
                  <span
                    className={`${TH_TOOLTIP} ${TOOLTIP_ALIGN[column.tooltipAlign ?? "center"]} ${tooltipVisibility(column.label)}`}
                  >
                    {column.tooltip}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {players.map((player, index) => {
              const rowBg = index % 2 === 1 ? "bg-grey3" : "bg-background";
              return (
                <tr key={player.id} className={rowBg}>
                  <td
                    className={`sticky left-0 z-10 py-2 md:text-xl text-xs border border-grey2 text-center whitespace-nowrap ${rowBg}`}
                  >
                    <a href={`https://www.nhl.com/player/${player.player_id}`} target="_blank" className="text-link hover:underline">
                      <span className="hidden md:inline">{player.name}</span>
                      <span className="md:hidden">
                        {`${player.name.split(' ')[0][0]}. ${player.name.split(' ').slice(-1)}`}
                      </span>
                    </a>
                    {player.injury_status === 'INJURED' && (
                      <span className="relative inline-block ml-2 mr-1 group">
                        <button
                          type="button"
                          aria-label="Injury status"
                          aria-expanded={openTooltip === `injury-${player.id}`}
                          className={`cursor-pointer align-middle font-bold text-xl ${player.injury_desc === 'Day-To-Day' ? 'text-yellow-500' : 'text-red-500'}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleTooltip(`injury-${player.id}`);
                          }}
                        >
                          ⚠
                        </button>
                        <span className={`absolute text-white text-s py-1 px-2 rounded top-full mt-1 md:-top-8 md:mt-0 left-0 translate-x-0 md:left-1/2 md:-translate-x-1/2 whitespace-normal md:whitespace-nowrap z-50 ${player.injury_desc === 'Day-To-Day' ? 'bg-yellow-600' : 'bg-red-500'} ${tooltipVisibility(`injury-${player.id}`)}`}>
                          {player.injury_desc}
                        </span>
                      </span>
                    )}
                  </td>
                  <td
                    className={`px-2 py-2 md:text-xl text-sm border border-grey2 text-center ${rowBg}`}
                  >
                    {player.stat.toFixed(2)}
                  </td>
                  {visibleColumns.map((column) => (
                    <td
                      key={column.label}
                      className="px-2 py-2 md:text-lg text-xs border border-grey2 text-center"
                    >
                      {column.render(player)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
