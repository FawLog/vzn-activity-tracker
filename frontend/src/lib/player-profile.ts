import {period} from "./analytics";
import {timestampMillis} from "./format";
import type {Player} from "./types";

export const profileSections = ["game", "participation", "history"] as const;
export type ProfileSection = typeof profileSections[number];
export type GameMetric = "power" | "kills";
export type ActivityRange = {start: string; end: string};

function isDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function readProfileLocation(search: string): {section: ProfileSection; range?: ActivityRange} {
  const params = new URLSearchParams(search);
  const tab = params.get("tab");
  const section = tab === "participation" || tab === "history" ? tab : "game";
  const start = params.get("start"), end = params.get("end");
  const range = isDate(start) && isDate(end) && start <= end &&
    Date.parse(end) - Date.parse(start) <= 365 * 86_400_000 ? {start, end} : undefined;
  return {section, range};
}

export function profileHref(fid: string, section: ProfileSection = "game", range?: ActivityRange) {
  const params = new URLSearchParams();
  if (section !== "game") params.set("tab", section);
  if (range) { params.set("start", range.start); params.set("end", range.end); }
  return "/players/" + encodeURIComponent(fid) + (params.size ? "?" + params : "");
}

export function dailyGameTrend(history: Player["stat_history"], metric: GameMetric, days: 7 | 30, now = new Date()) {
  const {start} = period(days, now);
  const firstDay = Date.parse(start + "T00:00:00Z");
  const dayMs = 86_400_000;
  const daily: Array<{date: string; timestamp: number; value: number | null}> = Array.from({length: days}, (_, i) => ({
    date: new Date(firstDay + i * dayMs).toISOString().slice(0, 10), timestamp: -Infinity, value: null,
  }));
  for (const snapshot of history ?? []) {
    const timestamp = timestampMillis(snapshot.source_observed_at);
    if (!Number.isFinite(timestamp) || timestamp > now.getTime()) continue;
    const day = daily[Math.floor((timestamp - firstDay) / dayMs)];
    if (!day || timestamp <= day.timestamp) continue;
    const value = snapshot[metric];
    day.timestamp = timestamp;
    day.value = value !== null && Number.isFinite(value) && value >= 0 ? value : null;
  }
  return daily;
}
