# VZN Activity Tracker — product decisions

## Purpose and release boundary

VZN Activity Tracker is an independent service for alliance officers and, later, authenticated members. It has no integration with unrelated host applications. Officers must review screenshot/OCR imports before publication. Private officer notes must never be public.

Foundation v0.1 includes authentication, pages, the database, FID-based manual player creation, simple manual event creation, and audit records. It contains no OCR, screenshot import, public personal records, Discord OAuth, or real analytics. Do not describe this release as a finished tracker.

## Event treatment

- **SvS Preparation:** store raw individual points, grounded alliance/state totals, event history, and relative shares only when denominators are complete. No individual target or equalization.
- **Alliance Mobilization / Alliance Showdown:** store raw points and participation over time. No quotas or individual targets.
- **Foundry / Canyon:** keep legions, registration vs attendance, main vs substitute, and evidence completeness separate. Registered-but-absent is more serious than not registered. Registered substitutes must enter independently; confirmed absence is a no-show for both main and substitute players. Positive points prove scored activity but are not a proportional effectiveness measure. Both roles follow identical attendance rules. For Foundry, a reviewed explicit zero personal Arsenal Points is a no-show for a selected player unless excused/no-duty; a missing score remains unknown. Canyon retains its previous evidence rules until separately approved. Preserve officer-added vs player-affirmed registration when evidence supports it.
- **Bear Trap:** attendance consistency is primary. Damage is informational and cannot determine a performance score.
- **Alliance Championship:** registration only; automated battle outcome does not indicate individual commitment.
- **Winter Siege:** registration first; confirmed participation only when evidence distinguishes it from passive defensive points.
- **SvS Battle / Castle:** officer-only notes; optional top-N points are informational and cannot penalize unlisted players.
- **Fortress / Stronghold:** optional participation without extensive garrison tracking.
- **Crazy Joe / Alliance Contribution:** excluded from mandatory scoring.

## Non-negotiable data principles

- Contribution, attendance regularity, and reliability after registration remain independent. No universal usefulness score. Officer-approved Overall Activity is an advisory screening index only, never an automated kick decision.
- Confirmed presence, confirmed absence, excused/no duty, and unknown/incomplete evidence remain distinct.
- Missing from top-N does not mean zero.
- FID is the primary identity. Preserve nickname history, membership intervals, and event-date roster snapshots.
- Preserve original evidence, parsing version, OCR confidence, manual corrections, author, and timestamps when uploads are implemented.
- Never add raw points from unlike event types.
- Private officer notes are attributed and auditable.
- Never promise complete attendance analysis from partial roster/result screens.

## Delivery order

0. Foundation: domain, HTTPS, admin, pages, database, independent deployment.
1. Roster and manual entry: identity history, event editor, manual results, published reports.
2. Review-first raw-score OCR for SvS Preparation, Mobilization, and Showdown.
3. Attendance OCR for Foundry/Canyon and Bear with substitute/zero-point handling.
4. Optional events and officer notes.
5. Discord OAuth2 and role mapping before multiple officers can edit.

## Manual entry UX

Load the current alliance roster automatically as unconfirmed candidates, not historical proof. Officers can paste exact names or FIDs and tab-separated scores; ambiguous or unmatched entries require correction. Championship records registration only in the UI. Technical completeness and eligibility controls belong in a review step, not ordinary entry. Only explicit historical roster and evidence confirmation permit negative assessments. Preserve existing hidden metrics and do not infer absence from zero or missing score alone.

## OCR initial scope

Bear Hunt, Alliance Championship and Alliance Mobilization first. Foundry and Canyon automated parsing deferred until actual registration and results mail examples are available. English and Russian labels are supported on a best-effort basis; localized layouts and unrecognized labels require review. Never assume the screenshot is complete. Mobilization podium and ordinary ranking rows must be separated; preserve the mission ratio in preview, import completed missions and points only. No inferred absence from OCR.

## Analytics v1

Only published session evidence contributes. Date range is inclusive, max 366 days, alliance scoped; player history may span alliances in the same group. Current roster is display context, never a historical denominator. Registration and attendance counts distinguish positive, negative, excused, unknown; percentages are known eligible outcomes only and paired with coverage counts. Missing rows are not absences, and no-duty is excluded. Bear cycle is one event: present if either trap confirms presence, absent only when both traps explicitly confirm eligible absence, otherwise unknown (both excused/no-duty is excused). Foundry/Canyon reliability is per registered legion, independent of registration rate and raw points. Mobilization scores are observed samples, not a measure of attendance; no cross-type point sums. Legacy events without session evidence remain visible as uncovered events, not invented statistics. Raw metric totals use decimal strings to preserve integer precision. Draft/reopened/deleted events are excluded immediately. No cached materialized rankings or new migrations in this phase.

## Group Bear cycles
New Bear events are anchored to the active primary alliance, one per group/date; each trap has its own active host alliance, up to 30 traps. Existing records are not merged or deleted. Group trap numbers are independent of the local in-game trap number. Historical home alliance is derived only from observed primary-alliance intervals, never from current membership or host. Unknown historical homes were included in legacy group analytics only; see Alliance Architecture v2 for the replacement policy. Attendance is once per cycle; absence requires explicit evidence for every recorded trap (and at least the original two slots); incomplete cycles remain unknown. Additional trap planning/completeness and historical roster correction need further UI support before negative attendance can be treated as exhaustive.

Bear cycle completeness is explicitly confirmed at publication. Legacy cycles default to incomplete; positive attendance counts, negative cycle outcomes remain unknown until complete. Date-only historical attribution excludes same-day newly observed memberships rather than guessing intra-day affiliation.

## Officer-attested automatic attendance
An explicit final review snapshots the selected event-date roster and all actual session attendees. Missing eligible roster members become absent; excused/no-duty are explicit exceptions. Bear uses all expected traps across hosts, Foundry/Canyon both legions. Registered legion no-shows remain distinct from event attendance. Partial publication preserves unknown. Reopening removes the event from analytics and retains the prior review as a starting point; final publication recomputes the snapshot, partial publication clears it. Current roster is only a proposed starting point; officer verifies historical membership. Future event kinds are not enabled by this change.

## Overall Activity screening (officer-approved)
Overall is the default Rankings view for active current members in the selected scope. It is an advisory index, not a measure of worth, and never triggers sanctions. Attendance 50%, recorded contribution 30%, registered reliability 20%; renormalize over available dimensions and display effective weight and provisional coverage. Attendance combines known event attendance and Championship registration; excused/no duty and unknown are excluded. Registered no-shows also reduce reliability. Contribution uses per-event midrank percentile of recorded Mobilization points among recorded peers, averages across events, preserves explicit zero, and labels incomplete peer lists provisional. No Bear damage, Foundry/Canyon points, power or spending in the index. SvS and Showdown are not yet supported. Missing events remain unobserved, never absences, including for new joiners. Last activity includes confirmed registration, attendance or positive recorded contribution. A score with limited evidence is labeled provisional, no evidence is unscored. Current membership limits the screening list, not historical eligibility. Keep individual rankings available. No schema change.

Legacy group Bear final review (superseded by Alliance Architecture v2; retained here to document the pre-rollout behavior) proposes active members of every recorded host alliance, with historical homes preferred; officers must verify event-date eligibility. A missing historical home requires explicit officer assignment for eligible players; known historical homes cannot be overridden by the request. Non-attendees in the confirmed roster of either host are absent unless excused/no-duty. Reopen and finalize again to repair an earlier incomplete roster; prior exceptions and session evidence remain available. Legacy Overview scope permits every active alliance separately or the whole group until the v2 analytics rollout.

## Foundry Battle registration and results workflow (approved November 27, 2026)

- One event dated on the Sunday of the battle, with Legion 1 and Legion 2. Thursday selection mail and Sunday results are independent saved draft stages per legion; both may be imported on Sunday. No automatic publication. One reusable screenshot loader with explicit registration/results mode and separate parsers. Do not classify a mixed batch automatically.
- Registration mail: selected Combatants (main) and Substitutes, not all applicants. Read section counts, validate unique FIDs per role against the mail, review ambiguous sections and matches. Do not interpret matchmaking power or alliance rank as personal points. Results mail: Personal Arsenal Points including explicit zero, exclude Legion Tally/MVP; parse outcome, opponent tag/name/state, team scores independently. Overlapping pages deduplicate by FID; conflicts and changed nicknames require review, including historical aliases. Unknown or missing is never zero. No production import of historical sample mail.
- Both completed legions and an officer-attested historical alliance roster are required to finalize event-wide negative outcomes. Event registration is positive if selected for either legion, negative if confirmed eligible and selected for neither. Attendance is one outcome per event: positive if any legion has positive points, missed if neither and complete evidence. No-show is a separate per-selected-legion failure; explicit zero counts as absence even if physically present. Excused/no-duty are explicit overrides; partial evidence must not turn missing players into absences. A player attending one legion is not penalized for being unselected in the other, but any actual second commitment failure is retained. Distinguish missed without registration, missed with no-show, and unknown registration. Preserve registered author when known; do not infer self-registration from selection mail.
- Overall weights stay 50/30/20: event attendance affects attendance, registered-legion no-show affects reliability as well. Points, match outcome and win rate are informational only. Show NR/NS and per-event registration/attendance, separate reliability. Rates exclude excused/no-duty/unknown. Count victories and defeats per verified legion, not per event; unknown outcomes excluded from win-rate denominator; report by period and alliance scope. Store battle outcome/score/opponent per session in an additive migration, never change previous migrations.
- Test explicit zero vs missing, both roles, cross-legion attendance, partial reports, duplicates, conflicting OCR, renamed players, and independent results. Existing Bear/Canyon semantics and privileged deployment controls unchanged. All merges use explicit squash; all six CI jobs must succeed before merge.

- Clarification: the game permits selection into only one Foundry legion per cycle (owner-confirmed). The defensive cross-legion deduplication remains for inconsistent imported evidence; it is not an expected gameplay scenario. Once both registration lists are saved and verified, show an automatic draft registration breakdown against the proposed event-date roster: selected in either = registered, absent from both = not registered, otherwise unknown. No manual marking of ordinary unregistered members. Officer reviews only roster exceptions and completeness; draft preview does not enter published analytics. The final review persists historical event attendance after both results are complete.

- Foundry registration accepts either the selection mail or the final in-game Legion 1/2 Combatants dialog in the same registration uploader. Detect the dialog from its title; verify the legion, Join/30 and Substitute/10 counts, Troop Power and Participants only footer. Read Join as main and Substitute as substitute per player, regardless of rank grouping; Voted and troop power are not registration origin or points. Ignore clipped/unreadable rows with warnings. Deduplicate by FID and review role/count conflicts. Officers should capture the final selection after registration closes, with Participants only enabled and overlapping pages; dialog has no event date, so verify the event manually. Either format may be used for either legion. No changes to attendance, reliability, migration or deployment policy.

- Foundry in-game registration: troop power is optional, never a prerequisite for extracting an otherwise unambiguous nickname and Join/Substitute role. Preserve card boundaries and reject ambiguous/clipped nicknames; role counts and FID review remain mandatory.

- Events list displays unique positive participants, not roster coverage. Foundry/Canyon drafts and Championship show selected registrations; published Foundry/Canyon show attended / registered when registration coverage is complete; Bear shows unique attendees across all traps; Mobilization shows positive scorers. Label partial evidence and unknown counts; no changes to published records or overall scoring.

- All manual event OCR candidate loads include locally observed nickname aliases (Bear Trap, Alliance Championship, Foundry and Mobilization). Historical matches remain suggestions requiring officer confirmation; reused names across FIDs remain unresolved. No additional external API requests.


## Shared read-only member access (approved November 28, 2026)
- One optional shared member password per installation, scoped to one explicitly selected active alliance group (including its linked alliances). Admin credentials remain independent; no individual member identities or per-player revocation yet. Access is disabled until an admin enables it via Administration → Member access. Passwords are stored only as salted scrypt hashes; existing session cookie, CSRF and throttling remain in use. Member sessions never set the legacy admin flag. Rotate/disable access to revoke every member session; archiving the group also revokes access. Restoring a historical database disables member access so revoked credentials cannot be resurrected.
- Members may read group roster and profiles, calendar schedules, overview, activity/rankings, and published event results only. Drafts (including calendar-linked evidence), private officer/admin data, sync settings, editing workspaces, OCR, audit and all data mutations remain unavailable. API authorization is mandatory; the UI also hides edit controls. No attendance, scoring, membership or deployment policy changes.

## Alliance Architecture v2 (owner-approved November 29, 2026)

This section supersedes conflicting legacy product rules above. Roll out in
compatible stages; the Core Domain stage introduces shared resolution and
does not yet activate all target restrictions or change existing analytics/UI.

- One managed primary alliance per group, resolved by configured role and ID,
  never tag or display name. Existing `additional` alliances are auxiliary
  Bear hosts and membership observation sources, not independently managed
  alliances. Keep synchronization and the existing 48-hour transition policy.
- Ordinary events and Bear cycle ownership belong to the primary alliance.
  Only individual Bear sessions may select an active host from the same
  group. No standalone academy events, schedules, or analytics in the target
  architecture. State-wide calendar entries remain supported for the primary
  alliance's state.
- The event-date home alliance, not the current observed roster or trap host,
  determines eligibility. Bear final review must only assess the historical
  primary roster; known auxiliary-only players are excluded, ambiguous or
  unknown historical homes require review and cannot create inferred absences.
  Present across any host counts once; damage sums across verified sessions.
  Incomplete evidence stays unknown; preserve all existing completeness and
  explicit exception rules. Never recalculate historical home from today's
  membership or silently modify published evidence.
- Overview, Players, Activity, Rankings, Event History, search and member
  access must consistently use the managed primary scope. Current / Former /
  All tracked refer to current and former primary members only. Historical
  analytics uses event-date eligibility; Overall uses current active home
  members with the unchanged 50/30/20 formula and coverage rules.
- Calendar and Upcoming Events show primary events, primary state events and
  auxiliary Bear traps. Retain prior records and relationships; exclude
  legacy standalone auxiliary records from ordinary views and prevent their
  recurring series from generating new standalone events at the events
  rollout. Do not delete, merge or reassign records automatically.
- Remove global alliance choice and Combined / Separate UI; hide the group
  selector for a single accessible group. Host selection remains in Bear
  configuration only. Keep role authorization, CSRF, private notes and
  existing read-only Member restrictions; scope is not authorization.
- Core Domain: share active primary/host resolution; preserve compatibility
  while remaining APIs and UI still use legacy scope. Next: Players/Analytics,
  Events/Bear/Calendar, final shell/config integration. Activate dependent
  API/UI restrictions atomically. No schema change for the core resolver.
  Production legacy inventory and complete rollout verification remain open.

### v2 managed reads rollout
- Overview, normal roster/profile and all analytics HTTP routes resolve the configured primary server-side. Legacy `managed=false` cannot reactivate group analytics; foreign or auxiliary alliance arguments are rejected. Old roster `all` maps to tracked and `alliance` to current. Group-wide roster/aliases and technical profiles are available only to admins explicitly requesting `technical=true` (OCR candidate access); Member cannot use this parameter.
- The roster defaults to Current, with Former and All tracked. Global search searches tracked members. Unconfirmed manual identities stay technical until verified by the existing synchronization policy; do not turn manual creation into a membership assertion or override the 48-hour rule.
- The Overview distinguishes active home membership from the last observed alliance roster. Local analytics Scope selectors and the upcoming schedule selector are removed; upcoming schedules show primary events, primary state events and active Bear hosts. Full calendar, event editor and global context cleanup remain subsequent rollout tasks.

### v2 event ownership and Bear hosts rollout
- New actual events belong only to the configured primary alliance. Ordinary alliance schedules, templates, cycles and their renewal require that same owner; state schedules and follow rules use its state. Bear schedules and sessions may use any active linked host. No independent academy event creation, edit, publication or renewal.
- Calendar and Event History are primary-managed; ordinary legacy academy records and schedule rows are retained but not listed, and cannot be extended. Previously published auxiliary records remain accessible to administrators by direct record ID for historical inspection. Member reads of ordinary legacy auxiliary events are rejected.
- Final Bear review proposes only the event-date primary roster, checks historical affiliation and requires explicitly confirmed primary home for every eligible player. Known auxiliary homes cannot be overridden. Auxiliary attendees remain raw evidence; absent auxiliary players are not materialized in the final roster. Unresolved home evidence is not counted in managed analytics. Raw session rows remain intact, including excluded host players.
- Ordinary schedule and event editors default to the configured primary; only individual Bear trap host configuration exposes linked host selection. Calendar filters distinguish state and alliance/host events rather than selecting a different alliance. Group management and legacy context settings remain for final integration.

### v2 final workspace integration
- The workspace stores only the accessible group selection. The configured primary is derived from group alliances; legacy stored alliance choice is cleared, never used. Single-group users see the managed workspace name rather than a redundant selector. Multi-group users retain group selection.
- Groups configures the primary and Bear Trap hosts, including their separate sync connections and existing archive operations. No Combined / Separate UI exists in group settings, creation or onboarding. Legacy combined_statistics values remain stored for compatibility but cannot select the managed analytics scope; new groups default to false.
- Group changes commit the selected group and its alliance list together; stale refresh responses cannot replace a newer selection. No authorization mechanism, schema, CI workflow or membership transition rule changes.
- Member published Bear results are a primary-only projection of event-date membership and reviewed homes. The administrator retains all session evidence; the public view neither exposes host-only player rows nor treats unresolved homes as primary. Direct requests for legacy independent academy records are denied to Member.

### v2 ordinary-event historical evidence correction
- A missing event-date home interval must not discard explicitly saved registration or results for a tracked primary member in a published ordinary primary-owned event (Championship, Mobilization, Foundry, Canyon). Event rows are direct evidence of the outcome, not proof of a historical home. Preserve unknown home as unknown, exclude contradictory or known auxiliary historical homes and untracked technical-only identities, and do not infer past membership from today's roster.
- Keep unknown registrations and missing metrics unknown; do not generate rows or zeros for players without evidence. A negative still requires verified eligibility and complete applicable evidence; in a battle without a verified event-date home, partial score evidence cannot manufacture a no-show. Explicit reviewed non-registration remains valid. Bear requires strict historical/reviewed home attribution as before. No data migration or republishing is required.

## Event Editor UX v2 (owner-approved)
- See EVENT_EDITOR_UX_V2.md for the staged implementation plan. System validates deterministic constraints; officers attest only source accuracy, historical eligibility and complete evidence.
- Stage 1: Championship and Mobilization use one publication surface. Partial is the safe default; complete publication explicitly reviews the event-date roster. Championship retains an independent in-game registration count; roster count is derived. Mobilization complete requires explicit points for eligible players, never fabricated zero. Save and publish the single-session payload in one revision-checked transaction; a failed check leaves the prior draft intact. Preserve old API behavior for compatibility; no schema or scoring changes.

### Event Editor UX v2 — OCR review
- Explicit recognition, automatic review after the batch, one Review & import action for the visible suggested identities and Canyon report; no separate preview-build or bulk confirmation dialog. Exact valid matches are collapsed but editable. Unresolved identity, invalid value/role and conflicting duplicates block import; source warnings are visible and reviewed as part of import. No implicit publication or completeness flag.
- Originals remain locally available until successful import or explicit removal; pending/failed images block import until retried or removed. Adding screenshots preserves corrections until re-recognition; rebuilding a manually edited preview requires consent. The existing overwrite confirmation and server validation remain unchanged.

### Event Editor UX v2 — Bear cycle
- New Bear publication reviews exact session and calendar revisions. Explicit grouped calendar entries, cancelled slots, actual sessions and missing forecasts determine the expected set; original trap_1/trap_2 are expected unless explicitly cancelled. No hardcoded three traps. Historical unscheduled cycles can explicitly extend the expected keys but cannot remove a required original or recorded trap. Complete requires linked confirmed calendar slots, actual participant evidence for every expected trap, reviewed event-date primary roster and resolved historical homes for all participants. Conflicts cannot be overridden.
- A single partial/complete publication surface replaces per-trap attendance completeness and legacy manual cycle confirmation. Partial preserves raw data and stores a positive-only review of recorded participants (including explicitly reviewed event-date homes); bear_cycle_complete remains false, no automatic absences or full-roster claim. Known academy and unresolved players remain excluded from managed analytics. Existing completion storage and old API remain compatible; no history rewrites or schema changes.
- Group historical attribution is an explicit choice of selected players, never inferred from current membership. Current roster is only a proposal; exceptions and unknown homes are reviewed before complete publication. Existing revisions and manual draft save remain; autosave belongs to stage 5.

### Event Editor UX v2 — Foundry and Canyon
- Four directly accessible evidence blocks (Registration and Battle results for each legion), shared player data, one publication panel. Partial is the safe default; complete requires both saved legions, matching independent registration mail counts, resolved roles, coherent personal results, and reviewed event-date primary roster.
- Final review distinguishes unique registered/attending players from per-legion no-shows and unique non-registered players. Complete preview is conditional on evidence readiness; missing points are never fabricated. Explicit empty ranking attestation lives in the final review and commits with completeness flags in the existing finalization transaction.
- Revision-checked new publication endpoint preserves existing raw rows, metadata, legacy API and analytical rules. Partial does not create cycle completion or promote incomplete lists; previously verified per-legion evidence remains intact. An initialized but empty second legion does not block partial publication when actual battle evidence exists elsewhere. No schema changes.

### Event Editor UX v2 — autosave
- Debounced saves of actual edited rows, preserved existing raw rows, explicit additions; no auto-materialization of suggested roster, zero metrics or publication. Explicit Save draft remains available for intentional roster materialization. Serialize mutation requests; while saving, block switching and edits. Valid pending changes flush before switching sessions; invalid or failed saves retain current local draft. Revision conflicts stop autosave until explicit reload; network failures allow retry. Pasted input and OCR preview remain independent and are not cleared by autosave. Re-evaluate completeness on changed evidence, with existing publication validation intact.

### Foundry OCR v2 — battle report (29 November 2026)
- Shared rank-anchored Foundry/Canyon parser preserves unreadable identities, medal positions, explicit zeros and compatible overlap. Internal ranking gaps become unresolved review rows. If the footer establishes the final rank and a full Foundry banner is present, store the observed ranking size; full publication requires all those ranked scores, never fabricated zeroes.
- Separate Foundry report stores the game-displayed timestamp (timezone unspecified), own alliance/state/legion and independently reviewed tally (control duration, control/gathering/loot/KO rewards and mercenary sieges, optional MVP names/scores). KO is not team score and MVP is not player participation evidence. Validate identity, date with adjacent-day allowance for timezone rollover, contradictory tally and duplicate statistics. Raw names remain display-only until player identity is reviewed separately in the ranking.
- Merge all report fragments in a batch; require an identifiable banner to import tally; conflicting metadata blocks import. Summary-only saves do not create player records, confirm completeness or publish. New additive migration 0026 preserves old data. No analytics, scoring, sync or CI/CD changes.
- Regression fixture reconstructs bounding boxes from IMG_9453–IMG_9460: 40 distinct ranks, 31 positive results, 9 zeroes, unreadable first nickname, seven overlapping rows, 310246 vs 210652 and all six tally categories. No real Vision calls or screenshots committed.

### OCR reliability and mobile review
- Shared ranking reader calibrates the rank lane and increasing anchors, uses row boundaries and observed pitch for numeric evidence, retains compatible partial overlap without inferring missing points. Real contradictory evidence still requires officer review. Mobile review uses a responsive single set of controls, opens original sources for uncertain rows, and separates recognition details from actionable warnings. Explicit Set zero is a manual correction, never an OCR default.
- Admin may explicitly export a versioned diagnostics JSON (recognized text, coordinates, parser output, reviewed corrections and metadata, not image bytes or credentials). Treat exports as private evidence; do not commit real production diagnostics. Synthetic regressions reproduce hypothesized layout defects; real Vision coordinate evidence still needs acquisition and verification.
- Cache successful OCR token results by SHA-256 of exact prepared upload bytes and group/event/session in tab memory only, 15 minutes, 64 entries, 8 MiB estimate; clear on auth transition/401, never cache failures or empty recognition, never cache raw images or persist to disk. A cache hit still requires parsing and review.
- Optional whole-avatar image similarity is an advisory account-image hint, not biometric identification or proof of player identity. Compare the screenshot avatar crop with existing roster image assets in the browser, only on explicit request; ambiguous/low-confidence or cross-origin-unreadable images remain unresolved. Never auto-select, publish or alter attendance based on an avatar. No proxy, additional paid OCR request, new dependencies, migration, backend or CI/CD changes.

### OCR review polish — actual Vision geometry
- Native review cards use normal document flow instead of mobile table-to-grid conversion, with one column on phones and adaptive card columns on larger screens; rank/points editing is collapsed when complete. Name/FID search filters the roster without losing the current selection. Explicit unsaved battle-result preview is separate from the persisted/manual draft fields.
- Learn confirmed OCR name variants only after a successful explicit draft import. Store only normalized variant, FID, current nickname snapshot and timestamp in group-scoped browser local storage (90 days, max 300); provide a clear button. Not shared among devices or written to the server. Competing current/historical/fuzzy matches, duplicate learned mappings, expired entries, changed nicknames and absent roster players cannot create a remembered exact match. Invisible names are never learned.
- Optional score retry uses consistent neighboring rank/score geometry to crop a missing score, increases contrast and scales in the browser, then sends only that crop through the existing authenticated Google Vision endpoint. An explicit action may consume one extra OCR request; cached identical crops can be reused. Accept a single explicit nonnegative integer as a suggestion, require separate manual acceptance, never infer zero or publish. Missing/ambiguous evidence remains unresolved.
- Reconcile repeated rank warnings by source and move resolved evidence to diagnostics; retain raw warnings in page diagnostics. Replay eight pages of actual Vision token geometry with player/alliance names, state identifiers and dates replaced; no raw screenshots, production player IDs or raw diagnostic export committed. Numeric score values retained to exercise the exact regression: 40 ranks, 39 read scores, 8 explicit zeros, one missing score, six tally categories.
- Browser tests cover search, native card containment and control overlap, score retry and explicit acceptance without persisting preview data. Current CI uses Chromium, including mobile viewport; iOS Safari acceptance remains separate. No backend, schema, analytics, dependencies or CI/CD changes.

### Stability & Data Integrity — Stage 1: publication integrity
- Retire the universal legacy /publish endpoint: authenticated requests receive a conflict instructing reload; only revision-checked publish-single, publish-legions and publish-bear may mutate publication state. Remove the internal bare Bear-complete shortcut. Existing historical events remain readable. Preserve specialized review, calendar and permission checks, no new publish shortcut.
- Store the previous complete/partial mode, historical roster and single Championship registration count across reopening and subsequent draft saves (additive migration 0027). Preserve the exact roster for new single publications; reconstruct historical baselines only from available saved evidence. Existing draft corrections with a surviving completion snapshot can recover that baseline; already lost historic attestations cannot be reconstructed. Complete is the default when correcting a previously complete event. Partial replacement requires explicit mode selection and allow_downgrade; audit the successful downgrade. Current roster suggestions never silently join a previously reviewed roster. Conflicting historical membership or exceptions require review. Session and calendar revisions remain authoritative; published events remain immutable until explicitly reopened.
- Publication is blocked while any selected-session OCR block has pending screenshots (including hidden registration/results blocks), until explicit import or clearing. OCR previews are browser-local, so the server validates persisted evidence and revision state, not another browser's unsaved previews. Single-session publication can atomically save valid edited rows as before. No new confirmation checkboxes.
- Reopened events still become drafts, temporarily excluded from published analytics until republished. This stage preserves the last published review, not all unsaved review overrides across session revisions; that belongs to Editor Reliability. No analytics formula, scoring, external sync or CI/CD changes.

### Stability & Data Integrity — Stage 2: editor reliability
- Publication review state remains mounted across session revisions, normal autosave, OCR import, adding sessions and calendar-linked session refreshes. Internal session changes preserve roster overrides, home decisions, exceptions and mode; global navigation still warns. Empty-ranking attestations are revision-bound and must be reconfirmed after the associated session changes. Current historical conflicts, missing roster members and calendar revisions are still validated.
- Unimported OCR evidence blocks switching to a different session until it is imported or cleared; registration/results blocks of the same session remain available. Screenshot images and OCR review corrections are intentionally not checkpointed.
- Session-scoped data checkpoint (one active draft per group/event) uses sessionStorage, up to 512 Ki characters, 24-hour validity, contains draft rows, explicit FIDs, pending paste text and selected input stage. Restore is explicit and permitted only for an active draft with matching event identity/date/alliance and exact session ID/revision/key/start/host. Stale copies can be exported as JSON or discarded, never automatically merged. Normal validation and autosave continue after restoration. Successful saves clear recovery when no pending paste remains; failed saves retain it. Clear on explicit logout or member login. Browser storage is not a server backup or cross-device sync; quota failures warn rather than claiming recovery.
- Independent publication-review checkpoint in sessionStorage (256 Ki characters, 24 hours, group/event/date/alliance/kind scope) preserves manual roster and exceptions, mode, verified home choices, expected traps or registration count. Reload requires explicit restore or discard. Changed evidence allows restoring choices for review, not stale empty-ranking attestations. No automatic publication. Reset local review restores current defaults. Successful publication clears local checkpoints.
- Calendar session additions refresh the existing editor, without a revision-key remount. Network failure leaves old data blocked until explicit retry. Existing backend revision and evidence contracts remain authoritative. No DB migration, analytics, dependencies, backend or CI/CD changes.

### Stability & Data Integrity — Stage 3: unified analytics
- Share the event-date primary membership projection between analytics, published event summaries and member-visible session/legacy participant rows. Preserve the ordinary-event fallback for tracked players with saved session rows but no historical home; never use today's home as historical evidence, admit conflicting intervals or apply that fallback to Bear. Raw evidence stays visible to administrators and is never rewritten.
- Derive published Event History and Overview participant counts from the same projected outcomes as Activity: unique positive registration for Championship, positive attendance per Bear/legion cycle, and players with positive recorded Mobilization points. Keep explicit zero samples, unknowns, excused/no-duty and completeness distinct; draft counts remain previews, not published statistics. Overview labels counts the same way as Event History.
- Foundry and Canyon always use the same per-cycle registration and attendance projection, including partial/legacy mixtures. Count reliability per selected legion, not per cycle. Missing points do not become zero; retain the existing explicit zero and verified complete ranking rules and the conservative negative rule for missing historical home. Do not change Overall weights or membership synchronization. No migration, dependency or CI/CD changes.

### Stability & Data Integrity — Stage 4: membership management
- Admin-only Membership Review lists unresolved evidence of missing primary roster members, observed visits and possible returns. Only a complete roster with recorded absence evidence can flag missing; no automatic departure. Temporary acknowledgment retains home and does not reset the automatic >48-hour rule; new independent evidence can reopen the review.
- Confirm a departure (outside tracked alliances), permanent transfer or return with a reason, explicit confirmation and first full UTC date. Close the current interval, append a manual home interval, retain FID and raw observations; do not infer a missing earlier interval. Reject overlapping current/closed history and stale revisions. Manual confirmed home remains authoritative until another officer decision or explicit resume of automatic transitions for an active home; confirmed outside requires reviewed return. Fresh observations remain recorded. Resume resets tentative transitions and cannot use stale cached observations to establish a transfer.
- Correct the home of a selected closed historical interval without changing boundaries; preserve its original row in the audited manual decision. Conflicting/overlapping legacy intervals and arbitrary date-boundary edits are not silently repaired. The confirmed outside state is distinct from unknown history, cannot be overridden by publication review and excludes the player from all managed analytics on covered days, including ordinary-event saved-evidence fallback. Manual effective dates are inclusive first full UTC days; observed intervals retain conservative date-only boundaries. Bear raw evidence of known outside players remains available to admins and is excluded from evaluated attendance. No event records, OCR data or raw provider observations are rewritten.
- Expose home membership history separately from observed alliance in the profile; private reasons and decisions are admin-only. Existing schema already supports transitions, notes, intervals and audit records; no migration or CI/CD change. Overall weights remain unchanged.
