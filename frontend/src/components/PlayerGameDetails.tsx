import {useState} from "react";
import {formatTimestamp} from "../lib/format";
import {getLocale, t} from "../lib/i18n";
import {dailyGameTrend, type GameMetric} from "../lib/player-profile";
import type {Player, PlayerGameDetails as GameDetails} from "../lib/types";

export function PlayerGameTrend({history}: {history: Player["stat_history"]}) {
  const [metric, setMetric] = useState<GameMetric>("power");
  const [days, setDays] = useState<7 | 30>(30);
  const series = dailyGameTrend(history, metric, days);
  const observations = series.flatMap(({value}, i) => value === null ? [] : [{value, i}]);
  const values = observations.map(point => point.value);
  const low = values.length ? Math.min(...values) : 0;
  const high = values.length ? Math.max(...values) : 0;
  const padding = Math.max(1, Math.ceil(high / 100));
  const min = Math.max(0, low - padding), max = high + padding;
  const x = (i: number) => 12 + i * 616 / (days - 1);
  const y = (value: number) => 130 - 116 * ((value - min) / (max - min));
  const path = observations.map(({value, i}) =>
    (i > 0 && series[i - 1].value !== null ? "L" : "M") + x(i) + " " + y(value),
  ).join(" ");
  const format = new Intl.NumberFormat(getLocale());
  const label = metric === "power" ? t("Power") : t("Kills");
  return <section className="data-panel">
    <div className="section-header"><div><h2>{t("Power and kills over time")}</h2><p>{t("Last observation for each UTC day. Gaps mean no recorded value.")}</p></div></div>
    <div className="player-game-chart">
      <div className="player-game-chart-controls">
        <label>{t("Metric")}<select value={metric} onChange={event => setMetric(event.target.value === "kills" ? "kills" : "power")}>
          <option value="power">{t("Power")}</option><option value="kills">{t("Kills")}</option>
        </select></label>
        <label>{t("Trend period")}<select value={days} onChange={event => setDays(event.target.value === "7" ? 7 : 30)}>
          <option value="7">{t("Last 7 days")}</option><option value="30">{t("Last 30 days")}</option>
        </select></label>
      </div>
      {observations.length === 0 ? <p>{t("No game observations in this period.")}</p> : <>
        <div className="player-game-chart-axis player-game-chart-value mono"><span>{format.format(max)}</span></div>
        <svg viewBox="0 0 640 144" role="img" aria-label={t("{metric} trend",{metric:label})}>
          <path d="M12 14H628 M12 72H628 M12 130H628" className="player-game-chart-grid"/>
          <path d={path} className="player-game-chart-line"/>
          {observations.map(({value, i}) => <circle key={i} cx={x(i)} cy={y(value)} r="4"><title>{series[i].date}: {format.format(value)}</title></circle>)}
        </svg>
        <div className="player-game-chart-axis player-game-chart-value mono"><span>{format.format(min)}</span></div>
        <div className="player-game-chart-axis mono"><span>{series[0].date}</span><span>{series[days - 1].date}</span></div>
        <p><strong>{format.format(observations[observations.length - 1].value)}</strong> · {t("Latest recorded value")} ({series[observations[observations.length - 1].i].date})</p>
      </>}
    </div>
  </section>;
}

export function PlayerGameDetails({details}: {details?: GameDetails | null}) {
  const troops = [
    {key:"infantry", label:t("Infantry")},
    {key:"lancer", label:t("Lancers")},
    {key:"marksman", label:t("Marksmen")},
  ] as const;
  const ranks = [
    {value:details?.ranks.power_rank, label:t("Power")},
    {value:details?.ranks.kills_rank, label:t("Kills")},
    {value:details?.ranks.furnace_rank, label:t("Furnace")},
  ];
  const stale = details && Date.now() - Date.parse(details.source_observed_at) > 48 * 60 * 60 * 1000;
  return <section className="data-panel player-extra-game">
    <div className="section-header"><div><h2>{t("Additional game data")}</h2>
      <p>Whiteout Stats{details && " · " + t("Snapshot {date}",{date:formatTimestamp(details.source_observed_at)})}</p>
    </div></div>
    {!details ? <p>{t("No additional game data is available yet.")}</p> : <>
      {stale && <p>{t("This snapshot is more than 48 hours old.")}</p>}
      <section>
        <h3>{t("State rankings")}</h3>
        <dl>{ranks.map(({value,label}) => <div key={label}><dt>{label}</dt><dd>{value ? "#" + value : "—"}</dd></div>)}</dl>
      </section>
      <section>
        <h3>{t("Expedition Arena defense troops")}</h3>
        <p>{t("Observed troop levels, not the player's full army.")}{details.troops_checked_at && " · " + formatTimestamp(details.troops_checked_at)}</p>
        <dl>{troops.map(({key,label}) => {
          const troop = details.troops[key];
          return <div key={key}><dt>{label}</dt><dd>{troop ? "T" + troop.tier + (troop.fire_crystal_level ? " · FC" + troop.fire_crystal_level : "") : "—"}</dd></div>;
        })}</dl>
      </section>
      <details>
        <summary>{t("Chief gear")}</summary>
        {details.chief_gear?.hidden ? <p>{t("Chief gear is hidden in the game.")}</p> :
          details.chief_gear?.items.length ? <ul className="player-gear-items">
            {details.chief_gear.items.map((item, index) => <li key={index}><strong>{item.name}</strong><span>
              {[item.tier !== null && t("Tier {level}",{level:item.tier}), item.star !== null && t("Stars: {value}",{value:item.star}),
                item.strength_level !== null && t("Upgrade +{value}",{value:item.strength_level})].filter(Boolean).join(" · ") || "—"}
            </span></li>)}
          </ul> : <p>{t("No chief gear data is available.")}</p>}
      </details>
    </>}
  </section>;
}
