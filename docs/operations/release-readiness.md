# Release readiness checklist

**Status:** Draft — Founder Review. **Purpose:** each prerequisite for a public release with its state, the evidence behind it and who acts next. Checked on 3 Dec 2026 against branch `admin-experience-rebuild` on the developer's computer; the staging rows were rechecked read-only in the staging preflight the same day (project metadata and the founder's saved migration reports; nothing hosted was changed).

**States:** **Verified** (a test, drill or check in this repository shows it, on the stated data); **Blocked** (does not exist yet); **Needs founder decision**; **Not yet tested** (built, not proven where it matters). A local or fictional-data result is not evidence about staging or production.

## Data and environments

| Item | State | Evidence or reason | Next |
|---|---|---|---|
| Local, staging and production kept apart | Verified (code) | Commands refuse the wrong database: `tests/modules/hosted-target.test.ts`, `tests/db/connection-guard.test.ts`, `tests/db/migrate-dev.integration.test.ts`; tests run only on `babysunray_test` | None |
| Production database | Blocked | Does not exist ([storefront-launch-decisions.md](../product/storefront-launch-decisions.md), L5) | Founder decision L5 |
| Migration inventory | Verified (text) | 26 files; `npm run migrations:review`: one deleting statement (0010, old tracking rate-limit rows), constraint drops re-created in the same files | None |
| Staging at migration 0025 | Verified (report of 22 Nov 2026) | The founder's saved report `migrate-20261122-final.json` names project `babysunray-staging`: 26 of 26 applied, every hash and time matching. No migration file changed after that run (last change `a0cd3ea`, before it), so today's code expects exactly that schema. Not rechecked live: the project is paused | Founder: after restoring the project, `npm run test:staging` or the migration report shows 26 of 26 before deploying |
| Local development database | Not yet tested | `npm run config:check`: 19 of 26 migrations applied on `babysunray_dev` | Founder: `npm run db:migrate` (back up first if it holds anything you want) |
| Environment settings | Verified (names only) | `npm run config:check` (local); `npm run staging:preflight`: every staging setting present (3 Dec 2026). Netlify's own variables not read | None |
| Staging project running | Blocked | `babysunray-staging` and a second project, `babysunray-acceptance` (created 22 Nov 2026), are both paused (INACTIVE); the site cannot reach its database until one is restored. Which project the Netlify site uses is not recorded in the repository | Founder: say which project is staging, restore it |

## Backup and recovery

| Item | State | Evidence or reason | Next |
|---|---|---|---|
| Database backup, verify, restore | Verified (fictional) | `npm run backup:drill` passed 3 Dec 2026 at migration 0025 | None |
| Photo backup, verify, restore | Verified (fictional) | `npm run media:drill` passed 3 Dec 2026 | None |
| Restore of real or staging data | Not yet tested | No drill with real data; `recovery:check` is founder-run | Founder, after L6 |
| Backup schedule | Blocked | None exists ([runbook.md](runbook.md)) | Founder decision L6 |
| Off-device copy | Blocked | None exists | Founder decision L7 |
| Recovery objectives (RPO, RTO) | Needs founder decision | Not approved (K-9) | L6 |

## Access and security

| Item | State | Evidence or reason | Next |
|---|---|---|---|
| Page, action and API permissions for all five roles | Verified (local) | Role matrix by address (403 for every refused page), Server Action and API tests, `finance:read` Owner-only (database and browser suites) | None |
| Customer details kept out of routine pages, logs and exports | Verified (local) | Export, print and tracking tests; detailed exports Owner-only and audited | None |
| Rate limits (sign-in, API, guest checkout, staff links, tracking) | Verified (local) | Database and browser tests | Per-client limits on Netlify need `TRUSTED_PROXY`: acceptance N3 |
| Secrets | Verified (policy only) | `.env.example` holds names only; no secret scanner was run | None |
| Owner account recovery | Needs founder decision | Recovery codes built and tested; 2FA not built; OF-5 still open | L8 |
| Launch gate | Verified | The public gate always refuses (`src/modules/launch/gate.ts`, tests); opening it is a code change | L9 |
| Visitor protection on the hosted site | Not yet tested | Netlify project set to Private (founder-configured); not checked in this audit | Founder |
| Monitoring and alerting | Blocked | Only liveness and readiness probes exist; nothing watches them | Founder decision with L5 |

## Business and content

| Item | State | Evidence or reason | Next |
|---|---|---|---|
| Delivery, returns and privacy policies published | Blocked | Drafts only; the gate lists them | Founder L1 |
| Real catalogue, photos, prices, stock | Blocked | Test data only | Founder L4 |
| Email to customers (verification, password reset) | Not yet tested | Needs `RESEND_API_KEY` and `EMAIL_FROM`; not set locally | Acceptance N3 |
| Money that may never arrive, inspection by staff | Needs founder decision | [founder-decision-register.md](../product/founder-decision-register.md) | Founder |
| A scheduler for order expiry and maintenance | Blocked | None; correctness does not depend on it (runbook) | After hosting |
| Usability test with real people (G-9) | Not yet tested | Never run | Founder |
| Founder acceptance on staging | Not yet tested | [founder-acceptance-checklist.md](founder-acceptance-checklist.md), [acceptance.md](acceptance.md) | Founder, after N1 |
