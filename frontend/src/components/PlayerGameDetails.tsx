import {useState, type ReactNode} from "react";
import {Shield} from "lucide-react";
import troopPortraits from "../assets/troop-portraits.webp";
import {fireCrystalIconUrl} from "./FurnaceLevel";
import {ArenaDefense, DossierBoards, DossierRankHighlights} from "./PlayerDossier";
import {formatTimestamp} from "../lib/format";
import {getLocale, t} from "../lib/i18n";
import {dailyGameTrend, type GameMetric} from "../lib/player-profile";
import {chiefGearIcon, gearSlotOrder, troopPortraitViewBox} from "../lib/player-game-icons";
import type {ChiefGearItem, ChiefGearRarity, ChiefGearSlot, Player, PlayerGameDetails as GameDetails} from "../lib/types";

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
          <option value="7">{t("7 days")}</option><option value="30">{t("30 days")}</option>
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

const gearSlotKeys = {
  cap: "Gear headwear", coat: "Gear coat", ring: "Gear ring", watch: "Gear watch",
  pants: "Gear trousers", weapon: "Gear weapon",
} as const satisfies Record<ChiefGearSlot, Parameters<typeof t>[0]>;

const gearRarityKeys = {
  common: "Common gear", rare: "Rare gear", epic: "Epic gear",
  mythic: "Mythic gear", legendary: "Legendary gear",
} as const satisfies Record<ChiefGearRarity, Parameters<typeof t>[0]>;

function ChiefGearTile({item}: {item: ChiefGearItem}) {
  const icon = chiefGearIcon(item.slot, item.rarity);
  const slot = item.slot && gearSlotKeys[item.slot] ? t(gearSlotKeys[item.slot]) : null;
  const rarity = item.rarity && gearRarityKeys[item.rarity] ? t(gearRarityKeys[item.rarity]) : null;
  return <li className="player-gear-tile">
    {icon ? <img className="player-gear-image" src={icon} width={44} height={44}
      loading="lazy" decoding="async" alt=""/> :
      <span className="player-gear-image player-gear-placeholder" aria-hidden="true"><Shield size={23}/></span>}
    {slot && <small className="player-gear-slot">{slot}</small>}
    <strong>{item.name}</strong>
    {(rarity || item.tier !== null || item.star !== null) && <span className="player-gear-meta">
      {rarity && <span>{rarity}</span>}
      {item.tier !== null && <span aria-label={t("Tier {level}",{level:item.tier})}>T{item.tier}</span>}
      {item.star !== null && <span aria-label={t("Stars: {value}",{value:item.star})}>★{item.star}</span>}
    </span>}
    {item.strength_level !== null && <small className="player-gear-upgrade">{t("Upgrade +{value}",{value:item.strength_level})}</small>}
    {item.combat !== undefined && <small className="player-gear-upgrade">{t("Gear combat: {value}",{value:item.combat.toLocaleString(getLocale())})}</small>}
    {item.score !== undefined && <small className="player-gear-upgrade">{t("Gear score: {value}",{value:item.score.toLocaleString(getLocale())})}</small>}
    {!!item.gems?.length && <small className="player-gear-upgrade">{t("Charm IDs: {value}",{value:item.gems.map(g=>g.id).join(", ")})}</small>}
  </li>;
}

export function PlayerGameDetails({details, refresh}: {details?: GameDetails | null; refresh?: ReactNode}) {
  const troops = [
    {key:"infantry", label:t("Infantry")},
    {key:"lancer", label:t("Lancers")},
    {key:"marksman", label:t("Marksmen")},
  ] as const;
  const items = (details?.chief_gear?.items ?? []).slice().sort((a,b) => {
    const order = (item: ChiefGearItem) => item.slot ? gearSlotOrder.indexOf(item.slot) : -1;
    const ai = order(a), bi = order(b);
    return (ai < 0 ? gearSlotOrder.length : ai) - (bi < 0 ? gearSlotOrder.length : bi);
  });
  const stale = details && Date.now() - Date.parse(details.source_observed_at) > 48 * 60 * 60 * 1000;
  return <section className="data-panel player-extra-game">
    <div className="section-header player-extra-header"><div><h2>{t("Additional game data")}</h2>
      <p>Whiteout Stats{details && " · " + t("Snapshot {date}",{date:formatTimestamp(details.source_observed_at)})}</p>
    </div>{refresh}</div>
    {!details ? <p>{t("No additional game data is available yet.")}</p> : <>
      {stale && <p>{t("This snapshot is more than 48 hours old.")}</p>}
      <DossierRankHighlights details={details}/>
      <ArenaDefense heroes={details.arena_heroes}/>
      <section>
        <h3>{t("Expedition Arena defense troops")}</h3>
        <p>{t("Observed troop levels, not the player's full army.")}{details.troops_checked_at && " · " + formatTimestamp(details.troops_checked_at)}</p>
        {troops.some(({key}) => details.troops[key]) ? <>
          <dl className="player-troop-strip">{troops.flatMap(({key,label}) => {
            const troop = details.troops[key];
            if (!troop) return [];
            const fc = fireCrystalIconUrl(troop.fire_crystal_level);
            const viewBox = troopPortraitViewBox(key, troop.tier);
            return [<div key={key} className="player-troop-card">
              <dt>{label}</dt>
              <dd className="player-troop-frame">
                {viewBox && <svg className="troop-portrait" viewBox={viewBox} preserveAspectRatio="none" width={64} height={79} aria-hidden="true">
                  <image href={troopPortraits} width={768} height={237}/>
                </svg>}
                {fc && <img className="player-troop-fc" src={fc} alt={"FC" + troop.fire_crystal_level}
                  width={23} height={23} decoding="async"/>}
                <strong className="player-troop-tier">T{troop.tier}</strong>
              </dd>
            </div>];
          })}</dl>
          {troops.some(({key}) => !details.troops[key]) && <p className="player-troop-missing">
            {t("No data in this snapshot: {classes}.", {classes:troops.filter(({key}) => !details.troops[key]).map(({label}) => label).join(", ")})}
          </p>}
        </> : <p>{t("No troop levels in this snapshot.")}</p>}
      </section>
      <details>
        <summary>{t("Chief gear")}</summary>
        {details.chief_gear?.hidden ? <p>{t("Chief gear is hidden in the game.")}</p> :
          items.length ? <ul className="player-gear-items">
            {items.map((item, index) => <ChiefGearTile key={(item.slot ?? item.name) + ":" + index} item={item}/>)}
          </ul> : <p>{t("No chief gear data is available.")}</p>}
      </details>
      <DossierBoards details={details}/>
    </>}
  </section>;
}
