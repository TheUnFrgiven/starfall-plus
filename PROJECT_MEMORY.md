# Starfall+ project record

Updated 2 January 2027. Classroom 0.2.4 is live from `e0a80ac` on `codex/starfall-combined`. The portal deployment at `3d11032` installs the checksum-verified browser game under `/play/`. The public download page uses the separate static `codex/starfall-downloads` branch at `6d34f2b`. The database and account service remain at the 0.2.2 deployment. See Docs/PROJECT_STATUS.md for the hosted migration mapping, release verification and remaining device checks. Older remembered adult logins require one new sign-in to choose the correct child.

## Identity and source of truth

- Product: **Starfall+**. GitHub slug: **starfall-plus** (`+` is not permitted in repository names).
- Canonical local project: `/Users/theunfrgiven/Documents/Galactacians` (folder name is a stable workspace path, not the product name).
- Unity 6000.6.7f1 / C#, at the repository root. Scene: `Assets/Scenes/StarfallPlus.unity`.
- This replaces the earlier browser and Godot direction as the active implementation. Read `Docs/DECISIONS.md`; old migration records are archived history.
- The original standalone Unity checkout at `/Users/theunfrgiven/Documents/ChatGPT/copy this shit` is a preserved predecessor, not the active base.

## State

The pixel-art astronaut and elemental meteor game includes original music, collections and cosmetics, progressive unlocks, contextual Bot guidance, an expanded ship, 25 maths topics in five stages and online accounts. The combined branch includes the lesson and menu update. It has not been released. See Docs/PROJECT_STATUS.md for the compatibility and rollout boundary. Adult signup, confirmation email and the earlier parent dashboard were verified on the hosted setup. Google OAuth, hosted classroom and offline-sync verification, full cross-device saves, iOS export and long-session balance remain open.

Android 0.1.1 is a normal saved-game APK for ARMv7/ARM64, Android 8.0+ and OpenGL ES 3.1. The official toolchain is installed; the build, APK signature/manifest, 16 KB ARM64 alignment, Android interruption checks and 21,000 learning checks passed. Physical-phone gameplay, input, accounts and performance remain unverified. Share the APK through WhatsApp as a document/file; see `Docs/ANDROID_TESTING.md`. Private signing files and native build caches stay ignored.

Do not infer completion from older build reports or fixtures. Preview does not persist or upload gameplay events. Use the normal saved build for the live statistics flow. The clearer gateway email-error response is committed but its hosted deployment remains pending after the browser editor rejected the attempted update; the working deployed gateway remains in place.

## Maths missions and Infinite — 2 December 2026

Each topic has a separate three-night mission with automatic daily supplies and raid payouts. The legacy expedition continues as Infinite, which retains the Collector. Infinite Tower purchases build the four sites, then improve one Tower at a time. Existing shared ranks still apply to old saves. Shield and Drones are disabled in both modes, with their code, artwork and save fields retained. Active lesson tools are Tower, Blaster and Repair. Questions authorize purchases at the listed cost. Maths based on the actual bill, income or protection remains a proposal. See `Docs/DECISIONS.md` and `Docs/PROJECT_STATUS.md`.

## Records

The classroom portal source now supports private classes, parent-managed student sign-ins and ordered teacher-authored activities. A saved macOS fixture completed and replayed a set and the teacher saw the answers in the browser. The hosted classroom deployment, production sign-in and on-device Android checks remain open. See `Docs/PROJECT_STATUS.md` for current verification and `Backend/README.md` for the deployment order.

See `Docs/PROJECT_STATUS.md` for current boundaries, `Docs/CHECKPOINT.md` for recovery points and `Backend/README.md` for data provenance and deployment. Historical names in compatibility paths, archived source, original art prompts and past commits are intentional. Do not rename live account IDs or rewrite history to change branding.
