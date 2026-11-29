# Final visual QA — 29 November 2026

## Evidence and scope

- Latest merged baseline: `84c5212f0a7bd68ae460fdff6962ae6708471650` (PR #99). Post-merge CI run 46251936294: all six jobs successful, including browser tests on 1440×900, 1280×800 and 390×844; this is automated verification, not visual acceptance.
- Actual screenshots available in historical run 46250510584, artifact 15305832727, main SHA 1d5b27bc7274d99a77df9ea5eead71d1c051013b (after PR #98). Inspected screenshot contact sheets at the three viewport sizes. Screenshots use test fixtures, not production data. Old health label and pre-99 editor presentation in those images are not current defects. The original mobile hover failure was fixed and verified by PR #99.
- Current production frontend artifact 15306137574 was retrieved and extracted on an isolated non-production environment. Local Chromium navigation was denied with ERR_BLOCKED_BY_ADMINISTRATOR; no bypass attempted. No current-build visual captures or production authentication were performed.
- Green CI does not upload screenshots under existing policy. Keep CI/CD and production host untouched; the latest rendered screenshot review is still required.

## Observations

| Surface | Historical screenshot findings |
|---|---|
| Overview, Players, Profile, Quick view | Charcoal surfaces, semantic colors and consistent cards visible. Quick view and profile not reworked. |
| Calendar | Week/Month cells narrow on mobile and compact desktop; status and event names split mid-word. Increase minimum day width and keep internal scrolling. Agenda preserved. |
| Activity | Consistent filters and evidence cards. No redesign needed from inspected captures. |
| Rankings | Old and new category can both look blue mid-transition, also on desktop. CSS transition and hover rules can obscure selection. Apply explicit pressed-state colors without animation, neutral hover only for fine pointers. Mobile scope/metric strings truncated; use full-width filters. |
| Event history/detail, published member results | Primary surfaces consistent. Shared OCR/editor changes in PR #99 covered by CI, latest visual review pending. |
| Groups/Create group/Onboarding, Admin | Consistent charcoal and forms in available captures. Onboarding capture only at 1440; remaining rare states not independently inspected. |
| Login, boot, 404 | Charcoal visible on all three resolutions in historical captures. |
| Action dialog | Charcoal and destructive action visible; former hover failure resolved by PR #99. Native unsaved navigation warnings intentionally unchanged. |
| Member read-only | Main member routes captured; no admin mutations shown. Existing CI verifies permission rejection. |

## Follow-up patch

- Calendar min grid width 1190px (170px/day); preserve Agenda and calendar semantics; check readable card text area and contained scrolling at compact desktop/mobile.
- Rankings selection colors respond immediately, no double-selection animation; mobile filters full-width.
- Browser assertions extend existing exact semantic checks rather than replace them.
- No dependencies, backend, OCR, data, authorization, navigation, CI or deployment changes. No production operations performed.

## Acceptance

- [x] Verify PR #99 merged main and all six post-merge jobs.
- [x] Inspect available historical screenshot evidence across three viewport projects.
- [x] Implement focused fixes for observed defects in source.
- [ ] All six checks on follow-up head and post-merge main.
- [ ] Inspect latest actual screenshots after follow-up, including rare error/loading, all Calendar nested editors, OCR/review, dialogs, mobile navigation, member flows and native dropdowns. Current-build visual sign-off remains blocked by local browser policy and absence of successful-run screenshots.
- [ ] Verify deployed SHA separately through authorized production version UI.

No screenshot artifacts or synthetic test data are committed to the repository.

## PR #100 CI follow-up

Run 46256235217 passed four non-browser jobs but failed the calendar text-width assertion in desktop-1280 and mobile-390 (87px actual vs 90px required, reproduced on retry). Deployment bundle skipped. Increased day width from 160px to 170px rather than lowering the assertion; minimum grid width now 1190px. Scroll hint breakpoint accounts for desktop sidebar and gutters. Retained the 90px text requirement and added a status overflow check. No schedule semantics, test retries, CI configuration or deployment controls changed. Corrected head requires full CI verification.

Run 46258728385: the corrected calendar geometry checks passed at all three viewport sizes. Both desktop admin flows and all member/anonymous flows passed; mobile admin reached Rankings and timed out finding the implicitly labelled Scope select by exact name. Retry hit an existing test fixture conflict (409). Give Scope an explicit accessible name linked to its visible label, assert unique role/name in every viewport, and bound the mobile width measurement to five seconds. Keep both 270px width assertions, category checks and all existing functional tests. No changes to retry configuration or production data. Full CI is required on the corrected head.
