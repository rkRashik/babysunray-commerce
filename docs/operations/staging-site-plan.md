# Isolated staging site plan

**Status:** Draft — Founder Review (approach approved in principle on 4 Dec 2026; no hosted action authorised). **Purpose:** how to run the `admin-experience-rebuild` code on a second, private Netlify site with its own database, photos and sign-in, without any effect on `babysunray.com`.

Nothing in this plan has been done. Every hosted step needs the founder's explicit approval, given step by step (section 9).

## 1. Rules

- `babysunray.com` (Netlify project `deft-muffin-b7f7a3`, ID `3437787d-29a2-47fd-ad8b-b6bd3a604579`, `main` at `6f08d39`) is never changed: not its settings, variables, domain, deploys or database.
- The staging site never shares a database, a photo bucket, an auth secret or a domain with the primary site.
- No sharing, disconnecting or credential change is used to separate them (founder decision, 4 Dec 2026).
- `main` is not merged or pushed; the staging site is not connected to Git; every deploy is a manual, approved command naming the staging site's ID.

## 2. Facts and their sources

| Fact | Source | State |
|---|---|---|
| Primary project, ID, domain, `main` at `6f08d39`; Netlify team on the Free plan; no team-wide shared variables | Founder's read-only check, 4 Dec 2026 | Reported by the founder |
| `babysunray-staging` and `babysunray-acceptance` are both paused; same region (ap-northeast-1) and PostgreSQL 17; `babysunray-acceptance` created 22 Nov 2026, 15:17 UTC | Supabase project metadata (read-only) | Verified |
| `babysunray-staging` had all 26 migrations, matching, on 22 Nov 2026, 15:08 UTC | Founder's migration reports in the staging folder | Verified (as of that date) |
| No local report, backup or document refers to `babysunray-acceptance`; its migrations, staging marker, contents and purpose are unknown | This computer, repository | Unknown |
| Which database and photo bucket the primary site uses | Only in the primary site's variables | **Unknown: database isolation is BLOCKED until section 3 is done** |
| `6f08d39` and this branch hold the same 26 migrations | Git | Verified |
| Newest staging backups: database and photos of 22 Nov 2026 (over 11 days old; the photo backup holds 0 photos) | `npm run backup:status` (headers only) | Verified; never verified by `backup:verify` here |
| Sign-in cookies are host-only (no shared cookie domain) | Code | Verified |
| No payment gateway exists; manual methods are off until the Owner enables them | Code | Verified |
| Free plan visibility: **Private** (only the Team Owner can view; production and previews have separate settings; logged-out visitors see a Netlify "no access" page); password protection needs Pro; team login needs Enterprise | [Netlify: Project visibility](https://docs.netlify.com/manage/security/secure-access-to-sites/project-visibility/) | Verified in the documentation, not on the account |
| Next.js on Netlify: the OpenNext adapter is applied automatically and fully supports server rendering, Server Actions and route handlers; middleware runs as an edge function | [Netlify: Next.js](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/) | Verified in the documentation |
| `netlify deploy` builds locally by default, takes `--site <ID>`, makes a draft unless `--prod`, and reads build variables of the `dev` context unless `--context` says otherwise | [Netlify CLI: deploy](https://cli.netlify.com/commands/deploy/) | Verified in the documentation; not run |
| Netlify CLI | Not installed here; `.netlify/` is now in `.gitignore` | Verified |

## 3. Choosing the staging database (decision tree)

**Step 3.1, founder only, read-only: which project does the primary site use?** In the Netlify dashboard, open project `deft-muffin-b7f7a3` → **Project configuration** → **Environment variables**. Do not copy or paste any value anywhere. For each variable below, look only at the part named, and write down only the project ID it shows (20 lower-case letters) and the variable's *last updated* date:

| Variable | Look only at | Never look at or copy |
|---|---|---|
| `DATABASE_URL` | the user name between `//` and `:` (it reads `babysunray_app.` followed by the project ID) | the password after the `:`, the rest |
| `SUPABASE_URL` | the first part of the address (`https://<project ID>.supabase.co`) | nothing else |
| `SUPABASE_STORAGE_BUCKET` | the bucket name | — |
| `SUPABASE_SERVICE_ROLE_KEY`, `BETTER_AUTH_SECRET` | that they exist only | the values |

Then in Supabase, each project's **Project Settings → General → Project ID** gives the two IDs to compare with (the dashboard shows them for paused projects too). Record only: "primary database = project X; primary storage = project Y; they agree / disagree". If Netlify hides `DATABASE_URL` as a secret value, note that; `SUPABASE_URL` and the dates may still settle it, and if they do not, the answer stays unknown.

**Step 3.2, the choice:**

| What 3.1 shows | Staging database |
|---|---|
| The primary site uses `babysunray-acceptance` (database and storage) | `babysunray-staging`, exclusively. Continue with section 4. |
| The primary site uses `babysunray-staging` | Not `babysunray-staging`. `babysunray-acceptance` can only be judged after it is resumed (its migrations, marker and contents cannot be read while paused), and resuming it is a separate approval; if it turns out unsuitable, or you prefer not to resume it, a **new Supabase project** is needed (step 3.3). |
| The two variables disagree, or 3.1 cannot be completed | **BLOCKED.** Do not resume or deploy. Decide between finding the answer another way and a new project (3.3). |

**Step 3.3, a new Supabase project (only if 3.2 says so):** it needs your approval for: creating it; any cost (on the Free plan, Supabase limits how many projects can be active at once and pauses idle ones; check the current terms before creating it); and the first-time setup in [staging-setup.md](staging-setup.md) (privilege script, all migrations, the staging marker `babysunray:staging`, a private photo bucket, the first Owner).

**Free-plan pausing:** a Free Supabase project pauses after a period without use. A paused staging database makes the staging site fail; resuming is your action each time.

## 4. Staging site configuration

One new Netlify project on the same team, **not connected to Git**, with a `*.netlify.app` address only (no custom domain, no DNS change). Visibility **Private** for production and for previews, set before any application deploy (section 6).

Variables, set on the **staging project only**, scope "All scopes", for **all deploy contexts** (the project serves nothing else, and a deploy must never fall back to missing values). Values come from `npm run netlify:env -- --url <staging https address> --out <file outside the project>`, which reads the local staging settings file, refuses anything but the limited `babysunray_app` role on the transaction pooler and generates a **new** auth secret; it prints names only.

| Variable | Value comes from | Purpose and isolation check |
|---|---|---|
| `DATABASE_URL` | the chosen staging project's `babysunray_app` pooled connection | Exclusive staging database; the user name's project ID must be the chosen one and differ from the primary's |
| `DATABASE_RUNTIME` = `serverless`, `DATABASE_POOLER` = `transaction`, `DATABASE_SSL` = `require` | fixed | Serverless connections through the pooler, TLS |
| `BETTER_AUTH_SECRET` | newly generated | Independent sessions; never the primary's |
| `BETTER_AUTH_URL` | the staging address | Independent origin; sign-in refuses other origins |
| `MEDIA_STORAGE_PROVIDER` = `supabase`, `SUPABASE_URL`, `SUPABASE_STORAGE_BUCKET`, `SUPABASE_SERVICE_ROLE_KEY` | the chosen staging project | Private photo bucket in the staging project only; `SUPABASE_URL` must name the same project as `DATABASE_URL` |
| `TRUSTED_PROXY` = `netlify` | fixed (add by hand) | Per-client limits behind Netlify's edge |

**Left unset on purpose** (and checked to be absent): `CLOUDINARY_*` (no writes to the shared Cloudinary account), `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (no Google button; adding it later means a staging redirect address in Google, a separate approval), `RESEND_API_KEY` and `EMAIL_FROM` (no email is sent), `MAINTENANCE_SECRET` (maintenance endpoint off), `ADMIN_SETUP_TOKEN` (setup closed: the database already has an Owner; only for a new project, 3.3), `DIRECT_DATABASE_URL` and any administrator or migration connection (those stay on your computer), `STORE_*` (optional; the store's own settings live in the database).

Staging markers: the database carries the `babysunray:staging` marker (checked by every staging command; Admin then shows "Test database (staging)" on every page); pages send `noindex`; the public shop answers 404 unless an acceptance pass is active; the launch gate always refuses. Payments: no gateway exists.

## 5. Build and manual deployment

Requirements: Node.js 20.9 or later for Next.js 16 (this computer: 24.19); Netlify CLI (needs Node 18.14 or later; installing it and signing in to Netlify are separate approvals); network access during the build (the adapter is fetched automatically). Do not pin the adapter (Netlify's advice); Next.js 16.4.6 needs the adapter's November 2026 update, which an unpinned adapter receives.

Procedure, run by the founder or with the founder's approval for each deploy:

1. **Exact code.** A clean copy of the approved commit in a folder outside the project (`git clone` of this repository at that commit; never the working folder, which holds unrelated uncommitted files). Record the commit SHA.
2. **Regression on that commit** (local test database only): `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm test`, `npm run test:contract`, `npm run test:db`, `npm run test:e2e:prod`. Any failure stops the deploy.
3. **Target check, immediately before the deploy.** Set `STAGING_SITE_ID` to the staging project's ID (Project configuration → General → Project ID). Stop if it is empty or equals `3437787d-29a2-47fd-ad8b-b6bd3a604579`. Run `netlify api getSite --data '{"site_id":"<STAGING_SITE_ID>"}'` (first confirm the method name with `netlify api --list`; not run yet) and stop unless the name and address shown are the staging project's. Never run `netlify link` (it writes a project ID into `.netlify/state.json`, where a later command could pick it up).
4. **Build and deploy** from the clean copy, naming the project and the context explicitly: `netlify deploy --site <STAGING_SITE_ID> --context production --prod --json`. Without `--prod` it is a draft; without `--context` the local build reads the `dev` context.
5. **Check the build output** before trusting the deploy: the command's output names the staging project and its address (the exact field names were not confirmed in the documentation); the deploy summary in the Netlify dashboard lists server functions (the Next.js server handler) and an edge function (middleware); a static-only deploy (no functions) is a failed deploy, even if pages load.
6. **Check the running site** (signed in to Netlify as the Team Owner): `/api/health/live` and `/api/health/ready` answer; Admin sign-in works; every Admin page shows "Test database (staging)"; an Orders Staff address of an Owner page answers "This page is not part of your role"; `/en` answers 404 without an acceptance pass; a test photo upload appears in the staging bucket and not elsewhere.

## 6. Visitor protection test (before any application use)

1. Create the staging project and set **Private** for production and for previews **before the first deploy**.
2. First deploy a one-page placeholder (`--prod`), not the application.
3. In a browser **not** signed in to Netlify (a private window) and with a plain request from the command line, open the staging address, a deep path and `/api/health/live`: each must show Netlify's "no access" page (never the placeholder). Repeat for a draft deploy's address.
4. Only then deploy the application (section 5), and repeat step 3 against `/admin/login`, `/en` and `/api/health/live`.

Consequence of the Free plan: only the Team Owner can open the staging site. Staff and customer tests are done by the founder in other browsers that are also signed in to Netlify as the Team Owner; inviting other people needs Pro (a cost decision). A private project cannot receive third-party webhooks (none are used).

## 7. Backups, rollback and recovery boundaries

- **Before the first deploy** (after resuming the chosen project): `npm run backup:create:staging` then `npm run backup:verify` on that file; `npm run media:backup:staging` then `npm run media:backup:verify`; `npm run backup:status` shows both fresh. Founder-run (passphrases).
- **Code rollback (staging only):** in the staging project's **Deploys**, publish the previous deploy. The primary project is never involved. This release adds no migration, so no database step is needed for a code rollback.
- **Recovery boundaries:** a code rollback does **not** undo database writes or photo changes. Orders, payments, stock movements, audit rows and photos written by staging stay; append-only records cannot be deleted. Recovering data means restoring the verified backup into a **new, empty** database ([runbook.md](runbook.md); there are no down migrations); everything written after the backup is lost. Staging data is test data and never moves to production.
- **Temporary settings file:** `netlify:env` writes it only outside the project, readable by you only, and refuses to overwrite; import it into the staging project, then delete it the same day; never commit, email or paste it.
- **`.netlify/` folder:** ignored by Git (`.gitignore`); before any commit, `git status` must not list it.
- **Isolation checks after deploy:** the staging project's `DATABASE_URL` and `SUPABASE_URL` name the chosen staging project (section 3 method); the primary project's variables are unchanged (same last-updated dates as recorded in 3.1); `babysunray.com` still serves `6f08d39`.

## 8. Founder checklist

**Read-only checks (you can do these now, nothing changes):**
- [ ] In Netlify, look up which Supabase project `babysunray.com` uses (section 3.1). Write down only the project names and dates.
- [ ] Note `babysunray.com`'s current deploy (commit `6f08d39`) and its variables' last-updated dates, to compare later.
- [ ] Confirm the Netlify project visibility page offers **Private** on your Free plan.

**Needs your approval (one at a time):**
- [ ] Which Supabase project is staging (from the check above), or a new one.
- [ ] Resume that project.
- [ ] Install the Netlify CLI on this computer and sign in to Netlify with it.
- [ ] Create the new private Netlify project (not connected to GitHub).
- [ ] Put the staging settings into the new project only.
- [ ] Each deploy to the new project.

**Safe after approval (done by you or with you watching):**
- [ ] Fresh database and photo backups of staging, both verified.
- [ ] The full test run on the exact code to be deployed.
- [ ] The logged-out visitor test with a placeholder page, before the real deploy.
- [ ] The checks after the deploy (section 5, step 6), then the founder acceptance checklist.

**Must never affect `babysunray.com`:**
- [ ] No change to its settings, variables, domain or deploys.
- [ ] No push to `main`, no merge.
- [ ] Never the ID `3437787d-29a2-47fd-ad8b-b6bd3a604579` in any deploy command.
- [ ] No shared database, photo bucket, auth secret or Cloudinary folder.

## 9. The first approval needed

**Approval 1:** do the read-only lookup in section 3.1 yourself (Netlify variables of `deft-muffin-b7f7a3`, compared with the two Supabase project IDs) and tell me only which project the primary site's database and storage use, and whether they agree. Nothing else may start before that answer: it decides whether `babysunray-staging` can be the exclusive staging database.
