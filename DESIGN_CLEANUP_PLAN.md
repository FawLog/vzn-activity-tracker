# Final design cleanup — approved 29 November 2026

Owner-approved follow-up to the completed page redesign (PRs 89–96). Audit baseline: `91486574c656829957348a2367ab713a5b4fbcb3`. The code audit found all primary routes redesigned, but old global navy tokens, unthemed boot/404, stale browser theme-color, duplicated notice styles, older focus effects, compact controls and obsolete references remained. Browser screenshot review is still outstanding. Preserve existing layout, business logic, accessibility, data semantics and authorization. Each stage is a separate reviewable squash-merge PR, six CI jobs on exact head, owner approval, normal autodeploy. No CI/CD or production host changes.

## Stage 1 — Global Design System Cleanup

Status: implementation in this PR; verification pending external CI and merge.

- [x] Make approved charcoal tokens the root defaults; share common styles across every shell rather than a route whitelist.
- [x] Theme browser chrome, initial session loading and 404; retain original routing and access behavior.
- [x] Unify notices, error/loading/empty states, focus, global table sublines, avatar radius and mobile icon/refresh controls.
- [x] Remove obsolete mountain/contour CSS and update canonical design documentation; keep historical concepts clearly labeled.
- [x] Add browser assertions for startup/404 and existing notice paths, without production calls.
- [ ] Pass all six CI jobs; review screenshots if available; merge/deploy through standard process.
- [ ] Verify and remove retired background file in the resource cleanup (stage 2); do not remove actual game artwork.

## Stage 2 — Dialogs & Components Polish

Status: planned, separate PR.

- Replace application-owned confirm/alert/prompt dialogs with accessible native-dialog based UI; preserve safe cancel defaults, focus/keyboard, busy/dirty behavior, exact destructive operations and all existing guards. Do not remove browser beforeunload protection.
- Consolidate shared manual editor, OCR, Calendar nested panels, game reference/reward tables and expandable sections; unify forms, labels, table spacing and semantic colors without changing data.
- Review remaining mobile touch sizes, nested scrolling, status/selection consistency; remove proven-unused old CSS and retired resources after reference checks. Static operational labels must not imply a verified health check.
- Extend tests for every dialog path, cancel, busy state, unsaved navigation, authorized/member permissions, date changes, import overwrite, and publication guards; no auth or backend shortcuts.

## Stage 3 — Final Visual QA

Status: planned.

- Review all 13 named route surfaces plus unknown routes, boot, login, player quick view, Calendar views/editors, event results/OCR, admin/member permissions and empty/error/loading states on external runner at 1440×900, 1280×800, 390×844.
- Compare actual screenshots/computed styles, detect unexpected blue neutral surfaces, inconsistent radii, focus indicators, clipping, horizontal page overflow, contrast, native select behavior and responsive breakpoints.
- Successful CI currently does not upload browser screenshots; use an authorized non-production browser or existing available artifacts. If unavailable, report the limitation; don't modify CI/deploy controls or use production VPS for browser work.
- Record findings, fix confirmed issues in focused follow-up PR(s), and verify production version separately from GitHub merge.

Never invent attendance, scores, sync/health success, or change authorization, CSRF, database, OCR processing, publication, CI/CD or infrastructure during visual cleanup.
