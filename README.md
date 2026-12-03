# VZN Activity Tracker

VZN Activity Tracker is the foundation for **VZN // Arctic Intelligence**, an evidence-first activity platform for a Whiteout Survival alliance. This release provides a real React interface, a versioned FastAPI API, SQLite migrations, one-administrator authentication, manual player/event creation, and an audit trail. It does not claim to be a finished analytics tracker.

## Current scope

- Pages: Overview, Players, Player Profile, Events, Event Details, Rankings, Admin, and Login.
- Real administrator session with an opaque server-side cookie, CSRF validation, scrypt password hashing, and login throttling.
- Manual player creation using FID as the primary identity.
- Manual event creation with draft/published status.
- SQLite nickname history, membership intervals, event participant foundations, and attributed audit records.
- WhiteoutStats free-tier alliance roster sync (`info,roster`) with FID-based profiles, typed history, safe transfer observations, and a 12-hour SQLite-backed schedule.
- No OCR, screenshot import, Discord OAuth, paid Frosty endpoints, automatic scoring, or fabricated demo results.
- Roster records and event details are restricted to the administrator in this foundation release.

## Repository layout

```text
backend/             FastAPI application, migrations, backup utility, tests
frontend/            React + TypeScript + Vite application and Playwright spec
deploy/nginx/        Isolated Nginx server block for vzn.fawlog.cc
docs/concepts/       Accepted ImageGen design references
scripts/             Secret initialization and SQLite backup entrypoints
compose.yaml         Backend-only production Compose project
```

## Development environments

The production VPS is intentionally not a frontend build or browser-test host.

- **EXTERNAL BUILD RUNNER:** dependency installation, TypeScript, Vitest, Vite build, Docker image build, Playwright/Chromium, screenshots, and visual comparison. The default is a GitHub-hosted Ubuntu runner in a private repository; Windows is optional and not required.
- **REMOTE — VPS:** Nginx, one prebuilt FastAPI image, SQLite, backups, health checks, and light smoke tests only.

The VPS must not run frontend dependency installation, Vite builds, Docker builds, Chromium, or Playwright. `.github/workflows/ci.yml` runs those tasks on GitHub-hosted Ubuntu and produces checksummed frontend and backend artifacts plus real browser screenshots. Code must remain in a private repository unless the owner explicitly approves otherwise.

## External CI workflow

After the source is pushed to an approved private GitHub repository, the one-time manual bootstrap workflow creates `frontend/package-lock.json` on a GitHub-hosted runner and uploads it as an artifact. That file must be reviewed and committed before the ordinary CI workflow is enabled. The ordinary CI then performs:

- a policy check that rejects a missing lockfile, followed by `npm ci`;
- TypeScript, Vitest, and the Vite production build;
- backend dependency checks, pytest, and migration tests;
- a loadable Docker image build and restart smoke test;
- a full FastAPI plus built-frontend browser stack;
- Chromium tests and real screenshots at 1440×900, 1280×800, and 390×844.

The bootstrap workflow never commits or pushes. A maintainer must add its lockfile artifact to Git before any ordinary `npm ci` run. No GitHub repository, remote, or external upload is created automatically by this source tree.

## Documentation

- [Architecture](ARCHITECTURE.md)
- [Deployment, backup, and rollback](DEPLOYMENT.md)
- [Design system](DESIGN_SYSTEM.md)
- [Product decisions](PRODUCT_DECISIONS.md)
- [Environment audit](docs/ENVIRONMENT_AUDIT.md)
- [QA status and fidelity ledger](docs/QA_STATUS.md)
- [Agent operating rules](AGENTS.md)
- [Changelog](CHANGELOG.md)

## WhiteoutStats configuration

WhiteoutStats is optional. To enable it, add the API key only to the root-owned
production environment file (mode `0600`), never to a frontend value or Git:

```dotenv
WHITEOUTSTATS_API_KEY="wos_..."
```

The backend authenticates with `Authorization: Bearer`. The basic roster
continues to use `GET /v1/alliances/{kid}/{tag}?include=info,roster&wait=30`
on the existing fixed 720-minute schedule. Without a key, alliances can still
be created; WhiteoutStats sync is not configured.

The **Game** tab uses saved roster snapshots for its chart and an independent
SQLite cache for state ranks, Expedition Arena defense troop levels and chief
gear. Opening a profile costs no WhiteoutStats calls. The scheduler fetches
details for active players in connected, sync-enabled primary alliances,
deduplicated by FID: at most 10 per minute, once per player per 24 hours after
success. A batch counts as one unit per FID. It checks the uncounted `/usage`
endpoint and leaves at least 20 minute and 500 daily units for other callers
when starting a batch. When the provider queues a refresh, the scheduler
makes one prioritized follow-up, no sooner than its retry hint and the next
scheduler tick. If it is still pending, the normal 12-hour backoff applies.
The scheduler backs off on throttling and retains the last valid snapshot. The cache does not drive alliance
membership or activity scoring. Providers do not report the player's full
army, online status or rally lineups through these sections.

Player profiles bundle their Chief Gear, troop class, and Fire Crystal artwork
from the pinned [whiteout-survival-data](https://github.com/chiefpansancolt/whiteout-survival-data)
package. Chief Gear icons require a recognized slot and rarity; missing art
metadata uses a neutral placeholder and never produces an external image
request. The existing background API calls supply the icon metadata.

The same player batch includes arena defense (not the full roster or rally
lineup), migration score, Labyrinth, and per-player ranked facts. Additional
top-100 boards are refreshed in one shared state request per eligible state
per day after a successful refresh, with the same account quota reserves.
Profiles prefer a player-specific result and only read the cached board
row for the matching chief ID and state. A missing row is not a zero.
Hero portraits and exclusive weapons are served from a small WebP atlas derived
from the pinned game-data package; regenerate using
`python frontend/build/build-arena-atlas.py` with Pillow in a development environment.

Arena gear uses a separate local atlas of actual game sprites matching the
provider's slot, class, and base rarity, with a red frame for ascended gear.
Unknown metadata stays neutral rather than borrowing a mythic sprite. Use
`frontend/build/build-hero-gear-atlas.py` to regenerate the art; profile views
do not contact external image hosts or spend additional API quota. Chief gear
uses the provider's six slot labels, including Charm (watch), Chest (coat),
Legs (trousers), and Accessory (ring).

### Read-only alliance member access

After migration 0025, an administrator can use **Admin → Member access** to set a separate shared password of at least 14 characters for one active alliance group. Members use the same sign-in page and receive read-only access to the selected group's roster, calendar, analytics and published results. Drafts, administration and data changes are blocked on the server. Changing the password or disabling access revokes all member sessions; archiving the group or restoring a historical backup disables member access. Set a new password after a restore if access is needed. Never share the administrator password. The existing administrative credentials are unchanged.
