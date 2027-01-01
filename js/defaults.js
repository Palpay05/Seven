/* SEVEN - Defaults, Exercise Plan, Video Links, Skills, XP & Badges (Final v3) */
(function (root) {
  'use strict';

  const DB_NAME = 'seven_db';
  const DB_VERSION = 5;
  const BACKUP_SCHEMA_VERSION = 5;
  const APP_VERSION = '5.0.0';
  const BACKUP_REMINDER_DAYS = 14;
  const JOURNAL_WINDOW_HOURS = 48;
  const JOURNAL_WINDOW_MS = JOURNAL_WINDOW_HOURS * 60 * 60 * 1000;
  const MAX_PHOTO_BYTES = 150000; // 150 KB decimal hard cap

  const RUN_CATEGORIES = ['Easy', 'Interval', 'Time trial', 'Endurance', 'Other'];
  const RUN_PR_DISTANCES = [400, 1000, 3000, 5000];
  const DEFAULT_RUN_TARGETS = { me: null, brother: null };
  const DEFAULT_RUN_PR_STARTS = { 400: null, 1000: null, 3000: null, 5000: null };
  const DEFAULT_RUN_REFERENCES = {
    me: null,
    brother: null
  };

  /* Permanent once-only achievements (Section 8 — no extra XP for badges) */
  const ACHIEVEMENTS = [
    { id: 'iron_will', name: 'Iron Will', description: '30 earned streak days' },
    { id: 'resilient', name: 'Resilient', description: 'First valid Full or Minimum after a missed scheduled day' },
    { id: 'personal_best', name: 'Personal Best', description: 'First genuine new strength PR beyond reference' },
    { id: 'perfect_week', name: 'Perfect Week', description: 'All planned sessions in a completed week marked Full' },
    { id: 'century_club', name: 'Century Club', description: '100 valid saved workout sessions' },
    { id: 'speed_demon', name: 'Speed Demon', description: 'Me reaches saved 1 km target with a verified run/split' },
    { id: 'the_analyst', name: 'The Analyst', description: '30 timely saved journals (distinct workout dates)' },
    { id: 'the_centurion', name: 'The Centurion', description: '100 earned streak days' }
  ];

  const DEFAULT_PROTEIN_TARGET = 115;
  const DEFAULT_RUNNERS = [
    { id: 'me', name: 'Me' },
    { id: 'brother', name: 'Brother' }
  ];

  const INITIAL_WEIGHT_ENTRY = {
    date: '2027-01-01',
    weight: 71,
    note: 'Starting weight'
  };

  const BARE_MINIMUM_MON_SAT = [
    'Push-ups 2 × 20',
    'Squats 2 × 30',
    'Plank 1 minute',
    'Pull-ups 1 easy set'
  ];

  const BARE_MINIMUM_SUNDAY = [
    'Stretching with YouTube',
    'Stretching without video'
  ];

  const ABS_VIDEOS = [
    { id: 'abs-20', label: 'Chris Heria 20 min', url: 'https://www.youtube.com/watch?v=XgI_p8bKg78' },
    { id: 'abs-30', label: 'Chris Heria 30 min', url: 'https://www.youtube.com/watch?v=P1mInEK7BEU' }
  ];

  const DEFAULT_MAXES = {
    bench: null,
    squat: null,
    deadlift: null
  };

  /* Five core PR definitions (initially unset on fresh installs; editable in Settings) */
  const CORE_PRS = [
    { key: 'bench', name: 'Bench Press', type: 'weight', unit: 'kg', defaultStart: null, matchRegex: /bench press/i },
    { key: 'squat', name: 'Squat', type: 'weight', unit: 'kg', defaultStart: null, matchRegex: /back squat|\bsquat\b/i },
    { key: 'deadlift', name: 'Deadlift', type: 'weight', unit: 'kg', defaultStart: null, matchRegex: /^deadlift\b/i },
    { key: 'pullup', name: 'Pull-Up', type: 'reps', unit: 'reps', defaultStart: null, matchRegex: /pull-?up/i },
    { key: 'pushup', name: 'Push-Up', type: 'reps', unit: 'reps', defaultStart: null, matchRegex: /push-?up/i }
  ];

  const DEFAULT_PR_STARTS = {
    bench: null,
    squat: null,
    deadlift: null,
    pullup: null,
    pushup: null
  };

  const DEFAULT_TENDON_BLOCK = {
    enabled: false,
    daysPerWeek: 3,
    items: [
      { id: 'tendon-1', name: 'Slow wrist curls', sets: 2, reps: '15' },
      { id: 'tendon-2', name: 'Dead hang', sets: 2, reps: '30s' },
      { id: 'tendon-3', name: 'Spanish squat / iso hold', sets: 2, reps: '30s' }
    ]
  };

  /* Step 3: XP (kept as points only) & Streak-based Ranks (never lost once unlocked) */
  const XP_RULES = {
    full: 10,
    minimum: 4,
    journal: 2,
    pr: 25
  };

  const RANKS = [
    { days: 7, name: 'Rookie' },
    { days: 14, name: 'Recruit' },
    { days: 30, name: 'Fighter' },
    { days: 50, name: 'Warrior' },
    { days: 75, name: 'Beast' },
    { days: 100, name: 'Gladiator' },
    { days: 150, name: 'Spartan' },
    { days: 200, name: 'Titan' },
    { days: 250, name: 'Vigilante' },
    { days: 300, name: 'Knight' },
    { days: 365, name: 'Dark Knight' }
  ];

  const PHOTO_SCREENS = [
    { id: 'today', label: 'Today' },
    { id: 'workout', label: 'Workout' },
    { id: 'progress', label: 'Progress' },
    { id: 'journal', label: 'Journal' },
    { id: 'skills', label: 'Skills' },
    { id: 'protein', label: 'Protein' },
    { id: 'running', label: 'Running' }
  ];

  /* Step 3: Skills list (Section 8 — no rings, no rep tracking, unlock/lock + date only) */
  const DEFAULT_SKILLS = [
    { id: 'sk-handstand', name: 'Handstand', category: 'Balance' },
    { id: 'sk-one-arm-handstand', name: 'One-arm handstand', category: 'Balance' },
    { id: 'sk-hspu', name: 'Handstand push-up', category: 'Balance' },
    { id: 'sk-planche', name: 'Planche', category: 'Push' },
    { id: 'sk-one-arm-pushup', name: 'One-arm push-up', category: 'Push' },
    { id: 'sk-muscle-up', name: 'Muscle-up', category: 'Pull' },
    { id: 'sk-one-arm-pullup', name: 'One-arm pull-up', category: 'Pull' },
    { id: 'sk-front-lever', name: 'Front lever', category: 'Pull' },
    { id: 'sk-back-lever', name: 'Back lever', category: 'Pull' },
    { id: 'sk-l-sit', name: 'L-sit', category: 'Core' },
    { id: 'sk-v-sit', name: 'V-sit', category: 'Core' },
    { id: 'sk-dragon-flag', name: 'Dragon flag', category: 'Core' },
    { id: 'sk-human-flag', name: 'Human flag', category: 'Core' },
    { id: 'sk-pistol-squat', name: 'Pistol squat', category: 'Legs' },
    { id: 'sk-shrimp-squat', name: 'Shrimp squat', category: 'Legs' }
  ];

  function ytAt(videoId, sec) {
    return 'https://www.youtube.com/watch?v=' + videoId + '&t=' + sec + 's';
  }

  function ytSearch(name) {
    const clean = String(name || '').replace(/\s*\([AS]\)\s*/g, ' ').trim();
    return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(clean + ' proper form');
  }

  /* Exact YouTube timestamp links map (Part B #2) */
  const DEFAULT_VIDEO_LINKS = {
    // Chest (fGm-ef-4PVk)
    'ex-bench': ytAt('fGm-ef-4PVk', 107),
    'ex-incline-bench': ytAt('fGm-ef-4PVk', 153),
    'ex-flat-db-press': ytAt('fGm-ef-4PVk', 215),
    'ex-incline-db-press': ytAt('fGm-ef-4PVk', 256),
    'ex-machine-chest-press': ytAt('fGm-ef-4PVk', 276),
    'ex-cable-crossover': ytAt('fGm-ef-4PVk', 614),
    'ex-seated-cable-flye': ytAt('fGm-ef-4PVk', 649),
    'ex-pec-deck': ytAt('fGm-ef-4PVk', 669),
    // Back (jLvqKgW-_G8)
    'ex-wide-pullup': ytAt('jLvqKgW-_G8', 166),
    'ex-neutral-pullup': ytAt('jLvqKgW-_G8', 196),
    'ex-wide-lat-pd': ytAt('jLvqKgW-_G8', 217),
    'ex-neutral-pd': ytAt('jLvqKgW-_G8', 238),
    'ex-hk-1arm-pulldown': ytAt('jLvqKgW-_G8', 248),
    'ex-meadows-row': ytAt('jLvqKgW-_G8', 388),
    'ex-1arm-db-row': ytAt('jLvqKgW-_G8', 446),
    'ex-chest-sup-row': ytAt('jLvqKgW-_G8', 533),
    'ex-cable-row': ytAt('jLvqKgW-_G8', 562),
    'ex-wide-cable-row': ytAt('jLvqKgW-_G8', 576),
    // Shoulders (SgyUoY0IZ7A)
    'ex-lean-in-db-lat': ytAt('SgyUoY0IZ7A', 163),
    'ex-db-ohp': ytAt('SgyUoY0IZ7A', 325),
    'ex-machine-ohp': ytAt('SgyUoY0IZ7A', 349),
    'ex-cable-lat-raise': ytAt('SgyUoY0IZ7A', 477),
    'ex-cable-y-raise': ytAt('SgyUoY0IZ7A', 533),
    'ex-btb-lat-raise': ytAt('SgyUoY0IZ7A', 546),
    'ex-rev-pec-deck': ytAt('SgyUoY0IZ7A', 626),
    'ex-rope-face-pull': ytAt('SgyUoY0IZ7A', 661),
    'ex-rev-cable-cross': ytAt('SgyUoY0IZ7A', 718),
    // Biceps (GNO4OtYoCYk)
    'ex-ez-curl': ytAt('GNO4OtYoCYk', 165),
    'ex-db-preacher-curl': ytAt('GNO4OtYoCYk', 265),
    'ex-incline-db-curl': ytAt('GNO4OtYoCYk', 320),
    'ex-machine-preacher': ytAt('GNO4OtYoCYk', 421),
    'ex-bayesian-curl': ytAt('GNO4OtYoCYk', 628),
    'ex-standing-hammer': ytAt('GNO4OtYoCYk', 786),
    'ex-hammer-preacher': ytAt('GNO4OtYoCYk', 855),
    // Triceps (OpRMRhr0Ycc)
    'ex-bar-pressdown': ytAt('OpRMRhr0Ycc', 129),
    'ex-oh-cable-ext': ytAt('OpRMRhr0Ycc', 193),
    'ex-katana-ext': ytAt('OpRMRhr0Ycc', 295),
    'ex-1arm-oh-ext': ytAt('OpRMRhr0Ycc', 390),
    'ex-skullcrusher': ytAt('OpRMRhr0Ycc', 410),
    'ex-smith-jm': ytAt('OpRMRhr0Ycc', 529),
    'ex-cg-bench': ytAt('OpRMRhr0Ycc', 728),
    // Quads (kIXcoivzGf8)
    'ex-squat': ytAt('kIXcoivzGf8', 119),
    'ex-hack-squat': ytAt('kIXcoivzGf8', 276),
    'ex-pendulum-squat': ytAt('kIXcoivzGf8', 307),
    'ex-smith-squat': ytAt('kIXcoivzGf8', 326),
    'ex-leg-press': ytAt('kIXcoivzGf8', 350),
    'ex-bulgarian-split': ytAt('kIXcoivzGf8', 574),
    // Glutes (3ryh7PNhz3E)
    'ex-machine-hip-thrust': ytAt('3ryh7PNhz3E', 230),
    'ex-sl-db-hip-thrust': ytAt('3ryh7PNhz3E', 260),
    'ex-hip-abduction': ytAt('3ryh7PNhz3E', 500),
    'ex-walking-lunge': ytAt('3ryh7PNhz3E', 565),
    'ex-smith-ffe-lunge': ytAt('3ryh7PNhz3E', 622),
    'ex-45-back-ext': ytAt('3ryh7PNhz3E', 728)
  };

  function getDefaultVideoUrl(id, name) {
    if (id && DEFAULT_VIDEO_LINKS[id]) return DEFAULT_VIDEO_LINKS[id];
    return ytSearch(name || id);
  }

  function ex(id, name, sets, defaultReps, tier, cue) {
    return {
      id: id,
      name: name,
      sets: sets,
      defaultReps: defaultReps,
      tier: tier || '',
      cue: cue || ''
    };
  }

  /* Updated Exercise Plan (Dips REMOVED, Flat DB Press in Push B, Forearms/Abs/Neck added) */
  const EXERCISE_PLAN = {
    push: {
      id: 'push',
      name: 'Push',
      muscles: [
        {
          id: 'chest',
          name: 'Chest',
          A: [
            ex('ex-bench', 'Bench Press (A)', 3, 6, 'A'),
            ex('ex-machine-chest-press', 'Machine Chest Press (S)', 3, 10, 'S'),
            ex('ex-seated-cable-flye', 'Seated Cable Pec Flye (S)', 3, 12, 'S')
          ],
          B: [
            ex('ex-incline-bench', 'Incline Bench Press (A)', 3, 6, 'A'),
            ex('ex-flat-db-press', 'Flat Dumbbell Press (A)', 3, 8, 'A'),
            ex('ex-seated-cable-flye', 'Seated Cable Pec Flye (S)', 2, 12, 'S')
          ],
          moreOptions: [
            ex('ex-incline-db-press', 'Incline Dumbbell Press', 3, 10),
            ex('ex-cable-crossover', 'Cable Crossover', 3, 12),
            ex('ex-pec-deck', 'Pec Deck', 3, 12)
          ]
        },
        {
          id: 'triceps',
          name: 'Triceps',
          A: [
            ex('ex-oh-cable-ext', 'Overhead Cable Extension (S)', 3, 12, 'S'),
            ex('ex-bar-pressdown', 'Bar Pressdown (A)', 3, 12, 'A')
          ],
          B: [
            ex('ex-skullcrusher', 'Skullcrusher (S)', 3, 10, 'S'),
            ex('ex-katana-ext', 'Katana Extension (A)', 2, 12, 'A'),
            ex('ex-cg-bench', 'Close-Grip Bench (A)', 2, 8, 'A')
          ],
          moreOptions: [
            ex('ex-smith-jm', 'Smith JM Press', 3, 10),
            ex('ex-1arm-oh-ext', '1-Arm Overhead Extension', 3, 12)
          ]
        },
        {
          id: 'abs',
          name: 'Abs (Thursday)',
          isAbsBox: true,
          A: [],
          B: [
            ex('ex-abs-video', 'Abs — Chris Heria video', 1, 1, '', 'Pick 20 min or 30 min below')
          ],
          moreOptions: []
        }
      ]
    },
    pull: {
      id: 'pull',
      name: 'Pull',
      muscles: [
        {
          id: 'back',
          name: 'Back',
          A: [
            ex('ex-wide-pullup', 'Wide-Grip Pull-Up (A)', 3, 8, 'A'),
            ex('ex-chest-sup-row', 'Chest-Supported Row (S)', 3, 10, 'S'),
            ex('ex-hk-1arm-pulldown', 'Half-Kneeling 1-Arm Pulldown (S)', 2, 12, 'S')
          ],
          B: [
            ex('ex-wide-lat-pd', 'Wide-Grip Lat Pulldown (S)', 3, 10, 'S'),
            ex('ex-cable-row', 'Cable Row (S)', 3, 10, 'S'),
            ex('ex-wide-pullup', 'Wide-Grip Pull-Up (A)', 2, 8, 'A')
          ],
          moreOptions: [
            ex('ex-neutral-pd', 'Neutral-Grip Pulldown (S)', 3, 10, 'S'),
            ex('ex-meadows-row', 'Meadows Row (S)', 3, 10, 'S'),
            ex('ex-wide-cable-row', 'Wide-Grip Cable Row (S)', 3, 10, 'S'),
            ex('ex-neutral-pullup', 'Neutral-Grip Pull-Up', 3, 8),
            ex('ex-1arm-db-row', '1-Arm Dumbbell Row', 3, 10)
          ]
        },
        {
          id: 'biceps',
          name: 'Biceps',
          A: [
            ex('ex-db-preacher-curl', 'Dumbbell Preacher Curl (S)', 3, 10, 'S'),
            ex('ex-bayesian-curl', 'Bayesian Cable Curl (S)', 3, 12, 'S')
          ],
          B: [
            ex('ex-ez-curl', 'EZ Bar Curl (A)', 3, 10, 'A'),
            ex('ex-hammer-preacher', 'Hammer Preacher Curl (S)', 2, 12, 'S'),
            ex('ex-machine-preacher', 'Machine Preacher Curl (S)', 2, 12, 'S')
          ],
          moreOptions: [
            ex('ex-incline-db-curl', 'Incline Dumbbell Curl', 3, 12),
            ex('ex-standing-hammer', 'Standing Hammer Curl', 3, 12)
          ]
        },
        {
          id: 'forearms',
          name: 'Forearms (Tue / Fri)',
          A: [
            ex('ex-wrist-curl', 'Wrist Curl', 3, 15),
            ex('ex-rev-wrist-curl', 'Reverse Wrist Curl', 2, 15)
          ],
          B: [
            ex('ex-farmers-carry', "Farmer's Carry", 3, 40),
            ex('ex-dead-hang', 'Dead Hang', 2, 45)
          ],
          moreOptions: []
        },
        {
          id: 'neck',
          name: 'Neck (Friday — light & slow)',
          A: [],
          B: [
            ex('ex-neck-curl', 'Neck Curl', 2, 15, '', 'Light and slow'),
            ex('ex-neck-ext', 'Neck Extension', 2, 15, '', 'Light and slow'),
            ex('ex-side-neck-raise', 'Side Neck Raise', 2, 15, '', 'Light and slow')
          ],
          moreOptions: []
        }
      ]
    },
    legs: {
      id: 'legs',
      name: 'Legs + Shoulders',
      muscles: [
        {
          id: 'quads',
          name: 'Quads',
          A: [
            ex('ex-squat', 'Barbell Back Squat (S)', 3, 6, 'S'),
            ex('ex-bulgarian-split', 'Bulgarian Split Squat (S)', 2, 10, 'S')
          ],
          B: [
            ex('ex-hack-squat', 'Hack Squat (S)', 3, 10, 'S')
          ],
          moreOptions: [
            ex('ex-pendulum-squat', 'Pendulum Squat (S)', 3, 10, 'S'),
            ex('ex-smith-squat', 'Smith Squat (S)', 3, 8, 'S'),
            ex('ex-leg-press', '45° Leg Press', 3, 10)
          ]
        },
        {
          id: 'glutes',
          name: 'Glutes',
          A: [
            ex('ex-walking-lunge', 'Walking Lunge (S)', 2, 12, 'S'),
            ex('ex-hip-abduction', 'Machine Hip Abduction (S)', 2, 15, 'S')
          ],
          B: [
            ex('ex-smith-ffe-lunge', 'Smith Front-Foot-Elevated Lunge (S)', 2, 10, 'S'),
            ex('ex-45-back-ext', '45° Back Extension (S)', 2, 12, 'S')
          ],
          moreOptions: [
            ex('ex-machine-hip-thrust', 'Machine Hip Thrust', 3, 10),
            ex('ex-sl-db-hip-thrust', 'Single-Leg Dumbbell Hip Thrust', 3, 12)
          ]
        },
        {
          id: 'hamstrings_calves',
          name: "Hamstrings & calves (coach's additions)",
          A: [
            ex('ex-seated-leg-curl', 'Seated Leg Curl', 3, 12),
            ex('ex-standing-calf', 'Standing Calf Raise', 3, 15)
          ],
          B: [
            ex('ex-deadlift', 'Deadlift', 3, 4),
            ex('ex-standing-calf', 'Standing Calf Raise', 3, 15)
          ],
          moreOptions: [
            ex('ex-rdl', 'Romanian Deadlift', 3, 8),
            ex('ex-lying-leg-curl', 'Lying Leg Curl', 3, 12)
          ]
        },
        {
          id: 'shoulders',
          name: 'Shoulders',
          A: [
            ex('ex-db-ohp', 'Dumbbell Overhead Press (A)', 3, 8, 'A'),
            ex('ex-cable-lat-raise', 'Cable Lateral Raise (S)', 3, 15, 'S'),
            ex('ex-rev-pec-deck', 'Reverse Pec Deck (S)', 3, 15, 'S')
          ],
          B: [
            ex('ex-cable-y-raise', 'Cable Y-Raise (S)', 3, 15, 'S'),
            ex('ex-btb-lat-raise', 'Behind-the-Back Cuffed Lateral (S)', 2, 15, 'S'),
            ex('ex-rev-cable-cross', 'Reverse Cable Crossover (S)', 3, 15, 'S')
          ],
          moreOptions: [
            ex('ex-lean-in-db-lat', 'Lean-In Dumbbell Lateral', 3, 15),
            ex('ex-machine-ohp', 'Machine Shoulder Press', 3, 10),
            ex('ex-rope-face-pull', 'Rope Face Pull', 3, 15)
          ]
        }
      ]
    }
  };

  function flattenVariant(groupKey, variant) {
    const group = EXERCISE_PLAN[groupKey];
    const list = [];
    group.muscles.forEach(function (m) {
      (m[variant] || []).forEach(function (item) {
        list.push({ id: item.id, name: item.name, muscle: m.id, sets: item.sets, defaultReps: item.defaultReps, unit: 'kg' });
      });
    });
    return list;
  }

  const DEFAULT_TEMPLATES = {
    pushA: { id: 'pushA', group: 'push', variant: 'A', name: 'Push A', focus: 'Chest, triceps', exercises: flattenVariant('push', 'A') },
    pullA: { id: 'pullA', group: 'pull', variant: 'A', name: 'Pull A', focus: 'Back, biceps, forearms', exercises: flattenVariant('pull', 'A') },
    legsA: { id: 'legsA', group: 'legs', variant: 'A', name: 'Legs + Shoulders A', focus: 'Quads, glutes, hams/calves, shoulders', exercises: flattenVariant('legs', 'A') },
    pushB: { id: 'pushB', group: 'push', variant: 'B', name: 'Push B', focus: 'Chest, triceps, abs', exercises: flattenVariant('push', 'B') },
    pullB: { id: 'pullB', group: 'pull', variant: 'B', name: 'Pull B', focus: 'Back, biceps, forearms, neck', exercises: flattenVariant('pull', 'B') },
    legsB: { id: 'legsB', group: 'legs', variant: 'B', name: 'Legs + Shoulders B', focus: 'Quads, glutes, hams/calves, shoulders', exercises: flattenVariant('legs', 'B') },
    rest: { id: 'rest', group: 'rest', variant: '', name: 'Rest (Stretch)', focus: 'Sunday stretch', exercises: [] }
  };

  const DEFAULT_WEEK_SCHEDULE = { 1: 'pushA', 2: 'pullA', 3: 'legsA', 4: 'pushB', 5: 'pullB', 6: 'legsB', 0: 'rest' };

  const DEFAULT_SETTINGS = {
    id: 'main',
    userName: '',
    primaryRunnerId: 'me',
    sundayStretchUrl: '',
    proteinTarget: DEFAULT_PROTEIN_TARGET,
    runners: [{ id: 'me', name: 'Me' }, { id: 'brother', name: 'Brother' }],
    lastBackupDate: null,
    maxes: { bench: null, squat: null, deadlift: null },
    prStarts: { bench: null, squat: null, deadlift: null, pullup: null, pushup: null },
    photoVisibility: 35,
    cardOpacity: 65,
    overlayDarkness: 65,
    showWallpaper: true,
    lowPerfMode: false,
    runTargets: { me: null, brother: null },
    runPrStarts: { 400: null, 1000: null, 3000: null, 5000: null },
    runReferences: {
      me: null,
      brother: null
    },
    recoveryRuleStartDate: null,
    highestRankDays: 0,
    weekSchedule: { 1: 'pushA', 2: 'pullA', 3: 'legsA', 4: 'pushB', 5: 'pullB', 6: 'legsB', 0: 'rest' },
    tendonBlock: {
      enabled: false,
      daysPerWeek: 3,
      items: DEFAULT_TENDON_BLOCK.items.map(function (item) {
        return { id: item.id, name: item.name, sets: item.sets, reps: item.reps };
      })
    },
    persistentStorageRequested: false
  };

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  root.SevenDefaults = {
    DB_NAME: DB_NAME,
    DB_VERSION: DB_VERSION,
    BACKUP_SCHEMA_VERSION: BACKUP_SCHEMA_VERSION,
    APP_VERSION: APP_VERSION,
    BACKUP_REMINDER_DAYS: BACKUP_REMINDER_DAYS,
    JOURNAL_WINDOW_HOURS: JOURNAL_WINDOW_HOURS,
    JOURNAL_WINDOW_MS: JOURNAL_WINDOW_MS,
    MAX_PHOTO_BYTES: MAX_PHOTO_BYTES,
    RUN_CATEGORIES: RUN_CATEGORIES,
    RUN_PR_DISTANCES: RUN_PR_DISTANCES,
    DEFAULT_RUN_TARGETS: DEFAULT_RUN_TARGETS,
    DEFAULT_RUN_PR_STARTS: DEFAULT_RUN_PR_STARTS,
    DEFAULT_RUN_REFERENCES: DEFAULT_RUN_REFERENCES,
    ACHIEVEMENTS: ACHIEVEMENTS,
    DEFAULT_PROTEIN_TARGET: DEFAULT_PROTEIN_TARGET,
    DEFAULT_RUNNERS: DEFAULT_RUNNERS,
    INITIAL_WEIGHT_ENTRY: INITIAL_WEIGHT_ENTRY,
    BARE_MINIMUM_MON_SAT: BARE_MINIMUM_MON_SAT,
    BARE_MINIMUM_SUNDAY: BARE_MINIMUM_SUNDAY,
    ABS_VIDEOS: ABS_VIDEOS,
    DEFAULT_MAXES: DEFAULT_MAXES,
    CORE_PRS: CORE_PRS,
    DEFAULT_PR_STARTS: DEFAULT_PR_STARTS,
    DEFAULT_TENDON_BLOCK: DEFAULT_TENDON_BLOCK,
    XP_RULES: XP_RULES,
    RANKS: RANKS,
    PHOTO_SCREENS: PHOTO_SCREENS,
    DEFAULT_SKILLS: DEFAULT_SKILLS,
    DEFAULT_VIDEO_LINKS: DEFAULT_VIDEO_LINKS,
    getDefaultVideoUrl: getDefaultVideoUrl,
    ytSearch: ytSearch,
    EXERCISE_PLAN: EXERCISE_PLAN,
    DEFAULT_TEMPLATES: DEFAULT_TEMPLATES,
    DEFAULT_WEEK_SCHEDULE: DEFAULT_WEEK_SCHEDULE,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    clone: clone
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
