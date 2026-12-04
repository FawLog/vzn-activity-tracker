export type EventStatus = "draft" | "published";

export type ChiefGearSlot = "cap" | "watch" | "coat" | "pants" | "ring" | "weapon";
export type ChiefGearRarity = "common" | "rare" | "epic" | "mythic" | "legendary";

export interface ChiefGearItem {
  name: string;
  // Older cached snapshots omit these until the next successful refresh.
  slot?: ChiefGearSlot | null;
  rarity?: ChiefGearRarity | null;
  tier: number | null;
  star: number | null;
  strength_level: number | null;
  score?: number;
  combat?: number;
  gems?: {id: string; slot?: string | null}[];
}

export interface PlayerGameRefreshState {
  status: "queued" | "updated" | "unchanged" | "unavailable" | null;
  allowed_at: string | null;
}

export interface PlayerGameBoard {
  key: string;
  label?: string | null;
  value: number | string | null;
  rank: number | null;
  state_board_checked_at?: string;
}

export interface ArenaHeroGear {
  name: string;
  eid?: string | null;
  sid?: number | null;
  slot?: string | null;
  troop?: string | null;
  quality?: string | number | null;
  quality_key?: string | null;
  red?: boolean;
  enhancement_level?: number;
  refine_level?: number;
  gear_level?: number;
}

export interface ArenaHero {
  id?: string | null;
  name: string;
  level?: number;
  stars?: number;
  star?: number;
  star_label?: string | null;
  position?: number;
  power?: number;
  quality?: string | number | null;
  exclusive_gear_level?: number;
  skills: {id: string; name?: string | null; level: number}[];
  gear: ArenaHeroGear[];
  exclusive_gear?: {name?: string | null; slot?: string | null; level?: number; atk_ratio?: number;
    hp_ratio?: number; def_ratio?: number; power_ratio?: number; attributes: {label: string; value: number}[]} | null;
}

export interface PlayerGameDetails {
  source_observed_at: string;
  state_id?: string | null;
  boards?: PlayerGameBoard[];
  arena_heroes?: ArenaHero[];
  ranks: Partial<Record<"power_rank" | "kills_rank" | "furnace_rank", number>>;
  troops: Partial<Record<"infantry" | "lancer" | "marksman", {tier: number; fire_crystal_level: number | null}>>;
  troops_checked_at: string | null;
  chief_gear: {hidden: boolean; items: ChiefGearItem[]} | null;
}

export interface Player {
  fid: string;
  nickname: string | null;
  created_at: string;
  updated_at: string;
  nickname_aliases?: string[];
  nickname_history?: Array<{ nickname: string; valid_from: string; valid_to: string | null }>;
  group_status?: "unconfirmed" | "active" | "archived";
  primary_alliance_id?: string | null;
  primary_alliance_name?: string | null;
  observed_alliance_name?: string | null;
  uid?: string | null;
  power?: number | null;
  kills?: number | null;
  furnace_level?: number | null;
  alliance_rank?: string | null;
  state_id?: string | null;
  avatar_url?: string | null;
  stats_observed_at?: string | null;
  game_details?: PlayerGameDetails | null;
  game_refresh?: PlayerGameRefreshState | null;
  stat_history?: Array<{ power: number | null; kills: number | null; furnace_level: number | null; alliance_rank: string | null; state_id: string | null; source_observed_at: string; received_at: string; alliance_id: string }>;
  home_history?: Array<{id:number;alliance_id:string|null;alliance_name:string|null;effective_observed_at:string;ended_observed_at:string|null;source_type:string;confirmed_outside:number}>;
  membership_history?: Array<{ observed_at: string; confidence: string; alliance_name: string; alliance_tag: string }>;
}

export interface AllianceGroup {
  id: string;
  name: string;
  discord_server_id: string | null;
  combined_statistics: number;
  status: "active" | "archived";
  created_at: string;
  updated_at: string;
  alliance_count: number;
  primary_count: number;
  initial_sync?: InitialSyncResult;
}

export interface InitialSyncResult {
  status: string;
  found_count?: number;
  added_count?: number;
  updated_count?: number;
  message?: string | null;
}

export interface Alliance {
  id: string;
  group_id: string;
  name: string;
  tag: string;
  state_id: string;
  alliance_type: "primary" | "additional";
  status: "active" | "archived";
  created_at: string;
  updated_at: string;
  sync_enabled?: number;
  sync_interval_minutes?: number | null;
  last_sync_status?: string | null;
  last_sync_at?: string | null;
  last_attempt_at?: string | null;
  last_sync_error?: string | null;
  sync_in_progress_at?: string | null;
  last_found_count?: number;
  last_added_count?: number;
  last_updated_count?: number;
  whiteoutstats_alliance_id?: string | null;
  initial_sync?: InitialSyncResult;
}

export interface AlliancePreview {
  status: "success" | "failed" | "not_configured";
  message?: string;
  confirmation_token?: string;
  alliance?: {
    aid: string;
    name: string | null;
    tag: string | null;
    state_id: string | null;
    leader_name: string | null;
    member_count: number | null;
    power: number | null;
    power_rank: number | null;
    flag_url: string | null;
  };
}

export interface EventRecord {
  id: string;
  alliance_id: string;
  alliance_name?: string;
  event_type: string;
  occurred_on: string;
  status: EventStatus;
  correction_of?: string | null;
  participant_count?: number | null;
  participant_label?: string;
  participant_complete?: boolean;
  registered_count?: number | null;
  created_at: string;
  updated_at: string;
  participants?: Array<{
    fid: string;
    nickname: string;
    presence_status: "confirmed_present" | "confirmed_absent" | "excused" | "unknown";
    roster_role: "main" | "substitute" | "unregistered" | null;
    raw_points: number | null;
    source_complete: number;
  }>;
}

export interface OverviewData {
  players: number;
  events: number;
  published_events: number;
  recent_events: EventRecord[];
  recent_published_events?: EventRecord[];
  alliance: AllianceStatistics | null;
}

export interface AllianceStatistics {
  external_name: string | null;
  external_tag: string | null;
  state_id: string | null;
  power: number | null;
  member_count: number | null;
  power_rank: number | null;
  leader_name: string | null;
  flag_url: string | null;
  source_observed_at?: string;
  received_at?: string;
  power_change: number | null;
  previous_source_observed_at?: string | null;
}

export interface SyncStatus {
  api_configured: boolean;
  sync_enabled: number;
  sync_interval_minutes: number | null;
  state_id: string;
  tag: string;
  last_sync_at: string | null;
  last_attempt_at: string | null;
  last_sync_status: string | null;
  last_sync_error: string | null;
  sync_in_progress_at: string | null;
  next_retry_at: string | null;
  last_found_count: number;
  last_added_count: number;
  last_updated_count: number;
  whiteoutstats_alliance_id: string | null;
  runs: Array<{ requested_at: string; completed_at: string | null; trigger_type: string; status: string; found_count: number; added_count: number; updated_count: number; message: string | null }>;
}

export interface AuditRecord {
  id: number;
  action: string;
  entity_type: string;
  entity_id: string;
  actor: string;
  created_at: string;
}

export interface ManualRow {
  fid: string; nickname: string;
  eligibility: "confirmed" | "unknown" | "no_duty";
  registration: "registered" | "not_registered" | "excused" | "unknown";
  role: "main" | "substitute" | null;
  registered_by: "player" | "officer" | "unknown" | null;
  attendance: "confirmed_present" | "confirmed_absent" | "excused" | "no_duty" | "unknown";
  metrics: Record<string, number>;
}
export interface ManualSessionSave {
  revision: number;
  roster_complete: boolean;
  registration_complete: boolean;
  attendance_complete: boolean;
  results_complete: boolean;
  rows: ManualRow[];
  foundry_details?: import("./ocrParser").FoundryImportInfo;
}
export interface ManualSession extends ManualSessionSave {
  id: string; session_key: string; started_at: string; host_alliance_id?: string | null;
}
export interface BearPlan {
  slots:{id:string;key:string;host_alliance_id:string;tag:string;starts_at:string;precision:string;confidence:string;schedule_status:string;revision:number;linked:number}[];
  expected_keys:string[];missing_forecasts:string[];revisions:Record<string,number>;
}
export interface LegionPublication {
  automatic?:boolean;
  allow_downgrade?:boolean;
  mode:"partial"|"complete";revisions:Record<string,number>;roster?:string[];
  excused?:string[];no_duty?:string[];empty_rankings?:string[];
}
export interface BearPublication {
  automatic?:boolean;
  allow_downgrade?:boolean;
  mode:"partial"|"complete";revisions:Record<string,number>;plan_revisions:Record<string,number>;
  expected_keys?:string[];roster?:string[];home_alliances:Record<string,string>;excused?:string[];no_duty?:string[];
}
export interface ManualEvent {
  previous_publication?:{mode:"partial"|"complete";roster:string[];expected_registered:number|null};
  event_id: string; event_type: string; status: EventStatus; sessions: ManualSession[]; bear_cycle_complete?: boolean; completion?: {fid:string;nickname:string;outcome:string;roster_member:number;home_alliance_id?:string|null}[]; historical_homes?:Record<string,string>; historical_conflicts?:string[]; bear_plan?:BearPlan;
}
