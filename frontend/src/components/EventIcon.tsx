import { CalendarDays, Castle, Shield } from "lucide-react";
import { useState } from "react";
import { gameEventForCalendar } from "../lib/game-event-catalog";
import { eventIconUrl } from "../lib/eventIcons";

// Decorative: the adjacent event name supplies the accessible label.
export function EventIcon({ eventType }: { eventType: string }) {
  const url = eventIconUrl(eventType) ?? (eventType.startsWith("game:")?gameEventForCalendar(eventType)?.icon??undefined:undefined);
  const Fallback=eventType==="winter_siege"?Shield:eventType==="fortress_stronghold"?Castle:CalendarDays;
  const [failedUrl, setFailedUrl] = useState<string>();
  return <span className="event-icon" aria-hidden="true">
    {url && failedUrl !== url
      ? <img src={url} alt="" width={32} height={32} onError={() => setFailedUrl(url)} />
      : <Fallback size={20} />}
  </span>;
}
