import {ChevronDown, Shield, Swords, UserRound} from "lucide-react";
import atlas from "../assets/arena-art.webp";
import artwork from "../assets/arena-art.json";
import gearAtlas from "../assets/hero-gear.webp";
import {heroEquipmentArt} from "../lib/hero-equipment";
import {formatTimestamp} from "../lib/format";
import {getLocale, t, type MessageKey} from "../lib/i18n";
import type {ArenaHero, ArenaHeroGear, PlayerGameBoard, PlayerGameDetails} from "../lib/types";

const positions: Readonly<Record<string, number[]>> = artwork.positions;
const normalize = (s?: string | null) => (s ?? "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");

function LocalArt({keys, variant = "hero"}: {keys: string[]; variant?: "hero" | "item"}) {
  const pos = keys.map(key => Object.hasOwn(positions,key) ? positions[key] : undefined).find(Boolean);
  return pos
    ? <svg className={"dossier-art dossier-art--"+variant} aria-hidden="true"
        viewBox={pos[0]+" "+pos[1]+" "+artwork.cell+" "+artwork.cell}>
        <image href={atlas} width={artwork.width} height={artwork.height} />
      </svg>
    : <span aria-hidden="true" className={"dossier-art dossier-art--"+variant+" dossier-art--fallback"}>
        {variant==="hero" ? <UserRound size={23}/> : <Shield size={16}/>}
      </span>;
}

const display = (value: string | number) => typeof value === "number" ? new Intl.NumberFormat(getLocale()).format(value) : value;
const title = (key: MessageKey, value: string | number) => t(key,{value});
const heroGearLabels = {
  common: "Common gear", uncommon: "Uncommon gear", rare: "Rare gear", epic: "Epic gear",
  mythic: "Mythic gear", legendary: "Red equipment",
} as const satisfies Record<string, MessageKey>;
const troopLabels = {infantry:"Infantry", lancer:"Lancers", marksman:"Marksmen"} as const;

function HeroGear({item}: {item: ArenaHeroGear}) {
  const {quality, troop, sprite} = heroEquipmentArt(item);
  const label = quality ? t(heroGearLabels[quality]) :
    typeof item.quality === "string" && !/^\d+$/.test(item.quality) ? item.quality : null;
  const detail = [
    troop && t(troopLabels[troop]),
    label,
    item.enhancement_level != null && title("Upgrade +{value}",item.enhancement_level),
    item.refine_level != null && title("Mastery forging: {value}",item.refine_level),
    item.gear_level != null && item.gear_level !== item.enhancement_level && title("Gear level: {value}",item.gear_level),
  ].filter(Boolean);
  return <li>
    <div className="dossier-gear-frame" data-rarity={quality} aria-hidden="true">
      {sprite === undefined ? <Shield size={20}/> :
        <svg viewBox={`${sprite % 10 * 56} ${Math.floor(sprite / 10) * 56} 56 56`} focusable="false">
          <image href={gearAtlas} width={560} height={336}/>
        </svg>}
    </div>
    <strong>{item.name}</strong>
    {!!detail.length && <small>{detail.join(" · ")}</small>}
  </li>;
}

function HeroDetail({hero}: {hero: ArenaHero}) {
  const stars = hero.stars ?? hero.star;
  const widget = hero.exclusive_gear_level ?? hero.exclusive_gear?.level;
  const exclusive = hero.exclusive_gear;
  const id = normalize(hero.id), name = normalize(hero.name);
  const metrics = [
    exclusive?.atk_ratio !== undefined && title("Attack ratio: {value}",display(exclusive.atk_ratio)),
    exclusive?.hp_ratio !== undefined && title("Health ratio: {value}",display(exclusive.hp_ratio)),
    exclusive?.def_ratio !== undefined && title("Defense ratio: {value}",display(exclusive.def_ratio)),
    exclusive?.power_ratio !== undefined && title("Power ratio: {value}",display(exclusive.power_ratio)),
  ].filter(Boolean);
  return <details className="dossier-hero">
    <summary className="dossier-hero-summary">
      <LocalArt keys={["hero:"+id,"hero:"+name]}/>
      <span className="dossier-hero-title"><strong>{hero.name}</strong>
        <span className="dossier-hero-meta">
          {hero.level !== undefined && <span>{title("Level {value}",hero.level)}</span>}
          {stars !== undefined ? <span>{title("Stars: {value}",stars)}</span> : hero.star_label && <span>{hero.star_label}</span>}
          {widget !== undefined && widget > 0 && <span>{title("Widget {value}",widget)}</span>}
        </span>
      </span>
      <ChevronDown size={16} aria-hidden="true" className="dossier-chevron"/>
    </summary>
    <div className="dossier-hero-detail">
      <div className="dossier-hero-meta">
        {hero.position !== undefined && <span>{title("Arena slot {value}",hero.position)}</span>}
        {hero.power !== undefined && <span>{title("Hero power: {value}",display(hero.power))}</span>}
        {hero.quality != null && typeof hero.quality === "string" && !/^\d+$/.test(hero.quality) && <span>{hero.quality}</span>}
      </div>
      {(exclusive || (widget !== undefined && widget > 0)) && <div className="dossier-widget">
        <div className="dossier-gear-frame" data-rarity="mythic">
          <LocalArt keys={["widget:"+id,"widget:"+name]} variant="item"/>
        </div>
        <div><strong>{exclusive?.name || t("Exclusive weapon")}</strong>
          {widget !== undefined && <span>{title("Level {value}",widget)}</span>}
          {!!metrics.length && <span>{metrics.join(" · ")}</span>}
          {!!exclusive?.attributes?.length && <span>{exclusive.attributes.map(a => a.label + ": " + display(a.value)).join(" · ")}</span>}
        </div>
      </div>}
      {!!hero.gear.length && <div>
        <h4>{t("Hero equipment")}</h4>
        <ul className="dossier-hero-gear">
          {hero.gear.map((item, index) => <HeroGear key={`${item.eid ?? item.slot ?? item.name}:${index}`} item={item}/>)}
        </ul>
      </div>}
      {!!hero.skills.length && <div>
        <h4>{t("Hero skills")}</h4>
        <ul className="dossier-skills">{hero.skills.map((skill,i) => <li key={skill.id+":"+i}>
          <span>{skill.name || title("Skill #{value}",skill.id)}</span><strong>{title("Level {value}",skill.level)}</strong>
        </li>)}</ul>
      </div>}
    </div>
  </details>;
}

export function ArenaDefense({heroes}: {heroes?: ArenaHero[]}) {
  if (!heroes) return null;
  return <section className="dossier-arena">
    <h3>{t("Arena defense heroes")}</h3>
    <p>{t("Observed arena defense, not the player's full hero roster or rally lineup.")}</p>
    {heroes.length ? <div className="dossier-heroes">
      {heroes.map((hero,i) => <HeroDetail key={(hero.id ?? hero.name)+":"+i} hero={hero}/>)}
    </div> : <p>{t("No arena defense heroes recorded.")}</p>}
  </section>;
}

const powerLabels = {
  building_power:"Building power", troop_power:"Troop power", hero_no_equip:"Hero power without equipment",
  hero_equip:"Hero equipment power", hero_total:"Total hero power", chief_gear:"Chief gear power",
  chief_charm:"Chief charm power", research_power:"Research power", pet_power:"Pet power",
  master_power:"Expert power", single_hero:"Strongest hero power",
} as const satisfies Record<string, MessageKey>;
const rankLabels = {
  rebel_conquest:"Exploration stage", island_prosperity:"Island prosperity", land_of_heroes:"Land of Heroes",
  cave_of_monsters:"Cave of Monsters", charm_mine:"Charm Mine", research_center:"Research Center",
  gear_forge:"Gear Forge", gaia_heart:"Gaia Heart",
} as const satisfies Record<string, MessageKey>;

const visibleBoardKeys = ["migrant_score","labyrinth"] as const;
const visibleLabels = {migrant_score:"Migrant score",labyrinth:"Labyrinth"} as const;
const overviewKeys = new Set(["personal_power","kills","furnace",...visibleBoardKeys]);
function isKey<T extends object>(record: T, key: PropertyKey): key is keyof T {return Object.hasOwn(record,key);}
function labelFor(row: PlayerGameBoard) {
  return isKey(powerLabels,row.key) ? t(powerLabels[row.key]) :
    isKey(rankLabels,row.key) ? t(rankLabels[row.key]) : row.label ?? row.key;
}

export function DossierRankHighlights({details}: {details: PlayerGameDetails}) {
  const rows = new Map((details.boards ?? []).map(row=>[row.key,row]));
  const core = [
    {key:"personal_power",label:t("Power"),value:details.ranks.power_rank},
    {key:"kills",label:t("Kills"),value:details.ranks.kills_rank},
    {key:"furnace",label:t("Furnace"),value:details.ranks.furnace_rank},
  ];
  return <section className="dossier-highlights">
    <h3>{t("State rankings")}</h3>
    <dl>{core.map(({key,label,value}) => {
      const row = rows.get(key), rank = value ?? row?.rank;
      return <div key={key}><dt>{label}</dt><dd>{rank == null ? "—" : "#"+rank}</dd></div>;
    })}</dl>
    {(details.boards || visibleBoardKeys.some(key=>rows.has(key))) && <dl className="dossier-progress">
      {visibleBoardKeys.map(key => {
        const row = rows.get(key);
        return <div key={key}><dt>{t(visibleLabels[key])}</dt>
          <dd><span>{row?.value == null ? "—" : display(row.value)}</span>
            {row?.rank != null && <small>{title("Rank #{value} in state",row.rank)}</small>}
          </dd></div>;
      })}
    </dl>}
  </section>;
}

function BoardTable({rows, heading}: {rows: PlayerGameBoard[]; heading: MessageKey}) {
  if (!rows.length) return null;
  return <section className="dossier-board-section">
    <h3>{t(heading)}</h3>
    <table className="dossier-board-table">
      <thead><tr><th scope="col">{t("Metric")}</th><th scope="col">{t("Board value")}</th><th scope="col">{t("State position")}</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.key}>
        <th scope="row">{labelFor(row)}</th>
        <td>{row.value == null ? "—" : display(row.value)}</td>
        <td>{row.rank == null ? "—" : "#"+row.rank}</td>
      </tr>)}</tbody>
    </table>
  </section>;
}

export function DossierBoards({details}: {details: PlayerGameDetails}) {
  const boards = (details.boards ?? []).filter(row=>!overviewKeys.has(row.key));
  if (!boards.length) return null;
  const power = boards.filter(row=>isKey(powerLabels,row.key));
  const other = boards.filter(row=>!isKey(powerLabels,row.key));
  const stateChecks = (details.boards ?? []).flatMap(row=>row.state_board_checked_at ? [row.state_board_checked_at] : []).sort();
  const checkedAt = stateChecks.at(-1);
  return <details className="dossier-boards">
    <summary>{t("Power breakdown and more rankings")}</summary>
    <BoardTable rows={power} heading="Power breakdown"/>
    <BoardTable rows={other} heading="Other state rankings"/>
    <p>{t("Totals can overlap. A dash means no recorded value, not zero.")}</p>
    {checkedAt && <p>{t("State boards checked {date}",{date:formatTimestamp(checkedAt)})}</p>}
  </details>;
}
