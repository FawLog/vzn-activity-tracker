# VZN Arctic Intelligence design system

## Current approved design (29 November 2026)

The charcoal redesign approved in PRs 89–96 is now the canonical visual direction. All routes, standalone login, initial session loading and player dialogs inherit one palette from `frontend/src/styles.css` at `:root`. The shared controls in `overview-theme.css` apply to every app shell, login and player dialog, not a whitelist of known routes. Dedicated page stylesheets retain their approved layout and component-specific rules. No alternate legacy blue theme is supported.

## Tokens

| Role | Value |
| --- | --- |
| App background | `#141414` |
| Deep background | `#101010` |
| Sidebar | `#1b1b1b` |
| Surface | `#1d1d1d` |
| Raised surface / controls | `#252525` |
| Hover surface | `#292929` |
| Border / soft border | `#393939` / `#303030` |
| Main text | `#f4f4f5` |
| Secondary text | `#ceced1` |
| Muted text | `#a6a6ad` |
| Primary action / hover | `#245fa8` / `#2c6bb7` |
| Link / focus | `#83bdf9` / `#a0caff` |
| Confirmed / attention / problem | `#51d68a` / `#f2bd66` / `#f48c92` |
| Card / control radius | 16px / 12px |

Use semantic colors for confirmed success or presence, draft/provisional/attention, confirmed problems, and neutral unknowns. Text always identifies the actual state. Blue remains appropriate for selection, links, charts and primary actions, not large neutral surfaces.

## Layout and typography

- Restrained operational workspace; no fake data, marketing heroes, decorative mountain backdrop or invented health indicators.
- Inter when installed, then Segoe UI Variable / Segoe UI / system sans. Monospace identifiers; readable secondary text (normally 11–13px).
- Desktop rail 224px; adaptive topbar and footer; maximum main page width 1440px, 24px desktop gutters.
- Panels 16px radius; controls 12px radius; 44px minimum interactive targets; native dropdowns and keyboard focus.
- Tables remain tables; horizontally scroll inside their own container. Preserve explicit evidence labels.
- Off-canvas navigation at 820px; mobile forms and tables at 620px; standalone centered login card.
- Shared loading, error, empty and notice styles; no route-specific palette copies.
- Restrained motion, honoring reduced-motion preferences.
- Preserve actual game artwork, avatars and alliance flags.

## Accepted references and verification

The approved code in PRs 89–96 and this document supersede the original navy concepts. The files under `docs/concepts/` are historical references only, not current visual specifications or production screenshots. `arctic-range.png` was retired in the global cleanup and removed in stage 2B after targeted runtime/deployment reference checks. Historical concept images remain in docs only.

External browser QA at 1440×900, 1280×800 and 390×844 is required for all changed surfaces, including admin/member access, loading, errors, empty states and mobile controls. CI success does not constitute a visual screenshot review. See `DESIGN_CLEANUP_PLAN.md` for the final three-stage cleanup and acceptance criteria.

## Content and security invariants

No invented metrics, automatic exclusion decisions, inferred absences or changes to event/attendance semantics. All true controls and text remain code-native. Keep authorization, CSRF, OCR review, publication, destructive-action confirmation and navigation guards intact.

## Historical implementation record

The following entries describe the incremental redesign at the time each PR was created. Their references to scoped pilots, other routes retaining the previous palette and standalone rollback boundaries are historical, not current design rules.

## Overview visual pilot (owner requested, 29 November 2026)

The Overview route and its surrounding navigation use a scoped charcoal theme in `frontend/src/overview-theme.css`. Other routes retain the previous palette until individually approved. New pilot tokens: page #141414, surface #1d1d1d, raised/control #252525, border #393939, text #f4f4f5, muted #a6a6ad, primary action #245fa8, link/focus #83bdf9/#a0caff. Cards use 16px radii, controls 12px, state labels rounded; controls have a 44px minimum height and retain native select behavior and accessible labels. Green #51d68a is confirmed/covered, amber #f2bd66 is draft/estimated/provisional, red #f48c92 is a confirmed issue or negative power change; unknown is neutral gray. No inferred attendance targets or invented KPI data. Group totals are all-time group counts, while alliance snapshot and activity filters retain their existing scopes. The desktop operations area is two columns and stacks on narrower screens. Pilot remains reversible as a standalone frontend PR, no database or API changes.


## Calendar charcoal extension

Calendar is the second approved route using the Overview charcoal palette and shell/control rules. Its dedicated `frontend/src/calendar-theme.css` covers Agenda, Week, Month, period navigation, filters, schedule and cycle editors, game catalog, forecast, and embedded evidence review. Cards use 16px radii and controls 12px radii with 44px touch targets. Confirmed schedule dates use green, estimated dates amber, and cancelled dates neutral gray; every entry includes a textual status (not a claim of actual attendance or completion). Existing event icons and record semantics remain unchanged. Week and Month keep a minimum 840px internal scrollable grid on smaller screens; Agenda remains the default mobile view for upcoming events. Preserve the native select popup and keyboard controls. Overview is visually unchanged, other routes stay on the existing theme. This extension is independently reversible by reverting its PR. No changes to APIs, database, authorization, event generation, or deployment.


## Players and player detail charcoal extension

The Players list, full player profile and Player quick view use the approved charcoal tokens. The dedicated `frontend/src/players-theme.css` styles the roster toolbar, native affiliation filter, search submit, table, pagination, profile identity and history, event evidence and native modal. Matching profile counts are scoped to the current search/filter (not an active-member count). Large tables remain internally scrollable. The dialog owns its theme so it remains consistent when opened from Overview, Activity or Rankings, without retheming the host route. Existing roster links still open the full profile; quick-view links still open the modal and retain focus restoration, Escape/backdrop close, period context and full-profile navigation. No changes to data semantics, API, auth or storage. Existing rank labels retain their factual rank, not player performance thresholds; confirmed evidence is green, provisional/unconfirmed amber, confirmed misses/no-shows red, unknown neutral. Independently reversible in a frontend-only PR.


## Activity charcoal extension

Activity uses the approved charcoal shell and control tokens with its own `frontend/src/activity-theme.css`. The report has a responsive filter panel, actual published-event/session coverage counts for the selected scope and period, explicit evidence note, and a wide internally scrollable table with a sticky player identity column. Known-outcome bars visualize only positive and negative counts in each existing metric; they exclude unknown and excused outcomes and do not assign performance bands, quotas or scores. Counts, rates, and text remain available. No bars for unknown-only or missing evidence. Mobilization points and separate attendance/reliability dimensions retain their original values, sort options and meanings. Shared CountCell gains an opt-in visual variant only on Activity; Rankings, Overview and existing profile data semantics remain unchanged. The previously converted quick-view dialog is reused, including period context and keyboard/focus behavior. Independent frontend PR, no API or database changes.


## Rankings charcoal extension

Rankings uses the approved charcoal shell and control tokens with `frontend/src/rankings-theme.css`. All four categories retain their existing filters, sorting, data scope, metric definitions and rank eligibility. The category selector and filter panel are responsive; actual coverage summaries distinguish covered, provisional, and unavailable scores without treating evidence quality as player performance. Metric summaries report eligible ranked and unranked records for the selected metric and period. Overall remains advisory screening, with its original 50/30/20 weights, missing-dimension rescaling, lowest-first default, separate dimensions and exclusions. No new rank thresholds or point targets; score numerals are neutral, only evidence status and confirmed outcomes carry semantic colors. Coverage bars depict observed/expected event cells only, never eligibility or inferred absences. Tables scroll internally with sticky player identity (and rank on metric boards), keyboard focus, and existing full-profile / quick-view navigation. No changes to scoring libraries, backend, database, authorization or infrastructure. Independently reversible frontend PR.


## Event history charcoal extension

The event history list and individual event records use the approved charcoal shell and controls via `frontend/src/events-theme.css`. The history summary counts only the records loaded for the current alliance, before local filters; these are not lifetime totals or attendance metrics. Member access shows only published records and no draft count. The list retains its filters, sort, search and existing navigation, with a sticky event column on an internally scrollable table. Event detail includes consistent panels for linked schedules, administrative actions, session management, OCR uploads/review, results tables and final attendance review. Delete actions are visibly destructive but retain existing confirmation and navigation guards. Published/draft are publication states, not measures of event success. Recorded positive outcomes are green, confirmed absence red, excused/no duty and non-registration amber, unknown gray. Read-only results preserve original labels and data. Shared editor behavior, API, authorization, OCR, validation, publication, database and infrastructure remain unchanged. Other routes retain their existing styles. Independently reversible frontend PR.


## Groups charcoal extension

Groups, new group creation and first-group onboarding share `frontend/src/groups-theme.css` and approved charcoal tokens. Group selection is explicit; active and archived are distinct from publication states, selected workspace is blue, active green, archived neutral. Linked alliances retain existing table, actions, confirmation guards, and settings. The active / loaded alliance count uses the current returned list. Sync state and last attempt are separate: disabled or unconnected amber, failed/error red, success green, not configured neutral; no invented sync results. The 12-hour schedule, WhiteoutStats lookup/confirmation, primary/alliance boundaries, legacy assignment, membership, auth and APIs are unchanged. Admin-only routes remain protected. Other routes, including Admin and Login, retain their prior design. Independent reversible frontend PR.


## Administration and Login charcoal extension

Administration and Login use the approved shared charcoal palette with `frontend/src/admin-theme.css` and `frontend/src/login-theme.css`. Admin keeps its three sections, record creation, historical imports, member access and audit data; all existing forms, server authorization, session revocation and password policy are unchanged. The three-column category selector replaces the old two-column tab layout. Member access status, password replacement warning and disable action are clearly distinguished. The audit table scrolls internally; actions are not assigned invented outcomes. Login centers a restrained card with VZN branding, existing password visibility control, accessible validation errors, blue submit button and security note. The old decorative mountain backdrop and unconditional operational status indicator are removed (no health check backed the label). Password authentication and navigation remain unchanged. No backend, storage, CI/CD, dependencies or infrastructure changes. Independently reversible frontend PR.


## Action dialogs (stage 2A)

Explicit action confirmations and event date input use a shared native dialog with root charcoal tokens, 16px panel and 12px controls, red destructive actions, initial Cancel focus, Escape/cancel and focus restoration. Only an explicit affirmative action resolves approval. One modal at a time; scope changes, component unmount, history navigation and pagehide dismiss without mutation. Date edits retain a separate explicit confirmation. Existing server confirmations and OCR checks are preserved. Synchronous navigation guards and browser beforeunload remain unchanged pending dedicated routing verification; no browser security policy changes.


## Shared editor and resource polish (stage 2B)

Calendar and historical event editors share `editor-theme.css` for native controls, OCR uploads/preview status, selected session, evidence review, expandable sections and destructive session action. The OCR status color is recognition state only, not a match or publication approval. Calendar reference catalog, tasks/rewards and preview surfaces retain existing game data and labels. Remove the unverified static health label from the shell; actual production/version status remains unchanged. The obsolete mountain asset is removed; game art and historical docs are retained. The synchronous navigation guard, beforeunload, backend, OCR processing and all mutations remain untouched. Browser verification is pending.


## Final visual QA refinements

Week and Month share a minimum 1190px grid (170px per day) with internal horizontal scrolling; the scroll hint also covers compact desktop. Agenda is unchanged. This prevents short status words from breaking into fragments while preserving complete event text. Rankings category selection changes color immediately, with one active state; hover feedback is neutral and restricted to fine-pointer devices. Rankings filters use full-width fields at mobile sizes to make long metric and scope labels more readable. These are presentation-only fixes from the historical browser screenshot review; current-build visual acceptance remains pending.

- Calendar navigation: focused event detail replaces schedule in every role, description immediately visible, large reference sections expandable. Calendar, catalog and history are explicit destinations. Agenda uses compact later days and expandable weekly groups. Mobile week is vertical, month has native date buttons and selected-day list, desktop grid retained. Independent schedule timing and confidence retain textual labels. All new controls EN/RU; no extra owner/cycle/result fields added to mobile agenda entries.

- Activity review: native compact mobile player summaries, explicit fact filters and horizontally scrollable event matrix with sticky identity column and text/symbol outcome labels. Overall separates evidence groups while preserving numeric values and detailed desktop columns. Calendar coverage is an independent diagnostic, not participation evidence. Preserve the existing charcoal palette, bilingual labels and event icons.

- Officer review follow-up: explicit evidence group headings in overall rankings; mobile individual metric rows with native sorting, rank/value, coverage and quick view. Activity matrix cells have 44px touch targets and accessible evidence details, with event/week filters. Calendar coverage counts are expandable controls leading to explicit schedule slots, and weekly chart has a text equivalent and gaps rather than invented zeros. All labels EN/RU; no new dependencies or theme changes.

- Owner correction: Overall score surfaces must not display provisional/covered classifications; a missing score remains visibly distinct from numeric zero. Default ranking order is numeric ascending, not evidence grouping. On mobile event history, the title spans the row width and metadata wraps underneath; test actual text width and line count as well as row containment in Russian and English.

- Event record lists on Overview and Event history share `EventRecordsTable` and `event-records.css`. The record panel’s actual inline width selects the table or readable stacked rows, so narrow desktop columns and phones share the same protections. Keep event title, date, publication status, participant counts and navigation intact. Browser regressions must exercise nonempty records on both surfaces, including long Russian event titles and statuses, at mobile widths 320/390/430 and the configured desktop viewports. No data or permission changes.
