# Unity code structure

Rules for every new or changed Unity script, set on 9 December 2026. `node tools/check-code-structure.mjs` checks the rules marked **(checked)**. It runs in CI on every pull request and push to `main`; run it yourself before committing.

## Where code goes

```
Assets/Scripts/
  Logic/               Starfall.Logic assembly: plain C#, no Unity
  Game/Core/           the StarfallPlusGame component, saving, music
  Game/World/          ship, map, combat, pilot, upgrades, touch controls
  Game/Learning/       questions, help, worked examples, teacher queue
  Game/Online/         accounts, sign-in, sync, version check
  Game/Interface/      menus, collection, pixel-art drawing
Assets/Tests/EditMode/ NUnit tests for Logic
Assets/Editor/         build script and the play-through checks
```

1. **Logic first.** Anything that can be worked out without Unity goes in `Logic/`: rules, counting, ordering, question making, version checks, and the data classes for saves and server replies. The `Starfall.Logic` assembly has `noEngineReferences`, so the compiler refuses `UnityEngine` there **(checked)**.
2. **Game files only connect.** `Game/<area>/StarfallPlus*.cs` files are parts of the one `StarfallPlusGame` component. They draw, read input, call the server and save, then hand the thinking to `Logic/`. A game file declares no other top-level types **(checked)**. The exceptions are the existing `StarfallPlusBootstrap` and `StarfallPlusSaveMigration`, which need Unity.
3. **Folders.** No script sits directly in `Assets/Scripts`. Game files go directly in one of the five areas and their names start with `StarfallPlus` **(checked)**. A new area needs this page and the check updated in the same change.
4. **Size.** A new script stays within 400 lines. Older long files may shrink but not grow; their current limits are listed in the check **(checked)**. When a file reaches its limit, split it by topic or move rules into `Logic/`.
5. **Tests.** Every `Logic/` file has NUnit tests in `Assets/Tests/EditMode` that use its types **(checked)**. New logic comes with tests. Add play-through checks in `Assets/Editor` only for behaviour that needs the running game (menus, purchases, question flow).
6. **.meta files.** Every script, folder and asmdef keeps its Unity `.meta` file **(checked)**. Move files with their `.meta` so GUIDs stay; the scene finds `StarfallPlusGame` by GUID.

## Saves and the server

7. **Field names are formats.** Classes in `Logic/StarfallSaveData.cs` are the device save format; classes for server replies use the server's JSON names. Renaming a field loses data unless a tested migration comes with it.
8. **Released games are clients we cannot update.** Do not remove or change database functions, or reply fields, that a released build uses (`record_device_attempt`, `student_activities`, `student_focus`, `student_queue`, `game_support`, `account_state` and the others the game calls). Add new functions or optional fields instead. When a feature goes away, keep its function answering "nothing" as `student_focus` does since quiet focus was removed.
9. **Versions.** Raise `bundleVersion` in Project Settings (and the Android version code in `StarfallPlusBuild.cs`) for every build given to players. When a server change would break older builds, raise `min_version` in `private.game_settings` after the new build is out: older builds then keep playing offline, keep answers on the device and ask for an update.

## Before merging to `main`

- `cd Backend && npm test`
- `node tools/check-code-structure.mjs`
- Unity EditMode tests: `Unity -batchmode -nographics -projectPath . -runTests -testPlatform EditMode -testResults <file>`
- The play-through checks in `Assets/Editor` (`StarfallPlusBaselineChecks`, `StarfallPlusLearningUpgradeChecks`, `StarfallPlusAndroidChecks`, `StarfallPlusDesktopAuthChecks`) and a Windows build, when game code changed.
