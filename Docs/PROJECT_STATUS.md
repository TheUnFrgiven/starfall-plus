# Starfall+ project status

Updated 27 December 2026. The group account migration section below is current; older rollout notes on this page and dated reports in `history/` describe their own checkpoints.

## Group account migration

On 27 December 2026 quiet focus was removed and parents gained topic assignments for their own children without a group: migration `20261227090000_remove_quiet_focus.sql`, game version 0.2.1. **Not yet deployed:** the migration is not applied to the hosted database and nothing is pushed. A read-only look at the hosted database beforehand found 2 focus plans, both finished, none open; 2 learners with the focus permission on; and 56 answers tagged with a plan, which stay as regular answers. Checked locally: backend tests 17/17, including an upgrade from a database holding focus data, the code structure check, and the portal in the fixture as a teacher and as a parent (topic work given and removed from a child's queue; no focus text left on any page). Unity EditMode tests 30/30, the learning, baseline, desktop-auth, Android and Collection checks, and a Windows build of 0.2.1. The economy and swarm checks still fail on "Legacy equipment should keep its saved ranks and charge", as before this change.

On 19 December 2026 the Windows build of `1c1c74b` was played against the live server with a temporary student and a three-question set. Remembered sign-in, Play, and the set's questions in Tower builds worked. With the game's connection cut, a restart opened the same account and kept an answer on the device; after a restart with the connection back, the waiting records were sent. The portal showed all three answers, including a deliberate wrong one, and the menu returned to Learn maths when the set ended. The student was deleted and the set archived afterwards. Not covered: Android, and the other upgrades and crystal purchases on the live server. The portal's question-set texts were then corrected to say that students play sets with Play.

On 19 December 2026 the game gained offline play on a remembered device (`StarfallPlusRememberedSession.cs`); no migration was needed, and the privacy policy describes the saved sign-in. Checked locally: Unity tests 30/30, backend tests 16/16, the learning, baseline, Android, desktop-auth and Collection checks, and a Windows build. A desktop test copy was played against the local fixture server as a test student: teacher questions in Tower, Blaster, Repair and crystal purchases, a lost connection, two offline restarts with three answers uploaded afterwards at their real times, a refused sign-in, a sign-in that was not remembered and a sign-out. Still open: the hosted server, phones, and sending or fetching on Android while the app is closed.

On 19 December 2026 teacher work was routed into every in-game question, whichever way the child enters the game, and Infinite was switched off (`InfiniteEnabled`); see `DECISIONS.md`. No migration or portal change was needed. Checked locally: Unity tests 27/27, backend tests 16/16, the learning check with the new routing cases, the baseline, Android, desktop-auth and Collection checks, and a Windows build. The changed screens were viewed on desktop in a save-free preview with sample work. The economy and swarm checks still fail on "Legacy equipment should keep its saved ranks and charge", as they do without this change. Still open: a run with real hosted teacher and student accounts, phones, a new Android APK, and giving the new build to students, who only get the fix with it.

On 10 December 2026 commit `9ed0aae` reached `main` and `eren`: game version 0.2.0 with the server version check, a learner queue without adult names, and the Logic/Game code layout from `CODE_STRUCTURE.md`. Migrations `20261210100000_student_queue_without_names.sql` and `20261210110000_game_support.sql` were applied first; the live `game_support` call answered HTTP 200 with `min_version` 0.1.1 without signing in, and the GitHub portal checks passed, including the new code structure check. Checked locally: backend tests 16/16, Unity EditMode tests 26/26, the baseline, learning, Android, desktop-auth and collection checks, and a Windows build. The economy and swarm-learning checks fail with "Legacy equipment should keep its saved ranks and charge" from commit `1a736fb` (map and gameplay revision) onwards; they pass on the commit before it. The 0.2.0 game build has not been given to players yet.

On 9 December 2026 the teacher work queue (commit `3bd1ab6`) was pushed to `main` and `eren`; the live portal served the new queue code about 20 seconds later, and `20261210090000_assignment_queue.sql` was applied to the hosted database before the push. Checked locally: backend tests 15/15, Unity baseline, Android and desktop-auth checks, learning checks including the new queue check (with the stale 4480×2800 map assertion, which fails since the map art change, skipped for that run), and a Windows build. Not yet checked: the queue in the hosted portal with real accounts, the game menu by eye, and play on a phone.

The StarFall group Supabase project `cajtxzmsprqrkspysdxk` has every repository migration through `20261210110000_game_support.sql` (applied 10 December 2026), 16 RLS-protected game tables and the current `accounts` Edge Function. Gateway preflight from the new portal returns 204 with its origin; anonymous learner and portal reads return 401. Auth's site URL and redirect allow list point to the new portal and native callback. Supabase's security, performance and health checks show no warning or critical issue. This is a fresh database; old personal-account records were not moved.

The StarFall Vercel project serves the current portal at https://starfall-plus.vercel.app/ and is connected to `TheUnFrgiven/starfall-plus`: every push to `main` is a production deploy. Custom SMTP through Gmail was set on 7 December 2026; a real adult signup received its confirmation email and signed in. The first real class run found two bugs, now fixed: teacher-made student logins were not linked on hosted Auth, and question sets could not be published from the portal. After both fixes were deployed, the real flow passed end to end on 7 December 2026: class creation, three teacher-made student logins with parent codes (parent email correctly reported as off), a question set published from the portal, student sign-in through the gateway as the game does, activity and adventure answers, question-set answers by question, the Mistakes tab with likely-reason hints, a single-day calendar report and account deletion. The test class and students were then removed. Google sign-in was enabled on 7 December 2026 with an OAuth client in a Google Cloud project owned by the Starfall Gmail; the consent app was published (In production, basic email/profile scopes only, no logo, so no Google review). A real Google account signed in on the live portal, chose a role and reached the home page. The portal now links a privacy policy at https://starfall-plus.vercel.app/privacy.html, which the Google consent settings point to. Parent invitation email through Gmail SMTP was deployed on 7 December 2026 (`SMTP_USER`, `SMTP_PASS`, `PORTAL_URL` secrets on the `accounts` function): a real invitation arrived (in the Gmail spam folder), its link opened the signup page, and after signing in the child was linked to the parent account, stayed in its class and the used invitation record was removed. The portal now warns teachers that invitations may land in Spam or Promotions. Desktop games now finish Google sign-in through a one-time listener on 127.0.0.1 (ports 47615–47617, added to the Auth redirect allow list on 7 December 2026); a real Google sign-in from the Windows build reached the game on 7 December 2026. That Google account was the test teacher's own email, so Supabase linked it to the existing password account; the teacher has no playable profile, and nothing was recorded. The Windows game was played against the new project on 7 December 2026 with a teacher-made student login: sign-in, the class question set, right and wrong question-set answers, and adventure answers with hints and worked examples all reached the portal (question-set answers, Mistakes tab with likely-reason hints, progress figures). Student logins do not upload a game snapshot, by design. Question-set answers did not carry the independent flag; the game and the server now set it (migration `20261207100000`), and earlier answers were repaired. The owner's local Unity client configuration targets the new project. Prior hosted and device results below belong to the older personal deployment or earlier builds.

## Included

Unity/C# pixel-art game; direct movement, auto shooting, expanding night swarms; expanded bounded ship; smaller map-relative signs; floating contextual Bot; one build and upgrade screen; persistent Health with Repair; original generated music; minimalist menus, Collection, staged rewards and colors.

Fourteen maths topics, correct Make ten/Make twenty/Make zero targets, numerical examples, difficulty selection, animated worked examples followed by a new similar problem, independent/supported evidence, accuracy/help/time/recall statistics. No Quick practice or separate astronaut-tools category remains.

Supabase account/learner/classroom/assignment/attempt/challenge storage and authorization; adult-managed username/email/password accounts and learner nicknames; private parent/teacher dashboard and opt-in class comparisons. Real signup, confirmation-email delivery and the authenticated parent dashboard were verified on the older personal deployment. No credentials or learner records are included in this repository.

## Still open

1. Verify password recovery email on the new project, and enable email signup in each machine's ignored Unity client configuration where it is still off.
2. Verify the classroom update on the new group deployment with real hosted accounts, including adult confirmation, student sign-in, teacher access and removal, activity publication and replay, and reports from regular saved builds. Preview intentionally does not upload gameplay events.
3. Verify password recovery, account credential edits and nickname edits end to end.
4. Verify the clearer gateway email-error mapping with a real failed delivery. Improve invitation deliverability (a domain with Resend) if spam placement remains a problem. The newer function is deployed on the group backend; the older personal deployment has not been changed.
5. Verify the learner-specific attempt queue with device interruption and reconnect in the hosted setup. Full cross-device ship and cosmetic restore remains open.
6. Decide whether to tie maths to actual resource budgets. Test sustained Infinite balance after the switch to individual Tower upgrades.
7. Test the Android APK on real phones: touch, keyboard, layout, accounts, lifecycle and performance. Install/export iOS separately; iOS is still pending.
8. Sustained night/economy balance, full asset/animation/readability review and playtesting with the target age group.

## Baseline validation

The predecessor passed 21,000 generated-question checks, upgrade purchase guards, expanded-map collision checks, PostgreSQL isolation/replay tests, Deno checks and both Mac builds. Real confirmation and a private dashboard session were observed. These do not establish every mobile or multi-account path.

The renamed base adds checks for product identity, scene and non-destructive legacy-save copying; final results are recorded in the checkpoint/release notes. Older broad economy checks contain stale balance expectations and must be reconciled with the current design before treating them as release gates.

## Compatibility

Save filenames/schema versions, account IDs, database schema and the existing hosted dashboard URL are stable contracts. They are not rewritten to rename the product. Desktop legacy game JSON files copy once into the new app directory without replacing existing progress or deleting originals. Old browser/Godot saves and OS-level legacy preference/high-score storage are not imported. In-memory account sessions require signing in again.

The actual public client configuration is ignored. A fresh clone uses the example template. SMTP/Google secrets belong only in the hosting control plane. Google sign-in on phones, iOS and a production mobile-store release remain pending; Android is currently a development playtest APK.

## Rebrand verification

The Starfall+ identity and save-migration checks, 21,000-question checks, PostgreSQL/backend tests, Deno check and both renamed Mac builds passed. The dashboard returns HTTP 200 with its Starfall+ title on both new and legacy domains. The Supabase project label and Auth redirect settings use the new brand; both gateway origins are supported. The SMTP display-name save was submitted, but its persistence needs a later check because the hosted settings page became blank on reload. Credentials were not changed. The Android callback is now registered; real native account flows and other mobile platforms remain pending.

## Android 0.1.1 playtest

The normal saved-game APK built successfully with Unity 6000.6.7f1 and its official Android support, Java 17, NDK r27c and SDK tools. The APK is 49,581,248 bytes, uses `com.starfallplus.game`, version code 2, minimum API 26, target API 36 and both ARMv7/ARM64. Its generated manifest requires OpenGL ES 3.1, landscape, Internet access and the native account callback. APK v2 signing, non-debuggable status, ZIP alignment and all six ARM64 libraries' 16 KB LOAD alignment passed inspection.

Android configuration/callback/interrupted-input checks and the 21,000 learning checks passed. Interrupted mobile play clears held touch input, pauses combat and saves learning/expedition progress. The existing pixel-art textures remain uncompressed with their original GUIDs. The launcher uses the Bot with a pale background and padded adaptive foreground; exported icon layers were visually inspected.

No physical phone or emulator gameplay session was run. Accounts, touch usability, keyboard behavior, swarms and heat/frame rate still need real-device playtesting. Desktop fixtures and APK inspection are separate from these pending results. See [Android testing](ANDROID_TESTING.md).

## Maths mission and Infinite economy update (before parking Shield and Drones)

Learn maths offers a three-night mission for each of the 14 topics. Mission ships and pending or claimed raid rewards save separately by topic. The original expedition save remains the Infinite ship. A topic stays fixed throughout its mission, and mission completion records raid progress separately from independent and supported answers.

Lesson missions start with 9 Metal and 5 Crystals. Day 2 and Day 3 each add 4 Metal and 2 Crystals. Raid wins award 4/2, 5/3 and 6/4 Metal/Crystals. The three raids have 72, 144 and 240 meteors. The Collector and loose pickups are reserved for Infinite. Upgrade purchases use their listed prices and still require an answer. Infinite retains its swarm sizes and costs. Towers are built first, then upgraded one at a time in Infinite. Legacy shared Tower ranks remain effective.

Unity fixtures cleared 27 lesson raids across nine seeded missions with three affordable starting builds. Raids took roughly 24 to 44 seconds in the fixture. Fixtures also cleared the first three Infinite raids across three seeds, checked separate mode saves, loaded a legacy save, and verified that the final reward pays once. The 21,000-question fixture and worked-example purchase guard passed. Target-age pacing and a sustained Infinite run remain open.

Both macOS players and an offline Android playtest APK built locally. The macOS Preview showed the difficulty screen, the initial lesson delivery, the five lesson tools and the Infinite-only Collector. The Android configuration and interruption checks passed. The APK signature and ZIP alignment verified. A physical phone session and live hosted account verification are pending for this update.

## Shield and Drones disabled

Lesson missions offer Tower, Blaster and Repair. Infinite also offers Collector. Shield and Drones are disabled in combat and omitted from player menus, map signs and the Health display. Their source, artwork and legacy save data are retained. The raid sizes, upgrade prices, supply rewards and 10-Health dawn cap are unchanged.

The Unity fixtures cleared 27 lesson raids in about 24–44 seconds each across three affordable build paths. Two Infinite expeditions cleared Nights 1–12 using supplies, rewards and active tools, with 6,180 meteors on Night 12. The fixtures checked that dormant Shield and Drone ranks survive a save round-trip and provide no combat benefit. The 21,000-question check passed.

The macOS Preview showed only the active upgrade cards in both modes and a Health-only HUD. Both macOS builds succeeded. The offline Android APK built and passed configuration, interruption, signature and ZIP-alignment checks. Physical-device play, live accounts, and Infinite balance beyond Night 12 remain unverified.

## Classroom portal update

The classroom update is implemented locally. The portal has separate views for progress, classes, activities and student access. Adults can create accounts, provision student sign-ins without a child email, and choose which teachers can view progress. Teachers can publish up to 20 ordered arithmetic questions for a class. In Unity, **Learn maths → Class activities** opens the sets assigned through class membership. A run ends with a score and can replay the same questions in order. Separate reports show independent first checks, mistakes and repeated facts, help requests, input methods, active play time and class activity runs.

- **Browser and database fixtures:** Chrome verified the adult account forms, teacher and parent sign-in, class creation, ordered publishing, student sign-in setup and enrollment. The layout was checked at desktop and mobile widths. PostgreSQL fixtures verified the separation of adult and student permissions, class access and removal, replay, grading, reporting, and idempotent uploads.
- **macOS:** A saved Unity fixture signed in as a synthetic student, retrieved a set published in the browser, answered both authored questions in order, showed a 2-of-2 completion screen and replayed the same first question. Both Unity answers appeared in the teacher's progress report. The regular macOS player built separately without service configuration.
- **Android:** The APK built and passed signature and ZIP-alignment checks. No physical phone or emulator was connected for gameplay or touch verification. iOS was not built.
- **Hosted:** The classroom migration, updated gateway, dashboard and matching connected builds have not been released. The hosted confirmation, student Auth provisioning and production data flow remain to be verified.

On 2 December 2026, the live Supabase Auth settings returned HTTP 200 again and the account gateway preflight returned HTTP 204. The legacy dashboard RPC still required authentication as expected. The classroom portal RPC returned HTTP 404, confirming the classroom schema was not available on the live backend. The Vercel production portal was still serving its legacy static deployment.

## Teacher dashboard rollout

- **Repository:** On 6 December 2026, `main` and `eren` both hold the teacher dashboard, quiet focus, class accounts, date ranges, wrong-answer evidence with likely-reason hints and parent invite emails, merged with the map visuals and scalable HUD commit. After the merge, the Unity baseline, learning/upgrade (21,000 questions and quiet focus) and Android checks passed in the Windows editor. The 10 PostgreSQL tests, the Deno gateway check, the portal build and GitHub's portal checks also passed.
- **Hosted:** see *Group account migration* above.
- **Parent emails:** Resend is not configured. The owner postponed it. A verified sending domain is needed to reach real parents. Until then, parent codes on paper still work.

## Windows desktop build

- **Windows 11 x64:** Unity 6000.6.7f1 built the normal player locally at `Build/Windows/StarfallPlus.exe`. The first build supported local play. The current build includes the ignored public client configuration with email registration enabled. It opened a responsive Starfall+ window and initialized Direct3D 12 and input. Desktop form interaction and gameplay remain pending.
- **Unity fixtures:** The product identity, scene, save-migration and 21,000-question learning checks passed in the Windows editor.
- **Hosted and mobile:** Live Auth reported that email registration was enabled. The account gateway returned HTTP 400 for an incomplete signup request. Completing a new signup and confirmation from this Windows player remains pending. Mobile verification and the classroom rollout remain at the states recorded above.
