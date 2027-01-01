# SEVEN — Build Guide for Google Antigravity Pro (v3)

**Authoritative implementation specification for the next upgrade.** This replaces the old v2 build guide's staged prompts. SEVEN is already built; this is an in-place improvement, not a new website or a rewrite. Baseline: the existing documented offline-first PWA, IndexedDB `seven_db` v4 (14 stores), service worker `seven-v4.3.0`. Verify those against the actual repo before editing. The current repo and saved records are authoritative for data and implementation details; this guide is authoritative for the requested upgrade behavior. If documentation disagrees with current code, preserve working existing features unless explicitly changed here.

## 0. Product goal, constraints and work order

SEVEN is my personal Android gym tracker for 2027. My priority is going to the gym consistently, logging what I actually did, improving strength, physique, running and skills, and not letting one missed workout spoil my progress. I usually log AFTER a muscle group or session, not during rests. The app must feel premium, focused, fast and lightweight; it is not a social platform or a general productivity system.

**Non-negotiable:**

- Plain HTML, CSS, JavaScript, original hand-written SVG icons/charts, no frameworks, libraries, build tools, paid services, servers, cloud accounts or analytics.
- Keep the current GitHub Pages-compatible, offline-first, installable Android PWA with relative paths; existing `manifest.webmanifest`, service worker, icons, skyline and branding.
- Existing app assets reportedly total 246.9 KB (verify on source). Keep shipped app assets well below **3 MB excluding user photos**, preferably near current size. Do not add needless assets.
- Keep all user data and settings, including custom plans/exercises/links, all gym logs, dates, weights, PRs, XP, historical ranks, shields, journals, goals, protein, runs, skills, photos, tendon preference and backups. Non-destructive migrations only. Never delete or reseed the real database.
- No fake/demo workouts, runs, streaks or PRs in real data. Existing explicit starting reference values remain references, not fabricated sessions.
- Keep the existing five bottom tabs: Today, Workout, Progress, Journal, Settings. Protein, Running and Skills remain secondary screens via Today quick links. New features go inside existing screens, not additional permanent tabs.
- No rest timer, GPS tracking, map SDK, live location, boxing tick, meal planner, calorie prescriptions, social features, leaderboards, mandatory video playback, external font downloads or image packs bundled into the app.
- Use local calendar dates (not UTC); preserve the 48-hour journal system. A scheduled recovery day is valid and does not require exercise. Do not reward unsafe effort, excessive training or ignoring pain/illness.
- Upgrade the existing project in place; do not modify a live deployment or wipe any data. The user has approved the layout/feature changes described here. Ask only if a genuinely consequential ambiguity remains after inspecting the source.

**Work order:**

1. Inspect `index.html`, `styles.css`, `manifest.webmanifest`, `sw.js`, current `js/` modules, exercise defaults, tests and existing DB/backup contracts. Record existing tests and asset size. Reuse existing functions/components and preserve customizations.
2. Implement safe persistence, date/schedule/status rules, workout draft/history and running metrics first; add tests before/alongside the logic.
3. Polish Today, Workout, Progress, Running, Journal and Settings; retain all remaining working screens and functions.
4. Implement achievements, monthly report, optional RIR, coverage and the remaining enhancements; test on real-size mobile viewports and offline.
5. Verify old records/migrations and backups; bump service worker cache version; update the implementation/launch documentation and report what changed, test results, asset size and remaining limitations.

Do not stop at a design proposal. Implement the complete upgrade described below, while keeping the app simple.

## 1. Visual design — original SEVEN black and yellow

The current app screenshots are the visual reference: dark photographic wallpaper, near-black translucent panels, restrained golden/yellow accent, bottom navigation, system typography, original angular yellow 7 icon. Keep the identity recognizable. The goal is refinement, not a visually different app.

| Token                   | Value     | Usage                                                                                                                             |
| ----------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Background              | `#0B0B0D` | Base surfaces, fallback behind photos                                                                                             |
| Card                    | `#16161A` | Main panels                                                                                                                       |
| Elevated card           | `#1E1E24` | Inputs, nested panels (use sparingly)                                                                                             |
| Border                  | `#26262E` | Thin low-contrast outlines/dividers                                                                                               |
| Primary text            | `#F2F2F2` | Labels and main text                                                                                                              |
| Secondary text          | `#A1A1AA` | Supporting information; maintain legibility                                                                                       |
| Brand accent            | `#FFD100` | Selected indicators, primary CTA, important numbers, Full status and PRs                                                          |
| Muted gold              | `#B49B35` | Soft accent borders/secondary progress indicators                                                                                 |
| Success                 | `#22C55E` | Small success check/icon only; never large saturated panels. Use muted sage `#6FA783` for subtle success text or tint when needed |
| Minimum                 | `#8E929B` | Grey status with label or dash                                                                                                    |
| Shield                  | `#8493A3` | Muted slate/steel, with shield icon                                                                                               |
| Scheduled recovery      | `#777980` | Neutral outline/desaturated fill with recovery label                                                                              |
| Missed                  | `#696970` | Dark neutral cell, crossed icon/outline and explicit Missed text; **no bright red**                                               |
| Future / not applicable | `#26262E` | Very subdued; never interpreted as Missed                                                                                         |

- No bright red panels, blue blocks, purple gradients, rainbow gamification, neon glow, or overly colorful chart series. Do not introduce an unrelated theme. Gold is the only strong accent; use it intentionally, not for every selected segment or card. Neutral missed state still has a clear X/icon/label; distinguish statuses with shape/label as well as color.
- Refine the large yellow segmented buttons in the screenshots: dark common rail, active item has a gold text/underline or thin gold outline and subdued tint. Use solid yellow with black text for the one primary CTA; no wall of yellow buttons. Backup and missed reminders should be dark/neutral with small amber indicator, not bright red bordered banners.
- Retain original logo and header art. Keep background wallpapers per screen; no new athlete imagery or decorations. Do not embed copyrighted photos in public repo; user-selected local photos stay local.
- Use default system stack, e.g. `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`. No external fonts. Main heading 26–28px/700–800; numbers 28–36px/700 (tabular numerals); section headings 16–18px/600–700; body 14–16px/400–500; secondary labels 12–13px; input text >=16px; buttons 14–16px/600. Use clear contrast over photos. No unnecessary uppercase paragraphs or excessive tiny text.
- Mobile layout at 360, 390 and 430 CSS px: consistent 16px outer gutter, 12–16px panel radius, 8/12/16/24px spacing rhythm; interactive targets at least 44px, preferably 48px. Center the app shell on desktop without changing mobile design. Primary actions reachable with one hand. Respect `env(safe-area-inset-bottom)` and top insets; scrolling content must not be covered by fixed bottom nav or action bar. Avoid body-level horizontal scrolling.
- Use non-blocking, brief status toasts; no attention-grabbing popups for routine actions. Clear focus states, accessible labels, `aria-live` status messages, keyboard support and reduced-motion behavior. Charts/heat map have text summaries and labels accessible without color perception.
- Preserve dark wallpaper overlay default about 62%; add adjustable per-screen or global darkness (45–85%, e.g. Low/Default/High or slider), with readable near-opaque cards. Keep cards clean with restrained blur, and offer Low-performance mode in Settings to turn off `backdrop-filter`, shadows/animations and expensive effects without hiding content. Reduced-motion respected automatically.

## 2. Today — mission first

Make the main action obvious without scrolling at the common phone viewport. Recommended reading order after compact logo/date/offline header:

1. **Today's mission**: scheduled session (Push A etc.), short muscles, completion status and prominent `Start workout` / `Resume workout` (draft exists) / `Review workout` (saved) CTA. If a recovery day, show `Scheduled recovery` and optional `Log recovery note` or deliberate `Log extra workout`. Do not demand exercise on recovery.
2. **This week's consistency**: Full completed vs planned sessions, small percentage/progress bar, 7-day Mon–Sun status strip; tap to open week review. Explain Minimum/Shield/Recovery separately.
3. **Streak + rank/XP**, compact two-column cards, short rank progress and collapsible next-four-ranks; journal streak visible but secondary. Retain current rank titles and XP values.
4. Secondary `Bare minimum` and `Shield` actions (see §3); do not allow marking Full from a blank button or misleadingly equate attendance with completion.
5. Compact Protein, Running, Skills shortcuts: today protein/target, own weekly km, skills unlocked/total. One tap; no extra fixed tabs.
6. Open 48-hour journals: all open windows with live countdown and Write/Edit. If one is near expiry, show a small inline notice under primary mission, without pushing workout off screen.
7. Conditional comeback mission, optional weekend Abs/Neck reminder and backup reminder; comeback may appear immediately under mission when relevant. Backup reminder keeps the 30-day rule but uses compact neutral card or inline row; no large red border. In settings retain full reminder, export and last date.
8. Achievements preview (latest only; open collection under Progress → Goals or a small link from rank card).

If Today is already Full, display saved session summary and clear Review/Edit. Keep the live date, Offline ready/Offline mode and update banner. Do not add placeholder or invented usage data.

## 3. Consistency, schedule, recovery and journal

### Schedule and historical rules

Keep the existing default week:
| Mon | Tue | Wed | Thu | Fri | Sat | Sun |
| --- | --- | --- | --- | --- | --- | --- |
| Push A | Pull A | Legs + Shoulders A | Push B | Pull B | Legs + Shoulders B | Recovery / optional stretch |

Add Settings → Weekly schedule, editable Mon–Sun using existing templates or Rest/Recovery. User can choose one planned session per day; preserve exercise templates and default behavior. Changes take effect prospectively (today/next week explicitly chosen); never retroactively change a completed historical week's denominator or reclassify past saved statuses. Save schedule effective dates / small day snapshots as necessary, including a rule activation date for new recovery behavior. Historical days before upgrade retain prior semantics; do not fabricate day entries to migrate. Option to reset to default must be confirmed and affect future plans only.

| Status                  | Meaning                                                                                                                    | Show-up streak / XP                            |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Full                    | User explicitly saves a valid, actually performed session; skipped exercises can coexist; no credit for blank/prefill only | +1 / +10 once per local date                   |
| Minimum                 | User explicitly saves valid Bare Minimum checklist (including Sunday stretching with or without YouTube)                   | +1 / +4 once per local date, opens 48h journal |
| Shield                  | **Only for sick or injured**; reason required                                                                              | Freeze, +0                                     |
| Missed                  | Past training day (including unmarked Sunday) with no Full/Minimum/Shield mark                                             | Reset current streak; +0                       |
| Unmarked today / future | Not due or day not ended                                                                                                   | Not a miss and no penalty                      |

_Note (updated):_ Sunday is a training day for streaks (stretching saved on the Bare Minimum page counts as Minimum: +1 streak, +4 XP, and opens the 48-hour journal; an unmarked Sunday counts as Missed after the day ends). Weekly completion is **Full out of 6 workouts** (Mon–Sat), with Sunday stretch shown separately. The following UI controls are hidden (code and data preserved): RIR, satisfaction score, session duration, run splits, run category, runner compare view, and weekly schedule editor.

- Show status labels and counts separately; a scheduled recovery is neither Full, Minimum, Shield nor Missed. Scheduled recovery is not an obligatory daily checklist. An unmarked Sunday before upgrade is interpreted using the old rules, not silently converted.
- No separate second Full credit for multiple sessions on one day. Record actual additional/extra workouts, but count Full once for XP/streak. An extra session on a scheduled recovery day may be logged and explicitly marked Full (earned training day), without increasing planned-week completion numerator. Voluntary recovery/stretch alone is a recovery note, not XP or a streak increment. Preserve all legacy Sunday Minimum and manual Full entries; label historical manual attendance-only records as legacy/manual where source is known rather than deleting or falsifying them. Going forward, Full requires valid completed workout save; if an attendance-only action is retained, make it distinct, optional, and not Full/XP/PR. Do not create a new complicated attendance module.
- Current show-up streak counts earned Full/Minimum dates, frozen by shield/recovery, reset by actual missed scheduled day. Highest historical rank stays unlocked. Keep old valid unlock dates and rank thresholds. Use labels such as “earned training days” rather than pretending freeze days add to the count.
- Completion percentage = planned training dates with Full / total planned training dates for selected week, 0–100%. Show numerator and denominator; exclude recovery and extras from both. For current week show the full-week target and distinct future cells. If no planned days, show “No planned workouts” rather than 0% or divide by zero. Show Minimum, Shield, missed, recovery and unmarked counts separately; Shield is excused for streak but not falsely counted as a completed planned session. A user must be able to see that a shield is not a missed workout. If adding an adjusted score, label denominator explicitly; default is the same planned completion metric everywhere.
- Comeback mission triggers after losing a streak due to a missed scheduled training day, including when recovery days intervene. Offer next eligible day's normal session or optional bare minimum; clear on successful Full/Minimum. No guilt text, forced streak restart or rank loss; earning “Resilient” is once, not repeatedly farmable.
- Enforce idempotent state transitions: repeat save/re-mark same day must not duplicate XP or journal windows. Minimum upgraded to Full replaces +4 with +10 (net +6), not +14. On edits/deletion recalculate derived data from actual saved records, preserve genuine permanent unlocks; destructive actions require confirmation. Preserve original `markedAt` when re-saving/editing the same valid day; do not reopen expired journal windows. Only explicit new valid past-day entries use clearly documented historical-date behavior; see §4.
- Preserve existing `dates.js` DST-safe local calendar helpers (never use UTC date strings for local day); validate date math across month/year/leap boundaries.

### Bare Minimum

- Keep existing dedicated page and required one-sentence reason plus at least one actual checked item. Tapping Bare min must not register anything. Cancel/back discards and stores nothing (different from Workout draft autosave); Save only after valid inputs.
- Preserve the existing optional training-day checklist: Push-ups 2 × 20; Squats 2 × 30; Plank 1 minute; Pull-ups 1 easy set. These are optional suggestions, not a requirement to finish all items. Let user choose a feasible activity and log what was actually done; keep each tick visible later in calendar.
- For scheduled recovery show optional stretch with/without user-set YouTube link, prefilled editable reason if desired; save as recovery note rather than forcing Minimum. If sick, injured, in sharp pain or advised to rest, offer Shield or recovery, not a challenge. No minimum workout is necessary just to protect a streak.
- Do not expand bare minimum into a daily burden.

### Journal

- Preserve exactly 48 hours from valid day's `markedAt`, multiple simultaneous windows, live countdown, workout-date association, and late notes saved without restoring a streak.
- Only valid Full/Minimum days earn a journal opportunity; no obligation from scheduled recovery, Shield or attendance-only. Keep all legacy windows and history. Open windows must never prematurely break journal streak.
- Keep fields Best set, What went right, What went wrong. Add optional 1–5 session satisfaction rating with clear labels (e.g. 1 rough, 3 okay, 5 excellent); optional field may be left blank. One-tap rating, no emoji animation or extra forms.
- Optional summary aggregate satisfaction in monthly report only if entries exist. +2 journal XP once for an eligible timely saved journal; repeat or late edits don't farm XP. Respect current streak semantics for historic data and avoid resetting `markedAt`.
- After a valid workout save, show unobtrusive `Write journal` and dismiss buttons; not mandatory.

## 4. Workout log — fast, complete and safe

Keep the existing Push/Pull/Legs + A/B layout, exact saved plan, muscle boxes, exercises, target sets, videos, user-defined links, Skip/Undo, More options, Add exercise, Abs checkbox, tendon option, session note and body weight. No rest timer or boxing tick.

### Compact interaction

- Show scheduled session and completion progress e.g. 2/5 exercises confirmed. Default to the day's plan; let the user deliberately switch plan and warn before discarding an existing draft. Do not conflate template defaults or prefilled data with performed sets.
- Each muscle box: heading and completed/total or working-set count; show compact cards. Each card: exercise name, target, previous valid non-skipped result and optional cue, quick simple Weight/Reps/Sets row, small `Confirm logged` action for the group's post-session workflow, video link, Skip/Undo and an overflow/More area for custom video link, advanced per-set edit, note and optional RIR. Keep all meaningful functions one or two taps away; don't force per-set taps or rest-time usage.
- Retain existing `Same for all sets` and `Edit each set` modes. Simple entry records same numbers for working sets; advanced entry supports differing weights/reps, adding/removing sets, optional RIR and explicit completion. Support bodyweight and time-based exercises (e.g. dead hang/Farmer's Carry duration where appropriate) without requiring fabricated weights or reps. Use optional duration input with unit and explicit actual data; preserve existing legacy entries.
- RIR = reps in reserve, optional user estimate (integer 0–5 with “5+” if desired, or blank). No forced failure target, no auto-suggested extra weight, no ranking for pushing harder. Default blank.
- Body weight optional at top (kg); do not silently prefill and record a new measurement. Display last measurement as hint; only save if user enters/confirms actual value. Existing 71 kg dated 2027-01-01 is a historical explicit reference, never reinsert if deleted.
- Keep fast last-session prefill: use last **confirmed, valid, non-skipped** session values, visibly labeled as suggestions until confirmed. Never create actual sets/PR or award Full from untouched placeholders. Allow explicitly confirming identical last numbers with one tap after the user actually does the session.
- Confirmed exercise cards collapse to one-line summary (exercise, total sets, best set) with expand/edit button; next unconfirmed card receives focus/scroll only when user taps confirmation, no auto-jump that disrupts input. Muscle group summary visible. Skipped cards show neutral “Skipped” + Undo, no red. Expand all available if desired.
- Keep video `▶` button (exact timestamp/current saved user override; revert to default), skip, substitutions and Add exercise. More options allows `Swap` or `Add`; swapped-out exercise visibly categorized and not counted; substitute inherits correct muscle/target unless user changes. Do not overwrite template unless explicitly “Save for future [Group]”; existing custom exercise list stays.
- Optional actual session duration (minutes or hh:mm) and optional session note. No always-running timer, no rest timer. Duration not mandatory and not inferred from app open time.
- Session save footer: `Save workout & mark Full` primary, review total confirmed exercises/working sets/skips before final save. Bottom-fixed/sticky only if it leaves room for nav and inputs; use normal footer on tiny screens/keyboard. If unconfirmed or invalid entries remain, identify them and let user correct or explicitly skip/omit; never silently save phantom sets. Valid actual records can be partial with intentional skips; Full means user completed/logged their chosen workout, not perfect set compliance. Require at least one genuinely confirmed positive actual exercise/set or meaningful logged performed timed/Abs/extra activity. If none, offer Minimum, Shield, or cancel instead of Full.
- Atomic transaction when possible across workout/day/weight/PR/achievement state; update UI only after DB save succeeds. Prevent duplicate submissions. If failure, keep draft and show actionable message.

### Workout drafts, history and editing

- Autosave current Workout draft locally into IndexedDB (debounced, e.g. 400–800ms after input, immediately on change/navigation/visibility hide when possible), keyed by local training date and session/template or stable draft ID. Draft includes added/swapped/skipped exercise choices, inputs, explicit confirmations, session note/duration and optional entered weight (not yet a weigh-in). No draft data counts toward stats, XP or actual logs. Store only active drafts/unfinished sessions, not duplicated historical snapshots for every keystroke.
- On return after closing/reopening, Today CTA shows Resume if a draft exists. Reopen correct date/template; older drafts clearly labeled and can be resumed or discarded with confirmation. Explicit discard clears the draft only. Saving successfully clears only committed draft. No data silent loss on refresh, route switch, cache update or failed storage.
- Add Workout history accessible from Workout (small history action) and Progress calendar day detail. List chronological session date, template, exercises/sets, duration if known and PR indicators; search/filter by date or group if simple. Details show confirmed sets, notes, skipped/substitutions and date. Add Edit and Delete with confirmation; edit in existing compact form, preserving stable workout IDs/date and original created/marked time when appropriate. Do not overwrite another session when editing (support additional sessions when user explicitly adds one).
- Successful correction changes derived working-set totals, coverage, weekly score, PR history, charts and current day status. Recompute workout-derived PRs based on valid saved sessions (manual PRs and starting references remain intact). Avoid dangling PR references; don't award XP twice on edit; if deleting the last valid workout behind a new Full status, prompt to remove/change that status and reconcile XP/journal eligibility without destroying journal text. Historical manual Fulls without linked workout (legacy) are preserved and labeled.
- Historical log date editable with explicit date selection only (local dates, no future session dates); preserve existing data. New historical entries should use a clearly recorded creation time and workout date; do not retroactively create a fresh timely journal opportunity after the original day’s allowable window or farm XP/PR. Use existing legacy behavior where valid and document decision in completion report.
- User's logs are authoritative; do not change workout program, replace favorite exercises, auto-change target sets or enforce coaching assumptions.

### Exercise defaults (retain existing exact plan and links)

**Push**

| Muscle    | Push A                                                                    | Push B                                                                            | More options                                      |
| --------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------- |
| Chest     | Bench Press (A) 3, Machine Chest Press (S) 3, Seated Cable Pec Flye (S) 3 | Incline Bench Press (A) 3, Flat Dumbbell Press (A) 3, Seated Cable Pec Flye (S) 2 | Incline Dumbbell Press, Cable Crossover, Pec Deck |
| Triceps   | Overhead Cable Extension (S) 3, Bar Pressdown (A) 3                       | Skullcrusher (S) 3, Katana Extension (A) 2, Close-Grip Bench (A) 2                | Smith JM Press, 1-Arm Overhead Extension          |
| Abs (Thu) | —                                                                         | Chris Heria 20 min (`XgI_p8bKg78`) or 30 min (`P1mInEK7BEU`)                      | —                                                 |

**Pull**

| Muscle                   | Pull A                                                                                 | Pull B                                                                     | More options                                                                                                  |
| ------------------------ | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Back                     | Wide-Grip Pull-Up (A) 3, Chest-Supported Row (S) 3, Half-Kneeling 1-Arm Pulldown (S) 2 | Wide-Grip Lat Pulldown (S) 3, Cable Row (S) 3, Wide-Grip Pull-Up (A) 2     | Neutral-Grip Pulldown (S), Meadows Row (S), Wide-Grip Cable Row (S), Neutral-Grip Pull-Up, 1-Arm Dumbbell Row |
| Biceps                   | Dumbbell Preacher Curl (S) 3, Bayesian Cable Curl (S) 3                                | EZ Bar Curl (A) 3, Hammer Preacher Curl (S) 2, Machine Preacher Curl (S) 2 | Incline Dumbbell Curl, Standing Hammer Curl                                                                   |
| Forearms                 | Wrist Curl 3, Reverse Wrist Curl 2                                                     | Farmer's Carry 3, Dead Hang 2                                              | —                                                                                                             |
| Neck (Fri, light & slow) | —                                                                                      | Neck Curl 2, Neck Extension 2, Side Neck Raise 2                           | —                                                                                                             |

**Legs + Shoulders**

| Muscle                                 | Legs A                                                                           | Legs B                                                                                   | More options                                                     |
| -------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Quads                                  | Barbell Back Squat (S) 3, Bulgarian Split Squat (S) 2                            | Hack Squat (S) 3                                                                         | Pendulum Squat (S), Smith Squat (S), 45° Leg Press               |
| Glutes                                 | Walking Lunge (S) 2, Machine Hip Abduction (S) 2                                 | Smith Front-Foot-Elevated Lunge (S) 2, 45° Back Extension (S) 2                          | Machine Hip Thrust, Single-Leg Dumbbell Hip Thrust               |
| Hamstrings, calves (coach's additions) | Seated Leg Curl 3, Standing Calf Raise 3                                         | Deadlift 3, Standing Calf Raise 3                                                        | Romanian Deadlift, Lying Leg Curl                                |
| Shoulders                              | Dumbbell Overhead Press (A) 3, Cable Lateral Raise (S) 3, Reverse Pec Deck (S) 3 | Cable Y-Raise (S) 3, Behind-the-Back Cuffed Lateral (S) 2, Reverse Cable Crossover (S) 3 | Lean-In Dumbbell Lateral, Machine Shoulder Press, Rope Face Pull |

Exercises and sets are editable in Settings.

Reference maxes (editable, not working weights): bench 80, squat 125, deadlift 150 kg.

Existing current implementation is authoritative for any customized exercise names, schedule, video links, target sets and preferences. No dips. Retain Thursday Abs videos (20 min `XgI_p8bKg78`, 30 min `P1mInEK7BEU`) and completion checkbox, Tuesday/Friday Forearms, Friday Neck, optional 3 days/week Tendon block, and weekend Abs/Neck reminders (non-blocking, no pressure during recovery). Preserve YouTube timestamp mappings and per-exercise/skill overrides, with search fallback when no specific URL exists. User can log boxing or any extra move via Add exercise; no boxing tick.

## 5. Progress — calendar, PRs, weight and goals

Keep four existing segments: Calendar | PRs | Weight | Goals. Keep Year / Month / Week sub-switcher within Calendar. Restyle both tab rails with dark controls and muted gold indicator, not multiple solid yellow bars.

### Responsive heat map, week view and detail

- Fix existing screenshot problem: the clipped year heat map has a large horizontal white scrollbar. On mobile, render a whole-year overview as **12 compact month heat-map tiles**, two columns at narrow widths (e.g. 360px), three if space and readability allow. Each mini-month shows month name, correct weekdays/alignment, individual status marks or cells, tiny non-color cues, and month count. Tap a tile (large accessible target) to open the readable Month grid; no requirement to tap tiny individual cells in year overview. Keep year arrows. On desktop a full 53×7 layout is optional only when it genuinely fits, no body overflow. Do not silently cut off weeks or use a bright scrollbar.
- Month view: 7-column Mon–Sun grid and month navigation; statuses Full (gold), Minimum (muted grey), Shield (slate), Recovery (neutral outline), Missed (neutral with x), future/subdued. Visible legend with counts (including Recovery), status label in day popup, accessible date/status label. Tap day to see records; ensure target sizes and spacing.
- Week: Mon–Sun strip, planned vs completed score (§3), counts of Full, Minimum, Shield, Missed, Recovery, future; workouts/working sets/skipped/journals/PRs. Show clear total and denominator, not just XP. A user can open any day and review/edit saved session/history, reason, recovery note and journal. No changes to historical saved records just to make a graph look better.
- Add **muscle-group coverage** in weekly review, expandable. Per primary muscle group: planned target working sets from that week's schedule snapshot, actual valid confirmed non-skipped sets, number of logged sessions, optional non-set activities (Abs video, tendon etc.) separately. Bar or compact rows, neutral/gold, no medical judgment or red alerts. Count each working set once under its configured primary muscle; do not double count exercise or count skipped/untouched prefill. Custom exercises/substitutions use assigned group; unknown group stays “Other”; disclose the rule. Show missing coverage neutrally, not as a mandate to do more. Target sets are user-defined program references, not prescriptions.
- Monthly report, within Progress: total sessions, planned completion, full/minimum/recovery/shield/missed counts, working sets, notable true PRs, journal count, optional satisfaction average, running and protein summary (separate categories). Compare previous month if available; empty states rather than fake numbers. One simple summary panel, no new tab or giant charts; no extra database duplicates for reports.

### PRs, Weight, Goals

- Keep 5 core PRs and existing graphs/ranges: Bench Press reference 80 kg, Squat 125 kg, Deadlift 150 kg, Pull-Up 12 reps in one unbroken set, Push-Up 50 reps in one unbroken set. Preserve current saved/reference values if edited. Reference values are not working weights or seeded exercise logs. `+ Add PR`, manual vs workout source, history, Epley estimated 1RM for weighted sets (label estimate), graph exercise selector, 1M/2M/3M/6M/1Y and 2 months ago/1 month ago/Now comparison. No PRs from skipped or draft/unconfirmed sets; pull/push count a single actual unbroken set never total across sets. Ties don't mint XP; no pressure to max out.
- Weight: current documented UI has Lowest / Current / Highest, 7-day rolling average SVG + individual dots, latest 20 entries with rolling average. Preserve those, optional date range. No new weight entry outside workout; existing values kept. Avoid treating bodyweight changes as successes/failures.
- Goals: preserve monthly and fortnight (1–15, 16–end) with Achieved/Partly/Missed, reason and editing/deletion. No red color for missed. Add a compact Achievements link/collection (see §8) and editable running target link if useful; no duplicate data.

## 6. Running — performance rather than just kilometres

Retain existing Me and Brother independent editable runner names, existing runs, week/month/year totals, edit/delete, optional time, separate from gym streak/XP. User's personal goal: 1 km in 3:00; previously reported best 3:55, **reference only**, not a fabricated dated run. Do not seed a historical run/achievement. Display the prior reported reference if no actual recorded PR, clearly labeled, editable/removable; once valid recorded PRs exist show recorded best and keep reference separate if needed. Make target editable in Settings/Running. Default target 180 seconds for Me; other runner can set own target or leave blank.

### Layout

1. Header with compact Me / Brother switcher (editable names), optional Compare link. Own metrics default to Me. No extra tab in bottom navigation.
2. 1 km goal card: verified recorded best or clearly tagged reference; target, seconds remaining (max(0,best-target)), progress with neutral gold and “No measured 1 km yet” if absent. Reaching a self-set target gets a restrained check/achievement; not a demand to attempt max effort.
3. Compact weekly distance, average pace, runs this month and best verified time, with Month/Year totals retained. Range selector Week/Month/Year; no mixed runner totals unless explicitly compared. Compare view shows separate totals, pace and records for the two runners, no ranking or competitive XP.
4. Primary `+ Log run` opens quick inline or modal form. Short history list with details, edit/delete and optional filter; expandable rather than cramming all controls into dashboard.
5. Simple SVG weekly/monthly distance and, when timed runs exist, pace trend or a 1 km PR trend. Accessible text and date labels; support empty and one-point datasets. Keep seven-day/week data simple and no chart library.

### Run entry and data rules

- Runner, local date, distance km, optional time fields **minutes AND seconds**, optional run category (Easy, Interval, Time trial, Endurance, Other); optional notes. Date and positive distance required, future dates rejected. Time omitted is valid, stored null, not 0 and not an imaginary pace. If entered, minutes integer >=0 and seconds integer 0–59, combined >0; show actionable errors. Use integer seconds and integer distance meters internally or documented equivalent; preserve legacy km/time values on import. For old decimal minutes use verified conversion to seconds; never assume a legacy field unit without inspecting actual source.
- Provide quick presets 400m / 1km / 3km / 5km and manual distance. Do not auto-generate a split time or pace.
- Pace seconds/km = durationSeconds / distanceKm (format rounded total seconds as m:ss, carrying 59.5s into next minute); speed km/h = distanceKm × 3600 / durationSeconds (1–2 decimals). Show pace and speed live when input valid; untimed run displays “—”. Aggregate pace = total seconds of timed runs / total km of those same timed runs, not an average of individual paces or using untimed distance; total distance includes untimed entries. Same for aggregate speed. Use local Monday–Sunday week, real calendar months/years; per-runner derived only.
- Optional split timing: expandable `Add measured split`, distance (meters/km) and actual duration; validate positive, within total distance/time when supplied, non-overlapping/ordered if recording multiple segments, clearly indicate measured not inferred. Keep it optional; no GPS and no forced split entry. A 1 km time from a longer run counts only if a genuine measured 1 km split is explicitly recorded or the user logs the measured distance separately without double-counting total distance. Do not derive 1 km PR from average pace, estimated splits or round arbitrary distances to match categories.
- Records: fastest explicitly measured 400m, 1km, 3km, 5km full-distance runs or validated exact measured splits. Compare times within same distance and runner; lower is better; use exact integral meter targets; no untimed PR. Display best, date/source, optional reference separate, previous verified best and delta. Ties do not create new record. New PR only from valid recorded times, derived on edit/delete; distance/time has priority over category so user needn't choose Time trial for a genuine record. Running PRs do not earn gym XP (separate module).
- Save, edit and delete existing/new run records with stable IDs, explicit confirmation for delete, data validation and failure messages. Recalculate totals, graph and PRs immediately without rewriting other runner's data. Show Me/Brother history independently. Legacy runs keep original data and no invented times/categories/splits. Ensure old `runs` store and backups still work.
- Keep it simple; no stopwatch requirement, no GPS, no maps, no wearables, no network health sync.

## 7. Protein, Skills and settings of existing features

### Protein

Preserve today grams/target (editable existing default 115g), optional food label, +Add protein, deletion/edit if already available, weekly/monthly averages, target-hit days and daily chart. No gym streak impact, calorie targets, dieting prescriptions, macro calculators or food image scanning. Present data neutrally; no guilt for a missed target. Keep accessible compact controls, user-entered quantities, zero/network-free operation.

### Skills

Retain unlock/lock only, unlock date, custom skill, original categories Balance/Push/Pull/Core/Legs and default 15 skills: Handstand, One-arm handstand, Handstand push-up, Planche, One-arm push-up, Muscle-up, One-arm pull-up, Front lever, Back lever, L-sit, V-sit, Dragon flag, Human flag, Pistol squat, Shrimp squat. Keep video search and editable custom links on each skill. No extra skill rep tracker, rings, skill XP or streak. Visual polish: dark card/list, muted outlined locked state, small yellow check for unlocked.

### Settings

Retain all existing settings and user overrides: Sunday stretch link, editable starting reference maxes, tendon toggle, backup/restore, screen photos, app info/persistent storage status. Add Weekly schedule, wallpaper darkness, Low-performance mode, running target (possible shortcut to Running), actual storage usage and compact About/version. Do not hide existing settings. Each setting autosaves or has distinct save action using existing UX; verify persisted after reload. Confirm irreversible actions.

## 8. Gamification — subtle and earned

Keep existing XP (Full +10, Minimum +4, timely Journal +2, each genuine new strength PR +25) and existing rank ladder. Never reward extra workouts/volume/duration, untimed estimated records, pain/illness defiance, or daily weigh-in/protein/running. No randomized loot, leaderboard, virtual currencies or unnecessary animations.

| Earned best streak | Rank        |
| ------------------ | ----------- |
| Under 7            | Day One     |
| 7                  | Rookie      |
| 14                 | Recruit     |
| 30                 | Fighter     |
| 50                 | Warrior     |
| 75                 | Beast       |
| 100                | Gladiator   |
| 150                | Spartan     |
| 200                | Titan       |
| 250                | Vigilante   |
| 300                | Knight      |
| 365                | Dark Knight |

Ranks remain permanently unlocked once earned; combine any prior persisted highest rank and new valid streak so upgrades don't erase rank. Keep current XP safe/idempotent; if existing implementation derives points, ensure a correction/import doesn't double-count. Once-only earned achievements with persisted stable IDs and unlock date, no extra XP for badges:

| Achievement   | Verified criterion                                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Iron Will     | Best valid show-up streak reaches 30 earned days                                                                                            |
| Resilient     | First valid Full/Minimum after a missed scheduled training day (comeback completed)                                                         |
| Personal Best | First genuine new validated strength PR beyond existing reference (not reference/fake entry)                                                |
| Perfect Week  | All scheduled training dates in a completed week are valid Full, at least 1 planned day (scheduled rest does not break it)                  |
| Century Club  | 100 valid saved workout sessions, excluding drafts (dedupe IDs)                                                                             |
| Speed Demon   | Me reaches saved 1 km goal using actual recorded run/split; no legacy reference grant                                                       |
| The Analyst   | 30 genuine saved journals (count distinct workout dates, eligible timely only for this badge or clearly label if all saved; default timely) |
| The Centurion | Best valid show-up streak reaches 100 earned days                                                                                           |

- Unlock only when actual persisted records meet the stated criterion, never using illustrative data. On upgrade evaluate historical data when reliable; label date as historical if derivable, or earned-on evaluation date (no fabricated backdated event). Preserve legacy permanent unlocks, no repeated toasts after reload/import. For user corrections, recompute current progress but retain previously genuine permanent rank/badge history; if a record is explicitly corrected as invalid, allow transparent reconciliation without silently deleting unrelated history.
- Show latest achievement near rank card; full collection expandable in Progress → Goals. Locked badges grayscale/dark, unlocked gold detail + small check; consistent icon style using existing inline SVG/no icon library. Tiny static SVG/simple CSS; no big assets.
- Brief 150–250ms restrained animation or one feedback toast for new rank/PR/achievement, honors prefers-reduced-motion and Low-performance mode. No flashing or loud effects.
- Weekly mission tied to actual planned sessions (e.g. “Complete this week's planned sessions”), simple progress no extra settings/XP and no pressure to sacrifice planned rest. Monthly report §5 links to achievements, records and comeback.

## 9. Storage, photos, offline, backup and data integrity

### WebP wall photos (keep seven screen slots)

Today, Workout, Progress, Journal, Skills, Protein, Running. Preserve existing photo blobs and previews/settings. Per-screen upload/change/delete, live thumbnail and KB size. Use only user-selected local files. Accept portrait 9:16, 9:19.5, 9:20 and other valid photos without stretching; `background-size:cover`, center (optional simple focal-position setting); account for taller screens with natural cropping. Preserve current opacity fallback.

- Hard target per processed photo: **<=150,000 bytes (150 KB decimal)**. Existing compliant WebP (<=150,000 bytes, sensible dimensions, orientation decodes correctly) must be stored unchanged when possible, not recompressed. Respect orientation, preserve aspect ratio, do not upscale. On other uploads start with dimensions bounded by **1080px width and 2400px height**, not “maximum dimension 1080px”; use 720px width or lower resolution fallback if needed. Iterate quality and then shrink dimensions until <=150,000 bytes, with validation of actual blob size/type, no forced PNG fallback mislabeled WebP. If cannot create compliant photo, show error and preserve previous one. Small-text posters may lose detail; preview before replace if simple.
- Store one WebP Blob per screen in IndexedDB (no Base64 in live UI/storage; use Base64 only when needed by existing JSON backup format). Avoid cache duplication for user photos, load only active wallpaper and small setting thumbnails when needed; release old Blob URLs on screen switch/replace/delete after safe use; don't eagerly decode all full size. Use existing user-selected originals, no bundled background photos.
- Show app's static asset size measured from shipped app files in docs, actual total photo bytes and count, DB record counts, estimated origin usage/quota via `navigator.storage.estimate()` when available. Clearly label estimate vs measured photos. Request persistent storage, show status; not a guarantee against OS/browser clearing. Keep a 30-day backup reminder.
- Seven photos alone at 150 KB each = at most 1.05 MB raw; 246.9 KB documented baseline shell + that = roughly 1.30 MB before DB/cache/metadata. Keep assets <3 MB excluding personal photos; aim smaller. Don't claim installation or memory size precisely; PWA quota/overhead differs from raw assets. Avoid expensive blur/animations on low-end devices.

### Persistence, migrations and backups

- Inspect existing v4 stores: settings, days, workouts, journals, templates, photos, prs, weights, goals, protein, runs, customExercises, skills, customLinks. Prefer additive compatible fields/settings; if new store/index/semantic format requires schema bump, migrate v4→v5 non-destructively and retain old v1/v2/v3/v4 paths. Never drop/recreate real DB. Use versioned backup schema consistent with actual implementation (include schedule history, drafts if user wants unfinished work preserved, status metadata, achievement unlocks, journal rating, run new fields, duration/RIR etc.). Use stable IDs, no duplicate XP. If using new stores, update every export/import/preview/verification function and docs. Unknown missing fields are handled gracefully with safe defaults. Old record meaning retained.
- Backup remains one `seven-backup-YYYY-MM-DD.json` with all data/settings/photos and current added fields/stores. Include all existing data; migration/restore validates shape/version, types/bounds/photo payload, previews counts and confirms BEFORE replacing. Perform transactionally when possible; if failure do not destroy live data; show error and preserve previous records. Import older v1 through v4 backups and current backup. Allow a pre-import backup/export and test roundtrip. No automatic external upload; export local file.
- Use `navigator.storage.persist()` best effort, keep existing data independent of service worker cache. New app update uses app cache version, offers `Update available`, preserves drafts/saves first, then activation/reload. Remove only obsolete SEVEN app-shell caches after activation and successful cache install; don't clear IndexedDB or unrelated browser caches. Ensure all needed files cached with relative paths; no network needed for core screens; YouTube links work when online.
- UI performance: use event delegation where suitable, debounce draft writes, avoid re-rendering inputs on live journal countdown (existing in-place approach); batch reads/transactions, lazy-load history/charts, SVG/CSS only. Avoid raw user text injection (existing escapes, use textContent/escaped templates), validate safe video URLs without autoplay, no sensitive data sent anywhere.

## 10. Implementation and acceptance testing

Use existing source structure rather than rewriting it. Likely touch `styles.css`, `index.html`, `js/defaults.js`, `dates.js`, `db.js`, `backup.js`, `progress.js`, `step3.js`, `ui.js`, `app.js`, `sw.js` and tests. If separating lightweight pure running/schedule logic into one local module improves maintainability, ensure cached by service worker and documented. Keep deployment simple; no new runtime dependencies. Add/extend test fixtures only in isolated `seven_test_db` or pure unit tests, never real DB.

### Required functional tests

- Preserve all old v4 data; migrate realistic v1/v2/v3/v4 fixtures including custom exercises/links, photos, ranks, journal windows and runs; roundtrip backup with new fields; malformed backup must not replace real data. Test explicit failed writes, repeated saves and no duplicate XP/results.
- Recovery and schedule: default Sun recovery normal, no +XP/streak day, no miss or journal; week may span month/year; Shield frozen; current/future not Missed; planned day missed resets, comeback after intervening recovery, Minimum valid only on Save, Cancel nothing; Full requires actual logged session, legacy manual Full preserved. Schedule edit effective prospectively, past results unchanged, zero planned and 5/6 example = 83% (round display). Full vs attendance/empty draft not conflated; additional session doesn't increase score/day XP twice. Minimum→Full net +6. Journal windows remain exactly 48h with simultaneous entries, old edits/lates don't reopen.
- Drafts: create/edit, close or navigate, resume unchanged (including Skip, per-set edits, optional RIR, substitutes, bodyweight and notes); failed save keeps draft; successful save clears draft, no false working sets/PRs. Unconfirmed prefill doesn't count. Group/variant change safe. History edit/delete recompute derived totals and PRs; no dangling/duplicate records. Pull-Up/Push-Up PRs single unbroken confirmed set, not aggregate; skipped excluded.
- Running: 1km in 3m55s = 3:55/km, approx 15.32 km/h; 1km in 3m00s = 3:00/km, 20 km/h. Omitted time totals distance only, 0/invalid/negative rejected appropriately, seconds constrained 0–59; pace formatting carries into minutes correctly; aggregate pace uses only timed runs; dates/runner split totals correct. Existing legacy decimal minutes convert using actual schema, no invented seconds. Exact measured PR per distance, no inferred 1km from 5km average. Me/Brother isolated. Edits/deletes update charts/records; empty/one data point valid.
- Achievements: unlock once based on actual records, persist after reload/export/import, no fake badges, no XP for run/skill/protein/recovery; no mandatory goals for missed/illness. Reduced motion and low-performance mode disable decoration.
- Photos: already compliant WebP not recompressed, other photo converted locally <=150000 bytes, invalid file/oversize handling keeps old photo, aspect ratio and orientation preserved, delete/replacement release resources, export/import retains actual image. Offline no external fetch for core/stored photos.
- Verify current app's complete features still work: 7 photo slots, all 5 core PRs, default/overridden YouTube links, Abs/Neck reminders, tendon option, Skills, Protein, Goals, all 5 nav tabs, date/weight graph, backup and update banner, no sample data or rest timer.
- Responsive visual checks: 360×800, 390×844, 430×932 and centered desktop; scroll top/bottom with/without keyboard (device/emulation if available); readable overlay, no body-level horizontal overflow, year heat map all months visible without white horizontal scrollbar, no buttons/text obscured by fixed nav, clear controls with touch target >=44px, no unintended bright red or rainbow color. Use real screen and/or screenshots if available, not only CSS assumptions.
- Run `node tests/test-dates.mjs` and existing/new pure logic tests; browser `tests/test.html` on isolated DB (serve locally, do not test destructively on production). Offline test in airplane-mode/devtools: reload core screens, log/edit a draft and workout/runs, reload saved data. Test service worker update with old cache and actual persisted DB. If unable to run a test, say so precisely and provide steps; do not pretend verification.

### Launch and deployment

- Serve locally from project root with `python -m http.server 8000 --bind 127.0.0.1` if useful; open `http://localhost:8000`, tests at `/tests/test.html`. Use isolated test database only.
- Keep GitHub Pages relative assets and manifest scope (repository subpath), update service-worker cache revision and app version; deploy only when user does so or explicitly authorizes it. On Android open hosted HTTPS app in Chrome, install/add to home screen, ensure Offline ready, airplane-mode test. Updates via banner retain data; export backup before update as precaution. No app store/build tooling needed.
- Update `SEVEN_APP_FEATURES.md` to match actual upgraded implementation (not claims about unimplemented ideas). Keep this revised guide as the authoritative product requirements. Document any implementation-specific changes, schema and old backup compatibility.
- Final report: summarize completed changes by screen, tests actually run/pass/fail, actual pre/post app asset KB and photo limits, DB/backup/schema/cache version and migration impact, edge cases fixed, remaining limitations, and exact local/phone verification steps. Do not claim code was tested on Android unless it actually was.

## 11. Antigravity execution prompt (copy into chat after replacing/adding this guide)

Read this entire guide, inspect the existing SEVEN repository, and implement every approved change in place. The app already works and contains user data. Do not rebuild or reset it. Follow the work order and acceptance criteria above; preserve all existing features except expressly updated behavior. Prioritize gym consistency and fast post-session logging, keep the existing black/yellow brand and restrained monochrome athlete wallpapers. No bright red, rainbow visuals, GPS, rest timer or unnecessary dependencies. Implement actual working logic and non-destructive data migrations, not just UI mockups. Make the mobile experience excellent; fix the clipped year heat map, simplify Today, compress workout cards, add autosave/history/coverage and editable schedule, improve the running tracker with verified timing/pace and per-runner goals, add permanent achievements and weekly/monthly reports, and optimize local photo storage and offline performance. Keep the current five bottom tabs and all previous data. Run the tests and report what genuinely works and what remains. Do not deploy or overwrite user backups without authorization.
