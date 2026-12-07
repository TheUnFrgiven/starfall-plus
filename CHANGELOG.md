# Starfall+ changelog

## Unreleased — Teacher dashboard and quiet focus, 4 December 2026

- Rebuild the portal as a finished teacher and parent dashboard in Turkish and English with light, dark and space-themed styling. No earlier portal feature was removed.
- Add a role choice at signup (Teacher, Parent or Both). Existing accounts get a role from their classes and learners. The role can be changed in Settings and never locks any feature.
- Teachers get a class overview: students needing attention, suggested next steps, results by operation (+ − × ÷), a topic map, a recent-activity feed and a sortable student table. Question sets and topic work can go to the whole class, a saved group or chosen students.
- Add quiet focus. Adventure and lesson-mission questions lean towards a chosen topic at a light, medium or strong share until a question target or end date is reached. A teacher can only set it when the parent has switched on a per-child permission, which is off by default. Parents can always set and stop focus for their own children. Topic practice the child picks and teacher activities are unchanged.
- Suggestions use only first-try answers given without help. A worked example is never counted as independent work.
- Teachers can create student accounts by pasting a list of names or adding one student. Usernames and passwords are generated and can be printed as sign-in cards or copied as a list. Each account has a parent code; a parent who enters it takes over the account and the progress stays. Until then, the teacher can reset the password, rename the student, make a new parent code, manage the quiet focus permission or delete the account. The teacher's own account cannot play as these students.
- The groups tab is now a board. Students are dragged between groups or moved with the menu on each card. Each student is in at most one group, and groups can start empty.
- Reports can cover any range of days, chosen on a calendar next to the 7, 30 and 90-day choices. The same start and end day gives a single-day report.
- Each student profile has a Mistakes tab listing every wrong answer: the question, the answer the child typed, the right answer and where it happened (question set, assignment, quiet focus, topic practice or adventure). It can be filtered by context and covers the chosen period or all history. Question-set results show every answer of every run, by question or by student. Topic assignments show the wrong answers given while they were open.
- Hovering, focusing or tapping a wrong answer shows its likely reason, guessed from the typed number: the wrong operation, swapped digits, a missed carry or borrow, a neighbouring times-table fact, a missing-number or pattern slip, or a small miscount. The "n wrong" badges sum up the reasons for a day or a context. Hints are marked as guesses and appear only when a simple pattern fits.
- Teachers can type a parent's email when they create student accounts, or later. The parent gets a link to create an account or sign in, and the child is linked to them automatically. Children's emails are never collected. Emails are sent through Resend (`RESEND_API_KEY`, `INVITE_FROM`) or, without a domain, through a Gmail mailbox over SMTP (`SMTP_USER`, `SMTP_PASS` with an app password), plus `PORTAL_URL` on the `accounts` function. Without these settings, parent codes on paper still work.
- Fix teacher-made student logins on hosted Supabase: Auth writes `app_metadata` after inserting the user, so these logins became ordinary accounts with an empty profile and never reached their class. Migration `20261207090000_link_student_logins.sql` links them when the marker appears and repairs existing ones. Fix question sets that could not be published after the themed dropdowns. Show error messages above an open dialog instead of behind it. Show account messages (sign-in errors, signup and recovery notices, student sign-in results) in the portal's language; the signup notice no longer mentions a parent for every account. The class overview says "Questions answered" for the number of answers.
- Question-set answers are marked as independent when they are right (one try, no hint or worked example). The server sets this from its own grading, so older game builds count too and a client cannot claim it for a wrong answer; earlier answers were updated. Reports still count "Solved without help" from regular play only, as before.
- An invitation link opens the signup page with Google sign-in first and a "Already have an account? Sign in" link inside the invitation note. The teacher's invitation screens and messages say that the email may land in Spam or Promotions.
- Add a bilingual privacy policy page (`privacy.html`, built next to the portal) and link it under the sign-in card. It describes what is kept, who can see it, the service providers, Google sign-in data, deletion and KVKK rights. Google's consent settings link to it.
- Requires migrations `20261204103000_teacher_dashboard.sql`, then `20261205090000_class_accounts.sql`, then `20261206090000_reports_and_invites.sql`, then `20261207090000_link_student_logins.sql`, then `20261207100000_question_set_answers_independent.sql`, after the classroom migration. The updated `accounts` edge function is also needed. So far this has been checked locally with database tests, a fixture portal and Unity editor checks. The fixture sends no real email; it shows a demo inbox at `/outbox`. Hosted deployment, real Resend delivery and on-device play are still to be verified.

## 0.1.1 — Android playtest, 18 November 2026

- Add a normal saved-game APK build for ARMv7 and ARM64 phones, landscape orientation, minimum Android 8.0 and the OpenGL ES renderer.
- Clear held touch controls and pause active combat when the mobile app loses focus; save learning and expedition progress when backgrounded.
- Register the native account callback on Unity's generated GameActivity manifest. Google provider setup and real callback-flow verification remain pending.
- Add a padded adaptive Bot launcher icon, Android configuration, callback and interruption checks, plus installation and WhatsApp-sharing instructions. Physical-phone usability and performance remain playtest work.

## 0.1.0 — Base checkpoint, 18 November 2026

- Adopt the pixel-art astronaut/elemental-meteor Unity game as the new active base.
- Move Unity, art, learning and backend source to the repository root; preserve browser/Godot references and previous Unity notes in archives.
- Rename product, GitHub repository, C# source/scene/build identities, dashboard and hosted project labels to Starfall+.
- Preserve Unity GUIDs, player/account IDs and existing save formats. Import known desktop saves without replacing current progress or removing originals.
- Include the existing 14-topic learning flow, worked-example follow-up questions, contextual Bot, collection rewards, six-upgrade screen, enlarged bounded ship and persistent Health/Shield rules.
- Record verified email signup/confirmation and the authenticated parent dashboard. Retain explicit Google, mobile, live multi-account statistics, sync and balance limitations.
- Preserve recovery tags before the rebrand and publish this baseline on main.
