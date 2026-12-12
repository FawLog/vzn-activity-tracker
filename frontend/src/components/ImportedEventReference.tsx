import { gameEventForCalendar } from "../lib/game-event-catalog";
import { getLocale, t } from "../lib/i18n";
import { EventCatalogSummary, EventDescription } from "./GameEventCatalog";

const supplemental = new Map([
  ["winter_siege", {
    en:"Fight alongside your alliance in stronghold battles. Assign squads to defend your strongholds and attack the opposing alliance’s strongholds to earn alliance rewards.",
    ru:"Сражайтесь за укрепления вместе с альянсом. Назначайте отряды в гарнизоны и атакуйте укрепления соперника, чтобы заработать награды для альянса.",
    url:"https://www.centurygames.com/whiteout-survival-wos-update/",
  }],
  ["fortress_stronghold", {
    en:"Alliance leaders register for a fortress or stronghold and choose three preferred battle times. The game announces the final time after registration. Alliances then fight to take and hold the objective.",
    ru:"Лидер альянса выбирает крепость или укрепление и указывает три удобных времени. Игра объявляет точное время после регистрации. В бою альянсы захватывают и удерживают постройку.",
    url:"https://centurygames.helpshift.com/hc/en/64-whiteout-survival/faq/6527-fortress-battles/",
  }],
]);

export function ImportedEventReference({eventType}:{eventType:string}) {
  const event=gameEventForCalendar(eventType);
  if(event) return <>
    <EventDescription event={event}/>
    <details><summary>{t("Game reference")}</summary><EventCatalogSummary event={event} showDescription={false} showSchedule={false}/></details>
  </>;
  const fallback=supplemental.get(eventType);
  if(!fallback)return null;
  const locale=getLocale();
  return <section className="calendar-event-description" aria-label={t("Event description")}>
    <h3>{t("Event description")}</h3>
    <p>{fallback[locale]}</p>
    <a href={fallback.url} target="_blank" rel="noreferrer">{locale==="ru"?"Официальная справка Century Games":"Official Century Games guide"}</a>
  </section>;
}
