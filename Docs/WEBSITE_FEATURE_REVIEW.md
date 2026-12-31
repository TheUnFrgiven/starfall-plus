# Starfall+ website review

Original inventory, 30 December 2026 · 160 decisions · 90 keep · 20 simplify · 33 hide · 17 remove

**Start here.** Keep the teacher journey to Groups → Students → Assign practice → Results. Keep the parent journey to My children → Next in the game → Progress. Give account setup its own place.

## Review applied on 31 December

The numbered entries below describe the earlier interface at the time of review. The owner supplied decisions through W090. The same simplicity and evidence criteria were applied to W091–W160. See [current verification and release limits](PROJECT_STATUS.md).

- **W001–W044** — Bot, one portal entry, free-play downloads, shared adult sign-in, role-specific home pages, group and child shortcuts. Keep language, appearance, refresh, calendar and sign-out available.
- **W045–W082** — Group check-ins, named suggestions, first tries and independent work with counts. Keep individual cards and private copying. Show the parent address beside its student. Use a replacement card for lost passwords and a confirmed transfer for parent invitations.
- **W083–W114** — Choose recipients, topic, level, quantity and deadline first. Keep history and custom sets under the optional controls. Restrict signs, examples and past mistakes to compatible work. Preserve pending assignments unless the adult explicitly chooses to replace them.
- **W115–W138** — Show status, answers, retries, recorded help and topic breakdowns. Remove guessed causes and the before/during comparison. Keep set runs separate and preserve completion on replay.
- **W139–W160** — Show each child’s actual next work. Keep joining, sharing, permissions and privacy available. Retire the separate portal challenge and rankings from navigation. Keep legacy consent withdrawal, stored groups and earlier results. Hide group boards, feeds and session charts.

## Original inventory and recommendations

## Issues in priority order

- **High • Two different portals** — After the latest main update, the canonical portal sign-in form loads in Chrome again. The old download page points to a different portal. This branch aligns the landing link with Stats. Verify real account access and publish the corrected page. The combined branch is not deployed.

- **Blocker • Old game downloads** — The landing page links to Mac 0.1.0 and Android 0.1.1. This branch labels them as early playtests. Verify the supported client version before publishing 25-topic assignments. Release a compatible configured client and change the download links together.

- **Fixed • Class-wide sends** — The group form now requires a recipient choice. Switching groups resets that choice. The summary distinguishes the whole group from selected students.

- **High • Shared computers** — Copy list still places private codes and any generated passwords on the clipboard, now with an explicit warning. A blocked copy or cancelled print no longer suppresses the warning before closing. Permanent deletion is only on the student account page.

- **High • Classroom evidence** — Adults can answer private website challenges on a child’s behalf. Keep weekly points separate from the learning report. I recommend retiring the portal contest and ranking together.

- **High • Ownership and permissions** — A teacher managing an unclaimed profile can enable comparisons. A parent can share progress with another adult. Both privacy translations now describe this. Decide whether comparisons should require a parent before enabling them more widely.

- **Medium • Last played versus last synced** — A quiet report can mean offline play or no play. The latest game event does not establish when the device last connected. Show the data timestamp and a reconnect instruction, and avoid diagnosing inactivity.

- **Medium • Different time windows** — The main report, the last two weeks, a year of history and the four-week baseline answer different questions. Label each period or hide the comparison. The trend now names the prior week.

- **Fixed • Teacher onboarding** — A new group opens Students. New learners get individual cards. Existing families can use the group code without creating a duplicate student.

- **Medium • Preview versus real school use** — Local browser checks used synthetic data. Real email invitations, Google sign-in, recovery, offline replay from a device and the classroom projector still need an end-to-end pass.

## Fixed on the combined branch

The portal starts locally. Topic assignments share five stages and two levels with the game. Practice totals exclude replayed sets across group and individual screens. Step-up recommendations target learners with enough independent answers. Mistakes use real words and signs. Question sets show per-answer help evidence. Queue priority, optional deadlines and targeted replacement survive the database merge.

## Fast deletion vote

These proposals affect the website only. They leave the game’s Stats, saved progress, account permissions and historical reports intact.

- [ ] **W007** Current progress link — The internal status log is confusing for families.

- [ ] **W008** Checkpoint and earlier versions link — It invites installation of incompatible builds. Keep Git history.

- [ ] **W009** Decorative footer slogan — Use this space for help and privacy.

- [ ] **W022** Repeated welcome, marketing and explanatory text — Keep one sentence explaining what adults can do.

- [ ] **W031** Duplicate theme shortcuts in the sidebar — One place for appearance is enough.

- [ ] **W033** Repeated refresh control in account settings — One refresh in the main navigation is sufficient.

- [ ] **W041** Duplicate New group action — Keep one obvious button on the group list.

- [ ] **W074** Copy the entire list of student passwords to the clipboard — Unnecessary exposure on shared computers. Keep individual cards.

- [x] **W083** Direct Delete account shortcut in the group roster — The roster now links to Account. Deletion remains there with a warning.

- [ ] **W097** History intersection versus union switch for multiple students — Replace the all/any rule with a plain list of suggested students per topic.

- [ ] **W137** Guessed causes for individual errors — A wrong answer alone cannot establish what a child was thinking.

- [ ] **W138** Grouped guesses about carrying, borrowing or wrong operations — Use actual repeated questions as evidence.

- [ ] **W150** Separate portal challenge game, topic and level selectors — Parents can answer on the child’s behalf. This is poor classroom evidence.

- [ ] **W151** Weekly points, weighted difficulty totals, daily caps and rankings — Scores come from portal challenges. They do not measure ordinary game practice.

- [ ] **W152** Show scores in group settings and family group cards — Remove both entry points if retiring rankings. Preserve historical records.

- [ ] **W159** Unused activity feed, time charts and detailed session displays — Keep off the page. Review data retention separately before changing collection.

- [ ] **W160** Unreferenced old dashboard copy and retired focus controls — Clean up only after checking old clients. Quiet focus is already absent from the current UI.

## Public game page

| ID | Recommendation | Feature | Why or what to change |
|---|---|---|---|
| W001 | Simplify | Development playtest badge and game introduction | Say which classroom version is available and who should use it. |
| W002 | Keep | Bot illustration and Starfall branding | Helps families recognise the game. |
| W003 | Simplify | Download for Mac | Links to 0.1.0. Point to a classroom-tested build when released. |
| W004 | Simplify | Android playtest | Links to the 0.1.1 release page. Offer one clearly labelled installer when tested. |
| W005 | Simplify | Parents & teachers link | Now points to the same portal as the game on this branch. Verify the link after release. |
| W006 | Hide | GitHub project and source link | Move to a developer footer. |
| W007 | Remove | Current progress link | The internal status log is confusing for families. |
| W008 | Remove | Checkpoint and earlier versions link | It invites installation of incompatible builds. Keep Git history. |
| W009 | Remove | Decorative footer slogan | Use this space for help and privacy. |

## Sign-in and first visit

| ID | Recommendation | Feature | Why or what to change |
|---|---|---|---|
| W010 | Keep | Username or email with password | Keep one form for returning adults. |
| W011 | Keep | Show and hide password | Helps catch typing errors. |
| W012 | Keep | Forgot password, reset link and new password | Keep recovery beside Sign in. |
| W013 | Keep | Adult registration and email confirmation | Explain the next step after signup. |
| W014 | Keep | Google sign-in when enabled | Keep one alternative for school accounts. Test the live callback. |
| W015 | Simplify | Teacher, Parent or Both at registration | Ask what the adult wants to do first. Allow adding the other role later. |
| W016 | Keep | Adult declaration and privacy link | Keep beside the registration action. |
| W017 | Keep | Parent invitation banner and sign-in or signup choice | Make the existing child the obvious destination. |
| W018 | Keep | Pending code through email confirmation and automatic linking | Avoid making parents re-enter a code. |
| W019 | Keep | Expired session handling, request failures and sign-out | Give one recovery action and keep private data off the next screen. |
| W020 | Keep | English and Turkish switch before sign-in | A language choice is useful before reading the form. |
| W021 | Hide | Theme switch on the welcome page | Put appearance in Settings. |
| W022 | Remove | Repeated welcome, marketing and explanatory text | Keep one sentence explaining what adults can do. |

## Navigation, dates and preferences

| ID | Recommendation | Feature | Why or what to change |
|---|---|---|---|
| W023 | Keep | Teacher Overview and My children home pages | Start people in their own workspace. |
| W024 | Keep | Group and child shortcuts in the sidebar | Give direct access by name. |
| W025 | Keep | Shared learner shortcuts | Mark shared access distinctly from ownership. |
| W026 | Simplify | Teacher and parent view switch | Show only for adults using both. Changing views must never grant access. |
| W027 | Keep | Mobile drawer, back links, active tabs and keyboard navigation | Keep labels visible and preserve focus. |
| W028 | Keep | Settings for account identity, role and role changes | Explain that the role changes navigation. |
| W029 | Keep | Language preference | Remember the last choice. |
| W030 | Hide | Light, dark and system theme choices | Keep in Settings only. |
| W031 | Remove | Duplicate theme shortcuts in the sidebar | One place for appearance is enough. |
| W032 | Simplify | Refresh, error retry and success messages | Show when progress last arrived. Keep a labelled refresh action. |
| W033 | Remove | Repeated refresh control in account settings | One refresh in the main navigation is sufficient. |
| W034 | Keep | Sign out on shared devices | Use visible text, especially on desktop. |
| W035 | Keep | Last 7, 30 and 90 days | Default to 30 days and show the selected period. |
| W036 | Hide | Custom date range, single day and calendar navigation | Useful for conferences and terms. Keep under Choose dates. |
| W037 | Hide | Today, yesterday, this or last week, this or last month | Keep inside the calendar only. |
| W038 | Keep | Local calendar days and relative dates | Show the full date when a deadline matters. |
| W039 | Simplify | No data, empty groups, loading, missing pages and retry states | Always explain what to do next. |

## Teacher home and group overview

| ID | Recommendation | Feature | Why or what to change |
|---|---|---|---|
| W040 | Keep | First group setup and create group by name | Give a single starting point and immediately show how to add students. |
| W041 | Remove | Duplicate New group action | Keep one obvious button on the group list. |
| W042 | Keep | Group names, student count and Open group | Make the entire group name a link. |
| W043 | Keep | Assign practice directly from a group card | Keep the recipient summary before sending. |
| W044 | Simplify | Group first-try percentage | The group card now shows how many students answered in the selected period. |
| W045 | Keep | Cross-group follow-up list with direct progress links | Show a short actionable list. |
| W046 | Keep | Overview, Students and Work tabs | These are the three everyday tasks. |
| W047 | Hide | Group settings tab | Keep administration separate from teaching. |
| W048 | Keep | Students who answered out of total | Makes missing participation visible. |
| W049 | Keep | Correct on first try | Explain that hints may be included. |
| W050 | Hide | Total first attempts | Useful as sample size beside accuracy. It needs no separate headline. |
| W051 | Keep | Check-in reason for never played or inactive for seven days | Separate login problems from maths difficulty. |
| W052 | Simplify | Below 50% after five first tries | Show the underlying numbers and topic. Avoid a label about ability. |
| W053 | Simplify | Drop of 15 percentage points between two weeks | Show both periods and keep the minimum sample check. |
| W054 | Simplify | Frequent help requests | Treat help as learning support. A request count is not a diagnosis. |
| W055 | Keep | Suggested next topic with named recipients | Only suggest work for students supported by the evidence. |
| W056 | Keep | Send suggested work with students preselected | Allow review before sending. |
| W057 | Hide | Other practice ideas | Show one suggestion first. |
| W058 | Simplify | Step up from Easy to Medium | Use each learner’s independent results. Never promote a class based on one strong pupil. |
| W059 | Hide | Colour-coded student by topic map and thresholds | Useful on a projector, very wide on a phone. Keep numeric values and names. |
| W060 | Hide | Breakdown by addition, subtraction, multiplication and division | Keep in details and label the inclusion of question sets. |

## Roster, student setup and parent invitations

| ID | Recommendation | Feature | Why or what to change |
|---|---|---|---|
| W061 | Keep | Search students by nickname | Essential in a large class. |
| W062 | Keep | Sort by name, last played, first try or status | Start alphabetically and keep the selected sort visible. |
| W063 | Keep | Student rows, progress links and account status | Keep the few columns that help choose a next action. |
| W064 | Keep | Select one, several, all visible or clear selection | Show the full selected count even after searching. |
| W065 | Keep | Send practice to selected students | Confirm the actual names before sending. |
| W066 | Keep | Create one student by nickname | Avoid collecting a child’s email. |
| W067 | Keep | Paste a class list of up to 60 names | Preview the count, duplicates and invalid rows before creating. |
| W068 | Hide | Optional parent email on one or multiple rows | Provide paper codes even if email is unavailable. |
| W069 | Keep | Generated student usernames and passwords | Make the default simple and private. |
| W070 | Hide | Manually choose username or password | Advanced setup for schools with an existing naming convention. |
| W071 | Keep | Creation progress, partial failures and retry messages | Avoid creating duplicate accounts after a partial success. |
| W072 | Keep | One-time sign-in cards and notice before closing | Tell teachers that passwords cannot be recovered from this screen later. |
| W073 | Keep | Print student cards | Give one card to each student. |
| W074 | Remove | Copy the entire list of student passwords to the clipboard | Unnecessary exposure on shared computers. Keep individual cards. |
| W075 | Keep | Individual parent codes and printed parent slips | Keep a paper path for families. |
| W076 | Keep | Send one parent invitation or a batch | Explain who will receive an email. |
| W077 | Keep | Invite status, last sent, failures and resend | Avoid repeated invitations and provide a paper fallback. |
| W078 | Keep | Renew a parent code with confirmation | Explain the old code stops working. |
| W079 | Keep | Managed student name edit, login creation and password reset | Keep under the individual student account. |
| W080 | Simplify | Group join code and copy action | Clearly distinguish it from the private parent code. Make copying easier than typing the long code. |
| W081 | Simplify | Group settings roster and joined date | Use the main roster for routine work and hide membership details. |
| W082 | Keep | Remove a student from a group | Explicitly say their profile and progress remain. |
| W083 | Remove | Direct Delete account shortcut in the group roster | The roster now links to Account. Deletion remains there with a warning. |
| W084 | Hide | Permanent deletion of an unclaimed, teacher-managed account | Keep only in the individual account with consequences and confirmation. |

## Assigning practice

| ID | Recommendation | Feature | Why or what to change |
|---|---|---|---|
| W085 | Keep | One assignment form from home, group, roster or learner | Preserve the chosen context. |
| W086 | Simplify | Group picker | Hide when there is only one possible group. |
| W087 | Simplify | Whole group versus named recipients | New group assignments now require an explicit choice. |
| W088 | Keep | Fixed individual recipient and parent selection of own children | Keep targeted work separate from group-wide work. |
| W089 | Keep | Topic assignment with game-generated puzzles | Make this the default. |
| W090 | Keep | Five stages and 25 topics | Use the same order and names in the game and portal. |
| W091 | Keep | Easy and Medium levels | Keep old level 3 records readable. Review the level before resending older work. |
| W092 | Keep | Live example of the selected puzzle | Make the difficulty understandable without starting the game. |
| W093 | Simplify | Question count from 1 to 100 | Offer 5 or 10 first and put other counts under Custom. |
| W094 | Keep | Optional due date and No due date | Make the default clear before assigning. |
| W095 | Hide | Tomorrow, 3 days, 1 week, 2 weeks, month end and date calendar | Offer shortcuts inside the date control. |
| W096 | Hide | Free choice versus past answers | Start with an ordinary assignment. Show history only when requested. |
| W097 | Remove | History intersection versus union switch for multiple students | Replace the all/any rule with a plain list of suggested students per topic. |
| W098 | Hide | Year of prior skills, mistakes and accuracy | Label this period separately from the dashboard date filter. |
| W099 | Keep | Recipient, topic, level, quantity and deadline summary | Keep visible immediately above Assign. |
| W100 | Keep | Existing work preview, duplicate topic and deadline warnings | Use short warnings that explain the impact. |
| W101 | Hide | Estimated pace and backlog calculation | Show only when a deadline looks unrealistic. |
| W102 | Keep | Add at end and Put first | Explain that Put first moves ahead of the sender’s own work. |
| W103 | Hide | Replace pending items and undo removal before sending | Use an explicit Replace action instead of an unexplained bin icon. |
| W104 | Keep | Atomic replacement and protection for other adults’ work | Do not lose existing work when sending fails. |
| W105 | Keep | No double submission and uncertain-send warning | Check Sent work before retrying an interrupted request. |

## Custom question sets

| ID | Recommendation | Feature | Why or what to change |
|---|---|---|---|
| W106 | Hide | Teacher-authored question set mode | Keep for exact classroom questions behind More options. |
| W107 | Hide | Set title, 1–20 rows, add or remove a row | Show only in the editor. |
| W108 | Keep | Whole number checks, exact division and valid result range | Prevent impossible, negative and oversized answers. |
| W109 | Hide | Auto-fill from 17 compatible arithmetic topics | Explain that pattern and choice puzzles belong in Topic assignments. |
| W110 | Hide | Fill count, deduplication and fewer-available warning | Show the actual number that will be sent. |
| W111 | Hide | Include past mistakes in up to half of a generated set | Preview the exact problems and avoid unrelated topics. |
| W112 | Hide | Read-only history sets with refill or row removal | Consider one editable preview for all sets. |
| W113 | Keep | Edited question protection and changed-topic warning | Do not overwrite a teacher’s work without clear notice. |
| W114 | Keep | Publish, archive and replay history | Distinguish a replay from a new assignment. |

## Sent work and results

| ID | Recommendation | Feature | Why or what to change |
|---|---|---|---|
| W115 | Keep | Ongoing, Finished and All work filters | All opens first so just-completed work stays visible. Status labels distinguish expired from completed. |
| W116 | Keep | Topic and set title, audience, due date, completion and show more | Show who still needs to finish. |
| W117 | Keep | Per-student progress, correct answers, last activity and not started | Topic results now link to the student and show first-try and unaided counts separately. |
| W118 | Hide | Average, best score and number of tries | A best replay is different from independent first-try progress. |
| W119 | Hide | Four weeks before versus during an assignment | Show sample sizes. Avoid implying that the assignment caused a change. |
| W120 | Keep | Send again or practise again | Require review of recipients, level and date. |
| W121 | Keep | End a topic assignment or archive a question set | Explain what leaves the game and what history stays. |
| W122 | Keep | Remove work for one student only | Keep classmates’ work intact. |
| W123 | Keep | Question set answers by student and by question | Use student view first, then let teachers see common errors. |
| W124 | Keep | Runs, timestamps, unfinished and unanswered questions | Never display unanswered as incorrect. |
| W125 | Keep | Submitted answer, correct answer and help evidence | Show unknown for older attempts without help flags. |
| W126 | Keep | Assignment mistakes per student and link to all mistakes | Give teachers the exact example they can reteach. |

## Individual learning report

| ID | Recommendation | Feature | Why or what to change |
|---|---|---|---|
| W127 | Keep | Progress and Mistakes tabs | Make the next action obvious. |
| W128 | Keep | First-try correct and solved without help with the same denominator | Separate hints and worked examples from independent success. |
| W129 | Keep | Last played and no recent practice | Distinguish absence of data from a zero score. |
| W130 | Keep | Suggested practice, repeated mistakes and readiness to advance | Require enough evidence. Avoid treating repeats as proof of difficulty. |
| W131 | Keep | Next in the game, quantity left, due date and sender | Make this the first thing a family can find. |
| W132 | Hide | Additional pending work and assignment history | Show the next task first. |
| W133 | Hide | Results by topic and separate question set runs | Keep exact counts available without crowding the summary. |
| W134 | Keep | Original question, given answer and expected answer | Use words and symbols for non-numeric puzzles. |
| W135 | Keep | Source, timestamp, retry, hint and example notes | Distinguish regular play, topic, assignment and set. |
| W136 | Hide | Older mistakes and latest-results limit | Allow a shorter date range and show when records are truncated. |
| W137 | Remove | Guessed causes for individual errors | A wrong answer alone cannot establish what a child was thinking. |
| W138 | Remove | Grouped guesses about carrying, borrowing or wrong operations | Use actual repeated questions as evidence. |

## Family access and groups

| ID | Recommendation | Feature | Why or what to change |
|---|---|---|---|
| W139 | Keep | My children cards with group names and progress | Keep each child’s information distinct. |
| W140 | Keep | Independent answers, last activity and suggested next practice | Use familiar words and counts. |
| W141 | Keep | Add a child by parent code or invitation | Lead with this when a school has already created a profile. |
| W142 | Simplify | Create a new child profile | Warn against creating a duplicate if a child already has a school login. |
| W143 | Keep | Game login setup and password reset | Keep separate from the adult portal password. |
| W144 | Keep | Parent topic practice without a group | Show existing teacher work before adding more. |
| W145 | Simplify | Join a group by code from home or a child page | Prefer the child page and confirm the child’s name. |
| W146 | Keep | List groups, teacher name and leave group with confirmation | Explain how teacher access changes. |
| W147 | Hide | Share progress with another adult by email and relationship | List exactly what will be visible before granting access. |
| W148 | Keep | See shared adults and revoke access | Never hide who currently has access. |
| W149 | Hide | Private group comparisons opt-in for parents and managing teachers | Keep off by default. Review who may opt in before wider use. |
| W150 | Remove | Separate portal challenge game, topic and level selectors | Parents can answer on the child’s behalf. This is poor classroom evidence. |
| W151 | Remove | Weekly points, weighted difficulty totals, daily caps and rankings | Scores come from portal challenges. They do not measure ordinary game practice. |
| W152 | Remove | Show scores in group settings and family group cards | Remove both entry points if retiring rankings. Preserve historical records. |

## Privacy, compatibility and features already hidden

| ID | Recommendation | Feature | Why or what to change |
|---|---|---|---|
| W153 | Keep | English and Turkish privacy notice, provider disclosure and contact | Keep it aligned with actual access, storage and deletion behavior. |
| W154 | Keep | Google data notice, account deletion requests and return to portal | Give families a clear route to help. |
| W155 | Keep | Access checks, account ownership transfer, replay protection and offline sync | These protect progress even when screens are simplified. |
| W156 | Keep | Older assignments, previous difficulty and historical scores | Keep readable while old clients remain in use. |
| W157 | Hide | Saved subgroups, group editor, drag and drop, move menu and ungrouped list | Already disabled. Keep hidden until schools request recurring groups. |
| W158 | Hide | Suggested subgroups, save as group and assign by subgroup | Already disabled. Individual selection covers the common case. |
| W159 | Remove | Unused activity feed, time charts and detailed session displays | Keep off the page. Review data retention separately before changing collection. |
| W160 | Remove | Unreferenced old dashboard copy and retired focus controls | Clean up only after checking old clients. Quiet focus is already absent from the current UI. |
