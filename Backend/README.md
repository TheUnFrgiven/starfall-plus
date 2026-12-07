# Starfall+ accounts and learning backend

Unity stays C#. Supabase provides PostgreSQL, authentication and a small TypeScript account gateway. The adult dashboard is static HTML/JavaScript, hosted separately from the database.

## Current group deployment (7 December 2026)

On 6 December 2026 hosting moved to new group accounts. The older personal Supabase project and the `starfall-plus-dashboard` Vercel site stay separate and are no longer the target; their records were not copied, and prior signup and SMTP results further down refer to that older setup.

- **Supabase:** project `cajtxzmsprqrkspysdxk` (**Starfall+**, StarFall organization, eu-central-1, Postgres 17) at `https://cajtxzmsprqrkspysdxk.supabase.co`. Every checked-in migration is applied with its source version, through `20261207090000_link_student_logins.sql`, so later changes use `supabase db push`. The fresh database has 16 game tables with RLS enabled. The `accounts` Edge Function matches this repository and has `ALLOWED_ORIGINS` and `ACCOUNT_REDIRECT_URL` set for the new portal. Supabase security, performance and health checks reported no warning or critical issue.
- **Auth:** email signup on and confirmation required; site URL `https://starfall-plus.vercel.app/`; allow list `https://starfall-plus.vercel.app/`, `starfallplus://auth` and the desktop game's loopback addresses `http://127.0.0.1:47615/auth`, `http://127.0.0.1:47616/auth`, `http://127.0.0.1:47617/auth`. Custom SMTP through Gmail (an app password the owner entered in Supabase) was set on 7 December 2026, raising the auth email limit to 30 an hour. Supabase warns that a personal mailbox may land in spam; a transactional sender on the owner's domain (for example Resend) is the long-term choice.
- **Dashboard:** https://starfall-plus.vercel.app/ — the Vercel project `starfall-plus` is linked to `TheUnFrgiven/starfall-plus` with production branch `main`, using the root `vercel.json` and the two public build variables saved in Vercel. **Every push to `main` deploys the portal to production.**
- **Checked:** anonymous portal and learner reads return 401; the gateway preflight returns 204 with the portal origin; the live portal loads on desktop and phone. On 7 December 2026 a real adult signup received its confirmation email and signed in. The first real class run found that hosted Auth writes `app_metadata` after inserting a user, so teacher-made student logins were not linked; `20261207090000_link_student_logins.sql` fixes and repairs this. With it deployed, the full class, student-login, question-set, report and deletion flow passed on the live project.

**Still required:** playing a regular game build against the new project; Resend for parent invitations (see below); Google OAuth. The parental setup checkbox is an adult attestation, not an age or identity check, and it does not replace a consent policy.

On Windows, run the Supabase CLI from `Backend` with `npx supabase …`. If `node_modules/.bin/supabase.cmd` points to Deno, run `npm rebuild supabase --ignore-scripts`.

## Account model

The classroom portal update adds separate student sign-ins and authored class activities. It is implemented in this checkout and deployed to the fresh group backend; a real signed-in flow is still pending.

1. An adult creates and confirms their own account in the Learning Portal. An adult can both manage student profiles and run classes.
2. The teacher creates a class and gives its code to parents. A parent uses **Student access** to add a nickname, make a student sign-in and reset its password as needed. Students sign in to Unity with that username and password. A student login uses an internal Auth address, so the parent does not provide a child email.
3. In **Classes**, the parent chooses a student and enters the code. Joining grants the teacher access to that student's progress. Parents can leave a class or share progress directly with another verified adult. Teachers can remove members from their own roster.
4. In **Activities**, the teacher publishes 1–20 ordered whole-number questions using addition, subtraction, multiplication or division. Answers fit the three-digit number pad. Division uses exact answers with a nonzero divisor. Students open **Learn maths → Class activities**, finish every stage, then see their score and can replay the same set. Archiving takes a set off the menu and preserves previous results. To change the questions, publish a new set.
5. In **Progress**, select a class, student and date range. Review total correct answers, independent first checks, mistakes and repeated facts, requested help, multiple-choice and number-pad answers, and active playing time by session. Class activity reports show how many stages were answered and correct in each run. Scores use the teacher's authored arithmetic and submitted values. Reports reflect recorded gameplay and are intended for class activities and practice.

The game also offers **Infinite** and five-question topic sessions and three-night topic missions. The fixed class activity is a separate staged number-pad activity, with no mid-run worked solutions or upgrade rewards.

### Update the hosted classroom backend

These steps were written for the old project. The new project already has every migration and the current function. Keep them only as a reference for a database that was set up by hand.

1. Open **Starfall+** in the **Math Game** Supabase organization and verify the project is active. Match its API hostname against the existing hosted portal before running migrations.
2. Compare the deployed schema and migration history. The versions `20261117145349` and `20261117152919` were originally run in the SQL Editor. If their SQL is already present and their history entries are missing, mark those two versions as applied. The corrected legacy `public.allow_auth(text)` function uses the `auth_windows_pkey` constraint for its upsert.
3. Check that the migration dry run lists only the unapplied classroom migration `20261202083950`. Apply it and verify that the authenticated `portal_state` and `learning_report` functions and both `allow_auth` signatures are available. The legacy dashboard and gateway can continue using their existing calls during this step.
4. Deploy the checkpoint's `accounts` Edge Function with its checked-in verification configuration. It requires the new `allow_auth` overload for sign-in. Preserve the existing redirect, allowed origins and server secrets. Verify the sign-in endpoint from the portal origin.
5. Build the dashboard from this revision with the project's public URL and publishable key, then deploy it on the existing Vercel project. The legacy live deployment was created from static files, so the GitHub checkpoint tag does not publish the dashboard. Verify adult confirmation, a student sign-in, class membership, a full activity run from publication to the teacher's report, and access removal with test accounts.

### Parent invitation emails

Teachers can email a parent a link to take over a teacher-made account. Only the parent's address is collected. The `accounts` function sends these emails in one of two ways, plus `PORTAL_URL`, the dashboard address the link opens:

- **Gmail or another mailbox (free, no domain):** `SMTP_USER` (the full mailbox address) and `SMTP_PASS` (for Gmail, an app password). `SMTP_HOST` and `SMTP_PORT` default to `smtp.gmail.com` and `465` (implicit TLS). The sender is `Starfall+ <SMTP_USER>` unless `INVITE_FROM` gives another name; for Gmail its address must be that mailbox. A personal Gmail sends about 500 emails a day, and some may land in spam.
- **Resend:** `RESEND_API_KEY` and `INVITE_FROM`, a sender on a domain verified in Resend, for example `Starfall+ <davet@your-domain>`. When both are set, Resend is used.

Set them with `npx supabase secrets set` or in the project's Edge Function settings, and never commit them; `supabase/functions/.env.example` lists the names. Without them, the portal says parent emails are off and parent codes on paper keep working. The database allows 3 invitations per student and 200 per teacher a day. Resend's free plan has its own daily limit. Send a real invitation to a test address and follow it through signup before relying on it.

An adult signs up with a username, adult email and password, or Google when configured. Passwords stay in Supabase Auth. Game-created adult accounts start with a learner profile. The game asks the learner "What should we call you?" and stores a nickname. Username, adult email, password and nickname can be changed in Settings > Account for these adult accounts. Email changes require confirmation. Google-only accounts can change their username; to establish/change a password, use verified recovery.

Portal email signups add student profiles as needed. Teacher access comes from a parent-approved membership or explicit parent link. Editable auth metadata never assigns teacher privileges or access to another learner.

Comparisons default off. A parent must explicitly enable nickname-only comparisons. All boards are private to a class, use one topic and difficulty, and reset weekly in UTC. There is no public child directory, chat, location, birthdate or child email collection.

## Stored evidence and reporting

- Device-reported learning attempts: event ID, UTC timestamp, topic, difficulty, fact key, submitted value, correctness, first check, hint/model use, demonstration, independent completion and elapsed seconds. These are useful practice reports, not trusted competitive scores.
- Game snapshots: current night, level, meteors stopped, installed upgrade count, Health, Shield, Metal and Crystals. These are device-reported context, not leaderboard evidence.
- Server-graded challenges: server-generated problem, private expected answer, one-use challenge ID, issue/answer time, topic/difficulty, correct answer and reported help. Answers are never sent with the initial challenge. Replay, expired questions and another account's challenge are rejected.
- Dashboard: first-check numerator/denominator and accuracy, help rate, demonstrations, median correct time (exclude >180 seconds), and matched topic/difficulty comparisons between the last 7 days and preceding 7 days. Trends require at least 5 first checks in each period. The weakest sufficiently sampled topic becomes a review suggestion, not a diagnosis or a mastery certificate.
- Local Statistics: the same observed first-check/help/time metrics, review-due facts and facts independently recalled on 3+ dates. Legacy completion totals remain; historical timings and correctness rates are not invented.

Class points count distinct correctly answered, unassisted facts per day, capped at 20 daily, grouped by topic/difficulty. Raw XP, survival time, wealth and speed do not determine a child's learning rank. Device-reported/offline answers never enter the competitive board. Server grading and caps prevent forged bulk score submissions and replay; they cannot prove that a person did not use external help.

## Local verification

```
cd Backend
npm ci --ignore-scripts
npm test
npx deno@2.5.6 check --config deno.json supabase/functions/accounts/index.ts
```

The tests execute real PostgreSQL via PGlite with a minimal Supabase Auth role fixture. They verify the classroom migration on a populated legacy database and check row isolation, parent-approved teacher access, access removal, student and adult separation, ordered question sets, activity grades and replay, private boards, challenge ownership, duplicate event handling, learning reports and rate limits. Hosted Auth, confirmation emails and provider setup require separate verification.

## Check a new hosted deployment

After deploying the migrations and account gateway, use an existing confirmed **adult test account** to run `npm run test:hosted -- --create-fixtures` from `Backend` (Node.js 22+). Supply `STARFALL_SUPABASE_URL`, `STARFALL_PUBLISHABLE_KEY`, `STARFALL_DASHBOARD_URL`, `STARFALL_TEST_EMAIL` and `STARFALL_TEST_PASSWORD` through the process environment or an ignored local environment file. Do not put credentials in command arguments, checked-in files or reports. `npm run test:hosted -- --help` lists the setup.

The check verifies the portal's CORS origin, adult and student sign-in, anonymous and student access restrictions, a managed student, an assigned two-question activity, server grading, replay, duplicate-upload handling and the teacher's report. Each run leaves a uniquely named `SMOKE` class, student login and activity for inspection; it does not delete existing data or send email. Student credentials stay in memory and can be reset from the portal if needed. This is hosted API verification; separately verify the actual dashboard UI, confirmation-email delivery and a regular saved Unity build connected to the same project.

## Run the teacher portal locally

Start a Docker-compatible container runtime. From the repository root, install the pinned CLI and prepare the local Edge Function settings.

```sh
cd Backend
npm ci --ignore-scripts
test -e supabase/functions/.env || cp supabase/functions/.env.example supabase/functions/.env
npx supabase start
```

The local Supabase stack applies the repository's migrations and supplies its own API keys. Copy its **Publishable** key from the CLI output into the command below. A legacy local **anon** key also works.

```sh
STARFALL_SUPABASE_URL=http://127.0.0.1:54321 \
STARFALL_PUBLISHABLE_KEY='<local publishable key>' \
npm run build:dashboard -- --local
npm run preview:dashboard
```

Open [the local portal](http://127.0.0.1:4179/). Create an adult test account and open its confirmation email in [local Mailpit](http://127.0.0.1:54324/). After confirming, sign in and create a class or a student profile. The local portal starts with an empty database. [Supabase local development](https://supabase.com/docs/guides/local-development)

## Dashboard build and hosting

Set `STARFALL_SUPABASE_URL` and `STARFALL_PUBLISHABLE_KEY`, then run `npm run build:dashboard` from `Backend`. The built portal is in `Backend/dashboard/dist`. The production build requires HTTPS and accepts a publishable key or legacy anon key.

The repository's [Vercel configuration](../vercel.json) builds the portal from the repository root and serves only the generated dashboard directory. If linking the existing Vercel project to GitHub, use the repository root and configure both public build variables in Vercel. Follow the Supabase rollout steps above before promoting the new dashboard.

Only public configuration is embedded. In the Edge Function set `ACCOUNT_REDIRECT_URL` to the dashboard's exact HTTPS URL and `ALLOWED_ORIGINS` to its exact origin. The current deployment has both configured. Rate buckets are HMAC-hashed with a server secret; secrets and email lookup responses never reach the Unity client. Current publishable/secret runtime dictionaries are preferred, with legacy environment variables supported during migration.

Supabase shared project domains rewrite HTML responses to plain text, so the dashboard is hosted on Vercel rather than an Edge Function. The static site contains no private learner records before adult sign-in. All subsequent requests use the adult's JWT and database authorization.

## Unity configuration

Copy `Assets/Resources/StarfallOnline.example.txt` to `Assets/Resources/StarfallOnline.json` and supply the project's URL, public key, native redirect and dashboard URL. The current local build is already connected; its configuration is ignored by Git. Never put an admin/server secret in this file.

Passwords and session tokens are held in memory. Learning save files are scoped to the selected learner, and guest play has its own learning save. New signed-in learning events go into a learner-specific local queue and sync with idempotent IDs. If a signed-in device loses its connection, it can send queued events when it reconnects or when the same learner signs in again. Retrieving new class activities requires a connection. Ship and cosmetic saves are device-local. Preview builds do not upload learning or gameplay events.

## Google and account emails

Enable Google in Supabase Authentication > Sign In / Providers using the owner's Google Cloud OAuth client. Use the project's Supabase callback URL shown there. Configure the dashboard HTTPS redirect, `starfallplus://auth` (phones) and `http://127.0.0.1:47615/auth`, `47616` and `47617` (Windows, Mac and Linux games) in Supabase's redirect allow list (already done for this deployment). Desktop builds cannot receive `starfallplus://` links, so they listen once on 127.0.0.1 for the callback and close the listener afterwards. The dashboard uses PKCE; Unity validates its expected callback and exchanges its one-use code using an in-memory verifier. No Gmail inbox-reading or sending scopes are requested by sign-in.

Google sign-in does not supply a production mail sender. Configure custom SMTP for confirmation and recovery email, including mail addressed to Gmail recipients. Do not put a Gmail app password, SMTP password or OAuth client secret in the game, repository or chat. A parent completes confirmation before learner data can be accessed. The project's minimum password length is 12.

The native custom URL scheme must be registered with the OS in the platform export and tested on the target device. The Android playtest build registers the scheme. iOS export remains pending. The web dashboard handles its own HTTPS callback.

Sources: [Supabase Google Auth](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), [SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Edge HTML limitation](https://supabase.com/docs/guides/functions/limits), [Duolingo progress](https://blog.duolingo.com/duolingo-score/), [spaced review](https://blog.duolingo.com/spaced-repetition-for-learning/).

## Final configuration checks

The hosted Security Advisor reported 0 errors and 0 warnings. Its two informational notices identify RLS with no client policies on the private challenge and rate-window tables; those tables intentionally allow only controlled server functions. Gmail SMTP was saved by the owner with port 587 and an encrypted/hidden password. Supabase displays its personal-mail-provider deliverability warning. The current local configuration enables email account creation after the saved SMTP setup was observed; other installations enable it only when their public `emailReady` flag is true; Google availability is read from the real Auth settings so the button stays disabled until Google is configured.

A subsequent real signup reached Auth but returned 500: Gmail rejected the stored sender credential with SMTP 535 / 5.7.8. Saving a credential did not establish that it worked. The owner subsequently replaced it directly in SMTP Settings; real signup, delivered confirmation and the authenticated parent dashboard were verified. The committed gateway source maps email failures to an actionable 503 response without leaking provider details or account existence. The native form explains unmet username, email, password-length and parent-attestation requirements before submission.

## Starfall+ adoption

This backend belongs to the root Starfall+ Unity game. The existing service IDs, schema, account records and hosted URL remain stable compatibility contracts. The clearer gateway error mapping is tested and pushed but is not yet deployed; the browser editor rejected the attempted update and the original working gateway remains live. See `../Docs/PROJECT_STATUS.md` for current boundaries.

The hosted Supabase project is named Starfall+. The SMTP sender display-name change to Starfall+ was submitted without changing credentials; its settings page became blank on reload, so a final persisted-label check remains pending. Vercel project `starfall-plus-dashboard` serves the branded dashboard at `https://starfall-plus-dashboard.vercel.app/`. The earlier domain remains a supported alias. Auth site URL and redirects, the native callback allow-list and both gateway origins were updated together; preflight requests for both dashboard origins return 204 with their matching origin.
