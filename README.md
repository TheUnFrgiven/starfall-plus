# Starfall+

A child-friendly pixel-art maths game: explore a spaceship as an astronaut, collect supplies, solve questions to confirm upgrades, and defend against growing swarms of elemental meteors.

**This Unity project is the active game and the base for future development.** The former Galactacians browser and Godot projects are historical references in `archive/galactacians/`. Their design register does not govern Starfall+. This direction was confirmed on 17 November 2026.

- **Engine:** Unity 6000.6.7f1; gameplay in C#.
- **Open:** this repository root in Unity Hub, then `Assets/Scenes/StarfallPlus.unity`.
- **Backend:** Supabase Auth/PostgreSQL and a TypeScript account gateway in [Backend](Backend/README.md).
- [Play in a browser](https://starfall-plus.vercel.app/play/) or [download the game](https://theunfrgiven.github.io/starfall-plus/).
- **Teacher and parent portal:** [Open the portal](https://starfall-plus.vercel.app/).
- **Repository:** [TheUnFrgiven/starfall-plus](https://github.com/TheUnFrgiven/starfall-plus).
- **Current decisions:** [Docs/DECISIONS.md](Docs/DECISIONS.md).
- **Verified state and remaining work:** [Docs/PROJECT_STATUS.md](Docs/PROJECT_STATUS.md).
- **Checkpoint and recovery:** [Docs/CHECKPOINT.md](Docs/CHECKPOINT.md).
- **Game downloads:** [Classroom 0.2.4 for Windows, Mac, Android and web](https://github.com/TheUnFrgiven/starfall-plus/releases/tag/classroom-0.2.4).
- **Android phone testing:** [Install, share and test the APK](Docs/ANDROID_TESTING.md).

## Game and classroom

Move the astronaut, collect supplies by day, and defend the ship from meteor swarms at night. Health carries across raids, with up to 10 restored at dawn. The active tools are Tower, Blaster and Repair, plus Collector in Infinite. Shield and Drones are stored in the source and legacy saves for future use.

The floating Bot provides a tutorial and help on each screen. Change the nickname under the astronaut or log in from the lower left. Continue returns to an active mission. Play new opens the maths topics and asks before replacing an active run. Unlockables has goals, astronaut colors and tower colors. Stats shows local results and opens the Learning Portal overview. Signed-in students can also open Leaderboard there. Sharing is off by default. Infinite remains switched off.

The game has 25 untimed topics in five stages. Choose any lesson, select Easy or Medium, then practise five puzzles or play a five-night mission. Earn one topic star by finishing a practice round, two by solving at least four independently and three by repeating that result on another day. A worked example leads to a fresh question. Viewing the solution cannot buy an upgrade.

The classroom portal supports adult accounts, private class rosters, parent-managed student sign-ins and teacher-authored activities with up to 20 ordered questions. Teachers use **Assign practice** in the [learning portal](https://starfall-plus.vercel.app/). Students sign in and choose **Play** or **Continue** when work is waiting. The assigned questions appear when they solve for crystals or build upgrades. Teachers can review first tries, independent answers, mistakes and work still waiting. See [Backend](Backend/README.md) for setup and [project status](Docs/PROJECT_STATUS.md) for deployment and testing details.

## Run and build

The normal build saves progress and can upload signed-in learning events. Preview is an isolated demonstration: it neither saves progress nor uploads gameplay statistics. Use the normal build for account/statistics verification.

```sh
# Substitute your Unity executable path if needed.
Unity -batchmode -nographics -quit -projectPath . -executeMethod StarfallPlusBuild.BuildMac -logFile build-mac.log
Unity -batchmode -nographics -quit -projectPath . -executeMethod StarfallPlusBuild.BuildPreview -logFile build-preview.log
Unity -batchmode -nographics -quit -buildTarget Win64 -projectPath . -executeMethod StarfallPlusBuild.BuildWindows -logFile build-windows.log
Unity -batchmode -nographics -quit -buildTarget Android -projectPath . -executeMethod StarfallPlusBuild.BuildAndroid -logFile build-android.log
Unity -batchmode -nographics -quit -buildTarget WebGL -projectPath . -executeMethod StarfallPlusBuild.BuildWeb -logFile build-web.log
```

The web build requires Unity Web Build Support. Serve the contents of `Build/Web` over HTTP. Opening the HTML file directly does not work. The browser stores game progress locally and requires a fresh sign-in after reload. Use the Learning Portal origin for online play.

macOS outputs are `Build/StarfallPlus.app` and `Build/StarfallPlusPreview.app`. Display names are **Starfall+** and **Starfall+ Preview**. The normal desktop app identifier is `com.starfallplus.game`; Preview uses `com.starfallplus.preview`.

On 64-bit Windows, open `Build/Windows/StarfallPlus.exe` to play. Keep the executable and the rest of the generated `Build/Windows` folder together. The game saves local progress and supports guest play without the online configuration.

Android requires this editor's Android Build Support, SDK/NDK Tools and OpenJDK. Its normal saved-game output is `Build/Android/StarfallPlus-android-0.2.4.apk`, an installable universal ARMv7/ARM64 APK with package `com.starfallplus.game`. Send it through WhatsApp as a document/file. See the phone-testing guide for requirements and device checks; the desktop Preview is separate.

For a new checkout, copy `Assets/Resources/StarfallOnline.example.txt` to the ignored `StarfallOnline.json` and supply public client configuration. The owner's local checkout is configured. Never commit SMTP credentials, server keys, sessions, personal saves or student records.

## Verification

```sh
Unity -batchmode -nographics -quit -projectPath . -executeMethod StarfallPlusBaselineChecks.Run -logFile baseline-checks.log
Unity -batchmode -nographics -quit -projectPath . -executeMethod StarfallPlusLearningUpgradeChecks.Run -logFile learning-checks.log
Unity -batchmode -nographics -quit -projectPath . -executeMethod StarfallPlusAndroidChecks.Run -logFile android-checks.log
Unity -batchmode -nographics -quit -projectPath . -executeMethod StarfallPlusDesktopAuthChecks.Run -logFile desktop-auth-checks.log
cd Backend
npm ci --ignore-scripts
npm test
npx deno@2.5.6 check --config deno.json supabase/functions/accounts/index.ts
```

Baseline checks cover identity, canonical scene and a non-destructive, repeatable legacy-save import. Learning checks generate 21,000 questions and exercise fixed targets, answer choices, upgrade authorization and expanded-map collision. PostgreSQL tests cover account isolation, controlled writes, private comparisons and challenge replay. Builds and automated checks do not establish phone usability, long-session balance or educational effectiveness.

## Compatibility and history

Known desktop save files from the older Unity app are copied on first normal launch if the new file does not exist. Originals are retained. Save filenames, database identifiers, existing account IDs and the working dashboard URL remain stable compatibility contracts; branding does not reset player records. Browser/Godot saves are separate formats and are not silently imported.

Historical prompts, artwork notes and previous status reports remain in [Docs/history](Docs/history/README.md). The [checkpoint record](Docs/CHECKPOINT.md) identifies the original source commits and the preserved local Godot work. Open issues are recorded honestly; this checkpoint is a development base, not a completed mobile release.
