# VZN Arctic Intelligence design system

## Accepted references

- `docs/concepts/overview-desktop.png` — primary 1440×900 operational workspace.
- `docs/concepts/admin-desktop.png` — form, table, and audit anatomy.
- `docs/concepts/login-mobile.png` — 390×844 authentication composition.
- `frontend/public/assets/arctic-range.png` — standalone production background asset.

These images are visual specifications, not shipped UI screenshots. Navigation, tables, forms, labels, and data remain code-native.

## Visual direction

The product is a restrained arctic intelligence workspace: tactical precision without cyberpunk spectacle. The defining motifs are a narrow operations rail, open data surfaces with precise dividers, a quiet mountain horizon, small factual status signals, and disciplined compact typography.

## Tokens

| Role | Value |
| --- | --- |
| App background | `#07111c` |
| Deep background | `#040c15` |
| Sidebar | `#081522` |
| Surface | `#0c1a29` |
| Raised surface | `#102235` |
| Border | `#29445b` |
| Main text | `#f1f0eb` |
| Secondary text | `#b7c8d8` |
| Muted text | `#7f97ab` |
| Action cyan | `#72d9f1` |
| Focus cyan | `#35dcf3` |
| Confirmed | `#59dda8` |
| Attention | `#f0b96a` |
| Confirmed problem | `#ef7f87` |

Green is only for confirmed success/presence, amber for attention/draft, red for confirmed errors/problems, and gray for unknown/unavailable. Color cannot substitute for text.

## Typography

Use Inter when installed, then Segoe UI Variable/Segoe UI/system sans. Headings are compact, 700–780 weight, with slightly negative tracking. Body copy is 11–15 px depending on context. Controls define their own type size and weight; browser defaults are never relied upon. Identifiers use a monospace stack.

## Layout and components

- Desktop app rail: 224 px.
- Utility topbar: 58 px; status bar: 36 px.
- Main content max width: 1280 px with 28 px desktop gutters.
- Surfaces use 1 px steel-blue dividers and 6–13 px radii. Avoid nested cards.
- Tables are the primary representation for records; do not transform record sets into card grids.
- Buttons: cyan filled primary, steel outlined secondary, compact quiet variant.
- Status labels: compact rectangular labels, not decorative pill collections.
- Empty states state what is missing and what action is valid; they never seed fake metrics.
- Icons use the Lucide family at 1.5–1.8 stroke weight and 16–22 px optical sizes.

## Responsive rules

At 820 px, the sidebar becomes an off-canvas navigation drawer. At 620 px, page actions become full-width, tables remain horizontally scrollable, and the overview banner stacks its image below its copy. Login removes the application rail and follows the accepted 390×844 composition with touch targets at least 44 px high.

## Motion

Motion is limited to navigation drawer transitions, hover/focus feedback, and a loading rail. `prefers-reduced-motion` reduces all non-essential motion.

## Content rules

No marketing hero, fake player, fake score, decorative metric, universal rating, or inferred absence. Above the fold, only the brand, operational page title, evidence status, verified-record foundation message, and available actions may appear.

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
