# Starfall+ merge checklist

Reviewed 29–30 December 2026. A check means the change or verification already exists on the named branch. Open boxes are proposed work. No game merge or release was performed in this review.

## 1. Start with the website

- [x] Compare the remote heads. `main` and `versiontest` are both `f57435c`. The latter adds no commits to main. GitHub credits these updates to `musashi1351`. The public profile does not confirm the contributor’s real name.
- [x] Check the other branches. The map changes at `98b8408` and Eren’s queue and due-date work through `49f1706` are already ancestors of main. Keep them once.
- [x] Include the three newer commits in `codex/teacher-portal-fixes`. They cover menus and class scores (`178b5b8`), the game HUD (`3713fce`) and the darker pause panel (`f57435c`).
- [x] Repair the two broken score tables and ambiguous SQL difficulty column. Keep the shared score renderer, student access rules, private nicknames and whole-dashboard syntax check. The public site was still blank at the last Chrome check.
- [x] Keep the teacher’s group list, short follow-up list, student selection, targeted practice, assignment results and topic breakdown. Keep parent setup, each child’s next activity and progress separate from account controls.
- [x] Keep the transaction for replacing waiting work, explicit recipient summaries and the individual withdrawal operation. A removal on one student’s page must leave classmates’ work intact.
- [ ] **Release the website independently first.** Compare [the website branch with main](https://github.com/TheUnFrgiven/starfall-plus/compare/main...codex/teacher-portal-fixes). Verify the migration history in staging. Apply only missing migrations in timestamp order, then publish the matching dashboard. In particular check both upstream scoreboard migrations, replacement, independent counts and score qualification.
- [ ] Check the public sign-in form and authenticated teacher and parent accounts on staging. Assign a short topic to one test student. Play it on a device and check Sent work, the child’s report and the teacher’s results. Check that the other students received nothing. Repeat after reconnecting to rule out duplicate answers.
- [ ] Confirm Google sign-in, invitation delivery, password recovery, a phone-sized browser and the classroom projector. Promote the tested site only after these checks. Recheck the public sign-in screen after release.

## 2. Combine the game versions separately

Start from the repaired website branch. Integrate the academy changes at `62a8409` in small groups. The following choices are recommendations for the combined build.

- [x] Keep the existing compact HUD (version 3) and Shield rendering. Both tips contain identical mission HUD and Shield scripts. The HUD asset GUID matches.
- [x] Keep the shared five-night mission length, map and direct controls. Both versions use five nights.
- [ ] **Home and login** — use the academy’s contextual Play or Continue, Learn maths, Unlockables, Stats and Settings. Keep the editable name under the astronaut and Log in in the corner. Keep the other version’s front-facing pose and weapon artwork.
- [ ] **Pause and settings** — keep the darker panel, Continue playing and direct Settings access from main. Back from Settings should return to the same paused session. Check mouse, touch and keyboard.
- [ ] **Student scores and adult reports** — keep the student scoreboard from main as a separate option from the adult Overview link. Preserve the private nickname and opt-in checks. Test an unlinked student and a student in multiple groups.
- [ ] **Assigned practice** — main lets students open a chosen lesson while assigned questions take priority. The academy directs them to Play. Use the academy’s Play or Continue while work is waiting so a lesson name never promises a different topic. Finish an active question before switching. Test arrival, offline recovery, retries and expiration.
- [ ] **Bot** — keep the academy’s roaming routes with main’s safe-area calculation, fallback drawing and guide-open behavior. Reserve the stationary location for reduced motion. Check the puzzle finish button, build signs, notices and both sticks.
- [ ] **Astronaut** — use the academy’s 1.15× field size over main’s 1.5× scale. Preserve weapon alignment, aim and collisions. Never multiply both scales.
- [ ] **Combat and HUD** — preserve main’s daytime test firing, manual aim, touch spacing, warning placement and Boost control. Test that tapping a UI button cannot also fire. Use Night and Core on every visible label, including recovery and the next-night prompt.
- [ ] **Rewards and saves** — bring over the academy’s achievements, points, suit and tower recolors, including placed towers. Check ownership and equipped colors after restart. Preserve all six upgrades, existing prices, separate Health and Shield, Infinite saves and the Infinite-only Collector.
- [ ] **Lessons** — bring over the five stages and 25 topics only with a compatible game and server. Keep IDs 0–13 stable and append 14–24. Offer Easy and Medium for new work. Preserve older Challenge records, scores and saved progress.
- [ ] **Learning evidence** — keep supported work distinct from independent success. After an example require a fresh similar problem. Verify that neither the example nor a retry counts toward promotion or directly buys an upgrade.
- [ ] **Scores** — preserve verified portal challenges as the source of weekly points, including older Hard scores. Regular game attempts belong in learning reports. Decide separately whether to introduce verified in-game scoring.

## 3. Resolve the conflicts and test the combined build

The initial trial found 15 conflicts. Repeating the trial after the simplification at `1a999f2` against `62a8409` found 16 conflicted files. Both branches now define lesson choices in the portal helpers. The list below groups them by responsibility. Run the trial again after either branch moves.

- [ ] Game shell and menu — `StarfallPlusGame.cs`, `StarfallPlusAcademy.cs`, `StarfallPlusMenuArt.cs`, `StarfallPlusMenuWidgets.cs`.
- [ ] Guide and accounts — `StarfallPlusFloatingBot.cs`, `StarfallPlusGuide.cs`, `StarfallPlusAccount.cs`. Keep the separate `StarfallPlusClassScores.cs` partial and its metadata.
- [ ] Field and upgrades — `StarfallPlusExpedition.cs`, `StarfallPlusPilot.cs`, `StarfallPlusReadability.cs`, `StarfallPlusUpgrades.cs`.
- [ ] Portal and status — `i18n.js`, `insights.js`, `portal.js`, `views.js`, `PROJECT_STATUS.md`. Replace the 14-topic display order with the full stage order when server support ships. Keep the date picker, the two-level controls and equivalent English and Turkish labels.
- [ ] **SQL needs manual review even with no Git conflict.** The academy migration defines an older six-argument assignment function. Port validation for the new topics into the seven-argument version with queue priority. Keep optional dates, current report fields, ownership checks and the atomic replacement transaction. Reconcile activity-answer support and report functions. Test upgrading a populated copy and installing from scratch.
- [ ] Run structure, dashboard build, backend and Unity EditMode checks again. Test an old save, a new learner, a parent, a teacher and a student on desktop and a physical phone. Record observed deployments and any remaining gaps before merging the game.
