# SEVEN — Complete App Documentation & Launch Guide

Personal gym, physique, strength, nutrition, and running tracker for 2027.
Built as an installable, offline-first Progressive Web App (PWA) for Android using **plain HTML, CSS, and JavaScript** — zero frameworks, zero external libraries, zero servers, zero paid databases, and zero build tools.

---

## 1. Quick Snapshot

| Property | Value |
| --- | --- |
| App name | **SEVEN** (`SEVEN Gym Tracker`) |
| Total app size | **319.2 KB** across **17 files** (under 11% of the 3 MB budget, excluding user photos) |
| Database | IndexedDB `seven_db` (schema version **5**, **17 object stores**) |
| Backup format | `seven-backup-YYYY-MM-DD.json` (schema version **5**, imports `v1–v5`) |
| Service worker | `sw.js` (cache version **`seven-v6.0.0`**) |
| Hosting | GitHub Pages (HTTPS, relative `./` paths so it works under `/repo-name/`) |
| Target screen | Mobile-first Android (**360–430 px** wide, large 44–48 px touch targets, 5 bottom tabs) |
| Theme | Matte black `#0B0B0D`, cards `#16161A` / `#1E1E24`, borders `#26262E`, text `#F2F2F2`, muted `#A1A1AA`, gold `#FFD100` (muted `#B49B35`), Shield slate `#8493A3`, Recovery `#777980`, Missed neutral `#696970` with `×` (**no bright red or blue**) |
| Rest timer / boxing tick | **Intentionally removed** (use `+ Add exercise` for boxing or extras) |
| Sample/fake data | **None** in real `seven_db` (3:55 running best is a labeled reference only; 71 kg on 2027-01-01 is explicit historical start) |

---

## 2. Project File Structure

```text
7Gym/
├── index.html                  # App shell, skyline SVG header, bottom nav, modal & toast roots
├── styles.css                  # Full mobile-first dark theme, charts, heat map, photo overlay
├── manifest.webmanifest        # PWA install metadata (portrait, standalone, relative scope)
├── sw.js                       # Offline-first service worker (cache seven-v5.0.0 + update prompt)
├── icons/
│   ├── icon.svg                # Original sharp angular yellow 7 vector logo
│   ├── icon-192.png            # 192×192 PNG app icon
│   ├── icon-512.png            # 512×512 PNG app icon
│   └── icon-maskable-512.png   # 512×512 maskable safe-zone icon for Android launchers
├── js/
│   ├── defaults.js             # DB/backup v5, exercise plan, video links, skills, ranks, achievements
│   ├── dates.js                # Local-date helpers, scheduleHistory lookup, streaks, 48h window
│   ├── db.js                   # IndexedDB v5 wrapper (non-destructive v1→v5 migrations + Blob photos)
│   ├── backup.js               # Export/import v5 with Blob↔Base64 photo conversion & v1–v4 support
│   ├── progress.js             # PRs (5 core + recompute), completion %, coverage, monthly report, weight
│   ├── running.js              # Running pace/speed, legacy conversion, exact PRs, splits, trends
│   ├── step3.js                # Idempotent XP, streak ranks, 8 permanent achievements, comeback mission
│   ├── ui.js                   # Escaping, toasts, modals, accessible status chips (incl. Recovery/× Missed)
│   └── app.js                  # Mission-first Today, autosaved drafts, history edit/delete, all screens
├── tests/
│   ├── test-dates.mjs          # Automated Node.js test suite (isolated logic tests)
│   └── test.html               # Browser IndexedDB migration & logic test runner (seven_test_db)
├── SEVEN_build_guide.md        # Original build guide (kept updated to match the app)
└── SEVEN_APP_FEATURES.md       # This complete feature & launch document
```

---

## 3. Look, Branding, Images & Recommended Aspect Ratios

### Brand Assets (Built-in, Original Design)
- **App Icon & Header Mark (`icons/`):** Original sharp, angular yellow **`7`** on matte black `#0B0B0D` with a subtle diagonal searchlight shard and bevel cut. No third-party or copyrighted logos/artwork.
  - `icon.svg` (608 bytes) — scalable vector
  - `icon-192.png` (3.8 KB) — Android Chrome install & home screen
  - `icon-512.png` (11.5 KB) — splash screen & install prompt
  - `icon-maskable-512.png` (9.8 KB) — Android adaptive icon safe zone
- **Header Artwork (inline SVG in `index.html`):** Original dark layered city skyline silhouette with distant/foreground towers, soft yellow window specks, and a diagonal searchlight beam gradient.

### Color Palette
- Background: `#0B0B0D`
- Cards: `#16161A` / elevated `#1E1E24`
- Borders: `#26262E`
- Primary text: `#F2F2F2`
- Muted text: `#A1A1AA`
- Accent / Full / PR / 7-day avg: `#FFD100` (yellow-gold)
- Minimum: `#8E929B` (grey)
- Shield: `#3B82F6` (blue)
- Missed: `#D7263D` (red)

### User-Uploaded Screen Background Photos
You can upload a custom background image **per screen** in **Settings → Screen photos**:
- **Supported screens:** `Today`, `Workout`, `Progress`, `Journal`, `Skills`, `Protein`, `Running`
- **Automatic processing:** Resized client-side on an HTML5 `<canvas>` (max dimension **1080 px**) and compressed to **WebP targeting ~150 KB** (quality iteratively stepped down if needed).
- **Readability overlay:** Displayed full-screen (`z-index: 0`, `background-size: cover`, `background-position: center`) behind a dark overlay (`rgba(11, 11, 13, 0.62)`) with translucent header and cards (`backdrop-filter: blur(4px)`) so text and buttons stay crisp.
- **Recommended aspect ratio:**
  - **Best:** **`9:20`** (`1080 × 2400`) or **`9:19.5`** (`1080 × 2340`) — matches modern Android phones.
  - **Also great:** **`9:16`** (`1080 × 1920`).
  - **Avoid landscape (`16:9`)** — left/right edges get cropped on vertical phones.
  - Keep the main subject near the **center ~75–80%** so it stays visible behind the header and bottom navigation.

---

## 4. Navigation & Every Screen (Pages, Buttons & Actions)

### Global Chrome
- **Update available banner (top sticky):** Automatically appears when a new `sw.js` version installs. Button: **`Update`** (sends `SKIP_WAITING` and reloads cleanly).
- **Header:** Angular `7` logo, `SEVEN` title, live local date (`Day, DD Month YYYY`), and status pill (**`Offline ready`** / **`Offline mode`**).
- **Bottom navigation (5 tabs, large touch targets):**
  1. **`Today`**
  2. **`Workout`**
  3. **`Progress`**
  4. **`Journal`** (shows live yellow count badge when open 48h journal windows are unsaved)
  5. **`Settings`**

---

### Screen 1: Today (`Home`)
- **Comeback mission banner** *(conditional)*: Appears if yesterday was missed (or unmarked past day) and today isn't marked yet. Guides you to log one Full session or Bare minimum to bounce back.
- **Weekend Abs/Neck reminder** *(conditional, Saturday & Sunday only)*: Warns if **Abs** or **Neck** has not been logged this week (Mon–Sun). Button: **`Log now`** (jumps straight to Push B or Pull B).
- **Rank & XP card:**
  - Current rank title (e.g., **`Day One`**, **`Rookie`**, ..., **`Dark Knight`**) driven by **best historical show-up streak** (once unlocked, a rank is **never lost**; Shield freezes without adding).
  - Current **XP points** (`Full +10`, `Minimum +4`, `Journal +2`, `new PR +25`).
  - **`Next: <Rank> (<X> d left)`** + progress bar.
  - **Compact 4-rank preview row** showing only the **4 upcoming ranks** (before Rookie: `Rookie`, `Recruit`, `Fighter`, `Warrior`; after unlocking Fighter: `Warrior`, `Beast`, `Gladiator`, `Spartan`, etc.).
- **Backup reminder banner** *(conditional)*: Appears if never backed up or `≥ 30` days since last backup. Button: **`Settings`**.
- **Streak boxes:** **Show-up streak** and **Journal streak** side by side.
- **Today status card:**
  - **`Full`** (marks Full, opens 48h journal window; re-marking today never double-counts streak or resets `markedAt`).
  - **`Bare min`** (does **NOT** save anything — opens the **Bare Minimum page**).
  - **`Shield`** (opens modal requiring a **reason**; freezes streak).
- **Quick-launch 3-card strip:**
  - **`Protein`** (`today / target g`)
  - **`Running`** (`this week km`)
  - **`Skills`** (`unlocked / total`)
- **Open journals card** *(conditional)*: Lists **every** open 48-hour journal window (multiple days can be open at once) with live ticking countdown (`HHh MMm SSs`) and **`Write`** / **`Edit`** button.
- **Today's plan card:** Shows the scheduled session (Mon Push A → Sat Legs + Shoulders B, Sun stretch) with **`Open <Plan>`** button.

---

### Screen 2: Bare Minimum Page *(opened from `Bare min`)*
- **Nothing is saved to IndexedDB until you tap `Save`.**
- **One-sentence reason** input (required; pre-filled `"Sunday rest day"` on Sundays, editable).
- **Tick boxes:**
  - **Mon–Sat:** `Push-ups 2 × 20`, `Squats 2 × 30`, `Plank 1 minute`, `Pull-ups 1 easy set`.
  - **Sunday:** `Stretching with YouTube` (with one-tap link button from Settings) and `Stretching without video`.
- **Buttons:**
  - **`Cancel`** — discards draft and saves nothing.
  - **`Save`** — disabled until both a non-empty reason **and** at least 1 item are ticked. Stores reason + ticked items, visible later in the Calendar day-detail popup.

---

### Screen 3: Workout Log
- **Day type selectors:**
  - Group pills: **`Push`** | **`Pull`** | **`Legs`**
  - Variant buttons: **`A`** | **`B`** (defaults automatically to today's schedule: Mon Push A, Tue Pull A, Wed Legs+Shoulders A, Thu Push B, Fri Pull B, Sat Legs+Shoulders B)
- **Body weight today (kg, optional):** Right at the top of the workout log.
- **One box per muscle** with target sets listed.
- **Every exercise card includes:**
  - Name, last logged summary (`Last: ...`), and previous session cue (`Cue: ...`)
  - **`▶ Video`** button (exact YouTube timestamp link or search fallback)
  - **`✎`** button (paste your own YouTube link to override the default, with **`Use default`** revert button)
  - **`Skip`** / **`Undo`** button (top right — skipped exercises are dimmed/struck through and **excluded** from PR detection, working sets, last-session pre-fill, and weekly review)
  - Fast default inputs: **`Weight (kg)`**, **`Reps`**, **`Sets`** (same value for all sets)
  - **`Edit each set`** / **`Same for all sets`** toggle for per-set differences (with `×` to remove a set)
  - Optional per-exercise **`Note`** input
- **`More options (N)`** expandable list under each muscle box with one-tap **`+ Add`**.
- **Abs box (Thursday / Push B):** Two Chris Heria video buttons (**`Chris Heria 20 min`**, **`Chris Heria 30 min`**) + **`Abs video completed`** checkbox.
- **Bottom card:**
  - **`+ Add exercise`** button (modal with name, muscle box, weight, reps, sets, and **"Save to the list for future `<Group>` days"** checkbox) — also use this to log boxing or any extra move.
  - Optional **Tendon block (3 days/week)** checklist *(if enabled in Settings)*
  - Optional **`Session note`**
  - **`Save workout & mark Full`** — saves body weight (if entered), workout, runs automatic PR detection (including **single unbroken set** check for Pull-Up & Push-Up), marks today `Full`, opens 48h journal window, and shows PR count toast.
- **No rest timer** and **no boxing tick**.

---

### Screen 4: Progress
Four segmented sub-tabs: **`Calendar`** | **`PRs`** | **`Weight`** | **`Goals`**

1. **`Calendar`** (Year / Month / Week toggle):
   - **Year heat map** (with `←` / `→` year arrows): Gold = Full, Grey = Minimum, Blue = Shield, Red = Missed, dimmed = future. Legend shows yearly counts. Tap any day for a detail popup (status, shield reason, bare minimum reason & ticked items, workout, skipped count, PRs, journal best set).
   - **Month view (Mon–Sun)** with `←` / `→` month arrows and tap-for-details.
   - **Week view (Mon–Sun)** with `←` / `→` week arrows and a **short weekly review** (Full / Min / Shield / Missed counts, workouts, working sets, skipped count, PRs, journals saved).
2. **`PRs`:**
   - **5 Core PRs card:**
     - **Bench Press** (start `80 kg`)
     - **Squat** (start `125 kg`)
     - **Deadlift** (start `150 kg`)
     - **Pull-Up** (start `12 reps`, max reps in **one unbroken set**)
     - **Push-Up** (start `50 reps`, max reps in **one unbroken set**)
     - Tap any card to focus the PR graph on it.
     - **`+ Add PR`** button (no `Starts` button — starting values are already your exact current PRs).
   - **PR Graph:** Exercise selector dropdown, time range buttons (**`1M`**, **`2M`**, **`3M`**, **`6M`**, **`1Y`**), pure SVG line chart, and side-by-side comparison boxes (**`2 months ago`**, **`1 month ago`**, **`Now`**).
   - **PR history list:** Shows date, value (kg × reps or reps in 1 set), source (`From workout log` / `Manual entry`), and estimated 1RM (Epley formula) for weighted PRs.
3. **`Weight`:**
   - Summary boxes: **`Lowest`** | **`Current`** | **`Highest`** *(no First or Change, and no weight entry input here — body weight is logged at the top of Workout)*.
   - **7-day average SVG graph** (bold yellow 7-day rolling average line + grey daily weigh-in dots & dashed line).
   - **Recent entries list** (latest 20 weigh-ins with each day's rolling 7-day average).
4. **`Goals`:**
   - Month switcher (`←` / `→`).
   - Three sections: **Monthly goals**, **Fortnight 1 (`1–15`)**, and **Fortnight 2 (`16–month end`)**.
   - **`+ Add`** button, **`✎`** edit/delete button, and status buttons (**`Achieved`**, **`Partly`**, **`Missed`**) with a **one-line reason** modal.

---

### Screen 5: Protein *(separate tracker — does not affect gym streaks)*
- Header card showing **`today / target g`**, progress bar, **`Target: 115g`** button (editable), **`Grams`** + **`Food (optional)`** inputs, and **`+ Add protein`** button.
- History card with **`Weekly avg`**, **`Monthly avg`**, **`Target hit (days)`**, and a pure **daily SVG graph** with a dashed blue target reference line.
- **Today's entries** list with `×` delete button.

---

### Screen 6: Running *(separate tracker — does not affect gym streaks)*
- **Totals card:** Shows **`Week`** (Mon–Sun), **`Month`**, and **`Year`** km **separately** for each runner (**`Me`** and **`Brother`**). **`Names`** button edits runner names.
- **Log / Edit run form:** Runner selector, Date (`YYYY-MM-DD`), Distance (`km`), optional Time (`min`), **`Save run`** / **`Update run`** / **`Cancel`**.
- **Run history list:** Each run has **`✎`** edit and **`×`** delete buttons.

---

### Screen 7: Skills *(Section 8 — unlock/lock only)*
- **No rings, no reps, no streaks, no XP.**
- **15 default skills** across Balance, Push, Pull, Core, and Legs:
  - Balance: `Handstand`, `One-arm handstand`, `Handstand push-up`
  - Push: `Planche`, `One-arm push-up`
  - Pull: `Muscle-up`, `One-arm pull-up`, `Front lever`, `Back lever`
  - Core: `L-sit`, `V-sit`, `Dragon flag`, `Human flag`
  - Legs: `Pistol squat`, `Shrimp squat`
- Tap any skill to **unlock** (saves today's local date) or **re-lock**.
- **`+ Add skill`** button (name + category).
- Every skill has a **`▶`** YouTube form-search link and **`✎`** custom link button.

---

### Screen 8: Journal (48-Hour Window)
- Displays **Journal streak** and all currently **open 48-hour windows** with live ticking countdowns.
- Fields: **`Best set`**, **`What went right`**, **`What went wrong`**.
- Rules:
  - Window opens at `markedAt` and closes **exactly 48 hours later**.
  - Several days can be open at once.
  - Entry belongs to the **workout's date**, never the date typed.
  - Open windows **never** break the streak early.
  - Late notes after 48h are allowed and saved, but **do not restore the streak**.

---

### Screen 9: Settings
- **Links:** Sunday stretch YouTube URL + **`Save link`** (note points to per-card `✎` for exercise/skill video links).
- **Starting reference maxes:** Bench (`80 kg`), Squat (`125 kg`), Deadlift (`150 kg`) + **`Save maxes`**.
- **Tendon block (optional):** Toggle checkbox to show the 3-day/week tendon block inside Workout + **`Save tendon setting`**.
- **Backup & restore:** Shows last backup date (30-day reminder), **`Export backup`** (`seven-backup-YYYY-MM-DD.json`), and **`Import backup`** (validates JSON & schema, previews counts for every store, asks confirmation before replacing).
- **Screen photos (~150 KB WebP):** Upload / Change / Delete (`×`) a background photo for each of the 7 screens with live thumbnail preview and compressed KB size shown.
- **App info:** DB name (`seven_db`), version (`v4`), persistent storage grant status.

---

## 5. Exact Exercise Plan & Video Links

**Dips are completely removed.** Push B Chest is `Incline Bench Press 3`, `Flat Dumbbell Press 3`, `Seated Cable Pec Flye 2`.

- **Chest (`fGm-ef-4PVk`):** Bench Press `107s`, Incline Bench Press `153s`, Flat Dumbbell Press `215s`, Incline Dumbbell Press `256s`, Machine Chest Press `276s`, Cable Crossover `614s`, Seated Cable Pec Flye `649s`, Pec Deck `669s`.
- **Back (`jLvqKgW-_G8`):** Wide-Grip Pull-Up `166s`, Neutral-Grip Pull-Up `196s`, Wide-Grip Lat Pulldown `217s`, Neutral-Grip Pulldown `238s`, Half-Kneeling 1-Arm Pulldown `248s`, Meadows Row `388s`, 1-Arm Dumbbell Row `446s`, Chest-Supported Row `533s`, Cable Row `562s`, Wide-Grip Cable Row `576s`.
- **Shoulders (`SgyUoY0IZ7A`):** Lean-In Dumbbell Lateral `163s`, Dumbbell Overhead Press `325s`, Machine Shoulder Press `349s`, Cable Lateral Raise `477s`, Cable Y-Raise `533s`, Behind-the-Back Cuffed Lateral `546s`, Reverse Pec Deck `626s`, Rope Face Pull `661s`, Reverse Cable Crossover `718s`.
- **Biceps (`GNO4OtYoCYk`):** EZ Bar Curl `165s`, Dumbbell Preacher Curl `265s`, Incline Dumbbell Curl `320s`, Machine Preacher Curl `421s`, Bayesian Cable Curl `628s`, Standing Hammer Curl `786s`, Hammer Preacher Curl `855s`.
- **Triceps (`OpRMRhr0Ycc`):** Bar Pressdown `129s`, Overhead Cable Extension `193s`, Katana Extension `295s`, 1-Arm Overhead Extension `390s`, Skullcrusher `410s`, Smith JM Press `529s`, Close-Grip Bench `728s`.
- **Quads (`kIXcoivzGf8`):** Barbell Back Squat `119s`, Hack Squat `276s`, Pendulum Squat `307s`, Smith Squat `326s`, 45° Leg Press `350s`, Bulgarian Split Squat `574s`.
- **Glutes (`3ryh7PNhz3E`):** Machine Hip Thrust `230s`, Single-Leg Dumbbell Hip Thrust `260s`, Machine Hip Abduction `500s`, Walking Lunge `565s`, Smith Front-Foot-Elevated Lunge `622s`, 45° Back Extension `728s`.
- **Forearms (Tue/Fri), Neck (Fri, light & slow), Hamstrings/Calves, & all Skills:** YouTube search link (`https://www.youtube.com/results?search_query=NAME+proper+form`).
- **Abs (Thu):** Chris Heria 20 min (`https://www.youtube.com/watch?v=XgI_p8bKg78`) & 30 min (`https://www.youtube.com/watch?v=P1mInEK7BEU`).

---

## 6. Streak-Based Rank Ladder (Never Lost Once Unlocked)

| Best Streak | Rank |
| --- | --- |
| `< 7` days | **Day One** |
| `7` days | **Rookie** |
| `14` days | **Recruit** |
| `30` days | **Fighter** |
| `50` days | **Warrior** |
| `75` days | **Beast** |
| `100` days | **Gladiator** |
| `150` days | **Spartan** |
| `200` days | **Titan** |
| `250` days | **Vigilante** |
| `300` days | **Knight** |
| `365` days | **Dark Knight** |

---

## 7. IndexedDB Storage (`seven_db` v4)

All 14 object stores (migrated non-destructively `v1 → v2 → v3 → v4`):
`settings`, `days`, `workouts`, `journals`, `templates`, `photos`, `prs`, `weights`, `goals`, `protein`, `runs`, `customExercises`, `skills`, `customLinks`.

Backup export (`seven-backup-YYYY-MM-DD.json`) saves **all 14 stores** and validates/previews before importing. Old `v1`, `v2`, and `v3` backups still import cleanly.

---

## 8. What Makes This App Extraordinary (Advanced Features)

1. **Zero-dependency engineering:** Pure HTML/CSS/JS totaling just **246.9 KB** — loads instantaneously even on slow mobile data and works indefinitely with no third-party server or subscription to ever shut down.
2. **True offline-first PWA:** Relative `./` service worker caching (`sw.js`), automatic version detection with an **`Update available`** banner, and `navigator.storage.persist()` request to protect phone data from browser eviction.
3. **DST-safe local-date engine:** Never uses UTC to decide what day it is; parses local dates at `12:00:00` and calculates calendar differences safely across DST, month changes, and leap years.
4. **48-hour forgiving journal windows:** Supports multiple days open simultaneously with live ticking countdowns updated in-place without re-rendering form inputs.
5. **Non-destructive versioned migrations (`v1 → v4`) + backward-compatible backups:** Upgrading or restoring an old backup never deletes or corrupts historical records.
6. **In-browser WebP image compression:** Uploads shrink automatically to ~150 KB WebP via `<canvas>` right on the device — no cloud upload, no privacy leak, minimal IndexedDB footprint.
7. **Unbroken single-set PR intelligence:** Automatically distinguishes weight-based PRs (with Epley estimated 1RM) from bodyweight rep PRs (Pull-Up / Push-Up max single unbroken set, never total volume) and ignores skipped exercises.
8. **Pure SVG data visualizations:** Year heat map (365-day grid), PR progress graph, weight 7-day rolling average graph, and protein daily graph with target line — all rendered with zero charting libraries.
9. **Draft-safe Bare minimum page:** Prevents accidental streaks or empty logs by keeping state strictly in memory until both a reason and at least one item are checked.
10. **Fully isolated automated test suites:** `tests/test-dates.mjs` and `tests/test.html` verify core logic and real IndexedDB migrations using a separate `seven_test_db` so real user data is never touched.

---

## 9. How to Run Locally, Host on GitHub Pages & Install on Android

### A. Run & Test Locally on PC
1. Open PowerShell inside `c:\Users\Admin\Desktop\7Gym`.
2. Start a local server:
   ```powershell
   python -m http.server 8000 --bind 127.0.0.1
   ```
3. Open **http://localhost:8000** in your browser.
4. To run automated tests:
   - CLI logic suite: `node tests/test-dates.mjs`
   - Browser IndexedDB suite (`seven_test_db`): **http://localhost:8000/tests/test.html**

### B. Deploy to GitHub Pages (Free HTTPS Hosting)
1. Sign in to GitHub and create a **public** repository (e.g., `7gym`).
2. Upload the project files to the **root** of the repository:
   - `index.html`, `styles.css`, `manifest.webmanifest`, `sw.js`
   - `js/` folder (all 8 files)
   - `icons/` folder (all 4 files)
   *(You can also include `SEVEN_build_guide.md`, `SEVEN_APP_FEATURES.md`, and `tests/` if you want them backed up in the repo.)*
3. Go to **Settings → Pages**.
4. Under **Build and deployment → Source**, select **Deploy from a branch**.
5. Choose branch **`main`** and folder **`/ (root)`**, then click **Save**.
6. Wait 1–2 minutes. GitHub will publish your live HTTPS URL:
   ```text
   https://<your-github-username>.github.io/7gym/
   ```

### C. Install on Your Android Phone
1. Open your GitHub Pages URL in **Google Chrome** on Android.
2. Wait 2–3 seconds for the page to finish caching offline (you'll see **`Offline ready`** in the top-right header).
3. Tap Chrome's **`⋮` menu → Add to Home screen / Install app**.
4. Confirm **Install**. The sharp yellow **`7`** icon now appears on your home screen.
5. Open **SEVEN** from your home screen — turn on **Airplane mode** to confirm everything works fully offline (only YouTube links need internet).
6. **Future updates:** Whenever you upload updated files to GitHub, bump `CACHE_VERSION` in `sw.js`. When you open the app online, a yellow **`Update available`** banner will appear — tap **`Update`** and your app refreshes while keeping all saved IndexedDB data.
7. **Moving to a new phone:** Go to **Settings → Export backup**, save `seven-backup-YYYY-MM-DD.json` (e.g., Google Drive or WhatsApp to yourself), install SEVEN on the new phone, and use **Settings → Import backup**.
