# Starfall+ merge checklist

Reviewed 29–30 December 2026. A check means the change or verification already exists on the named branch. Open boxes are proposed work. The owner’s subsequent game choices are integrated on `codex/starfall-combined`. No production release was performed.

## 1. Start with the website

- [x] At initial comparison both heads pointed to `f57435c`. Main then advanced to `147a629` with a portal syntax fix. `versiontest` adds no commits to main. GitHub credits these updates to `musashi1351`. The public profile does not confirm the contributor’s real name.
- [x] Check the other branches. The map changes at `98b8408` and Eren’s queue and due-date work through `49f1706` are already ancestors of main. Keep them once.
- [x] Include the three newer commits in `codex/teacher-portal-fixes`. They cover menus and class scores (`178b5b8`), the game HUD (`3713fce`) and the darker pause panel (`f57435c`).
- [x] Repair the two broken score tables and ambiguous SQL difficulty column. Keep the shared score renderer, student access rules, private nicknames and whole-dashboard syntax check. The public sign-in form now loads after main commit `147a629`. The branch incorporates this commit and retains its shared score renderer.
- [x] Keep the teacher’s group list, short follow-up list, student selection, targeted practice, assignment results and topic breakdown. Keep parent setup, each child’s next activity and progress separate from account controls.
- [x] Keep the transaction for replacing waiting work, explicit recipient summaries and the individual withdrawal operation. A removal on one student’s page must leave classmates’ work intact.
- [ ] **For the older 14-topic portal only.** Compare [the website branch with main](https://github.com/TheUnFrgiven/starfall-plus/compare/main...codex/teacher-portal-fixes). Verify the migration history in staging. Apply only missing migrations in timestamp order, then publish the matching dashboard. In particular check both upstream scoreboard migrations, replacement, independent counts and score qualification.
- [ ] Check the public sign-in form and authenticated teacher and parent accounts on staging. Assign a short topic to one test student. Play it on a device and check Sent work, the child’s report and the teacher’s results. Check that the other students received nothing. Repeat after reconnecting to rule out duplicate answers.
- [ ] Confirm Google sign-in, invitation delivery, password recovery, a phone-sized browser and the classroom projector. Promote the tested site only after these checks. Recheck the public sign-in screen after release.

## 2. Owner’s choices on the combined branch

- [x] Keep the academy compact HUD, Night and Core labels, roaming Bot, Stats and online overview link. Leave the separate student ranking screen out of the game.
- [x] Use the 1.5× field astronaut with the academy’s deck anchor and matching weapon pivot. Leave the home portrait unchanged.
- [x] Combine the dark pause panel, Continue playing, Settings and Main menu. Opening Settings preserves the paused phase and Back returns to pause.
- [x] Use the academy home with Continue and Play new. Ask before replacing a mission, including another run on the same topic. During assigned work show Play or Continue to keep the queue first.
- [x] Combine daytime test firing, the 700-unit automatic search range, manual aim, touch controls and the existing night combat. Keep the existing economy.
- [x] Keep the academy suit and tower colours, points shop, learning safeguards, 25 topics and teacher queue.
- [x] Keep optional website comparisons separate from gameplay progress pending the [website review](WEBSITE_FEATURE_REVIEW.md).

## 3. Compatibility and release checklist

- [x] Resolve the 16 conflicts against the academy tip. Preserve optional dates and the seven-argument assignment function with priority. Retain the current independent-answer reports. Add the help and topic migrations after the existing website migrations.
- [x] Run structure, portal build, backend, Unity Edit Mode and play-through checks. Build Mac and Android locally. Inspect the game preview, teacher and parent views, and narrow-screen result tables with synthetic data.
- [x] Recheck the latest branch tips, require explicit recipients, and verify locally that a queued topic, supported answer, wrong answer, retry and duplicate delivery reach the correct reports. Test overlapping parent and school assignments in PostgreSQL.
- [ ] Install the matching Windows Build Support module and build Windows. Play on a physical Android device.
- [ ] Compare migration history against staging before applying changes. Check for any earlier experimental versions of the academy functions. Release the compatible game and website together. Do not send new topics to older clients.
- [ ] Verify login, parent linking, recovery and email delivery with synthetic accounts on the real deployment. Send one assignment to one learner, reconnect after offline play and confirm the teacher and parent see the same results without duplicates.
- [ ] Verify the game’s Stats destination, public landing link and playtest downloads all resolve to compatible releases. Recheck the projector and phone.
