/* SEVEN - Main Application (Guide v3: Mission-first, Drafts, History, Running Pro, Achievements, Blob Photos) */
(function () {
  'use strict';

  const D = window.SevenDefaults;
  const Dates = window.SevenDates;
  const DBMod = window.SevenDB;
  const Backup = window.SevenBackup;
  const Prog = window.SevenProgress;
  const Run = window.SevenRunning;
  const S3 = window.SevenStep3;
  const UI = window.SevenUI;

  const db = DBMod.createDB(D.DB_NAME, D.DB_VERSION);

  const state = {
    tab: 'today',             // today | workout | progress | journal | settings | baremin | protein | running | skills | history
    progressSub: 'calendar',  // calendar | prs | weight | goals
    calendarView: 'year',     // year | month | week
    selectedYear: null,
    selectedMonthKey: null,
    selectedWeekAnchor: null,
    selectedGoalsMonth: null,
    prSelectedExercise: 'Bench Press',
    prRangeDays: 365,
    runRunnerId: 'me',
    runCompare: false,
    runRange: 'month',        // week | month | year
    showLogRunForm: false,
    editingRunId: null,
    todayKey: Dates.toLocalDateKey(),
    settings: null,
    templates: {},
    days: {},
    journals: {},
    workouts: [],
    prs: [],
    weights: [],
    goals: [],
    protein: [],
    runs: [],
    customExercises: [],
    skills: [],
    customLinks: {},
    photos: {},
    drafts: [],
    achievementsMap: {},
    scheduleHistory: [],
    selectedJournalDate: null,
    workoutDraft: null,
    editingWorkoutDate: null, // null when logging today, or YYYY-MM-DD when editing historical workout
    expandedMoreOptions: {},
    expandedCoverage: false,
    expandedAchievements: false,
    rankExpanded: false,
    bareMinDraft: null,
    persistentGranted: false,
    waitingSW: null,
    countdownTimer: null,
    draftSaveTimer: null,
    activePhotoObjectUrl: null,
    activePhotoScreen: null,
    savingWorkout: false
  };

  function getScheduleOpts() {
    return {
      scheduleHistory: state.scheduleHistory,
      weekSchedule: (state.settings && state.settings.weekSchedule) || D.DEFAULT_WEEK_SCHEDULE,
      recoveryRuleStartDate: (state.settings && state.settings.recoveryRuleStartDate) || state.todayKey
    };
  }

  function isValidHttpUrl(str) {
    if (!str) return false;
    try {
      const u = new URL(str);
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch (e) {
      return false;
    }
  }

  function getVideoUrlFor(id, name) {
    if (id && state.customLinks && state.customLinks[id]) return state.customLinks[id];
    return D.getDefaultVideoUrl(id, name);
  }

  function applyVisualPreferences() {
    const pv = (state.settings && Number.isFinite(Number(state.settings.photoVisibility)))
      ? Math.max(10, Math.min(70, Number(state.settings.photoVisibility)))
      : 35;
    const co = (state.settings && Number.isFinite(Number(state.settings.cardOpacity)))
      ? Math.max(40, Math.min(95, Number(state.settings.cardOpacity)))
      : 65;
    const overlayAlpha = (100 - pv) / 100;
    document.documentElement.style.setProperty('--overlay-alpha', overlayAlpha.toFixed(2));
    document.documentElement.style.setProperty('--card-alpha', (co / 100).toFixed(2));
    document.body.classList.toggle('low-perf', Boolean(state.settings && state.settings.lowPerfMode));
  }

  function revokeActivePhotoUrl() {
    if (state.activePhotoObjectUrl) {
      try { URL.revokeObjectURL(state.activePhotoObjectUrl); } catch (e) {}
      state.activePhotoObjectUrl = null;
      state.activePhotoScreen = null;
    }
  }

  function applyBackgroundPhotoForCurrentTab() {
    const layer = document.getElementById('bgPhotoLayer');
    if (!layer) return;
    if (state.settings && state.settings.showWallpaper === false) {
      revokeActivePhotoUrl();
      layer.style.backgroundImage = '';
      layer.classList.add('hidden');
      document.body.classList.remove('has-bg-photo');
      return;
    }
    const screenKey = (state.tab === 'baremin' || state.tab === 'history') ? (state.tab === 'history' ? 'workout' : 'today') : state.tab;
    const photo = state.photos && state.photos[screenKey];

    if (!photo || (!photo.blob && !photo.dataUrl)) {
      revokeActivePhotoUrl();
      layer.style.backgroundImage = '';
      layer.classList.add('hidden');
      document.body.classList.remove('has-bg-photo');
      return;
    }

    if (state.activePhotoScreen === screenKey && (state.activePhotoObjectUrl || photo.dataUrl)) {
      return;
    }

    revokeActivePhotoUrl();
    let srcUrl = null;
    if (photo.blob && typeof Blob !== 'undefined' && photo.blob instanceof Blob) {
      srcUrl = URL.createObjectURL(photo.blob);
      state.activePhotoObjectUrl = srcUrl;
    } else if (photo.dataUrl) {
      srcUrl = photo.dataUrl;
    }
    state.activePhotoScreen = screenKey;
    layer.style.backgroundImage = 'url("' + srcUrl + '")';
    layer.classList.remove('hidden');
    document.body.classList.add('has-bg-photo');
  }

  /**
   * Optimizes photo to WebP <= 150,000 bytes (hard decimal cap).
   * Keeps already-compliant WebP unchanged. Bounds dimensions to 1080x2400 (no upscaling).
   */
  function processWallpaperFile(file) {
    const MAX_BYTES = D.MAX_PHOTO_BYTES || 150000;
    return new Promise(function (resolve, reject) {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('Please select a valid image file.'));
        return;
      }

      // Check if already compliant WebP <= 150,000 bytes with sensible dimensions
      const isWebP = file.type === 'image/webp';
      const objUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onerror = function () {
        URL.revokeObjectURL(objUrl);
        reject(new Error('Could not decode this image.'));
      };
      img.onload = async function () {
        const origW = img.naturalWidth || img.width;
        const origH = img.naturalHeight || img.height;
        URL.revokeObjectURL(objUrl);

        if (isWebP && file.size <= MAX_BYTES && origW <= 1080 && origH <= 2400 && origW > 0 && origH > 0) {
          resolve({ blob: file, approxBytes: file.size, approxKB: Math.round(file.size / 1024), width: origW, height: origH, mimeType: 'image/webp' });
          return;
        }

        // Re-encode with bounded width 1080px, height 2400px (never upscale)
        const scaleCandidates = [1, 0.85, 0.72, 0.6, 0.5];
        const maxW = Math.min(1080, origW);
        const maxH = Math.min(2400, origH);
        const baseScale = Math.min(1, maxW / origW, maxH / origH);

        for (let sIdx = 0; sIdx < scaleCandidates.length; sIdx++) {
          const w = Math.max(1, Math.round(origW * baseScale * scaleCandidates[sIdx]));
          const h = Math.max(1, Math.round(origH * baseScale * scaleCandidates[sIdx]));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);

          for (let q = 0.84; q >= 0.28; q -= 0.1) {
            const blob = await new Promise(function (res) {
              canvas.toBlob(res, 'image/webp', Number(q.toFixed(2)));
            });
            if (blob && blob.type === 'image/webp' && blob.size <= MAX_BYTES) {
              resolve({ blob: blob, approxBytes: blob.size, approxKB: Math.round(blob.size / 1024), width: w, height: h, mimeType: 'image/webp' });
              return;
            }
          }
        }
        reject(new Error('Could not compress image to WebP under 150 KB. Try a simpler image.'));
      };
      img.src = objUrl;
    });
  }

  async function loadAllState() {
    state.todayKey = Dates.toLocalDateKey();
    if (!state.selectedYear) state.selectedYear = Number(state.todayKey.slice(0, 4));
    if (!state.selectedMonthKey) state.selectedMonthKey = Dates.getMonthKey(state.todayKey);
    if (!state.selectedWeekAnchor) state.selectedWeekAnchor = state.todayKey;
    if (!state.selectedGoalsMonth) state.selectedGoalsMonth = Dates.getMonthKey(state.todayKey);

    state.settings = await db.getSettings();
    // Set recovery rule start date once on first v5 load so historical unmarked Sundays keep old meaning
    if (!state.settings.recoveryRuleStartDate) {
      state.settings.recoveryRuleStartDate = state.todayKey;
      await db.saveSettings(state.settings);
    }

    await db.ensureInitialWeight();
    state.templates = await db.getAllTemplatesMap();
    state.days = await db.getAllDaysMap();
    state.journals = await db.getAllJournalsMap();
    state.workouts = await db.getAllWorkoutsSortedDesc();
    state.prs = await db.getAllPRsSortedDesc();
    state.weights = await db.getAllWeightsSortedAsc();
    state.goals = await db.getAllGoalsSorted();
    state.protein = await db.getAllProteinSortedDesc();
    state.runs = await db.getAllRunsSortedDesc();
    state.customExercises = await db.getAllCustomExercises();
    state.skills = await db.getAllSkills();
    state.customLinks = await db.getAllCustomLinksMap();
    state.photos = await db.getAllPhotosMap();
    state.drafts = await db.getAllDrafts();
    state.achievementsMap = await db.getAllAchievementsMap();
    state.scheduleHistory = await db.getAllScheduleHistory();

    // Seed initial schedule snapshot if empty
    if (state.scheduleHistory.length === 0) {
      const snap = { effectiveFrom: state.todayKey, weekSchedule: D.clone(state.settings.weekSchedule) };
      await db.put('scheduleHistory', snap);
      state.scheduleHistory = [snap];
    }

    await syncRankAndAchievements(false);
    applyVisualPreferences();
  }

  async function syncRankAndAchievements(showToastOnNew) {
    const opts = getScheduleOpts();
    const rankInfo = S3.computeStreakRank(state.days, state.todayKey, opts, state.settings.highestRankDays);
    if (rankInfo.calculatedBest > (Number(state.settings.highestRankDays) || 0)) {
      state.settings.highestRankDays = rankInfo.calculatedBest;
      await db.saveSettings(state.settings);
    }

    const ach = S3.evaluateAchievements({
      achievementsMap: state.achievementsMap,
      daysMap: state.days,
      workoutsList: state.workouts,
      prsList: state.prs,
      journalsMap: state.journals,
      runsList: state.runs,
      runTargets: state.settings.runTargets,
      todayKey: state.todayKey,
      options: opts
    });

    for (let i = 0; i < ach.newlyUnlocked.length; i++) {
      await db.put('achievements', ach.newlyUnlocked[i]);
      state.achievementsMap[ach.newlyUnlocked[i].id] = ach.newlyUnlocked[i];
      if (showToastOnNew) {
        const meta = D.ACHIEVEMENTS.find(function (a) { return a.id === ach.newlyUnlocked[i].id; });
        if (meta) UI.showToast('Achievement unlocked: ' + meta.name);
      }
    }
    return ach;
  }

  function getEarliestTrackedDate() {
    const keys = Object.keys(state.days).sort();
    return keys.length > 0 ? keys[0] : null;
  }

  const CANONICAL_PLANS = {
    pushA: { id: 'pushA', group: 'push', variant: 'A', label: 'Push A', shortLabel: 'Push A', muscles: 'Chest · Triceps' },
    pullA: { id: 'pullA', group: 'pull', variant: 'A', label: 'Pull A', shortLabel: 'Pull A', muscles: 'Back · Biceps · Forearms' },
    legsA: { id: 'legsA', group: 'legs', variant: 'A', label: 'Legs + Shoulders A', shortLabel: 'Legs A', muscles: 'Quads · Glutes · Shoulders' },
    pushB: { id: 'pushB', group: 'push', variant: 'B', label: 'Push B', shortLabel: 'Push B', muscles: 'Chest · Triceps · Abs' },
    pullB: { id: 'pullB', group: 'pull', variant: 'B', label: 'Pull B', shortLabel: 'Pull B', muscles: 'Back · Biceps · Forearms · Neck' },
    legsB: { id: 'legsB', group: 'legs', variant: 'B', label: 'Legs + Shoulders B', shortLabel: 'Legs B', muscles: 'Quads · Glutes · Shoulders' },
    rest:  { id: 'rest',  group: 'rest', variant: 'A', label: 'Sunday stretch', shortLabel: 'Stretch', muscles: 'Stretching' }
  };

  function getPlannedTemplateForDate(dateKey) {
    const sched = Dates.getScheduleForDate(dateKey, state.scheduleHistory, state.settings.weekSchedule);
    const wd = Dates.getWeekday(dateKey);
    const rawId = sched[wd];
    // Canonical weekday fallback handles legacy v1/v2 schedule keys ('push', 'pull', 'legs')
    const defaultByWeekday = { 1: 'pushA', 2: 'pullA', 3: 'legsA', 4: 'pushB', 5: 'pullB', 6: 'legsB', 0: 'rest' };
    const variantForDay = (wd === 4 || wd === 5 || wd === 6) ? 'B' : 'A';
    let tplId = rawId || defaultByWeekday[wd] || 'rest';
    if (tplId === 'push') tplId = 'push' + variantForDay;
    else if (tplId === 'pull') tplId = 'pull' + variantForDay;
    else if (tplId === 'legs') tplId = 'legs' + variantForDay;
    else if (tplId === 'recovery') tplId = 'rest';
    return CANONICAL_PLANS[tplId] || CANONICAL_PLANS[defaultByWeekday[wd]] || CANONICAL_PLANS.rest;
  }

  function getRunnerName(runnerId) {
    const list = (state.settings && state.settings.runners) || D.DEFAULT_RUNNERS;
    const found = list.find(function (r) { return r.id === runnerId; });
    return found ? found.name : runnerId;
  }

  function getActiveDraftForToday() {
    return state.drafts.find(function (d) { return d.id === 'draft-' + state.todayKey; }) || null;
  }

  function scheduleDraftAutosave() {
    if (!state.workoutDraft || state.editingWorkoutDate) return;
    if (state.draftSaveTimer) clearTimeout(state.draftSaveTimer);
    state.draftSaveTimer = setTimeout(function () {
      saveDraftNow();
    }, 500);
  }

  async function saveDraftNow() {
    if (!state.workoutDraft || state.editingWorkoutDate) return;
    const rec = D.clone(state.workoutDraft);
    rec.id = 'draft-' + (rec.date || state.todayKey);
    rec.updatedAt = Date.now();
    try {
      await db.put('drafts', rec);
      const idx = state.drafts.findIndex(function (d) { return d.id === rec.id; });
      if (idx >= 0) state.drafts[idx] = rec;
      else state.drafts.push(rec);
    } catch (e) {
      // Keep draft in memory on storage error
    }
  }

  async function clearDraftById(id) {
    await db.remove('drafts', id);
    state.drafts = state.drafts.filter(function (d) { return d.id !== id; });
  }

  function updateHeaderAndBadges() {
    const dateEl = document.getElementById('headerDate');
    if (dateEl) dateEl.textContent = Dates.formatDisplayDate(state.todayKey);

    const netEl = document.getElementById('networkPill');
    if (netEl) {
      if (navigator.onLine) {
        netEl.textContent = 'Offline ready';
        netEl.classList.remove('is-offline');
      } else {
        netEl.textContent = 'Offline mode';
        netEl.classList.add('is-offline');
      }
    }

    const openWins = Dates.listOpenJournalWindows(state.days, state.journals, Date.now(), state.todayKey);
    const pendingCount = openWins.filter(function (w) { return !w.savedInWindow; }).length;
    const badge = document.getElementById('journalNavBadge');
    if (badge) {
      if (pendingCount > 0) {
        badge.textContent = String(pendingCount);
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    }

    const activeNav = (state.tab === 'baremin' || state.tab === 'skills') ? 'today'
      : (state.tab === 'protein' || state.tab === 'running') ? 'progress'
      : (state.tab === 'history') ? 'workout'
      : state.tab;

    document.querySelectorAll('.nav-item').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === activeNav);
    });
  }

  function startLiveTimers() {
    if (state.countdownTimer) clearInterval(state.countdownTimer);
    state.countdownTimer = setInterval(function () {
      const nowKey = Dates.toLocalDateKey();
      if (nowKey !== state.todayKey) {
        state.todayKey = nowKey;
        render();
        return;
      }
      const nowMs = Date.now();
      document.querySelectorAll('[data-window-end]').forEach(function (el) {
        const endMs = Number(el.getAttribute('data-window-end'));
        const rem = Math.max(0, endMs - nowMs);
        el.textContent = rem > 0 ? Dates.formatCountdown(rem) : 'Expired';
      });
    }, 1000);
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('./sw.js', { scope: './' }).then(function (reg) {
      if (reg.waiting) showUpdateBanner(reg.waiting);
      reg.addEventListener('updatefound', function () {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', function () {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateBanner(newWorker);
          }
        });
      });
    }).catch(function () {});

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  }

  function showUpdateBanner(waitingWorker) {
    state.waitingSW = waitingWorker;
    const banner = document.getElementById('updateBanner');
    if (banner) banner.classList.remove('hidden');
  }

  async function markDay(dateKey, status, extra) {
    const existing = state.days[dateKey] || null;
    const nowMs = Date.now();
    // Preserve original markedAt when upgrading Minimum -> Full or re-saving same valid day
    const preserveWindow = existing &&
      (existing.status === 'full' || existing.status === 'minimum') &&
      (status === 'full' || status === 'minimum') &&
      existing.markedAt;

    const record = {
      date: dateKey,
      status: status,
      source: (extra && extra.source) || (existing && existing.source) || (status === 'full' ? 'workout' : 'manual'),
      markedAt: preserveWindow ? existing.markedAt : nowMs,
      updatedAt: nowMs,
      shieldReason: status === 'shield' ? ((extra && extra.shieldReason) || '') : '',
      minReason: status === 'minimum' ? ((extra && extra.minReason) || '') : '',
      minItems: status === 'minimum' && extra && Array.isArray(extra.minItems) ? extra.minItems : [],
      recoveryNote: status === 'recovery' ? ((extra && extra.recoveryNote) || '') : ''
    };

    await db.put('days', record);
    state.days[dateKey] = record;
    updateHeaderAndBadges();
  }

  function openCustomLinkModal(id, name) {
    const currentCustom = (state.customLinks && state.customLinks[id]) || '';
    const defaultUrl = D.getDefaultVideoUrl(id, name);
    UI.openModal(
      '<h2 class="card-title">Video link</h2>' +
      '<p class="card-subtitle">' + UI.esc(name) + '</p>' +
      '<div class="field"><label for="clUrlInput">Paste your own YouTube link</label>' +
      '<input type="url" id="clUrlInput" placeholder="' + UI.esc(defaultUrl) + '" value="' + UI.esc(currentCustom) + '"></div>' +
      '<div class="grid-2 mt-12">' +
        (currentCustom
          ? '<button type="button" class="btn btn-muted-danger" id="clResetBtn">Use default</button>'
          : '<button type="button" class="btn btn-ghost" id="clCancelBtn">Cancel</button>') +
        '<button type="button" class="btn btn-primary" id="clSaveBtn">Save link</button>' +
      '</div>',
      function (sheet) {
        const cancel = sheet.querySelector('#clCancelBtn'); if (cancel) cancel.onclick = UI.closeModal;
        const reset = sheet.querySelector('#clResetBtn');
        if (reset) reset.onclick = async function () {
          await db.remove('customLinks', id);
          delete state.customLinks[id];
          UI.closeModal();
          UI.showToast('Reset to default link');
          render();
        };
        sheet.querySelector('#clSaveBtn').onclick = async function () {
          const url = sheet.querySelector('#clUrlInput').value.trim();
          if (!url || !isValidHttpUrl(url)) { UI.showToast('Enter a valid https:// or http:// link'); return; }
          await db.put('customLinks', { id: id, url: url, updatedAt: Date.now() });
          state.customLinks[id] = url;
          UI.closeModal();
          UI.showToast('Custom link saved');
          render();
        };
      }
    );
  }

  function openShieldModal() {
    const existing = state.days[state.todayKey];
    const currentReason = (existing && existing.status === 'shield' && existing.shieldReason) ? existing.shieldReason : '';
    UI.openModal(
      '<h2 class="card-title">Use Shield</h2>' +
      '<p class="card-subtitle">Shield is only for sick or injured days. Your streak stays frozen.</p>' +
      '<div class="field"><label for="shieldReasonInput">Reason (sick or injured, required)</label>' +
      '<textarea id="shieldReasonInput" placeholder="e.g. Fever, flu, sharp shoulder pain, injury...">' + UI.esc(currentReason) + '</textarea></div>' +
      '<div class="grid-2 mt-12">' +
        '<button type="button" class="btn btn-ghost" id="shieldCancelBtn">Cancel</button>' +
        '<button type="button" class="btn btn-primary" id="shieldSaveBtn">Activate Shield</button>' +
      '</div>',
      function (sheet) {
        sheet.querySelector('#shieldCancelBtn').onclick = UI.closeModal;
        sheet.querySelector('#shieldSaveBtn').onclick = async function () {
          const reason = sheet.querySelector('#shieldReasonInput').value.trim();
          if (!reason) { UI.showToast('Please enter a reason for Shield'); return; }
          await markDay(state.todayKey, 'shield', { shieldReason: reason, source: 'manual' });
          UI.closeModal();
          UI.showToast('Shield activated — streak frozen');
          render();
        };
      }
    );
  }

  function openRecoveryNoteModal() {
    const existing = state.days[state.todayKey];
    const cur = (existing && existing.status === 'recovery' && existing.recoveryNote) ? existing.recoveryNote : '';
    const stretchUrl = (state.settings.sundayStretchUrl || '').trim();
    UI.openModal(
      '<h2 class="card-title">Scheduled recovery</h2>' +
      '<p class="card-subtitle">Optional recovery note. Does not add XP or force exercise.</p>' +
      (isValidHttpUrl(stretchUrl) ? '<a class="btn mb-8" href="' + UI.esc(stretchUrl) + '" target="_blank" rel="noopener noreferrer">Open stretch video (YouTube)</a>' : '') +
      '<div class="field"><label for="recNoteInput">Note (optional)</label>' +
      '<textarea id="recNoteInput" placeholder="e.g. Light stretching, good rest...">' + UI.esc(cur) + '</textarea></div>' +
      '<div class="grid-2 mt-12">' +
        '<button type="button" class="btn btn-ghost" id="recCancelBtn">Cancel</button>' +
        '<button type="button" class="btn btn-primary" id="recSaveBtn">Save note</button>' +
      '</div>',
      function (sheet) {
        sheet.querySelector('#recCancelBtn').onclick = UI.closeModal;
        sheet.querySelector('#recSaveBtn').onclick = async function () {
          await markDay(state.todayKey, 'recovery', { recoveryNote: sheet.querySelector('#recNoteInput').value.trim(), source: 'manual' });
          UI.closeModal();
          UI.showToast('Recovery note saved');
          render();
        };
      }
    );
  }

  function openBareMinPage() {
    const isSunday = Dates.isSunday(state.todayKey);
    const items = isSunday ? D.BARE_MINIMUM_SUNDAY : D.BARE_MINIMUM_MON_SAT;
    state.bareMinDraft = {
      isRest: isSunday,
      reason: isSunday ? 'Sunday stretching' : '',
      checked: {},
      items: items.slice()
    };
    state.tab = 'baremin';
    render();
  }

  function makeExerciseCardObj(defEx, muscleId, prev) {
    const setsCount = Math.max(1, Number(defEx.sets) || 3);
    const prevFirst = prev && prev.sets && prev.sets[0] ? prev.sets[0] : null;
    const isTimed = /dead hang|farmer|plank|carry/i.test(defEx.name || '');
    const isBodyweight = /pull-?up|push-?up|dead hang|lunge|split squat|back ext/i.test(defEx.name || '');
    const defaultW = prevFirst && prevFirst.weight !== undefined ? prevFirst.weight : (defEx.defaultWeight || '');
    const defaultR = prevFirst && prevFirst.reps !== undefined ? prevFirst.reps : (defEx.defaultReps || '');
    const perSets = [];
    for (let i = 0; i < setsCount; i++) {
      const pSet = prev && prev.sets && prev.sets[i] ? prev.sets[i] : prevFirst;
      perSets.push({
        weight: pSet && pSet.weight !== undefined ? pSet.weight : defaultW,
        reps: pSet && pSet.reps !== undefined ? pSet.reps : defaultR,
        timeSeconds: pSet && pSet.timeSeconds !== undefined ? pSet.timeSeconds : '',
        rir: ''
      });
    }
    return {
      id: defEx.id,
      name: defEx.name,
      muscle: muscleId,
      targetSets: setsCount,
      weight: defaultW,
      reps: defaultR,
      timeSeconds: '',
      setsCount: setsCount,
      rir: '',
      perSetMode: false,
      isTimed: isTimed,
      isBodyweight: isBodyweight,
      sets: perSets,
      confirmed: false, // Prefill is visibly unconfirmed until user taps Confirm!
      skipped: false,
      expanded: false,
      note: '',
      prevNote: prev && prev.note ? prev.note : '',
      lastHint: prev ? (Dates.formatShortDate(prev.date) + ': ' + prev.sets.map(function (st) {
        return (st.weight !== '' && st.weight != null ? st.weight + 'kg' : 'BW') + '×' + (st.reps || 0);
      }).join(', ')) : ''
    };
  }

  async function prepareWorkoutDraft(groupKey, variant, forceFresh) {
    state.editingWorkoutDate = null;
    if (!forceFresh && !groupKey && !variant) {
      const existingDraft = getActiveDraftForToday();
      if (existingDraft) {
        state.workoutDraft = D.clone(existingDraft);
        return;
      }
      const savedToday = await db.get('workouts', state.todayKey);
      if (savedToday) {
        state.workoutDraft = D.clone(savedToday);
        state.workoutDraft.bodyWeight = '';
        (state.workoutDraft.exercises || []).forEach(function (ex) {
          if (ex.confirmed === undefined) ex.confirmed = !ex.skipped;
          if (ex.setsCount == null) ex.setsCount = (ex.sets && ex.sets.length) || 3;
          if (ex.weight == null) ex.weight = (ex.sets && ex.sets[0] && ex.sets[0].weight) || '';
          if (ex.reps == null) ex.reps = (ex.sets && ex.sets[0] && ex.sets[0].reps) || '';
          if (ex.rir == null) ex.rir = '';
        });
        return;
      }
    }

    const planInfo = getPlannedTemplateForDate(state.todayKey);
    const gKey = groupKey || (planInfo.group === 'rest' ? 'push' : planInfo.group);
    const vKey = variant || planInfo.variant || 'A';
    const planGroup = D.EXERCISE_PLAN[gKey] || D.EXERCISE_PLAN.push;
    const lastW = state.weights.length > 0 ? state.weights[state.weights.length - 1] : null;

    const exercises = [];
    for (let m = 0; m < planGroup.muscles.length; m++) {
      const muscle = planGroup.muscles[m];
      const baseList = muscle[vKey] || [];
      for (let i = 0; i < baseList.length; i++) {
        const defEx = baseList[i];
        const prev = await db.getLastExercisePerformance(defEx.id, defEx.name, state.todayKey);
        exercises.push(makeExerciseCardObj(defEx, muscle.id, prev));
      }
      const customs = state.customExercises.filter(function (c) { return c.group === gKey && c.muscle === muscle.id; });
      for (let c = 0; c < customs.length; c++) {
        const ce = customs[c];
        const prev = await db.getLastExercisePerformance(ce.id, ce.name, state.todayKey);
        exercises.push(makeExerciseCardObj({
          id: ce.id, name: ce.name, sets: ce.defaultSets || 3, defaultReps: ce.defaultReps || 10, defaultWeight: ce.defaultWeight || ''
        }, muscle.id, prev));
      }
    }

    state.workoutDraft = {
      id: 'draft-' + state.todayKey,
      date: state.todayKey,
      group: gKey,
      variant: vKey,
      templateId: gKey + vKey,
      templateName: planGroup.name + ' ' + vKey,
      bodyWeight: '', // Never silently prefill as a new weigh-in
      lastWeightHint: lastW ? (lastW.weight + ' kg on ' + Dates.formatShortDate(lastW.date)) : '',
      durationMinutes: '',
      absVideo: '',
      tendonDone: false,
      notes: '',
      exercises: exercises
    };
  }

  /* ==================== RENDER ROUTER ==================== */

  function render() {
    updateHeaderAndBadges();
    applyVisualPreferences();
    applyBackgroundPhotoForCurrentTab();
    const main = document.getElementById('appMain');
    if (!main) return;

    if (state.tab === 'today') renderToday(main);
    else if (state.tab === 'baremin') renderBareMinimum(main);
    else if (state.tab === 'workout') renderWorkout(main);
    else if (state.tab === 'history') renderWorkoutHistory(main);
    else if (state.tab === 'progress') renderProgress(main);
    else if (state.tab === 'protein') renderProtein(main);
    else if (state.tab === 'running') renderRunning(main);
    else if (state.tab === 'skills') renderSkills(main);
    else if (state.tab === 'journal') renderJournal(main);
    else if (state.tab === 'settings') renderSettings(main);
  }

  /* ==================== TODAY (CLEAN FLAT LAYOUT — MATCHES REFERENCE) ==================== */

  function openAllRanksModal(rankInfo, xpInfo) {
    UI.openModal(
      '<h2 class="card-title"><span>Ranks & XP</span><span style="color:var(--accent);">' + xpInfo.total + ' XP</span></h2>' +
      '<p class="card-subtitle">Best streak: ' + rankInfo.bestStreak + ' earned days. Once unlocked, a rank is never lost.</p>' +
      rankInfo.ladder.map(function (r) {
        return '<div class="list-row">' +
          '<span style="font-weight:600;color:' + (r.unlocked ? 'var(--accent)' : 'var(--text)') + ';">' + (r.unlocked ? '✓ ' : '') + UI.esc(r.name) + '</span>' +
          '<span class="muted">' + r.days + ' days</span>' +
        '</div>';
      }).join('') +
      '<button type="button" class="btn btn-primary mt-12" id="ranksCloseBtn">Done</button>',
      function (sheet) { sheet.querySelector('#ranksCloseBtn').onclick = UI.closeModal; }
    );
  }

  function getMusclesSubtitle(planInfo) {
    return (planInfo && planInfo.muscles) ? planInfo.muscles : 'Stretching';
  }

  function renderToday(main) {
    const opts = getScheduleOpts();
    const nowMs = Date.now();
    const showUp = Dates.computeShowUpStreak(state.days, state.todayKey, opts);
    const journalStreak = Dates.computeJournalStreak(state.days, state.journals, nowMs, state.todayKey, opts);
    const planInfo = getPlannedTemplateForDate(state.todayKey);
    const isSun = Dates.isSunday(state.todayKey);
    const activeDraft = getActiveDraftForToday();
    const savedWorkoutToday = state.workouts.find(function (w) { return w.date === state.todayKey; });
    const earliest = getEarliestTrackedDate();
    const weekDates = Dates.getWeekDatesMonSun(state.todayKey);
    const xpInfo = S3.computeXP(state.days, state.journals, state.prs);
    const rankInfo = S3.computeStreakRank(state.days, state.todayKey, opts, state.settings.highestRankDays);
    const backupCheck = Dates.isBackupReminderDue(state.settings.lastBackupDate, state.todayKey, D.BACKUP_REMINDER_DAYS);
    const openWins = journalStreak.openWindows.filter(function (w) { return !w.savedInWindow; });

    let ctaLabel = 'Start workout';
    if (activeDraft) ctaLabel = 'Resume workout';
    else if (savedWorkoutToday) ctaLabel = 'Review workout';
    else if (isSun) ctaLabel = 'Log Sunday stretch';

    let html = '';

    const todayRec = state.days[state.todayKey] || null;
    const todayStatus = todayRec ? todayRec.status : null;
    const lockFull = (todayStatus === 'minimum' || todayStatus === 'shield');
    const lockMin = (todayStatus === 'full' || todayStatus === 'shield');
    const lockShield = (todayStatus === 'full' || todayStatus === 'minimum');

    // 1. TODAY'S MISSION CARD
    html += '<section class="card">' +
      '<div class="mission-kicker">Today\'s mission</div>' +
      '<h2 class="mission-title">' + UI.esc(isSun ? 'Sunday stretch' : planInfo.label) + '</h2>' +
      '<p class="mission-muscles">' + UI.esc(getMusclesSubtitle(planInfo)) + '</p>' +
      (lockFull
        ? '<button type="button" class="btn" id="todayMissionBtn" disabled style="opacity:0.45;">' + (todayStatus === 'minimum' ? 'Bare minimum logged today' : 'Shield active today') + '</button>'
        : '<button type="button" class="btn btn-primary" id="todayMissionBtn">' + UI.esc(ctaLabel) + '</button>') +
      '<div class="mission-actions-row">' +
        (lockMin
          ? '<span class="text-link-btn" style="opacity:0.32;pointer-events:none;">Bare minimum</span>'
          : '<button type="button" class="text-link-btn" id="todayBareMinBtn">' + (todayStatus === 'minimum' ? '✓ Bare minimum' : 'Bare minimum') + '</button>') +
        (lockShield
          ? '<span class="text-link-btn" style="opacity:0.32;pointer-events:none;">Shield</span>'
          : '<button type="button" class="text-link-btn" id="todayShieldBtn">' + (todayStatus === 'shield' ? '✓ Shield' : 'Shield') + '</button>') +
      '</div>' +
    '</section>';

    // 2. TWO EQUAL CARDS: Streak | Rank
    html += '<div class="home-split-2">' +
      '<div class="home-stat-card" id="homeStreakCard">' +
        '<svg class="home-stat-icon" viewBox="0 0 24 24"><path d="M12 3c.5 3-2 4.5-2 7.5a4 4 0 0 0 8 0c0-2-1-3.5-2-5 2.5 1.5 4 4 4 7a7 7 0 1 1-14 0c0-4 3-7 6-9.5z"/></svg>' +
        '<div class="home-stat-value">' + showUp.current + '</div>' +
        '<div class="home-stat-sub">Journal: ' + journalStreak.current + '</div>' +
      '</div>' +
      '<button type="button" class="home-stat-card" id="homeRankCard">' +
        '<svg class="home-stat-icon" viewBox="0 0 24 24"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6M16 16l4 4M19 21l2-2"/><path d="M9.5 17.5L21 6V3h-3L6.5 14.5"/></svg>' +
        '<div class="home-stat-value" style="font-size:17px;">' + UI.esc(rankInfo.name) + '</div>' +
        '<div class="progress-track"><div class="progress-fill" style="width:' + rankInfo.progressPct + '%;"></div></div>' +
        '<div class="home-stat-sub">' + (rankInfo.next ? (rankInfo.daysLeft + ' days to ' + UI.esc(rankInfo.next.name)) : 'Max rank') + '</div>' +
      '</button>' +
    '</div>';

    // 3. WEEKLY PERFORMANCE (7 equal squares M-S, today outlined)
    const shortDays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    html += '<section class="card">' +
      '<div class="card-title" style="margin-bottom:0;"><span>Weekly performance</span></div>' +
      '<div class="week-perf-row">' +
        weekDates.map(function (dk, idx) {
          const st = Dates.getCalendarDayStatus(dk, state.days, state.todayKey, earliest, opts);
          const fillCls = (st === 'full' || st === 'minimum' || st === 'shield' || st === 'missed') ? ('st-' + st) : '';
          return '<button type="button" class="wp-item" data-open-week="' + dk + '" aria-label="' + dk + ': ' + st + '">' +
            '<span class="wp-sq ' + fillCls + (dk === state.todayKey ? ' is-today' : '') + '"></span>' +
            '<span>' + shortDays[idx] + '</span>' +
          '</button>';
        }).join('') +
      '</div>' +
    '</section>';

    // 4. THREE EQUAL BUTTONS: Protein | Running | Skills
    html += '<div class="home-quick-3">' +
      '<button type="button" class="quick-tile" id="openProteinBtn">' +
        '<svg viewBox="0 0 24 24"><path d="M12 3a7 7 0 0 1 7 7c0 5-3 9-7 11-4-2-7-6-7-11a7 7 0 0 1 7-7z"/><circle cx="12" cy="10" r="2.5"/></svg>' +
        '<span>Protein</span>' +
      '</button>' +
      '<button type="button" class="quick-tile" id="openRunningBtn">' +
        '<svg viewBox="0 0 24 24"><path d="M7 18c-2 0-3-1.5-3-3.5S5.5 9 7 9s3 2 3 4-1 5-3 5z"/><path d="M17 15c-2 0-3-1.5-3-3.5S15.5 6 17 6s3 2 3 4-1 5-3 5z"/></svg>' +
        '<span>Running</span>' +
      '</button>' +
      '<button type="button" class="quick-tile" id="openSkillsBtn">' +
        '<svg viewBox="0 0 24 24"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/></svg>' +
        '<span>Skills</span>' +
      '</button>' +
    '</div>';

    // 5. SLIM SINGLE-LINE NOTICE (only when needed — no large boxes, no red borders)
    if (openWins.length > 0) {
      const w = openWins[0];
      html += '<div class="slim-notice">' +
        '<span>Journal open · <span class="countdown-text" data-window-end="' + w.windowEnd + '">' + Dates.formatCountdown(w.msRemaining) + '</span></span>' +
        '<button type="button" data-open-journal="' + w.date + '">Write</button>' +
      '</div>';
    } else if (backupCheck.due) {
      html += '<div class="slim-notice">' +
        '<span>' + (backupCheck.daysSince === null ? 'Backup not saved yet' : ('Backup due (' + backupCheck.daysSince + 'd)')) + '</span>' +
        '<button type="button" id="goBackupBtn">Export</button>' +
      '</div>';
    }

    main.innerHTML = html;

    main.querySelector('#todayMissionBtn').onclick = async function () {
      if (isSun && !savedWorkoutToday && !activeDraft) { openBareMinPage(); return; }
      await prepareWorkoutDraft();
      state.tab = 'workout';
      render();
    };
    const bmBtn = main.querySelector('#todayBareMinBtn');
    if (bmBtn) bmBtn.onclick = openBareMinPage;
    const shBtn = main.querySelector('#todayShieldBtn');
    if (shBtn) shBtn.onclick = openShieldModal;
    main.querySelector('#homeRankCard').onclick = function () { openAllRanksModal(rankInfo, xpInfo); };
    main.querySelector('#openProteinBtn').onclick = function () { state.tab = 'protein'; render(); };
    main.querySelector('#openRunningBtn').onclick = function () { state.tab = 'running'; render(); };
    main.querySelector('#openSkillsBtn').onclick = function () { state.tab = 'skills'; render(); };
    main.querySelectorAll('[data-open-week]').forEach(function (btn) {
      btn.onclick = function () {
        state.selectedWeekAnchor = btn.getAttribute('data-open-week');
        state.progressSub = 'calendar';
        state.calendarView = 'week';
        state.tab = 'progress';
        render();
      };
    });
    const oj = main.querySelector('[data-open-journal]');
    if (oj) oj.onclick = function () { state.selectedJournalDate = oj.getAttribute('data-open-journal'); state.tab = 'journal'; render(); };
    const goB = main.querySelector('#goBackupBtn');
    if (goB) goB.onclick = function () { state.tab = 'settings'; render(); };
  }

  /* ==================== BARE MINIMUM PAGE (DRAFT-SAFE) ==================== */

  function renderBareMinimum(main) {
    if (!state.bareMinDraft) { state.tab = 'today'; render(); return; }
    const d = state.bareMinDraft;
    const stretchUrl = (state.settings.sundayStretchUrl || '').trim();
    const ticked = d.items.filter(function (it) { return Boolean(d.checked[it]); });
    const canSave = d.reason.trim().length > 0 && ticked.length > 0;

    let html = '<section class="card card-accent">' +
      '<div class="card-title"><span>Bare minimum</span><span class="chip chip-minimum">' + (d.isRest ? 'Recovery' : 'Training day') + '</span></div>' +
      '<p class="card-subtitle">Nothing is saved until you enter a one-sentence reason, tick at least one item, and tap Save. Fever or sharp pain: use Shield.</p>' +
      '<div class="field"><label for="bareMinReason">One-sentence reason (required)</label>' +
      '<input type="text" id="bareMinReason" placeholder="e.g. Busy day, kept the streak alive." value="' + UI.esc(d.reason) + '"></div>' +
      '<div class="divider"></div>' +
      d.items.map(function (item, idx) {
        return '<label class="check-row mb-8"><input type="checkbox" data-bm-idx="' + idx + '" ' + (d.checked[item] ? 'checked' : '') + '><span>' + UI.esc(item) + '</span></label>';
      }).join('') +
      (d.isRest && isValidHttpUrl(stretchUrl) ? '<a class="btn mt-8" href="' + UI.esc(stretchUrl) + '" target="_blank" rel="noopener noreferrer">Open stretch video (YouTube)</a>' : '') +
      '<div class="grid-2 mt-12">' +
        '<button type="button" class="btn btn-ghost" id="bmCancelBtn">Cancel</button>' +
        '<button type="button" class="btn btn-primary" id="bmSaveBtn" ' + (canSave ? '' : 'disabled') + '>Save</button>' +
      '</div></section>';

    main.innerHTML = html;

    function refreshBtn() {
      const ok = d.reason.trim().length > 0 && d.items.some(function (it) { return Boolean(d.checked[it]); });
      const b = main.querySelector('#bmSaveBtn');
      if (b) b.disabled = !ok;
    }

    main.querySelector('#bareMinReason').oninput = function (e) { d.reason = e.target.value; refreshBtn(); };
    main.querySelectorAll('[data-bm-idx]').forEach(function (cb) {
      cb.onchange = function () { d.checked[d.items[Number(cb.getAttribute('data-bm-idx'))]] = cb.checked; refreshBtn(); };
    });
    main.querySelector('#bmCancelBtn').onclick = function () { state.bareMinDraft = null; state.tab = 'today'; render(); };
    main.querySelector('#bmSaveBtn').onclick = async function () {
      const finalTicked = d.items.filter(function (it) { return Boolean(d.checked[it]); });
      if (!d.reason.trim() || finalTicked.length === 0) return;
      await markDay(state.todayKey, 'minimum', { minReason: d.reason.trim(), minItems: finalTicked, source: 'minimum' });
      state.bareMinDraft = null;
      await syncRankAndAchievements(true);
      UI.showToast('Bare minimum saved');
      state.tab = 'today';
      render();
    };
  }

  /* ==================== WORKOUT LOG (COMPACT + AUTOSAVE DRAFTS + RIR + SWAP) ==================== */

  function syncWorkoutDraftFromDOM(container) {
    const draft = state.workoutDraft;
    if (!draft) return;
    const bwEl = container.querySelector('#workoutBodyWeight');
    if (bwEl) draft.bodyWeight = bwEl.value;
    const durEl = container.querySelector('#workoutDuration');
    if (durEl) draft.durationMinutes = durEl.value;
    const tenEl = container.querySelector('#workoutTendonTick');
    if (tenEl) draft.tendonDone = tenEl.checked;
    const noteEl = container.querySelector('#workoutNotes');
    if (noteEl) draft.notes = noteEl.value;

    container.querySelectorAll('[data-ex-idx][data-ex-field]').forEach(function (inp) {
      const ex = draft.exercises[Number(inp.getAttribute('data-ex-idx'))];
      const field = inp.getAttribute('data-ex-field');
      if (!ex) return;
      if (field === 'weight') {
        ex.weight = inp.value;
        if (!ex.perSetMode) ex.sets.forEach(function (s) { s.weight = inp.value; });
      } else if (field === 'reps') {
        ex.reps = inp.value;
        if (!ex.perSetMode) ex.sets.forEach(function (s) { s.reps = inp.value; });
      } else if (field === 'timeSeconds') {
        ex.timeSeconds = inp.value;
        if (!ex.perSetMode) ex.sets.forEach(function (s) { s.timeSeconds = inp.value; });
      } else if (field === 'setsCount') {
        const cnt = Math.max(1, Math.min(20, Number(inp.value) || 1));
        ex.setsCount = cnt;
        while (ex.sets.length < cnt) ex.sets.push({ weight: ex.weight, reps: ex.reps, timeSeconds: ex.timeSeconds || '', rir: ex.rir || '' });
        while (ex.sets.length > cnt) ex.sets.pop();
      } else if (field === 'rir') {
        ex.rir = inp.value;
        if (!ex.perSetMode) ex.sets.forEach(function (s) { s.rir = inp.value; });
      } else if (field === 'note') {
        ex.note = inp.value;
      }
    });

    container.querySelectorAll('[data-ex-idx][data-set-idx][data-sfield]').forEach(function (inp) {
      const ex = draft.exercises[Number(inp.getAttribute('data-ex-idx'))];
      const si = Number(inp.getAttribute('data-set-idx'));
      const sf = inp.getAttribute('data-sfield');
      if (ex && ex.sets[si]) ex.sets[si][sf] = inp.value;
    });
  }

  function hasValidExerciseData(ex) {
    if (!ex || ex.skipped || !ex.confirmed) return false;
    return (ex.sets || []).some(function (s) {
      return Number(s.reps) > 0 || Number(s.timeSeconds) > 0 || Number(s.weight) > 0;
    });
  }

  function openAddExerciseModal() {
    const draft = state.workoutDraft;
    if (!draft) return;
    const planGroup = D.EXERCISE_PLAN[draft.group] || D.EXERCISE_PLAN.push;
    UI.openModal(
      '<h2 class="card-title">Add exercise</h2>' +
      '<div class="field"><label>Exercise name</label><input type="text" id="aeName" placeholder="e.g. Boxing, Cable Flye"></div>' +
      '<div class="field"><label>Muscle box</label><select id="aeMuscle">' +
        planGroup.muscles.map(function (m) { return '<option value="' + UI.esc(m.id) + '">' + UI.esc(m.name) + '</option>'; }).join('') +
      '</select></div>' +
      '<div class="compact-inputs-3 mb-8">' +
        '<div><label>Weight (kg)</label><input type="number" id="aeWeight" step="0.5" placeholder="kg"></div>' +
        '<div><label>Reps</label><input type="number" id="aeReps" min="1" value="10"></div>' +
        '<div><label>Sets</label><input type="number" id="aeSets" min="1" value="3"></div>' +
      '</div>' +
      '<label class="check-row mb-8"><input type="checkbox" id="aeSavePermanent"><span>Save for future ' + UI.esc(planGroup.name) + ' days</span></label>' +
      '<div class="grid-2 mt-12"><button type="button" class="btn btn-ghost" id="aeCancelBtn">Cancel</button><button type="button" class="btn btn-primary" id="aeAddBtn">Add</button></div>',
      function (sheet) {
        sheet.querySelector('#aeCancelBtn').onclick = UI.closeModal;
        sheet.querySelector('#aeAddBtn').onclick = async function () {
          const name = sheet.querySelector('#aeName').value.trim();
          const muscle = sheet.querySelector('#aeMuscle').value;
          const weight = sheet.querySelector('#aeWeight').value;
          const reps = Math.max(1, Number(sheet.querySelector('#aeReps').value) || 10);
          const sets = Math.max(1, Number(sheet.querySelector('#aeSets').value) || 3);
          const savePerm = sheet.querySelector('#aeSavePermanent').checked;
          if (!name) { UI.showToast('Enter an exercise name'); return; }
          const newId = 'custom-' + Date.now();
          if (savePerm) {
            const cust = { id: newId, name: name, group: draft.group, muscle: muscle, defaultSets: sets, defaultReps: reps, defaultWeight: weight, createdAt: Date.now() };
            await db.put('customExercises', cust);
            state.customExercises.push(cust);
          }
          draft.exercises.push(makeExerciseCardObj({ id: newId, name: name, sets: sets, defaultReps: reps, defaultWeight: weight }, muscle, null));
          UI.closeModal();
          scheduleDraftAutosave();
          render();
        };
      }
    );
  }

  function renderWorkout(main) {
    // If today is already logged as Minimum or Shield (and not editing a past workout), hide Full workout form
    const todayRec = state.days[state.todayKey] || null;
    if (!state.editingWorkoutDate && todayRec && (todayRec.status === 'minimum' || todayRec.status === 'shield')) {
      const label = todayRec.status === 'minimum' ? 'Bare minimum' : 'Shield';
      main.innerHTML = '<section class="card" style="text-align:center;padding:28px 18px;">' +
        '<div class="card-title" style="justify-content:center;">Today is logged as ' + label + '</div>' +
        '<p class="muted" style="margin:0 0 14px;">Delete today\'s entry under History to unlock the other options.</p>' +
        '<button type="button" class="btn btn-primary" id="lockedGoHistoryBtn">Open History</button>' +
      '</section>';
      main.querySelector('#lockedGoHistoryBtn').onclick = function () { state.tab = 'history'; render(); };
      return;
    }

    if (!state.workoutDraft) {
      main.innerHTML = '<div class="card"><p class="muted">Loading workout...</p></div>';
      prepareWorkoutDraft().then(function () { render(); });
      return;
    }

    const draft = state.workoutDraft;
    const planGroup = D.EXERCISE_PLAN[draft.group] || D.EXERCISE_PLAN.push;
    const tendon = state.settings.tendonBlock || D.DEFAULT_TENDON_BLOCK;
    const activeEx = draft.exercises.filter(function (e) { return !e.skipped; });
    const confirmedCount = activeEx.filter(function (e) { return e.confirmed; }).length;
    const skippedCount = draft.exercises.filter(function (e) { return e.skipped; }).length;

    let html = '<section class="card">' +
      '<div class="card-title">' +
        '<span>' + (state.editingWorkoutDate ? ('Edit · ' + Dates.formatShortDate(state.editingWorkoutDate)) : 'Workout log') + '</span>' +
        '<div class="row">' +
          '<button type="button" class="btn btn-sm btn-ghost" id="openHistoryBtn" style="min-height:36px;">History</button>' +
          (state.editingWorkoutDate ? '<button type="button" class="btn btn-sm btn-ghost" id="cancelEditWorkoutBtn" style="min-height:36px;">Cancel</button>' : '<button type="button" class="btn btn-sm btn-ghost" id="discardDraftBtn" style="min-height:36px;">Discard</button>') +
        '</div>' +
      '</div>' +
      '<div class="seg-tabs seg-tabs-3 mb-8">' +
        ['push', 'pull', 'legs'].map(function (g) {
          return '<button type="button" class="seg-tab ' + (draft.group === g ? 'active' : '') + '" data-wgroup="' + g + '">' + (g === 'push' ? 'Push' : g === 'pull' ? 'Pull' : 'Legs') + '</button>';
        }).join('') +
      '</div>' +
      '<div class="seg-tabs seg-tabs-2 mb-8">' +
        '<button type="button" class="seg-tab ' + (draft.variant === 'A' ? 'active' : '') + '" data-wvar="A">' + UI.esc(planGroup.name) + ' A</button>' +
        '<button type="button" class="seg-tab ' + (draft.variant === 'B' ? 'active' : '') + '" data-wvar="B">' + UI.esc(planGroup.name) + ' B</button>' +
      '</div>' +
      '<div class="row-between muted" style="font-size:12px;margin-bottom:8px;"><span>Progress: <strong>' + confirmedCount + '/' + activeEx.length + ' confirmed</strong>' + (skippedCount ? ' · ' + skippedCount + ' skipped' : '') + '</span><span>' + (state.editingWorkoutDate ? 'Editing saved' : 'Draft autosaved') + '</span></div>' +
      '<div class="field" style="margin-bottom:0;"><label for="workoutBodyWeight">Body weight today (kg, optional)</label>' +
      '<input type="number" id="workoutBodyWeight" step="0.1" min="20" max="300" inputmode="decimal" placeholder="' + (draft.lastWeightHint ? ('Last: ' + UI.esc(draft.lastWeightHint)) : 'e.g. 71.0') + '" value="' + UI.esc(draft.bodyWeight || '') + '"></div>' +
    '</section>';

    planGroup.muscles.forEach(function (muscle) {
      const mExercises = draft.exercises
        .map(function (ex, idx) { return { ex: ex, idx: idx }; })
        .filter(function (item) { return item.ex.muscle === muscle.id; });
      const moreKey = draft.group + ':' + muscle.id;
      const isMoreOpen = Boolean(state.expandedMoreOptions[moreKey]);
      const mActive = mExercises.filter(function (x) { return !x.ex.skipped; });
      const mConfirmed = mActive.filter(function (x) { return x.ex.confirmed; }).length;

      html += '<div class="muscle-heading"><span>' + UI.esc(muscle.name) + '</span><span class="muted">' + mConfirmed + '/' + mActive.length + '</span></div>';

      if (muscle.isAbsBox) {
        html += '<div class="card card-compact">' +
          '<div class="abs-btn-grid mb-8">' +
            D.ABS_VIDEOS.map(function (av) {
              return '<a class="btn btn-sm ' + (draft.absVideo === av.id ? 'btn-primary' : '') + '" href="' + UI.esc(av.url) + '" target="_blank" rel="noopener noreferrer" data-abs-pick="' + av.id + '">' + UI.esc(av.label) + '</a>';
            }).join('') +
          '</div>' +
          '<label class="check-row" style="padding:4px 0;"><input type="checkbox" id="absDoneTick" ' + (draft.absVideo ? 'checked' : '') + '><span>Abs video completed</span></label>' +
        '</div>';
      }

      mExercises.forEach(function (item) {
        const ex = item.ex;
        const idx = item.idx;
        const videoUrl = getVideoUrlFor(ex.id, ex.name);
        const isOpen = Boolean(ex.expanded);
        const sumTxt = ex.isTimed && ex.timeSeconds
          ? (ex.setsCount + ' × ' + ex.timeSeconds + 's')
          : (ex.setsCount + ' × ' + (ex.weight ? ex.weight + ' kg × ' : '') + (ex.reps || 0));

        html += '<div class="ex-row-card ' + (ex.skipped ? 'is-skipped' : '') + '">' +
          '<div class="ex-row-head" data-toggle-expand="' + idx + '">' +
            '<div style="flex:1;min-width:0;">' +
              '<div class="ex-name">' + (ex.confirmed && !ex.skipped ? '<span class="ex-check">✓</span>' : '') + UI.esc(ex.name) + '</div>' +
              '<div class="muted">' + (ex.skipped ? 'Skipped' : UI.esc(sumTxt)) + '</div>' +
            '</div>' +
            '<div class="row">' +
              '<a class="playlist-pill" href="' + UI.esc(videoUrl) + '" target="_blank" rel="noopener noreferrer" aria-label="Video">▶</a>' +
              '<span class="muted">' + (isOpen ? '▲' : '▼') + '</span>' +
            '</div>' +
          '</div>';

        if (isOpen) {
          html += '<div class="ex-body">';
          if (!ex.skipped) {
            if (!ex.perSetMode) {
              html += '<div class="compact-inputs-3">' +
                '<div><label>Weight (kg)</label><input type="number" step="0.5" min="0" inputmode="decimal" placeholder="BW" value="' + UI.esc(ex.weight) + '" data-ex-idx="' + idx + '" data-ex-field="weight"></div>' +
                (ex.isTimed
                  ? '<div><label>Sec</label><input type="number" step="1" min="0" inputmode="numeric" placeholder="sec" value="' + UI.esc(ex.timeSeconds || '') + '" data-ex-idx="' + idx + '" data-ex-field="timeSeconds"></div>'
                  : '<div><label>Reps</label><input type="number" step="1" min="0" inputmode="numeric" placeholder="reps" value="' + UI.esc(ex.reps) + '" data-ex-idx="' + idx + '" data-ex-field="reps"></div>') +
                '<div><label>Sets</label><input type="number" step="1" min="1" max="20" inputmode="numeric" value="' + UI.esc(ex.setsCount) + '" data-ex-idx="' + idx + '" data-ex-field="setsCount"></div>' +
              '</div>';
            } else {
              html += ex.sets.map(function (st, si) {
                return '<div class="set-row">' +
                  '<div class="set-num">' + (si + 1) + '</div>' +
                  '<input type="number" step="0.5" min="0" inputmode="decimal" placeholder="kg" value="' + UI.esc(st.weight) + '" data-ex-idx="' + idx + '" data-set-idx="' + si + '" data-sfield="weight">' +
                  '<input type="number" step="1" min="0" inputmode="numeric" placeholder="reps" value="' + UI.esc(st.reps) + '" data-ex-idx="' + idx + '" data-set-idx="' + si + '" data-sfield="reps">' +
                  '<button type="button" class="icon-btn" data-del-set="' + idx + ':' + si + '">×</button>' +
                '</div>';
              }).join('');
            }
            html += '<div class="mt-8"><input type="text" placeholder="Note (optional)" value="' + UI.esc(ex.note || '') + '" data-ex-idx="' + idx + '" data-ex-field="note"></div>' +
              '<select class="hidden" data-ex-idx="' + idx + '" data-ex-field="rir" aria-label="RIR"><option value=""></option></select>';
          }
          html += '<div class="row-between mt-8">' +
            '<div class="row">' +
              '<button type="button" class="btn btn-sm btn-ghost" data-skip-ex="' + idx + '">' + (ex.skipped ? 'Undo skip' : 'Skip') + '</button>' +
              '<button type="button" class="link-edit-btn" title="Edit video link" data-edit-link="' + UI.esc(ex.id) + '" data-edit-link-name="' + UI.esc(ex.name) + '">✎</button>' +
              (!ex.skipped ? '<button type="button" class="btn btn-sm btn-ghost" data-toggle-perset="' + idx + '">' + (ex.perSetMode ? 'Same all' : 'Per set') + '</button>' : '') +
            '</div>' +
            (!ex.skipped ? '<button type="button" class="btn btn-sm btn-primary" data-confirm-ex="' + idx + '">' + (ex.confirmed ? 'Update ✓' : 'Confirm') + '</button>' : '') +
          '</div></div>';
        }
        html += '</div>';
      });

      if ((muscle.moreOptions || []).length > 0) {
        html += '<button type="button" class="btn btn-sm btn-ghost" style="width:100%;" data-toggle-more="' + moreKey + '">' +
          (isMoreOpen ? 'Hide options ▲' : 'More options (' + muscle.moreOptions.length + ') ▼') + '</button>';
        if (isMoreOpen) {
          html += '<div class="card card-compact">' + muscle.moreOptions.map(function (opt, oi) {
            return '<div class="list-row"><span>' + UI.esc(opt.name) + '</span><button type="button" class="btn btn-sm" data-add-more="' + muscle.id + ':' + oi + '">+ Add</button></div>';
          }).join('') + '</div>';
        }
      }
    });

    html += '<section class="card">' +
      '<button type="button" class="btn mb-8" id="addCustomExBtn">+ Add exercise</button>' +
      (tendon.enabled ? '<label class="check-row mb-8"><input type="checkbox" id="workoutTendonTick" ' + (draft.tendonDone ? 'checked' : '') + '><span><strong>Tendon block</strong> (' + tendon.daysPerWeek + ' days/week)</span></label>' : '') +
      '<div class="field"><label for="workoutNotes">Session note (opt.)</label><input type="text" id="workoutNotes" placeholder="Quick note..." value="' + UI.esc(draft.notes || '') + '"></div>' +
      '<div class="field hidden"><label for="workoutDuration">Duration (min, opt.)</label><input type="number" id="workoutDuration" min="1" max="300" placeholder="e.g. 60" value="' + UI.esc(draft.durationMinutes || '') + '"></div>' +
      '<button type="button" class="btn btn-primary mt-8" id="saveWorkoutBtn">' + (state.editingWorkoutDate ? 'Save changes' : 'Save workout & mark Full') + '</button>' +
    '</section>';

    main.innerHTML = html;

    // Live debounced draft autosave on any input inside Workout
    main.oninput = function () {
      syncWorkoutDraftFromDOM(main);
      scheduleDraftAutosave();
    };

    main.querySelector('#openHistoryBtn').onclick = function () { state.tab = 'history'; render(); };
    const cancelEdit = main.querySelector('#cancelEditWorkoutBtn');
    if (cancelEdit) cancelEdit.onclick = function () { state.editingWorkoutDate = null; state.workoutDraft = null; state.tab = 'history'; render(); };
    const discardBtn = main.querySelector('#discardDraftBtn');
    if (discardBtn) discardBtn.onclick = function () {
      UI.openModal(
        '<h2 class="card-title">Discard workout draft?</h2><p class="card-subtitle">Only the unfinished draft is cleared. Saved workouts stay intact.</p>' +
        '<div class="grid-2 mt-12"><button type="button" class="btn btn-ghost" id="ddCancel">Keep</button><button type="button" class="btn btn-muted-danger" id="ddConfirm">Discard</button></div>',
        function (sheet) {
          sheet.querySelector('#ddCancel').onclick = UI.closeModal;
          sheet.querySelector('#ddConfirm').onclick = async function () {
            await clearDraftById('draft-' + state.todayKey);
            state.workoutDraft = null;
            UI.closeModal();
            UI.showToast('Draft discarded');
            state.tab = 'today';
            render();
          };
        }
      );
    };

    main.querySelectorAll('[data-wgroup]').forEach(function (btn) {
      btn.onclick = async function () {
        const g = btn.getAttribute('data-wgroup');
        if (g === draft.group) return;
        await prepareWorkoutDraft(g, draft.variant, true);
        await saveDraftNow();
        renderWorkout(main);
      };
    });
    main.querySelectorAll('[data-wvar]').forEach(function (btn) {
      btn.onclick = async function () {
        const v = btn.getAttribute('data-wvar');
        if (v === draft.variant) return;
        await prepareWorkoutDraft(draft.group, v, true);
        await saveDraftNow();
        renderWorkout(main);
      };
    });
    main.querySelectorAll('[data-edit-link]').forEach(function (btn) {
      btn.onclick = function () { openCustomLinkModal(btn.getAttribute('data-edit-link'), btn.getAttribute('data-edit-link-name')); };
    });
    main.querySelectorAll('[data-abs-pick]').forEach(function (a) {
      a.onclick = function () { draft.absVideo = a.getAttribute('data-abs-pick'); const cb = main.querySelector('#absDoneTick'); if (cb) cb.checked = true; scheduleDraftAutosave(); };
    });
    const absTick = main.querySelector('#absDoneTick');
    if (absTick) absTick.onchange = function () { draft.absVideo = absTick.checked ? (draft.absVideo || 'abs-20') : ''; scheduleDraftAutosave(); };
    main.querySelectorAll('[data-skip-ex]').forEach(function (btn) {
      btn.onclick = function () {
        syncWorkoutDraftFromDOM(main);
        const ex = draft.exercises[Number(btn.getAttribute('data-skip-ex'))];
        ex.skipped = !ex.skipped;
        if (ex.skipped) ex.confirmed = false;
        scheduleDraftAutosave();
        renderWorkout(main);
      };
    });
    main.querySelectorAll('[data-confirm-ex]').forEach(function (btn) {
      btn.onclick = function () {
        syncWorkoutDraftFromDOM(main);
        const ex = draft.exercises[Number(btn.getAttribute('data-confirm-ex'))];
        ex.confirmed = true;
        ex.expanded = false;
        scheduleDraftAutosave();
        renderWorkout(main);
      };
    });
    main.querySelectorAll('[data-toggle-expand]').forEach(function (el) {
      el.onclick = function (e) {
        if (e.target && e.target.closest('a')) return;
        syncWorkoutDraftFromDOM(main);
        const ex = draft.exercises[Number(el.getAttribute('data-toggle-expand'))];
        ex.expanded = !ex.expanded;
        renderWorkout(main);
      };
    });
    main.querySelectorAll('[data-expand-ex]').forEach(function (btn) {
      btn.onclick = function () {
        syncWorkoutDraftFromDOM(main);
        draft.exercises[Number(btn.getAttribute('data-expand-ex'))].expanded = true;
        renderWorkout(main);
      };
    });
    main.querySelectorAll('[data-toggle-perset]').forEach(function (btn) {
      btn.onclick = function () {
        syncWorkoutDraftFromDOM(main);
        const ex = draft.exercises[Number(btn.getAttribute('data-toggle-perset'))];
        ex.perSetMode = !ex.perSetMode;
        scheduleDraftAutosave();
        renderWorkout(main);
      };
    });
    main.querySelectorAll('[data-del-set]').forEach(function (btn) {
      btn.onclick = function () {
        syncWorkoutDraftFromDOM(main);
        const parts = btn.getAttribute('data-del-set').split(':');
        const ex = draft.exercises[Number(parts[0])];
        if (ex.sets.length > 1) { ex.sets.splice(Number(parts[1]), 1); ex.setsCount = ex.sets.length; scheduleDraftAutosave(); renderWorkout(main); }
      };
    });
    main.querySelectorAll('[data-toggle-more]').forEach(function (btn) {
      btn.onclick = function () {
        syncWorkoutDraftFromDOM(main);
        const k = btn.getAttribute('data-toggle-more');
        state.expandedMoreOptions[k] = !state.expandedMoreOptions[k];
        renderWorkout(main);
      };
    });
    main.querySelectorAll('[data-add-more]').forEach(function (btn) {
      btn.onclick = async function () {
        syncWorkoutDraftFromDOM(main);
        const parts = btn.getAttribute('data-add-more').split(':');
        const mObj = planGroup.muscles.find(function (m) { return m.id === parts[0]; });
        const opt = mObj && mObj.moreOptions[Number(parts[1])];
        if (!opt) return;
        const prev = await db.getLastExercisePerformance(opt.id, opt.name, draft.date);
        draft.exercises.push(makeExerciseCardObj(opt, mObj.id, prev));
        scheduleDraftAutosave();
        UI.showToast(opt.name + ' added');
        renderWorkout(main);
      };
    });
    main.querySelector('#addCustomExBtn').onclick = function () { syncWorkoutDraftFromDOM(main); openAddExerciseModal(); };

    main.querySelector('#saveWorkoutBtn').onclick = async function () {
      if (state.savingWorkout) return;
      syncWorkoutDraftFromDOM(main);

      const confirmedValid = draft.exercises.filter(hasValidExerciseData);
      const hasAbs = Boolean(draft.absVideo);
      if (confirmedValid.length === 0 && !hasAbs && !draft.tendonDone) {
        UI.showToast('Confirm at least one exercise before saving Full');
        return;
      }

      state.savingWorkout = true;
      try {
        const targetDate = state.editingWorkoutDate || draft.date || state.todayKey;

        // Save body weight ONLY if explicitly typed by user
        const bwRaw = String(draft.bodyWeight || '').trim();
        if (bwRaw !== '') {
          const bwVal = Number(bwRaw);
          if (Number.isFinite(bwVal) && bwVal >= 20 && bwVal <= 300) {
            await db.put('weights', { date: targetDate, weight: Math.round(bwVal * 10) / 10, updatedAt: Date.now() });
            state.weights = await db.getAllWeightsSortedAsc();
          }
        }

        const saveObj = {
          date: targetDate,
          group: draft.group,
          variant: draft.variant,
          templateId: draft.group + draft.variant,
          templateName: draft.templateName,
          durationMinutes: draft.durationMinutes ? Number(draft.durationMinutes) : null,
          absVideo: draft.absVideo || '',
          tendonDone: Boolean(draft.tendonDone),
          notes: (draft.notes || '').trim(),
          savedAt: Date.now(),
          exercises: draft.exercises.map(function (ex) {
            return {
              id: ex.id,
              name: ex.name,
              muscle: ex.muscle,
              skipped: Boolean(ex.skipped),
              confirmed: Boolean(ex.confirmed && !ex.skipped),
              isTimed: Boolean(ex.isTimed),
              rir: ex.rir || '',
              note: (ex.note || '').trim(),
              sets: (ex.sets || []).map(function (s) {
                return { weight: s.weight, reps: s.reps, timeSeconds: s.timeSeconds || '', rir: s.rir || ex.rir || '' };
              })
            };
          })
        };

        await db.put('workouts', saveObj);
        if (!state.editingWorkoutDate) {
          await clearDraftById('draft-' + targetDate);
          await markDay(targetDate, 'full', { source: 'workout' });
        }

        // Recompute derived PRs safely from all saved workouts (preserves manual PRs!)
        state.workouts = await db.getAllWorkoutsSortedDesc();
        const recomputed = Prog.recomputeAllDerivedPRs(state.workouts, state.prs, state.settings.prStarts, Date.now());
        for (let i = 0; i < state.prs.length; i++) {
          if (!state.prs[i].manual) await db.remove('prs', state.prs[i].id);
        }
        for (let i = 0; i < recomputed.length; i++) {
          await db.put('prs', recomputed[i]);
        }
        state.prs = await db.getAllPRsSortedDesc();
        await syncRankAndAchievements(true);

        const wasEdit = Boolean(state.editingWorkoutDate);
        state.editingWorkoutDate = null;
        state.workoutDraft = null;
        UI.showToast(wasEdit ? 'Workout updated' : 'Workout saved — marked Full');
        state.tab = wasEdit ? 'history' : 'today';
        render();
      } catch (err) {
        UI.showToast('Save failed — draft preserved');
      } finally {
        state.savingWorkout = false;
      }
    };
  }

  /* ==================== WORKOUT HISTORY (EDIT / DELETE) ==================== */

  function renderWorkoutHistory(main) {
    let html = '<section class="card">' +
      '<div class="card-title"><span>Workout history</span><button type="button" class="btn btn-sm btn-ghost" id="backToWorkoutBtn">Back</button></div>' +
      '<p class="card-subtitle" style="margin-bottom:0;">Deleting an entry unlocks other options for that day and recomputes PRs.</p></section>';

    // Combine full workouts AND Minimum/Shield day entries so any day can be deleted to unlock other options
    const entriesMap = {};
    state.workouts.forEach(function (w) {
      entriesMap[w.date] = { date: w.date, type: 'full', workout: w, dayRec: state.days[w.date] || null };
    });
    Object.keys(state.days).forEach(function (dk) {
      const d = state.days[dk];
      if (!entriesMap[dk] && d && (d.status === 'minimum' || d.status === 'shield')) {
        entriesMap[dk] = { date: dk, type: d.status, workout: null, dayRec: d };
      }
    });
    const allDatesDesc = Object.keys(entriesMap).sort().reverse();

    if (allDatesDesc.length === 0) {
      html += '<section class="card"><p class="muted" style="margin:0;">No saved workouts or entries yet.</p></section>';
    } else {
      allDatesDesc.forEach(function (dk) {
        const entry = entriesMap[dk];
        if (entry.type === 'full') {
          const w = entry.workout;
          const conf = (w.exercises || []).filter(function (e) { return !e.skipped && e.confirmed !== false; }).length;
          html += '<section class="card">' +
            '<div class="row-between">' +
              '<div><strong style="font-size:15px;">' + UI.esc(w.templateName || w.templateId) + '</strong>' +
              '<div class="muted" style="font-size:12px;">' + Dates.formatShortDate(w.date) + ' · ' + conf + ' exercises</div></div>' +
              '<div class="row">' +
                '<button type="button" class="btn btn-sm" data-edit-hist="' + w.date + '" style="min-height:36px;">Edit</button>' +
                '<button type="button" class="btn btn-sm btn-muted-danger" data-del-hist="' + w.date + '" style="min-height:36px;">Delete</button>' +
              '</div>' +
            '</div>' +
          '</section>';
        } else {
          const d = entry.dayRec;
          const title = entry.type === 'minimum' ? 'Bare minimum' : 'Shield';
          const reason = entry.type === 'minimum' ? (d.minReason || '') : (d.shieldReason || '');
          html += '<section class="card">' +
            '<div class="row-between">' +
              '<div><strong style="font-size:15px;">' + title + '</strong>' +
              '<div class="muted" style="font-size:12px;">' + Dates.formatShortDate(dk) + (reason ? ' · ' + UI.esc(reason) : '') + '</div></div>' +
              '<button type="button" class="btn btn-sm btn-muted-danger" data-del-day="' + dk + '" style="min-height:36px;">Delete</button>' +
            '</div>' +
          '</section>';
        }
      });
    }
    main.innerHTML = html;

    main.querySelectorAll('[data-del-day]').forEach(function (btn) {
      btn.onclick = function () {
        const dk = btn.getAttribute('data-del-day');
        UI.openModal(
          '<h2 class="card-title">Delete entry?</h2><p class="card-subtitle">Deletes the entry for ' + Dates.formatShortDate(dk) + ' and unlocks Full / Bare minimum / Shield for that day.</p>' +
          '<div class="grid-2 mt-12"><button type="button" class="btn btn-ghost" id="ddDayCancel">Cancel</button><button type="button" class="btn btn-muted-danger" id="ddDayConfirm">Delete</button></div>',
          function (sheet) {
            sheet.querySelector('#ddDayCancel').onclick = UI.closeModal;
            sheet.querySelector('#ddDayConfirm').onclick = async function () {
              await db.remove('days', dk);
              delete state.days[dk];
              await syncRankAndAchievements(false);
              UI.closeModal();
              UI.showToast('Entry deleted — options unlocked');
              renderWorkoutHistory(main);
            };
          }
        );
      };
    });

    main.querySelector('#backToWorkoutBtn').onclick = function () { state.tab = 'workout'; render(); };
    main.querySelectorAll('[data-edit-hist]').forEach(function (btn) {
      btn.onclick = function () {
        const dk = btn.getAttribute('data-edit-hist');
        const w = state.workouts.find(function (x) { return x.date === dk; });
        if (!w) return;
        state.editingWorkoutDate = dk;
        state.workoutDraft = D.clone(w);
        state.workoutDraft.bodyWeight = '';
        (state.workoutDraft.exercises || []).forEach(function (ex) {
          if (ex.confirmed === undefined) ex.confirmed = !ex.skipped;
          if (ex.setsCount == null) ex.setsCount = (ex.sets && ex.sets.length) || 3;
          if (ex.weight == null) ex.weight = (ex.sets && ex.sets[0] && ex.sets[0].weight) || '';
          if (ex.reps == null) ex.reps = (ex.sets && ex.sets[0] && ex.sets[0].reps) || '';
        });
        state.tab = 'workout';
        render();
      };
    });
    main.querySelectorAll('[data-del-hist]').forEach(function (btn) {
      btn.onclick = function () {
        const dk = btn.getAttribute('data-del-hist');
        UI.openModal(
          '<h2 class="card-title">Delete workout?</h2><p class="card-subtitle">Deletes workout for ' + Dates.formatShortDate(dk) + ' and recomputes derived PRs and status.</p>' +
          '<div class="grid-2 mt-12"><button type="button" class="btn btn-ghost" id="dhCancel">Cancel</button><button type="button" class="btn btn-muted-danger" id="dhConfirm">Delete</button></div>',
          function (sheet) {
            sheet.querySelector('#dhCancel').onclick = UI.closeModal;
            sheet.querySelector('#dhConfirm').onclick = async function () {
              await db.remove('workouts', dk);
              if (state.days[dk] && state.days[dk].source === 'workout') {
                await db.remove('days', dk);
                delete state.days[dk];
              }
              state.workouts = await db.getAllWorkoutsSortedDesc();
              const recomputed = Prog.recomputeAllDerivedPRs(state.workouts, state.prs, state.settings.prStarts, Date.now());
              for (let i = 0; i < state.prs.length; i++) {
                if (!state.prs[i].manual) await db.remove('prs', state.prs[i].id);
              }
              for (let i = 0; i < recomputed.length; i++) await db.put('prs', recomputed[i]);
              state.prs = await db.getAllPRsSortedDesc();
              await syncRankAndAchievements(false);
              UI.closeModal();
              UI.showToast('Workout deleted');
              renderWorkoutHistory(main);
            };
          }
        );
      };
    });
  }

  /* ==================== PROGRESS (12-MONTH HEAT MAP + COVERAGE + MONTHLY REPORT + PRs + WEIGHT + GOALS) ==================== */

  function openDayDetailModal(dateKey) {
    const opts = getScheduleOpts();
    const earliest = getEarliestTrackedDate();
    const status = Dates.getCalendarDayStatus(dateKey, state.days, state.todayKey, earliest, opts);
    const dayRec = state.days[dateKey] || null;
    const workout = state.workouts.find(function (w) { return w.date === dateKey; }) || null;
    const dayPRs = state.prs.filter(function (p) { return p.date === dateKey; });
    const journal = state.journals[dateKey] || null;

    let body = '<h2 class="card-title"><span>' + Dates.formatDisplayDate(dateKey) + '</span>' + UI.statusChipHtml(status === 'unmarked' || status === 'future' ? null : status) + '</h2>';
    if (dayRec && dayRec.status === 'shield' && dayRec.shieldReason) body += '<p class="muted"><strong>Shield reason:</strong> ' + UI.esc(dayRec.shieldReason) + '</p>';
    if (dayRec && dayRec.status === 'recovery' && dayRec.recoveryNote) body += '<p class="muted"><strong>Recovery note:</strong> ' + UI.esc(dayRec.recoveryNote) + '</p>';
    if (dayRec && dayRec.status === 'minimum') {
      if (dayRec.minReason) body += '<p class="muted"><strong>Bare minimum reason:</strong> ' + UI.esc(dayRec.minReason) + '</p>';
      if (Array.isArray(dayRec.minItems) && dayRec.minItems.length > 0) body += '<ul class="clean-list">' + dayRec.minItems.map(function (it) { return '<li>' + UI.esc(it) + '</li>'; }).join('') + '</ul>';
    }
    if (workout) {
      const skipped = (workout.exercises || []).filter(function (e) { return e.skipped; }).length;
      body += '<p style="font-size:14px;margin:8px 0;"><strong>Workout:</strong> ' + UI.esc(workout.templateName || workout.templateId) + (skipped ? ' · ' + skipped + ' skipped' : '') + (workout.durationMinutes ? ' · ' + workout.durationMinutes + ' min' : '') + '</p>';
    }
    if (dayPRs.length > 0) body += '<p style="font-size:14px;color:var(--accent);margin:6px 0;"><strong>PRs:</strong> ' + dayPRs.map(function (p) { return UI.esc(p.exerciseName) + ' ' + (p.prType === 'reps' ? (p.reps + ' reps') : (p.weight + 'kg×' + p.reps)); }).join(', ') + '</p>';
    if (journal && Dates.hasJournalContent(journal)) body += '<div class="divider"></div><p class="muted" style="margin:0;"><strong>Best set:</strong> ' + UI.esc(journal.bestSet || '—') + (journal.satisfaction ? ' · Satisfaction ' + journal.satisfaction + '/5' : '') + '</p>';
    body += '<div class="grid-2 mt-12">' +
      (workout ? '<button type="button" class="btn" id="ddEditWk">Edit workout</button>' : '<span></span>') +
      '<button type="button" class="btn btn-primary" id="dayDetailCloseBtn">Close</button></div>';

    UI.openModal(body, function (sheet) {
      sheet.querySelector('#dayDetailCloseBtn').onclick = UI.closeModal;
      const ew = sheet.querySelector('#ddEditWk');
      if (ew) ew.onclick = function () {
        UI.closeModal();
        state.tab = 'history';
        render();
      };
    });
  }

  function buildLineChartSvg(points, options) {
    if (!points || points.length === 0) return '<p class="muted" style="margin:0;">' + UI.esc(options.emptyText || 'No data yet.') + '</p>';
    const W = 340, H = 175, padL = 38, padR = 12, padT = 14, padB = 26;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const vals = [];
    points.forEach(function (p) { vals.push(p.y1); if (p.y2 != null) vals.push(p.y2); });
    if (options.targetLine != null) vals.push(options.targetLine);
    let minV = Math.min.apply(null, vals), maxV = Math.max.apply(null, vals);
    if (maxV - minV < 1) { minV -= 1; maxV += 1; } else { const m = (maxV - minV) * 0.14; minV -= m; maxV += m; }
    if (options.minZero && minV < 0) minV = 0;

    function xAt(i) { return points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW; }
    function yAt(v) { return padT + ((maxV - v) / (maxV - minV)) * plotH; }

    let svg = '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '">';
    [maxV, (maxV + minV) / 2, minV].forEach(function (t) {
      const y = yAt(t).toFixed(1);
      svg += '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="#26262E" stroke-width="1"/>';
      svg += '<text x="' + (padL - 5) + '" y="' + (Number(y) + 3.5) + '" fill="#A1A1AA" font-size="9" text-anchor="end">' + t.toFixed(options.decimals || 0) + '</text>';
    });
    if (options.targetLine != null) {
      const ty = yAt(options.targetLine).toFixed(1);
      svg += '<line x1="' + padL + '" y1="' + ty + '" x2="' + (W - padR) + '" y2="' + ty + '" stroke="#8493A3" stroke-width="1.2" stroke-dasharray="4,3"/>';
    }
    if (points[0].y2 != null && points.length > 1) {
      svg += '<polyline fill="none" stroke="#52525E" stroke-width="1.2" stroke-dasharray="3,2" points="' + points.map(function (p, i) { return xAt(i).toFixed(1) + ',' + yAt(p.y1).toFixed(1); }).join(' ') + '"/>';
    }
    points.forEach(function (p, i) { svg += '<circle cx="' + xAt(i).toFixed(1) + '" cy="' + yAt(p.y1).toFixed(1) + '" r="2.7" fill="' + (p.y2 != null ? '#8E929B' : '#FFD100') + '"/>'; });
    if (points.length > 1) {
      svg += '<polyline fill="none" stroke="#FFD100" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="' + points.map(function (p, i) { return xAt(i).toFixed(1) + ',' + yAt(p.y2 != null ? p.y2 : p.y1).toFixed(1); }).join(' ') + '"/>';
    }
    svg += '<text x="' + padL + '" y="' + (H - 6) + '" fill="#A1A1AA" font-size="9">' + points[0].label + '</text>';
    svg += '<text x="' + (W - padR) + '" y="' + (H - 6) + '" fill="#A1A1AA" font-size="9" text-anchor="end">' + points[points.length - 1].label + '</text></svg>';
    return svg;
  }

  function renderProgress(main) {
    let html = '<div class="seg-tabs">' +
      [{ id: 'calendar', label: 'Calendar' }, { id: 'prs', label: 'PRs' }, { id: 'weight', label: 'Weight' }, { id: 'goals', label: 'Goals' }].map(function (t) {
        return '<button type="button" class="seg-tab ' + (state.progressSub === t.id ? 'active' : '') + '" data-psub="' + t.id + '">' + t.label + '</button>';
      }).join('') + '</div>';

    if (state.progressSub === 'calendar') html += renderProgressCalendar();
    else if (state.progressSub === 'prs') html += renderProgressPRs();
    else if (state.progressSub === 'weight') html += renderProgressWeight();
    else if (state.progressSub === 'goals') html += renderProgressGoals();

    main.innerHTML = html;
    main.querySelectorAll('[data-psub]').forEach(function (btn) {
      btn.onclick = function () { state.progressSub = btn.getAttribute('data-psub'); renderProgress(main); };
    });
    bindProgressEvents(main);
  }

  function renderProgressCalendar() {
    const opts = getScheduleOpts();
    const earliest = getEarliestTrackedDate();
    let html = '<div class="seg-tabs seg-tabs-3">' +
      ['year', 'month', 'week'].map(function (v) {
        return '<button type="button" class="seg-tab ' + (state.calendarView === v ? 'active' : '') + '" data-calview="' + v + '">' + v.charAt(0).toUpperCase() + v.slice(1) + '</button>';
      }).join('') + '</div>';

    if (state.calendarView === 'year') {
      const year = state.selectedYear;
      let counts = { full: 0, minimum: 0, shield: 0, recovery: 0, missed: 0 };
      let tiles = '';

      for (let m = 1; m <= 12; m++) {
        const mk = year + '-' + (m < 10 ? '0' + m : String(m));
        const dim = Dates.getDaysInMonth(year, m);
        const padMon = Dates.getWeekday(mk + '-01') === 0 ? 6 : (Dates.getWeekday(mk + '-01') - 1);
        let mCells = '';
        let mActive = 0;
        for (let p = 0; p < padMon; p++) mCells += '<div class="mm-cell" style="visibility:hidden;"></div>';
        for (let d = 1; d <= dim; d++) {
          const dk = mk + '-' + (d < 10 ? '0' + d : String(d));
          const st = Dates.getCalendarDayStatus(dk, state.days, state.todayKey, earliest, opts);
          if (counts[st] !== undefined) counts[st]++;
          if (st === 'full' || st === 'minimum') mActive++;
          mCells += '<div class="mm-cell mm-' + st + '"></div>';
        }
        tiles += '<button type="button" class="mini-month-tile" data-drill-month="' + mk + '">' +
          '<div class="mini-month-head"><strong>' + Dates.getMonthName(m).slice(0, 3) + '</strong><span>' + mActive + '</span></div>' +
          '<div class="mini-month-cells">' + mCells + '</div>' +
        '</button>';
      }

      html += '<section class="card">' +
        '<div class="card-title"><button type="button" class="btn btn-sm btn-ghost" id="prevYearBtn">←</button><span>' + year + ' overview</span><button type="button" class="btn btn-sm btn-ghost" id="nextYearBtn">→</button></div>' +
        '<div class="year-months-grid">' + tiles + '</div>' +
        '<div class="hm-legend">' +
          '<span><i class="hm-swatch hm-full"></i>Full (' + counts.full + ')</span>' +
          '<span><i class="hm-swatch hm-minimum"></i>Min (' + counts.minimum + ')</span>' +
          '<span><i class="hm-swatch hm-shield"></i>Shield (' + counts.shield + ')</span>' +
          '<span><i class="hm-swatch hm-recovery"></i>Recovery (' + counts.recovery + ')</span>' +
          '<span><i class="hm-swatch hm-missed"></i>Missed (' + counts.missed + ')</span>' +
        '</div>' +
      '</section>';
    } else if (state.calendarView === 'month') {
      const mk = state.selectedMonthKey;
      const parts = mk.split('-').map(Number);
      const y = parts[0], m = parts[1];
      const dim = Dates.getDaysInMonth(y, m);
      const padMon = Dates.getWeekday(mk + '-01') === 0 ? 6 : (Dates.getWeekday(mk + '-01') - 1);
      let grid = '';
      for (let p = 0; p < padMon; p++) grid += '<div class="cal-cell empty"></div>';
      for (let d = 1; d <= dim; d++) {
        const dk = mk + '-' + (d < 10 ? '0' + d : String(d));
        const st = Dates.getCalendarDayStatus(dk, state.days, state.todayKey, earliest, opts);
        grid += '<button type="button" class="cal-cell ' + ((st === 'full' || st === 'minimum' || st === 'shield' || st === 'recovery' || st === 'missed') ? ('st-' + st) : '') + (dk === state.todayKey ? ' is-today' : '') + '" data-cal-day="' + dk + '">' + (st === 'missed' ? '×' : d) + '</button>';
      }
      const mReport = Prog.computeMonthlyReport(mk, state.days, state.workouts, state.prs, state.journals, state.protein, state.runs, state.todayKey, opts, earliest);
      html += '<section class="card">' +
        '<div class="card-title"><button type="button" class="btn btn-sm btn-ghost" id="prevMonthBtn">←</button><span>' + Dates.getMonthName(m) + ' ' + y + '</span><button type="button" class="btn btn-sm btn-ghost" id="nextMonthBtn">→</button></div>' +
        '<div class="cal-header-row"><div>M</div><div>T</div><div>W</div><div>T</div><div>F</div><div>S</div><div>S</div></div>' +
        '<div class="cal-grid">' + grid + '</div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title"><span>Monthly report</span><span class="chip chip-full">' + (mReport.completionPct == null ? 'No plan' : (mReport.completionPct + '%')) + '</span></div>' +
        '<p class="muted" style="margin:0;">Planned: <strong>' + mReport.completedPlanned + '/' + mReport.planned + '</strong> · Workouts: <strong>' + mReport.workouts + '</strong> · Sets: <strong>' + mReport.totalSets + '</strong> · PRs: <strong>' + mReport.prs + '</strong> · Journals: <strong>' + mReport.journalsSaved + '</strong>' + (mReport.avgSatisfaction != null ? ' · Avg mood: <strong>' + mReport.avgSatisfaction + '/5</strong>' : '') + '</p>' +
        '<p class="muted mt-8" style="margin-bottom:0;">Protein avg: <strong>' + (mReport.proteinAvg != null ? mReport.proteinAvg + 'g' : '—') + '</strong> · Running: <strong>' + mReport.runKm + ' km</strong> (' + mReport.runCount + ' runs)</p>' +
      '</section>';
    } else {
      const weekDates = Dates.getWeekDatesMonSun(state.selectedWeekAnchor);
      const shortNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      const TRACK_START = '2027-01-01';
      let planned2027 = 0, full2027 = 0, cFull = 0, cMin = 0, cShield = 0, cMissed = 0;

      const rowsHtml = weekDates.map(function (dk, idx) {
        const wd = Dates.getWeekday(dk);
        const dayNum = Number(dk.slice(8, 10));
        const leftLabel = shortNames[idx] + ' ' + dayNum;
        const plan = getPlannedTemplateForDate(dk);
        const isPre = dk < TRACK_START;
        const isFuture = dk > state.todayKey;
        const rec = state.days[dk] || null;
        let st = 'none';
        if (rec && rec.status) st = rec.status;
        else if (isPre) st = 'pre';
        else if (isFuture) st = 'future';
        else if (dk === state.todayKey) st = 'today_open';
        else st = 'missed';

        if (!isPre && wd !== 0) {
          planned2027++;
          if (st === 'full') full2027++;
        }
        if (!isPre) {
          if (st === 'full') cFull++;
          else if (st === 'minimum') cMin++;
          else if (st === 'shield') cShield++;
          else if (st === 'missed') cMissed++;
        }

        let statusHtml = '';
        let statusCls = '';
        if (st === 'full') { statusCls = 'st-full'; statusHtml = '<span style="color:var(--accent);">✓</span> Full'; }
        else if (st === 'minimum') { statusCls = 'st-minimum'; statusHtml = '– Minimum'; }
        else if (st === 'shield') { statusCls = 'st-shield'; statusHtml = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l7 3v6c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6l7-3z"/></svg> Shield'; }
        else if (st === 'missed') { statusCls = 'st-missed'; statusHtml = '× Missed'; }
        else if (st === 'future') { statusCls = 'st-future'; statusHtml = 'Upcoming'; }
        else { statusCls = 'st-future'; statusHtml = ''; } // Pre-2027 or unmarked today: no "Not marked"!

        return '<button type="button" class="week-day-row' + (dk === state.todayKey ? ' is-today' : '') + (isPre ? ' is-pre2027' : '') + '" data-cal-day="' + dk + '">' +
          '<span class="wdr-date">' + leftLabel + '</span>' +
          '<span class="wdr-workout">' + UI.esc(plan.shortLabel) + '</span>' +
          '<span class="wdr-status ' + statusCls + '">' + statusHtml + '</span>' +
        '</button>';
      }).join('');

      const pct = planned2027 > 0 ? Math.round((full2027 / planned2027) * 100) : 0;
      const rangeStr = Dates.formatShortDate(weekDates[0]).replace(/ \d{4}$/, '') + ' – ' + Dates.formatShortDate(weekDates[6]).replace(/ \d{4}$/, '');

      html += '<section class="card card-compact">' +
        '<div class="week-nav-line">' +
          '<button type="button" class="btn btn-sm btn-ghost" id="prevWeekBtn" style="min-height:36px;padding:4px 10px;">←</button>' +
          '<span>' + UI.esc(rangeStr) + '</span>' +
          '<button type="button" class="btn btn-sm btn-ghost" id="nextWeekBtn" style="min-height:36px;padding:4px 10px;">→</button>' +
        '</div>' +
        '<div style="font-size:15px;font-weight:700;margin-bottom:6px;">' + full2027 + ' of ' + planned2027 + ' workouts done</div>' +
        '<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%;"></div></div>' +
        '<div class="week-summary-counts">' +
          '<span>Full ' + cFull + '</span><span>Min ' + cMin + '</span><span>Shield ' + cShield + '</span><span>Missed ' + cMissed + '</span>' +
        '</div>' +
      '</section>' +
      '<section class="week-card-list">' + rowsHtml + '</section>';
    }
    return html;
  }

  function renderProgressPRs() {
    const coreSummary = Prog.getCorePRSummary(state.settings.prStarts, state.prs);
    const namesMap = {};
    coreSummary.forEach(function (c) { namesMap[c.name] = true; });
    state.prs.forEach(function (p) { if (p.exerciseName) namesMap[p.exerciseName] = true; });
    const names = Object.keys(namesMap).sort();
    if (!state.prSelectedExercise || !namesMap[state.prSelectedExercise]) state.prSelectedExercise = 'Bench Press';

    let html = '<section class="card">' +
      '<div class="card-title"><span>Personal records</span><button type="button" class="btn btn-sm btn-primary" id="addManualPRBtn">+ Add PR</button></div>' +
      '<p class="card-subtitle">Pull-Up and Push-Up count max reps in one unbroken set only.</p>' +
      coreSummary.map(function (c) {
        const valTxt = c.currentValue != null ? (c.currentValue + ' ' + c.unit) : 'Not set';
        const subTxt = c.currentDate
          ? ('Logged ' + Dates.formatShortDate(c.currentDate) + (c.startValue != null ? ' · Start: ' + c.startValue + ' ' + c.unit : ''))
          : (c.startValue != null ? ('Self-reported start: ' + c.startValue + ' ' + c.unit) : 'Tap Settings to set');
        return '<div class="list-row" style="cursor:pointer;" data-select-pr-name="' + UI.esc(c.name) + '">' +
          '<div><strong>' + UI.esc(c.name) + '</strong><div class="muted" style="font-size:12px;">' + UI.esc(subTxt) + '</div></div>' +
          '<span style="color:' + (c.currentValue != null ? 'var(--accent)' : 'var(--muted)') + ';font-weight:700;">' + valTxt + '</span></div>';
      }).join('') + '</section>';

    const selectedCore = coreSummary.find(function (c) { return c.name === state.prSelectedExercise; });
    const validRanges = [7, 30, 90, 180, 365];
    if (validRanges.indexOf(state.prRangeDays) === -1) state.prRangeDays = 30;
    const cutoff = Dates.addDays(state.todayKey, -state.prRangeDays);

    let pts = [], unitLbl = 'kg', prevLabel = 'Start of range', prevVal = null, nowVal = null;
    if (selectedCore) {
      unitLbl = selectedCore.unit;
      // Only REAL logged history points — never fabricate a progress line from starting reference!
      const ser = selectedCore.history.filter(function (h) { return h.date >= cutoff && h.date <= state.todayKey; });
      pts = ser.map(function (h) { return { y1: h.value, label: h.date.slice(5) }; });
      selectedCore.history.forEach(function (h) {
        if (h.date <= cutoff && (prevVal === null || h.value > prevVal)) prevVal = h.value;
      });
      nowVal = selectedCore.currentDate ? selectedCore.currentValue : null;
    } else {
      const res = Prog.getExerciseProgressSeries(state.prSelectedExercise, state.workouts, state.prs, state.prRangeDays, state.todayKey);
      pts = res.series.map(function (p) { return { y1: p.weight, label: p.date.slice(5) }; });
      const histAll = Prog.getExerciseProgressSeries(state.prSelectedExercise, state.workouts, state.prs, 3650, state.todayKey).series;
      histAll.forEach(function (h) {
        if (h.date <= cutoff && (prevVal === null || h.weight > prevVal)) prevVal = h.weight;
      });
      nowVal = res.compare.now ? res.compare.now.weight : null;
    }
    prevLabel = state.prRangeDays === 7 ? '1W ago' : state.prRangeDays === 30 ? '1M ago' : state.prRangeDays === 90 ? '3M ago' : state.prRangeDays === 180 ? '6M ago' : '1Y ago';
    const fmt = function (v) { return v != null ? (v + ' ' + unitLbl) : '—'; };

    html += '<section class="card"><div class="card-title"><span>PR graph</span><span class="chip chip-full">' + state.prs.length + ' logged</span></div>' +
      '<div class="field"><label for="prExerciseSelect">Exercise</label><select id="prExerciseSelect">' + names.map(function (n) { return '<option value="' + UI.esc(n) + '" ' + (state.prSelectedExercise === n ? 'selected' : '') + '>' + UI.esc(n) + '</option>'; }).join('') + '</select></div>' +
      '<div class="range-row">' + [{ d: 7, l: '1W' }, { d: 30, l: '1M' }, { d: 90, l: '3M' }, { d: 180, l: '6M' }, { d: 365, l: '1Y' }].map(function (r) { return '<button type="button" class="range-btn ' + (state.prRangeDays === r.d ? 'active' : '') + '" data-pr-range="' + r.d + '">' + r.l + '</button>'; }).join('') + '</div>' +
      buildLineChartSvg(pts, { decimals: 0, emptyText: 'No logged records in this range yet.' }) +
      '<div class="grid-2 mt-12"><div class="compare-box"><div class="lbl">' + prevLabel + '</div><div class="val">' + fmt(prevVal) + '</div></div><div class="compare-box is-now"><div class="lbl">Current best</div><div class="val">' + fmt(nowVal) + '</div></div></div></section>';

    return html;
  }

  function renderProgressWeight() {
    const sum = Prog.getWeightSummary(state.weights);
    if (sum.series.length === 0) {
      return '<section class="card" style="text-align:center;padding:28px 18px;">' +
        '<div class="card-title" style="justify-content:center;">Set your starting weight</div>' +
        '<p class="muted" style="margin:0 0 14px;">Log your actual body weight to track your 7-day average.</p>' +
        '<button type="button" class="btn btn-primary" id="openWeightSettingsBtn">Update body weight</button>' +
      '</section>';
    }
    const pts = sum.series.map(function (p) { return { y1: p.weight, y2: p.avg7, label: p.date.slice(5) }; });
    return '<section class="card"><div class="card-title"><span>Weight history</span></div>' +
      '<p class="card-subtitle">Enter daily body weight in Workout or Settings.</p>' +
      '<div class="compare-3">' +
        '<div class="compare-box"><div class="lbl">Lowest</div><div class="val">' + (sum.lowest != null ? sum.lowest.toFixed(1) + ' kg' : '—') + '</div></div>' +
        '<div class="compare-box is-now"><div class="lbl">Current</div><div class="val">' + (sum.current ? sum.current.weight.toFixed(1) + ' kg' : '—') + '</div></div>' +
        '<div class="compare-box"><div class="lbl">Highest</div><div class="val">' + (sum.highest != null ? sum.highest.toFixed(1) + ' kg' : '—') + '</div></div>' +
      '</div></section>' +
      '<section class="card"><div class="card-title"><span>7-day average graph</span>' + (sum.current ? '<span style="color:var(--accent);font-weight:700;">' + sum.current.avg7.toFixed(1) + ' kg</span>' : '') + '</div>' +
      buildLineChartSvg(pts, { decimals: 1, emptyText: 'No body weight entries yet.' }) +
      '<div class="hm-legend" style="margin-top:6px;"><span><i class="hm-swatch hm-full"></i>7-day avg</span><span><i class="hm-swatch hm-minimum"></i>Weigh-in</span></div></section>' +
      '<section class="card"><div class="card-title"><span>Entries</span></div>' + sum.series.slice().reverse().slice(0, 20).map(function (w) { return '<div class="list-row"><span>' + Dates.formatShortDate(w.date) + '</span><span><strong>' + w.weight.toFixed(1) + ' kg</strong> <span class="muted">(avg ' + w.avg7.toFixed(1) + ')</span></span></div>'; }).join('') + '</section>';
  }

  function renderProgressGoals() {
    const mk = state.selectedGoalsMonth;
    const parts = mk.split('-').map(Number);
    const f1 = Dates.getFortnightRange(mk, 'fortnight1');
    const f2 = Dates.getFortnightRange(mk, 'fortnight2');
    const achList = D.ACHIEVEMENTS.map(function (def) {
      const rec = state.achievementsMap[def.id] || null;
      return Object.assign({}, def, { unlocked: Boolean(rec), unlockedAt: rec ? rec.unlockedAt : null });
    });

    let html = '<section class="card"><div class="card-title"><button type="button" class="btn btn-sm btn-ghost" id="prevGoalsMonthBtn">←</button><span>Goals · ' + Dates.getMonthName(parts[1]) + ' ' + parts[0] + '</span><button type="button" class="btn btn-sm btn-ghost" id="nextGoalsMonthBtn">→</button></div></section>';

    [{ type: 'month', title: 'Monthly goals' }, { type: 'fortnight1', title: 'Fortnight 1 (' + f1.label + ')' }, { type: 'fortnight2', title: 'Fortnight 2 (' + f2.label + ')' }].forEach(function (sec) {
      const items = state.goals.filter(function (g) { return g.monthKey === mk && g.periodType === sec.type; });
      html += '<section class="card"><div class="card-title"><span style="font-size:14px;">' + sec.title + '</span><button type="button" class="btn btn-sm" data-add-goal="' + sec.type + '">+ Add</button></div>';
      if (items.length === 0) html += '<p class="muted" style="margin:0;">No goals set yet.</p>';
      items.forEach(function (g) {
        const chipCls = g.status === 'achieved' ? 'chip-achieved' : (g.status === 'partly' ? 'chip-partly' : (g.status === 'missed' ? 'chip-missed' : 'chip-unmarked'));
        const lbl = g.status === 'achieved' ? 'Achieved' : (g.status === 'partly' ? 'Partly' : (g.status === 'missed' ? '× Missed' : 'Pending'));
        html += '<div class="goal-card"><div class="row-between"><strong style="font-size:14px;">' + UI.esc(g.title) + '</strong><span class="row"><span class="chip ' + chipCls + '">' + lbl + '</span><button type="button" class="icon-btn" style="width:30px;height:30px;font-size:13px;" data-edit-goal="' + g.id + '">✎</button></span></div>' +
          (g.reason ? '<p class="muted mt-8" style="margin-bottom:0;">' + UI.esc(g.reason) + '</p>' : '') +
          '<div class="goal-status-row"><button type="button" class="goal-st-btn ' + (g.status === 'achieved' ? 'active-achieved' : '') + '" data-mark-goal="' + g.id + ':achieved">Achieved</button><button type="button" class="goal-st-btn ' + (g.status === 'partly' ? 'active-partly' : '') + '" data-mark-goal="' + g.id + ':partly">Partly</button><button type="button" class="goal-st-btn ' + (g.status === 'missed' ? 'active-missed' : '') + '" data-mark-goal="' + g.id + ':missed">Missed</button></div></div>';
      });
      html += '</section>';
    });

    // Permanent Achievements Collection (Section 8)
    const unlockedCount = achList.filter(function (a) { return a.unlocked; }).length;
    html += '<section class="card"><div class="card-title"><span>Achievements</span><span class="chip chip-full">' + unlockedCount + '/' + achList.length + '</span></div>' +
      achList.map(function (a) {
        return '<div class="achievement-item ' + (a.unlocked ? 'unlocked' : '') + '">' +
          '<div><strong style="font-size:14px;">' + (a.unlocked ? '<span class="ex-check">✓</span>' : '') + UI.esc(a.name) + '</strong><div class="muted" style="font-size:12px;">' + UI.esc(a.description) + '</div></div>' +
          '<span class="muted" style="font-size:11px;white-space:nowrap;">' + (a.unlocked ? Dates.formatShortDate(a.unlockedAt) : 'Locked') + '</span></div>';
      }).join('') + '</section>';

    return html;
  }

  function bindProgressEvents(main) {
    main.querySelectorAll('[data-calview]').forEach(function (btn) { btn.onclick = function () { state.calendarView = btn.getAttribute('data-calview'); renderProgress(main); }; });
    main.querySelectorAll('[data-drill-month]').forEach(function (btn) { btn.onclick = function () { state.selectedMonthKey = btn.getAttribute('data-drill-month'); state.calendarView = 'month'; renderProgress(main); }; });
    main.querySelectorAll('[data-cal-day]').forEach(function (btn) { btn.onclick = function () { openDayDetailModal(btn.getAttribute('data-cal-day')); }; });
    const prevY = main.querySelector('#prevYearBtn'); if (prevY) prevY.onclick = function () { state.selectedYear--; renderProgress(main); };
    const nextY = main.querySelector('#nextYearBtn'); if (nextY) nextY.onclick = function () { state.selectedYear++; renderProgress(main); };
    const prevM = main.querySelector('#prevMonthBtn'); if (prevM) prevM.onclick = function () { state.selectedMonthKey = Dates.addMonths(state.selectedMonthKey, -1); renderProgress(main); };
    const nextM = main.querySelector('#nextMonthBtn'); if (nextM) nextM.onclick = function () { state.selectedMonthKey = Dates.addMonths(state.selectedMonthKey, 1); renderProgress(main); };
    const prevW = main.querySelector('#prevWeekBtn'); if (prevW) prevW.onclick = function () { state.selectedWeekAnchor = Dates.addDays(state.selectedWeekAnchor, -7); renderProgress(main); };
    const nextW = main.querySelector('#nextWeekBtn'); if (nextW) nextW.onclick = function () { state.selectedWeekAnchor = Dates.addDays(state.selectedWeekAnchor, 7); renderProgress(main); };
    const covBtn = main.querySelector('#toggleCovBtn'); if (covBtn) covBtn.onclick = function () { state.expandedCoverage = !state.expandedCoverage; renderProgress(main); };
    const owBtn = main.querySelector('#openWeightSettingsBtn');
    if (owBtn) owBtn.onclick = function () { state.tab = 'settings'; render(); };
    const prSel = main.querySelector('#prExerciseSelect'); if (prSel) prSel.onchange = function () { state.prSelectedExercise = prSel.value; renderProgress(main); };
    main.querySelectorAll('[data-select-pr-name]').forEach(function (el) { el.onclick = function () { state.prSelectedExercise = el.getAttribute('data-select-pr-name'); renderProgress(main); }; });
    main.querySelectorAll('[data-pr-range]').forEach(function (btn) { btn.onclick = function () { state.prRangeDays = Number(btn.getAttribute('data-pr-range')); renderProgress(main); }; });
    const addPR = main.querySelector('#addManualPRBtn');
    if (addPR) addPR.onclick = function () {
      UI.openModal(
        '<h2 class="card-title">Add PR</h2>' +
        '<div class="field"><label>Exercise</label><select id="mprKey">' + D.CORE_PRS.map(function (c) { return '<option value="' + c.key + '">' + UI.esc(c.name) + ' (' + c.unit + ')</option>'; }).join('') + '</select></div>' +
        '<div class="grid-2"><div class="field"><label id="mprValLabel">Weight (kg)</label><input type="number" id="mprVal" step="0.5" min="1"></div><div class="field" id="mprRepsWrap"><label>Reps</label><input type="number" id="mprReps" step="1" min="1" value="1"></div></div>' +
        '<div class="field"><label>Date</label><input type="text" id="mprDate" value="' + state.todayKey + '"></div>' +
        '<div class="grid-2 mt-12"><button type="button" class="btn btn-ghost" id="mprCancel">Cancel</button><button type="button" class="btn btn-primary" id="mprSave">Save PR</button></div>',
        function (sheet) {
          const ks = sheet.querySelector('#mprKey');
          const sync = function () { const d = D.CORE_PRS.find(function (c) { return c.key === ks.value; }); const r = d && d.type === 'reps'; sheet.querySelector('#mprValLabel').textContent = r ? 'Max reps (1 unbroken set)' : 'Weight (kg)'; sheet.querySelector('#mprRepsWrap').style.display = r ? 'none' : ''; };
          ks.onchange = sync; sync();
          sheet.querySelector('#mprCancel').onclick = UI.closeModal;
          sheet.querySelector('#mprSave').onclick = async function () {
            const def = D.CORE_PRS.find(function (c) { return c.key === ks.value; });
            const val = Number(sheet.querySelector('#mprVal').value);
            const reps = Number(sheet.querySelector('#mprReps').value) || 1;
            const date = sheet.querySelector('#mprDate').value.trim();
            if (!def || !Number.isFinite(val) || val <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { UI.showToast('Invalid PR input'); return; }
            await db.put('prs', { id: 'pr-manual-' + def.key + '-' + Date.now(), coreKey: def.key, date: date, exerciseId: 'core-' + def.key, exerciseName: def.name, prType: def.type, weight: def.type === 'weight' ? val : 0, reps: def.type === 'reps' ? Math.round(val) : Math.round(reps), estimated1RM: def.type === 'weight' ? Prog.computeEstimated1RM(val, reps) : 0, manual: true, createdAt: Date.now() });
            state.prs = await db.getAllPRsSortedDesc();
            state.prSelectedExercise = def.name;
            UI.closeModal();
            renderProgress(main);
          };
        }
      );
    };
    const pGM = main.querySelector('#prevGoalsMonthBtn'); if (pGM) pGM.onclick = function () { state.selectedGoalsMonth = Dates.addMonths(state.selectedGoalsMonth, -1); renderProgress(main); };
    const nGM = main.querySelector('#nextGoalsMonthBtn'); if (nGM) nGM.onclick = function () { state.selectedGoalsMonth = Dates.addMonths(state.selectedGoalsMonth, 1); renderProgress(main); };
    main.querySelectorAll('[data-add-goal]').forEach(function (btn) { btn.onclick = function () { openGoalModal(null, btn.getAttribute('data-add-goal')); }; });
    main.querySelectorAll('[data-edit-goal]').forEach(function (btn) { btn.onclick = function () { const g = state.goals.find(function (x) { return x.id === btn.getAttribute('data-edit-goal'); }); if (g) openGoalModal(g, g.periodType); }; });
    main.querySelectorAll('[data-mark-goal]').forEach(function (btn) {
      btn.onclick = function () {
        const parts = btn.getAttribute('data-mark-goal').split(':');
        const g = state.goals.find(function (x) { return x.id === parts[0]; });
        if (!g) return;
        UI.openModal('<h2 class="card-title">Mark goal: ' + UI.esc(parts[1]) + '</h2><div class="field"><label>One-line reason</label><input type="text" id="mgReason" value="' + UI.esc(g.reason || '') + '"></div><div class="grid-2 mt-12"><button type="button" class="btn btn-ghost" id="mgCancel">Cancel</button><button type="button" class="btn btn-primary" id="mgSave">Save</button></div>', function (sheet) {
          sheet.querySelector('#mgCancel').onclick = UI.closeModal;
          sheet.querySelector('#mgSave').onclick = async function () {
            await db.put('goals', Object.assign({}, g, { status: parts[1], reason: sheet.querySelector('#mgReason').value.trim(), updatedAt: Date.now() }));
            state.goals = await db.getAllGoalsSorted();
            UI.closeModal();
            renderProgress(main);
          };
        });
      };
    });
  }

  function openGoalModal(existingGoal, periodType) {
    const isEdit = Boolean(existingGoal);
    UI.openModal(
      '<h2 class="card-title">' + (isEdit ? 'Edit goal' : 'New goal') + '</h2>' +
      '<div class="field"><label>Goal</label><input type="text" id="goalTitleInput" value="' + UI.esc(isEdit ? existingGoal.title : '') + '"></div>' +
      '<div class="field"><label>One-line reason</label><input type="text" id="goalReasonInput" value="' + UI.esc(isEdit ? (existingGoal.reason || '') : '') + '"></div>' +
      '<div class="grid-2 mt-12">' + (isEdit ? '<button type="button" class="btn btn-muted-danger" id="goalDeleteBtn">Delete</button>' : '<button type="button" class="btn btn-ghost" id="goalCancelBtn">Cancel</button>') + '<button type="button" class="btn btn-primary" id="goalSaveBtn">Save</button></div>',
      function (sheet) {
        const c = sheet.querySelector('#goalCancelBtn'); if (c) c.onclick = UI.closeModal;
        const d = sheet.querySelector('#goalDeleteBtn'); if (d) d.onclick = async function () { await db.remove('goals', existingGoal.id); state.goals = await db.getAllGoalsSorted(); UI.closeModal(); render(); };
        sheet.querySelector('#goalSaveBtn').onclick = async function () {
          const title = sheet.querySelector('#goalTitleInput').value.trim();
          const reason = sheet.querySelector('#goalReasonInput').value.trim();
          if (!title) { UI.showToast('Enter a goal title'); return; }
          const rec = isEdit ? Object.assign({}, existingGoal, { title: title, reason: reason, updatedAt: Date.now() }) : { id: 'goal-' + Date.now(), monthKey: state.selectedGoalsMonth, periodType: periodType, title: title, status: 'pending', reason: reason, createdAt: Date.now(), updatedAt: Date.now() };
          await db.put('goals', rec);
          state.goals = await db.getAllGoalsSorted();
          UI.closeModal();
          render();
        };
      }
    );
  }

  /* ==================== RUNNING (SINGLE-USER — NO ME/BROTHER SELECTOR) ==================== */

  function renderRunning(main) {
    const rnId = (state.settings && state.settings.primaryRunnerId) || 'me';
    const metrics = Run.computeRunnerMetrics(state.runs, rnId, state.todayKey);
    const targetSec = state.settings.runTargets && Number(state.settings.runTargets[rnId]) > 0 ? Number(state.settings.runTargets[rnId]) : null;
    const runStarts = (state.settings && state.settings.runPrStarts) || {};
    const verified1k = metrics.records[1000];
    const start1k = Number(runStarts[1000]) > 0 ? Number(runStarts[1000]) : null;
    const displayBestSec = verified1k ? verified1k.durationSeconds : start1k;
    const secsRemaining = (targetSec && displayBestSec != null) ? Math.max(0, displayBestSec - targetSec) : null;
    const pct1k = (targetSec && displayBestSec != null && displayBestSec > 0) ? Math.min(100, Math.round((targetSec / displayBestSec) * 100)) : 0;

    const editingRun = state.editingRunId ? Run.normalizeRun(state.runs.find(function (r) { return r.id === state.editingRunId; })) : null;
    const trends = Run.getRunnerTrends(state.runs, rnId, state.runRange, state.todayKey);
    const myRuns = state.runs.map(Run.normalizeRun).filter(function (r) { return r && r.runnerId === rnId; });

    let html = '<section class="card">' +
      '<div class="card-title"><span>Running</span><button type="button" class="btn btn-sm btn-ghost" id="editRunGoalsShortcut" style="min-height:36px;">Edit goals</button></div>' +
      '<div class="compare-3">' +
        '<div class="compare-box"><div class="lbl">' + (verified1k ? '1 km PR' : (start1k ? 'Start 1 km' : '1 km PR')) + '</div><div class="val">' + (displayBestSec ? Run.formatTimeSec(displayBestSec) : 'Not set') + '</div></div>' +
        '<div class="compare-box is-now"><div class="lbl">1 km target</div><div class="val">' + (targetSec ? Run.formatTimeSec(targetSec) : 'Not set') + '</div></div>' +
        '<div class="compare-box"><div class="lbl">Remaining</div><div class="val">' + (secsRemaining != null ? secsRemaining + 's' : '—') + '</div></div>' +
      '</div>' +
      (targetSec && displayBestSec ? '<div class="progress-track mt-8"><div class="progress-fill" style="width:' + pct1k + '%;"></div></div>' : '') +
      (!displayBestSec && !targetSec ? '<button type="button" class="btn mt-8" id="setupRunGoalsBtn">Set running PRs &amp; 1 km goal</button>' : '') +
    '</section>';

    // Metrics summary
    html += '<section class="card">' +
      '<div class="stat-mini-grid">' +
        '<div class="stat-mini"><strong>' + metrics.weekKm + '</strong><span>Week km</span></div>' +
        '<div class="stat-mini"><strong>' + metrics.monthKm + '</strong><span>Month km</span></div>' +
        '<div class="stat-mini"><strong>' + metrics.yearKm + '</strong><span>Year km</span></div>' +
        '<div class="stat-mini"><strong>' + metrics.totalRuns + '</strong><span>Runs</span></div>' +
      '</div>' +
      '<p class="muted mt-8" style="margin-bottom:0;font-size:12px;">Timed avg pace: <strong>' + metrics.avgPaceLabel + '</strong> · Speed: <strong>' + metrics.avgSpeedLabel + '</strong></p>' +
      '<button type="button" class="btn btn-primary mt-12" id="toggleLogRunBtn">' + (state.showLogRunForm || editingRun ? 'Hide run form' : '+ Log run') + '</button>' +
    '</section>';

    // Log / edit form (single user — no runner dropdown)
    if (state.showLogRunForm || editingRun) {
      const initMin = editingRun && editingRun.durationSeconds != null ? Math.floor(editingRun.durationSeconds / 60) : '';
      const initSec = editingRun && editingRun.durationSeconds != null ? editingRun.durationSeconds % 60 : '';
      html += '<section class="card"><div class="card-title"><span>' + (editingRun ? 'Edit run' : 'Log run') + '</span></div>' +
        '<input type="hidden" id="runRunnerSel" value="' + UI.esc(editingRun ? editingRun.runnerId : rnId) + '">' +
        '<div class="field"><label>Date</label><input type="text" id="runDateInput" value="' + UI.esc(editingRun ? editingRun.date : state.todayKey) + '"></div>' +
        '<div class="grid-2 mb-8" style="gap:6px;">' +
          '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px;grid-column:1/-1;">' +
            [{ k: 0.4, l: '400m' }, { k: 1, l: '1km' }, { k: 3, l: '3km' }, { k: 5, l: '5km' }].map(function (p) { return '<button type="button" class="range-btn" data-run-preset="' + p.k + '">' + p.l + '</button>'; }).join('') +
          '</div>' +
        '</div>' +
        '<div class="compact-inputs-3 mb-8">' +
          '<div><label>Distance (km)</label><input type="number" id="runKmInput" step="0.01" min="0.01" value="' + (editingRun ? editingRun.km : '') + '"></div>' +
          '<div><label>Min (opt)</label><input type="number" id="runMinInput" step="1" min="0" value="' + initMin + '"></div>' +
          '<div><label>Sec (0–59)</label><input type="number" id="runSecInput" step="1" min="0" max="59" value="' + initSec + '"></div>' +
        '</div>' +
        '<p id="liveRunPreview" class="muted mb-8" style="font-size:12px;">Pace: — · Speed: —</p>' +
        '<div class="mb-8">' +
          '<div class="field hidden" style="margin:0;"><label>Category</label><select id="runCatSel">' + D.RUN_CATEGORIES.map(function (c) { return '<option value="' + c + '" ' + (editingRun && editingRun.category === c ? 'selected' : '') + '>' + c + '</option>'; }).join('') + '</select></div>' +
          '<div class="field" style="margin:0;"><label>Note (opt)</label><input type="text" id="runNoteInput" value="' + UI.esc(editingRun ? editingRun.note : '') + '"></div>' +
        '</div>' +
        '<div class="grid-2">' +
          (editingRun ? '<button type="button" class="btn btn-ghost" id="runCancelEditBtn">Cancel</button>' : '<span></span>') +
          '<button type="button" class="btn btn-primary" id="saveRunBtn">' + (editingRun ? 'Update run' : 'Save run') + '</button>' +
        '</div></section>';
    }

    // Personal records (400m, 1km, 3km, 5km — verified run OR self-reported start)
    html += '<section class="card"><div class="card-title"><span>Personal records</span></div>' +
      '<div class="stat-mini-grid">' +
        Run.PR_DISTANCES.map(function (d) {
          const rec = metrics.records[d];
          const startS = Number(runStarts[d]) > 0 ? Number(runStarts[d]) : null;
          const valLabel = rec ? rec.timeLabel : (startS ? Run.formatTimeSec(startS) : '—');
          const lbl = d >= 1000 ? (d / 1000) + 'km' : d + 'm';
          return '<div class="stat-mini"><strong style="font-size:14px;">' + valLabel + '</strong><span>' + lbl + '</span></div>';
        }).join('') +
      '</div></section>';

    // Distance trend chart
    const distPts = trends.distanceSeries.map(function (p) { return { y1: p.km, label: p.label }; });
    html += '<section class="card"><div class="card-title"><span>Distance trend</span></div>' +
      buildLineChartSvg(distPts, { decimals: 1, minZero: true, emptyText: 'Log runs to see distance trends.' }) + '</section>';

    // History
    html += '<section class="card"><div class="card-title"><span>History</span></div>';
    if (myRuns.length === 0) html += '<p class="muted" style="margin:0;">No runs logged yet.</p>';
    else myRuns.forEach(function (r) {
      const ps = Run.computePaceAndSpeed(r.km, r.durationSeconds);
      html += '<div class="list-row"><div><strong style="font-size:14px;">' + r.km + ' km' + (r.durationSeconds ? ' · ' + Run.formatTimeSec(r.durationSeconds) : ' · untimed') + '</strong>' +
        '<div class="muted" style="font-size:12px;">' + Dates.formatShortDate(r.date) + (r.durationSeconds ? ' · ' + ps.paceLabel : '') + '</div></div>' +
        '<div class="row"><button type="button" class="icon-btn" style="width:32px;height:32px;font-size:13px;" data-edit-run="' + r.id + '">✎</button><button type="button" class="icon-btn" style="width:32px;height:32px;font-size:14px;" data-del-run="' + r.id + '">×</button></div></div>';
    });
    html += '</section>';

    main.innerHTML = html;

    const editGoalsBtn = main.querySelector('#editRunGoalsShortcut');
    if (editGoalsBtn) editGoalsBtn.onclick = function () { state.tab = 'settings'; render(); };
    const setupGoalsBtn = main.querySelector('#setupRunGoalsBtn');
    if (setupGoalsBtn) setupGoalsBtn.onclick = function () { state.tab = 'settings'; render(); };
    main.querySelector('#toggleLogRunBtn').onclick = function () { state.showLogRunForm = !state.showLogRunForm; state.editingRunId = null; renderRunning(main); };

    const kmIn = main.querySelector('#runKmInput');
    const minIn = main.querySelector('#runMinInput');
    const secIn = main.querySelector('#runSecInput');
    const prevEl = main.querySelector('#liveRunPreview');
    function updatePreview() {
      if (!prevEl || !kmIn) return;
      const totalS = (Number(minIn.value) || 0) * 60 + (Number(secIn.value) || 0);
      const ps = Run.computePaceAndSpeed(Number(kmIn.value), totalS);
      prevEl.textContent = 'Pace: ' + ps.paceLabel + ' · Speed: ' + ps.speedLabel;
    }
    if (kmIn) { kmIn.oninput = updatePreview; minIn.oninput = updatePreview; secIn.oninput = updatePreview; updatePreview(); }
    main.querySelectorAll('[data-run-preset]').forEach(function (btn) { btn.onclick = function () { if (kmIn) { kmIn.value = btn.getAttribute('data-run-preset'); updatePreview(); } }; });

    const saveRun = main.querySelector('#saveRunBtn');
    if (saveRun) saveRun.onclick = async function () {
      const check = Run.validateRunInput({
        date: main.querySelector('#runDateInput').value.trim(),
        km: kmIn.value,
        minutes: minIn.value,
        seconds: secIn.value
      }, state.todayKey);
      if (!check.valid) { UI.showToast(check.error); return; }
      const rec = {
        id: editingRun ? editingRun.id : ('run-' + Date.now()),
        runnerId: main.querySelector('#runRunnerSel').value,
        date: main.querySelector('#runDateInput').value.trim(),
        distanceMeters: check.distanceMeters,
        km: check.km,
        durationSeconds: check.durationSeconds,
        category: main.querySelector('#runCatSel').value,
        note: main.querySelector('#runNoteInput').value.trim(),
        splits: editingRun ? editingRun.splits : [],
        createdAt: editingRun ? editingRun.createdAt : Date.now(),
        updatedAt: Date.now()
      };
      await db.put('runs', rec);
      state.runs = await db.getAllRunsSortedDesc();
      state.editingRunId = null;
      state.showLogRunForm = false;
      await syncRankAndAchievements(true);
      UI.showToast(editingRun ? 'Run updated' : 'Run saved');
      renderRunning(main);
    };
    const cancelRun = main.querySelector('#runCancelEditBtn'); if (cancelRun) cancelRun.onclick = function () { state.editingRunId = null; state.showLogRunForm = false; renderRunning(main); };
    main.querySelectorAll('[data-edit-run]').forEach(function (btn) { btn.onclick = function () { state.editingRunId = btn.getAttribute('data-edit-run'); state.showLogRunForm = true; renderRunning(main); }; });
    main.querySelectorAll('[data-del-run]').forEach(function (btn) {
      btn.onclick = function () {
        const id = btn.getAttribute('data-del-run');
        UI.openModal('<h2 class="card-title">Delete run?</h2><div class="grid-2 mt-12"><button type="button" class="btn btn-ghost" id="drC">Cancel</button><button type="button" class="btn btn-muted-danger" id="drY">Delete</button></div>', function (sheet) {
          sheet.querySelector('#drC').onclick = UI.closeModal;
          sheet.querySelector('#drY').onclick = async function () {
            await db.remove('runs', id);
            state.runs = await db.getAllRunsSortedDesc();
            UI.closeModal();
            renderRunning(main);
          };
        });
      };
    });
  }

  /* ==================== PROTEIN ==================== */

  function renderProtein(main) {
    const stats = Prog.computeProteinStats(state.protein, state.settings.proteinTarget, state.todayKey);
    const pct = Math.min(100, Math.round((stats.todayTotal / stats.target) * 100));
    const todayEntries = state.protein.filter(function (e) { return e.date === state.todayKey; });
    const pts = stats.dailySeries.slice(-30).map(function (d) { return { y1: d.grams, label: d.date.slice(5) }; });

    main.innerHTML = '<section class="card card-accent">' +
      '<div class="card-title"><span>Protein today</span><button type="button" class="btn btn-sm btn-ghost" id="editProteinTargetBtn" style="min-height:34px;">Target: ' + stats.target + 'g</button></div>' +
      '<div style="font-size:28px;font-weight:800;color:var(--accent);font-variant-numeric:tabular-nums;">' + stats.todayTotal + ' / ' + stats.target + ' g</div>' +
      '<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%;"></div></div>' +
      '<div class="grid-2 mt-8"><input type="number" id="protGramsInput" step="1" min="1" placeholder="Grams (e.g. 30)"><input type="text" id="protFoodInput" placeholder="Food (optional)"></div>' +
      '<button type="button" class="btn btn-primary mt-8" id="addProteinBtn">+ Add protein</button></section>' +
      '<section class="card"><div class="card-title"><span>History & averages</span></div>' +
      '<div class="compare-3 mb-8"><div class="compare-box"><div class="lbl">Weekly avg</div><div class="val">' + stats.weeklyAvg + ' g</div></div><div class="compare-box"><div class="lbl">Monthly avg</div><div class="val">' + stats.monthlyAvg + ' g</div></div><div class="compare-box is-now"><div class="lbl">Target hit</div><div class="val">' + stats.daysHit + ' d</div></div></div>' +
      buildLineChartSvg(pts, { decimals: 0, minZero: true, targetLine: stats.target, emptyText: 'Add protein entries to see your graph.' }) + '</section>' +
      '<section class="card"><div class="card-title"><span>Today\'s entries</span></div>' +
      (todayEntries.length === 0 ? '<p class="muted" style="margin:0;">Nothing logged today yet.</p>' : todayEntries.map(function (e) { return '<div class="row-between mb-8" style="font-size:14px;"><span><strong>' + e.grams + ' g</strong>' + (e.food ? ' · ' + UI.esc(e.food) : '') + '</span><button type="button" class="icon-btn" style="width:30px;height:30px;" data-del-prot="' + e.id + '">×</button></div>'; }).join('')) + '</section>';

    main.querySelector('#addProteinBtn').onclick = async function () {
      const g = Number(main.querySelector('#protGramsInput').value);
      if (!Number.isFinite(g) || g <= 0) { UI.showToast('Enter grams > 0'); return; }
      await db.put('protein', { id: 'prot-' + Date.now(), date: state.todayKey, grams: Math.round(g * 10) / 10, food: main.querySelector('#protFoodInput').value.trim(), createdAt: Date.now() });
      state.protein = await db.getAllProteinSortedDesc();
      renderProtein(main);
    };
    main.querySelector('#editProteinTargetBtn').onclick = function () {
      UI.openModal('<h2 class="card-title">Protein target</h2><div class="field"><label>Daily target (g)</label><input type="number" id="ptInput" min="20" max="400" value="' + stats.target + '"></div><div class="grid-2 mt-12"><button type="button" class="btn btn-ghost" id="ptC">Cancel</button><button type="button" class="btn btn-primary" id="ptS">Save</button></div>', function (sheet) {
        sheet.querySelector('#ptC').onclick = UI.closeModal;
        sheet.querySelector('#ptS').onclick = async function () { const v = Number(sheet.querySelector('#ptInput').value); if (v >= 20) { state.settings.proteinTarget = Math.round(v); await db.saveSettings(state.settings); UI.closeModal(); renderProtein(main); } };
      });
    };
    main.querySelectorAll('[data-del-prot]').forEach(function (btn) { btn.onclick = async function () { await db.remove('protein', btn.getAttribute('data-del-prot')); state.protein = await db.getAllProteinSortedDesc(); renderProtein(main); }; });
  }

  /* ==================== SKILLS ==================== */

  function renderSkills(main) {
    const cats = [], seen = {};
    state.skills.forEach(function (s) { const c = s.category || 'Other'; if (!seen[c]) { seen[c] = true; cats.push(c); } });
    let html = '<section class="card card-accent"><div class="card-title"><span>Skills</span><button type="button" class="btn btn-sm btn-primary" id="addSkillBtn">+ Add skill</button></div><p class="card-subtitle" style="margin-bottom:0;">Tap a skill to unlock and save the date. No reps, no rings, no streak, no XP.</p></section>';
    cats.forEach(function (cat) {
      html += '<section class="card"><div class="card-title"><span>' + UI.esc(cat) + '</span></div>' +
        state.skills.filter(function (s) { return (s.category || 'Other') === cat; }).map(function (sk) {
          return '<div class="skill-item ' + (sk.unlocked ? 'unlocked' : '') + '"><div style="flex:1;cursor:pointer;" data-toggle-skill="' + UI.esc(sk.id) + '"><div style="font-weight:700;font-size:14px;">' + (sk.unlocked ? '<span class="ex-check">✓</span>' : '') + UI.esc(sk.name) + '</div><div class="muted" style="font-size:12px;">' + (sk.unlocked && sk.unlockedDate ? 'Unlocked ' + Dates.formatShortDate(sk.unlockedDate) : 'Locked') + '</div></div><div class="row"><a class="playlist-pill" href="' + UI.esc(getVideoUrlFor(sk.id, sk.name)) + '" target="_blank" rel="noopener noreferrer">▶</a><button type="button" class="link-edit-btn" data-edit-link="' + UI.esc(sk.id) + '" data-edit-link-name="' + UI.esc(sk.name) + '">✎</button></div></div>';
        }).join('') + '</section>';
    });
    main.innerHTML = html;
    main.querySelectorAll('[data-toggle-skill]').forEach(function (el) {
      el.onclick = async function () {
        const sk = state.skills.find(function (s) { return s.id === el.getAttribute('data-toggle-skill'); });
        if (!sk) return;
        const nu = !sk.unlocked;
        await db.put('skills', Object.assign({}, sk, { unlocked: nu, unlockedDate: nu ? state.todayKey : null }));
        state.skills = await db.getAllSkills();
        renderSkills(main);
      };
    });
    main.querySelectorAll('[data-edit-link]').forEach(function (btn) { btn.onclick = function () { openCustomLinkModal(btn.getAttribute('data-edit-link'), btn.getAttribute('data-edit-link-name')); }; });
    main.querySelector('#addSkillBtn').onclick = function () {
      UI.openModal('<h2 class="card-title">Add skill</h2><div class="field"><label>Skill name</label><input type="text" id="nsName"></div><div class="field"><label>Category</label><select id="nsCat"><option>Balance</option><option>Push</option><option>Pull</option><option>Core</option><option>Legs</option><option>Other</option></select></div><div class="grid-2 mt-12"><button type="button" class="btn btn-ghost" id="nsC">Cancel</button><button type="button" class="btn btn-primary" id="nsS">Add</button></div>', function (sheet) {
        sheet.querySelector('#nsC').onclick = UI.closeModal;
        sheet.querySelector('#nsS').onclick = async function () {
          const n = sheet.querySelector('#nsName').value.trim(); if (!n) return;
          await db.put('skills', { id: 'sk-custom-' + Date.now(), name: n, category: sheet.querySelector('#nsCat').value, unlocked: false, unlockedDate: null });
          state.skills = await db.getAllSkills(); UI.closeModal(); renderSkills(main);
        };
      });
    };
  }

  /* ==================== JOURNAL (CLEAN: SAVED ENTRIES HIDE + 24h WINDOW) ==================== */

  function openSavedJournalsModal(main) {
    const savedDates = Object.keys(state.journals || {})
      .filter(function (d) { return Dates.hasJournalContent(state.journals[d]); })
      .sort()
      .reverse();

    let body = '<h2 class="card-title"><span>Saved journals</span><span class="chip chip-full">' + savedDates.length + '</span></h2>';
    if (savedDates.length === 0) {
      body += '<p class="muted">No saved journals yet.</p>';
    } else {
      body += savedDates.map(function (dk) {
        const j = state.journals[dk];
        return '<div class="list-row" style="flex-direction:column;align-items:stretch;gap:4px;">' +
          '<div class="row-between"><strong>' + Dates.formatShortDate(dk) + '</strong>' +
            '<button type="button" class="btn btn-sm btn-ghost" data-edit-saved-j="' + dk + '" style="min-height:30px;padding:2px 8px;">Edit</button>' +
          '</div>' +
          (j.bestSet ? '<div class="muted"><strong style="color:var(--text);">Best set:</strong> ' + UI.esc(j.bestSet) + '</div>' : '') +
          (j.wentRight ? '<div class="muted"><strong style="color:var(--text);">Went right:</strong> ' + UI.esc(j.wentRight) + '</div>' : '') +
          (j.wentWrong ? '<div class="muted"><strong style="color:var(--text);">Went wrong:</strong> ' + UI.esc(j.wentWrong) + '</div>' : '') +
        '</div>';
      }).join('');
    }
    body += '<button type="button" class="btn btn-primary mt-12" id="sjCloseBtn">Done</button>';

    UI.openModal(body, function (sheet) {
      sheet.querySelector('#sjCloseBtn').onclick = UI.closeModal;
      sheet.querySelectorAll('[data-edit-saved-j]').forEach(function (btn) {
        btn.onclick = function () {
          state.selectedJournalDate = btn.getAttribute('data-edit-saved-j');
          state.editingSavedJournal = true;
          UI.closeModal();
          renderJournal(main);
        };
      });
    });
  }

  /* ==================== JOURNAL (ALL 5 STATES A-E, 48h WINDOW) ==================== */

  function renderJournal(main) {
    const opts = getScheduleOpts();
    const nowMs = Date.now();
    const jInfo = Dates.computeJournalStreak(state.days, state.journals, nowMs, state.todayKey, opts);
    const unsavedOpen = jInfo.openWindows; // State A / State D: eligible unsaved 48h windows
    const expiredUnsaved = Dates.listExpiredUnsavedJournals(state.days, state.journals, nowMs, state.todayKey); // State E
    const savedDates = Object.keys(state.journals || {}).filter(function (d) { return Dates.hasJournalContent(state.journals[d]); });
    const savedCount = savedDates.length;
    const todaySaved = Boolean(state.journals[state.todayKey] && Dates.hasJournalContent(state.journals[state.todayKey]));
    const todayMarkedEligible = Boolean(state.days[state.todayKey] && (state.days[state.todayKey].status === 'full' || state.days[state.todayKey].status === 'minimum'));

    if (!state.editingSavedJournal) {
      if (unsavedOpen.length > 0 && (!state.selectedJournalDate || !unsavedOpen.some(function (w) { return w.date === state.selectedJournalDate; }))) {
        state.selectedJournalDate = unsavedOpen[0].date;
      } else if (unsavedOpen.length === 0 && !state.selectedLateDate) {
        state.selectedJournalDate = null;
      }
    }

    let html = '<section class="card">' +
      '<div class="card-title" style="margin-bottom:0;">' +
        '<span>Journal streak</span>' +
        '<div class="row">' +
          '<button type="button" class="btn btn-sm btn-ghost" id="viewSavedJournalsBtn" style="min-height:34px;">Saved (' + savedCount + ')</button>' +
          '<span class="chip chip-full">' + jInfo.current + '</span>' +
        '</div>' +
      '</div>' +
    '</section>';

    // State D: multiple pending eligible 48h windows
    if (unsavedOpen.length > 1) {
      html += '<section class="card"><div class="card-title"><span>Pending journals</span><span class="chip chip-open">' + unsavedOpen.length + '</span></div>' +
        unsavedOpen.map(function (w) {
          return '<div class="list-row"><div><strong>' + Dates.formatShortDate(w.date) + '</strong><div class="countdown-text" data-window-end="' + w.windowEnd + '">' + Dates.formatCountdown(w.msRemaining) + '</div></div><button type="button" class="btn btn-sm" data-pick-journal="' + w.date + '">Write</button></div>';
        }).join('') + '</section>';
    }

    const activeDate = state.editingSavedJournal ? state.selectedJournalDate : (state.selectedLateDate || state.selectedJournalDate);

    if (!activeDate) {
      if (todaySaved) {
        // State B: genuinely completed & no other pending journals
        html += '<section class="card" style="text-align:center;padding:28px 18px;">' +
          '<div style="font-size:17px;font-weight:700;margin-bottom:6px;">All caught up</div>' +
          '<p class="muted" style="margin:0;">Come back tomorrow to journal.</p>' +
        '</section>';
      } else if (!todayMarkedEligible && expiredUnsaved.length === 0) {
        // State C: no workout / eligible journal today
        html += '<section class="card" style="text-align:center;padding:28px 18px;">' +
          '<div style="font-size:17px;font-weight:700;margin-bottom:6px;">No journal due yet</div>' +
          '<p class="muted" style="margin:0 0 14px;">Complete and log a workout to open today\'s journal.</p>' +
          '<button type="button" class="btn btn-primary" id="journalGoWorkoutBtn">Go to Workout</button>' +
        '</section>';
      } else if (expiredUnsaved.length > 0) {
        // State E: expired window(s) — allow late notes without restoring streak
        html += '<section class="card"><div class="card-title"><span>Window expired</span></div>' +
          '<p class="card-subtitle">You can still add late notes, but they won\'t restore the journal streak.</p>' +
          expiredUnsaved.slice(0, 5).map(function (ex) {
            return '<div class="list-row"><strong>' + Dates.formatShortDate(ex.date) + '</strong><button type="button" class="btn btn-sm" data-write-late="' + ex.date + '">Add note</button></div>';
          }).join('') + '</section>';
      }

      main.innerHTML = html;
      main.querySelector('#viewSavedJournalsBtn').onclick = function () { openSavedJournalsModal(main); };
      const gw = main.querySelector('#journalGoWorkoutBtn');
      if (gw) gw.onclick = async function () { await prepareWorkoutDraft(); state.tab = 'workout'; render(); };
      main.querySelectorAll('[data-write-late]').forEach(function (btn) {
        btn.onclick = function () { state.selectedLateDate = btn.getAttribute('data-write-late'); renderJournal(main); };
      });
      return;
    }

    const dayRec = state.days[activeDate];
    const existing = state.journals[activeDate] || { bestSet: '', wentRight: '', wentWrong: '', satisfaction: null };
    const win = Dates.getJournalWindowState(dayRec, existing, nowMs);
    let chosenSat = existing.satisfaction || null;

    // State A (or E when writing a late note)
    html += '<section class="card">' +
      '<div class="card-title"><span>' + Dates.formatShortDate(activeDate) + '</span>' +
        (win.isOpen ? '<span class="countdown-text" data-window-end="' + win.windowEnd + '">' + Dates.formatCountdown(win.msRemaining) + '</span>' : '<span class="chip chip-missed">Expired</span>') +
      '</div>' +
      (!win.isOpen ? '<p class="card-subtitle">Window expired. Late notes are saved without restoring the streak.</p>' : '') +
      '<div class="field hidden"><label>Session satisfaction (optional, 1–5)</label><div class="sat-row">' +
        [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" class="sat-btn ' + (Number(chosenSat) === n ? 'active' : '') + '" data-sat="' + n + '">' + n + '</button>'; }).join('') +
      '</div></div>' +
      '<div class="field"><label for="jBestSet">Best set</label><input type="text" id="jBestSet" placeholder="e.g. Bench 82 kg × 5" value="' + UI.esc(existing.bestSet || '') + '"></div>' +
      '<div class="field"><label for="jWentRight">What went right</label><textarea id="jWentRight" placeholder="What went well today...">' + UI.esc(existing.wentRight || '') + '</textarea></div>' +
      '<div class="field"><label for="jWentWrong">What went wrong</label><textarea id="jWentWrong" placeholder="Anything to improve...">' + UI.esc(existing.wentWrong || '') + '</textarea></div>' +
      '<div class="row">' +
        ((state.editingSavedJournal || state.selectedLateDate) ? '<button type="button" class="btn btn-ghost" id="cancelEditJBtn" style="width:auto;">Cancel</button>' : '') +
        '<button type="button" class="btn btn-primary" id="saveJournalBtn">Save journal</button>' +
      '</div>' +
    '</section>';

    main.innerHTML = html;
    main.querySelector('#viewSavedJournalsBtn').onclick = function () { openSavedJournalsModal(main); };
    const cancelEditJ = main.querySelector('#cancelEditJBtn');
    if (cancelEditJ) cancelEditJ.onclick = function () { state.editingSavedJournal = false; state.selectedLateDate = null; state.selectedJournalDate = null; renderJournal(main); };
    main.querySelectorAll('[data-pick-journal]').forEach(function (btn) { btn.onclick = function () { state.editingSavedJournal = false; state.selectedLateDate = null; state.selectedJournalDate = btn.getAttribute('data-pick-journal'); renderJournal(main); }; });
    main.querySelectorAll('[data-sat]').forEach(function (btn) {
      btn.onclick = function () {
        const val = Number(btn.getAttribute('data-sat'));
        chosenSat = chosenSat === val ? null : val;
        main.querySelectorAll('[data-sat]').forEach(function (b) { b.classList.toggle('active', Number(b.getAttribute('data-sat')) === chosenSat); });
      };
    });
    main.querySelector('#saveJournalBtn').onclick = async function () {
      const targetDate = activeDate;
      const dRec = state.days[targetDate];
      const prev = state.journals[targetDate] || null;
      const bestSet = main.querySelector('#jBestSet').value.trim();
      const wentRight = main.querySelector('#jWentRight').value.trim();
      const wentWrong = main.querySelector('#jWentWrong').value.trim();
      if (!bestSet && !wentRight && !wentWrong) { UI.showToast('Write at least one line to save'); return; }
      const saveNow = Date.now();
      const windowEnd = dRec && dRec.markedAt ? Number(dRec.markedAt) + D.JOURNAL_WINDOW_MS : 0;
      const savedInWindow = Boolean((prev && prev.savedInWindow === true) || (windowEnd > 0 && saveNow <= windowEnd));
      const rec = { date: targetDate, bestSet: bestSet, wentRight: wentRight, wentWrong: wentWrong, satisfaction: chosenSat, savedAt: saveNow, savedInWindow: savedInWindow };
      await db.put('journals', rec);
      state.journals[targetDate] = rec;
      state.editingSavedJournal = false;
      state.selectedLateDate = null;
      state.selectedJournalDate = null;
      await syncRankAndAchievements(true);
      UI.showToast('Journal saved');
      render();
    };
  }

  /* ==================== SETTINGS (SCHEDULE, OVERLAY, LOW-PERF, BLOB PHOTOS, STORAGE, BACKUP v5) ==================== */

  async function renderSettings(main) {
    const s = state.settings;
    const backupCheck = Dates.isBackupReminderDue(s.lastBackupDate, state.todayKey, D.BACKUP_REMINDER_DAYS);
    const est = await db.getStorageEstimate();
    let totalPhotoBytes = 0, photoCount = 0;
    Object.keys(state.photos).forEach(function (k) {
      const p = state.photos[k];
      if (!p) return;
      photoCount++;
      totalPhotoBytes += p.approxBytes || (p.blob ? p.blob.size : 0);
    });
    const estTxt = est && est.usage != null ? (Math.round(est.usage / 1024) + ' KB used (browser estimate)') : 'Unavailable';

    const dayLabels = [{ i: 1, n: 'Mon' }, { i: 2, n: 'Tue' }, { i: 3, n: 'Wed' }, { i: 4, n: 'Thu' }, { i: 5, n: 'Fri' }, { i: 6, n: 'Sat' }, { i: 0, n: 'Sun' }];
    const tplOpts = [{ id: 'pushA', n: 'Push A' }, { id: 'pullA', n: 'Pull A' }, { id: 'legsA', n: 'Legs + Shoulders A' }, { id: 'pushB', n: 'Push B' }, { id: 'pullB', n: 'Pull B' }, { id: 'legsB', n: 'Legs + Shoulders B' }, { id: 'rest', n: 'Recovery / Rest' }];

    main.innerHTML =
      '<section class="card"><div class="card-title"><span>Appearance</span><button type="button" class="btn btn-sm btn-ghost" id="resetAppearBtn">Reset to default</button></div>' +
        '<label class="check-row"><input type="checkbox" id="showWallToggle" ' + (s.showWallpaper !== false ? 'checked' : '') + '><span>Show wallpaper background</span></label>' +
        '<div class="field"><label for="photoVisSlider">Background photo <strong id="photoVisVal" style="color:var(--accent);float:right;">' + (s.photoVisibility || 35) + '%</strong></label><input type="range" id="photoVisSlider" min="10" max="70" value="' + (s.photoVisibility || 35) + '"></div>' +
        '<div class="field"><label for="cardOpSlider">Card opacity <strong id="cardOpVal" style="color:var(--accent);float:right;">' + (s.cardOpacity || 65) + '%</strong></label><input type="range" id="cardOpSlider" min="40" max="95" value="' + (s.cardOpacity || 65) + '"></div>' +
        '<label class="check-row"><input type="checkbox" id="lowPerfToggle" ' + (s.lowPerfMode ? 'checked' : '') + '><span>Low-performance mode</span></label>' +
      '</section>' +
      '<section class="card hidden"><div class="card-title"><span>Weekly schedule (prospective)</span></div>' +
        '<p class="card-subtitle">Changes apply from today forward. Past weeks stay unchanged.</p>' +
        dayLabels.map(function (dl) {
          return '<div class="row-between mb-8"><strong style="min-width:44px;font-size:13px;">' + dl.n + '</strong><select data-sched-day="' + dl.i + '">' +
            tplOpts.map(function (o) { return '<option value="' + o.id + '" ' + ((s.weekSchedule[dl.i] || 'rest') === o.id ? 'selected' : '') + '>' + o.n + '</option>'; }).join('') +
          '</select></div>';
        }).join('') +
        '<button type="button" class="btn mt-8" id="saveSchedBtn">Save schedule</button>' +
      '</section>' +
      '<section class="card"><div class="card-title"><span>Profile &amp; body weight</span></div>' +
        '<div class="field"><label for="setUserName">Your name (optional)</label><input type="text" id="setUserName" placeholder="Optional" value="' + UI.esc(s.userName || '') + '"></div>' +
        '<div class="row">' +
          '<input type="number" id="setBodyWeight" step="0.1" min="20" max="300" placeholder="Body weight (kg)">' +
          '<button type="button" class="btn btn-sm btn-primary" id="saveSetWeightBtn" style="min-width:90px;">Save kg</button>' +
        '</div>' +
      '</section>' +
      '<section class="card"><div class="card-title"><span>Personal Records &amp; Goals</span></div>' +
        '<p class="card-subtitle">Set your starting strength PRs, running PRs (min &amp; sec), and 1 km goal. Blank = not set.</p>' +
        '<div class="grid-2">' +
          '<div class="field"><label for="setPrBench">Bench Press (kg)</label><input type="number" id="setPrBench" step="0.5" min="0" placeholder="Not set" value="' + (s.prStarts && s.prStarts.bench != null ? s.prStarts.bench : '') + '"></div>' +
          '<div class="field"><label for="setPrSquat">Squat (kg)</label><input type="number" id="setPrSquat" step="0.5" min="0" placeholder="Not set" value="' + (s.prStarts && s.prStarts.squat != null ? s.prStarts.squat : '') + '"></div>' +
          '<div class="field"><label for="setPrDeadlift">Deadlift (kg)</label><input type="number" id="setPrDeadlift" step="0.5" min="0" placeholder="Not set" value="' + (s.prStarts && s.prStarts.deadlift != null ? s.prStarts.deadlift : '') + '"></div>' +
          '<div class="field"><label for="setPrPullup">Pull-Up (reps)</label><input type="number" id="setPrPullup" step="1" min="0" placeholder="Not set" value="' + (s.prStarts && s.prStarts.pullup != null ? s.prStarts.pullup : '') + '"></div>' +
          '<div class="field"><label for="setPrPushup">Push-Up (reps)</label><input type="number" id="setPrPushup" step="1" min="0" placeholder="Not set" value="' + (s.prStarts && s.prStarts.pushup != null ? s.prStarts.pushup : '') + '"></div>' +
        '</div>' +
        '<div class="divider"></div>' +
        '<div class="field"><label>1 km target time (min / sec)</label><div class="grid-2">' +
          '<input type="number" id="setRunTargetMin" min="0" placeholder="Min" value="' + (s.runTargets && s.runTargets[s.primaryRunnerId || 'me'] ? Math.floor(s.runTargets[s.primaryRunnerId || 'me'] / 60) : '') + '">' +
          '<input type="number" id="setRunTargetSec" min="0" max="59" placeholder="Sec" value="' + (s.runTargets && s.runTargets[s.primaryRunnerId || 'me'] ? (s.runTargets[s.primaryRunnerId || 'me'] % 60) : '') + '">' +
        '</div></div>' +
        [400, 1000, 3000, 5000].map(function (dist) {
          const curS = s.runPrStarts && Number(s.runPrStarts[dist]) > 0 ? Number(s.runPrStarts[dist]) : null;
          const lbl = dist >= 1000 ? (dist / 1000) + ' km PR' : dist + ' m PR';
          return '<div class="field"><label>' + lbl + ' (min / sec)</label><div class="grid-2">' +
            '<input type="number" min="0" placeholder="Min" data-rpr-min="' + dist + '" value="' + (curS != null ? Math.floor(curS / 60) : '') + '">' +
            '<input type="number" min="0" max="59" placeholder="Sec" data-rpr-sec="' + dist + '" value="' + (curS != null ? (curS % 60) : '') + '">' +
          '</div></div>';
        }).join('') +
        '<button type="button" class="btn btn-primary mt-8" id="savePrStartsBtn">Save records &amp; goals</button>' +
      '</section>' +
      '<section class="card"><div class="card-title"><span>Links & tendon block</span></div>' +
        '<div class="field"><label>Sunday stretch YouTube URL</label><input type="url" id="stretchUrlInput" value="' + UI.esc(s.sundayStretchUrl || '') + '"></div>' +
        '<label class="check-row mb-8"><input type="checkbox" id="tendonEnabledToggle" ' + (s.tendonBlock && s.tendonBlock.enabled ? 'checked' : '') + '><span>Show tendon block in Workout</span></label>' +
        '<button type="button" class="btn" id="saveLinksBtn">Save settings</button>' +
      '</section>' +
      '<section class="card ' + (backupCheck.due ? 'card-neutral-alert' : '') + '"><div class="card-title"><span>Backup & restore</span></div>' +
        '<p class="card-subtitle">' + (s.lastBackupDate ? 'Last backup: <strong>' + Dates.formatShortDate(s.lastBackupDate) + '</strong>' : 'No backup exported yet.') + '</p>' +
        '<button type="button" class="btn btn-primary" id="exportBackupBtn">Export backup</button>' +
        '<input type="file" id="importBackupInput" accept=".json,application/json" class="hidden">' +
        '<button type="button" class="btn mt-8" id="importBackupBtn">Import backup</button>' +
      '</section>' +
      '<section class="card"><div class="card-title"><span>Screen photos (WebP ≤ 150 KB)</span></div>' +
        D.PHOTO_SCREENS.map(function (sc) {
          const p = state.photos[sc.id];
          const kb = p ? Math.round((p.approxBytes || (p.blob ? p.blob.size : 0)) / 1024) : 0;
          return '<div class="row-between mb-8"><span style="font-size:13px;font-weight:600;">' + sc.label + (p ? ' <span class="muted">(' + kb + ' KB)</span>' : '') + '</span><div class="row"><button type="button" class="btn btn-sm" style="min-height:36px;" data-upload-photo="' + sc.id + '">' + (p ? 'Change' : 'Upload') + '</button>' + (p ? '<button type="button" class="icon-btn" style="width:34px;height:34px;" data-del-photo="' + sc.id + '">×</button>' : '') + '</div></div>';
        }).join('') +
        '<input type="file" id="screenPhotoInput" accept="image/*" class="hidden">' +
      '</section>' +
      '<section class="card"><div class="card-title"><span>Storage & info</span></div>' +
        '<p class="muted" style="margin:0;font-size:12px;">DB: <code>' + D.DB_NAME + '</code> v' + D.DB_VERSION + ' · Backup schema v' + D.BACKUP_SCHEMA_VERSION + '<br>' +
        'Photos: ' + photoCount + ' saved (' + Math.round(totalPhotoBytes / 1024) + ' KB measured)<br>' +
        'Origin storage: ' + estTxt + '<br>' +
        'Persistent: ' + (state.persistentGranted ? 'Granted' : 'Browser default') + '<br>' +
        'Workouts: ' + state.workouts.length + ' · Runs: ' + state.runs.length + ' · PRs: ' + state.prs.length + '</p></section>';

    main.querySelector('#showWallToggle').onchange = function (e) {
      state.settings.showWallpaper = e.target.checked;
      applyBackgroundPhotoForCurrentTab();
      db.saveSettings(state.settings);
    };
    main.querySelector('#photoVisSlider').oninput = function (e) {
      const v = Number(e.target.value);
      state.settings.photoVisibility = v;
      state.settings.overlayDarkness = 100 - v;
      main.querySelector('#photoVisVal').textContent = v + '%';
      applyVisualPreferences();
      db.saveSettings(state.settings);
    };
    main.querySelector('#cardOpSlider').oninput = function (e) {
      const v = Number(e.target.value);
      state.settings.cardOpacity = v;
      main.querySelector('#cardOpVal').textContent = v + '%';
      applyVisualPreferences();
      db.saveSettings(state.settings);
    };
    main.querySelector('#resetAppearBtn').onclick = function () {
      state.settings.photoVisibility = 35;
      state.settings.cardOpacity = 65;
      state.settings.overlayDarkness = 65;
      state.settings.showWallpaper = true;
      state.settings.lowPerfMode = false;
      applyVisualPreferences();
      applyBackgroundPhotoForCurrentTab();
      db.saveSettings(state.settings);
      renderSettings(main);
    };
    main.querySelector('#lowPerfToggle').onchange = function (e) {
      state.settings.lowPerfMode = e.target.checked;
      applyVisualPreferences();
      db.saveSettings(state.settings);
    };
    main.querySelector('#saveSchedBtn').onclick = async function () {
      const next = {};
      main.querySelectorAll('[data-sched-day]').forEach(function (sel) { next[Number(sel.getAttribute('data-sched-day'))] = sel.value; });
      state.settings.weekSchedule = next;
      await db.saveSettings(state.settings);
      const snap = { effectiveFrom: state.todayKey, weekSchedule: D.clone(next) };
      await db.put('scheduleHistory', snap);
      state.scheduleHistory = await db.getAllScheduleHistory();
      UI.showToast('Schedule updated for today forward');
    };
    main.querySelector('#setUserName').onchange = function (e) {
      state.settings.userName = e.target.value.trim();
      db.saveSettings(state.settings);
    };
    main.querySelector('#saveSetWeightBtn').onclick = async function () {
      const val = Number(main.querySelector('#setBodyWeight').value);
      if (!Number.isFinite(val) || val < 20 || val > 300) { UI.showToast('Enter a valid body weight (kg)'); return; }
      await db.put('weights', { date: state.todayKey, weight: Math.round(val * 10) / 10, updatedAt: Date.now() });
      state.weights = await db.getAllWeightsSortedAsc();
      main.querySelector('#setBodyWeight').value = '';
      UI.showToast('Body weight saved');
    };
    main.querySelector('#savePrStartsBtn').onclick = async function () {
      function parseOptNum(sel, isInt) {
        const raw = main.querySelector(sel).value.trim();
        if (raw === '') return null;
        const v = Number(raw);
        if (!Number.isFinite(v) || v <= 0) return null;
        return isInt ? Math.round(v) : v;
      }
      state.settings.prStarts = {
        bench: parseOptNum('#setPrBench', false),
        squat: parseOptNum('#setPrSquat', false),
        deadlift: parseOptNum('#setPrDeadlift', false),
        pullup: parseOptNum('#setPrPullup', true),
        pushup: parseOptNum('#setPrPushup', true)
      };
      state.settings.maxes = {
        bench: state.settings.prStarts.bench,
        squat: state.settings.prStarts.squat,
        deadlift: state.settings.prStarts.deadlift
      };
      const rnId = state.settings.primaryRunnerId || 'me';
      const tmRaw = main.querySelector('#setRunTargetMin').value.trim();
      const tsRaw = main.querySelector('#setRunTargetSec').value.trim();
      if (!state.settings.runTargets) state.settings.runTargets = {};
      if (tmRaw === '' && tsRaw === '') {
        state.settings.runTargets[rnId] = null;
      } else {
        const tm = Number(tmRaw) || 0, ts = Number(tsRaw) || 0;
        if (ts < 0 || ts > 59 || tm < 0 || (tm * 60 + ts) <= 0) { UI.showToast('Target seconds must be 0–59'); return; }
        state.settings.runTargets[rnId] = tm * 60 + ts;
      }
      const nextRunPrs = {};
      for (const dist of [400, 1000, 3000, 5000]) {
        const rm = main.querySelector('[data-rpr-min="' + dist + '"]').value.trim();
        const rs = main.querySelector('[data-rpr-sec="' + dist + '"]').value.trim();
        if (rm === '' && rs === '') nextRunPrs[dist] = null;
        else {
          const m = Number(rm) || 0, sec = Number(rs) || 0;
          if (sec < 0 || sec > 59 || m < 0 || (m * 60 + sec) <= 0) { UI.showToast('PR seconds must be 0–59'); return; }
          nextRunPrs[dist] = m * 60 + sec;
        }
      }
      state.settings.runPrStarts = nextRunPrs;
      await db.saveSettings(state.settings);
      UI.showToast('Personal records & goals saved');
    };
    main.querySelector('#saveLinksBtn').onclick = async function () {
      state.settings.sundayStretchUrl = main.querySelector('#stretchUrlInput').value.trim();
      if (!state.settings.tendonBlock) state.settings.tendonBlock = D.clone(D.DEFAULT_TENDON_BLOCK);
      state.settings.tendonBlock.enabled = main.querySelector('#tendonEnabledToggle').checked;
      await db.saveSettings(state.settings);
      UI.showToast('Settings saved');
    };
    main.querySelector('#exportBackupBtn').onclick = async function () {
      const today = Dates.toLocalDateKey();
      state.settings.lastBackupDate = today;
      await db.saveSettings(state.settings);
      const payload = await Backup.buildBackupPayload(db);
      Backup.downloadJsonFile(payload, Backup.getBackupFilename(today));
      UI.showToast('Backup exported');
      renderSettings(main);
    };
    const fi = main.querySelector('#importBackupInput');
    main.querySelector('#importBackupBtn').onclick = function () { fi.value = ''; fi.click(); };
    fi.onchange = function () {
      const file = fi.files && fi.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        let parsed;
        try { parsed = JSON.parse(reader.result); } catch (e) { UI.showToast('Invalid JSON'); return; }
        const check = Backup.validateBackupObject(parsed);
        if (!check.valid) { UI.showToast(check.error); return; }
        const sum = check.summary;
        UI.openModal(
          '<h2 class="card-title">Confirm backup restore</h2><ul class="clean-list">' +
            '<li>Schema v' + sum.schemaVersion + ' (' + UI.esc(sum.exportedDateLocal) + ')</li>' +
            '<li>Days: ' + sum.daysCount + ' · Workouts: ' + sum.workoutsCount + ' · Journals: ' + sum.journalsCount + '</li>' +
            '<li>PRs: ' + sum.prsCount + ' · Weights: ' + sum.weightsCount + ' · Goals: ' + sum.goalsCount + '</li>' +
            '<li>Protein: ' + sum.proteinCount + ' · Runs: ' + sum.runsCount + ' · Skills: ' + sum.skillsCount + '</li>' +
            '<li>Photos: ' + sum.photosCount + ' · Achievements: ' + sum.achievementsCount + ' · Drafts: ' + sum.draftsCount + '</li></ul>' +
          '<div class="grid-2 mt-12"><button type="button" class="btn btn-ghost" id="rcC">Cancel</button><button type="button" class="btn btn-muted-danger" id="rcY">Replace data</button></div>',
          function (sheet) {
            sheet.querySelector('#rcC').onclick = UI.closeModal;
            sheet.querySelector('#rcY').onclick = async function () {
              await db.replaceAll(check.normalizedData);
              revokeActivePhotoUrl();
              state.workoutDraft = null;
              await loadAllState();
              UI.closeModal();
              UI.showToast('Backup restored');
              render();
            };
          }
        );
      };
      reader.readAsText(file);
    };

    let targetScreen = null;
    const pInput = main.querySelector('#screenPhotoInput');
    main.querySelectorAll('[data-upload-photo]').forEach(function (btn) { btn.onclick = function () { targetScreen = btn.getAttribute('data-upload-photo'); pInput.value = ''; pInput.click(); }; });
    pInput.onchange = async function () {
      const file = pInput.files && pInput.files[0]; if (!file || !targetScreen) return;
      try {
        const res = await processWallpaperFile(file);
        const rec = { id: targetScreen, blob: res.blob, approxBytes: res.approxBytes, approxKB: res.approxKB, width: res.width, height: res.height, mimeType: 'image/webp', updatedAt: Date.now() };
        await db.put('photos', rec);
        state.photos[targetScreen] = rec;
        revokeActivePhotoUrl();
        applyBackgroundPhotoForCurrentTab();
        UI.showToast('Saved WebP (' + res.approxKB + ' KB)');
        renderSettings(main);
      } catch (e) { UI.showToast(e.message || 'Could not save photo'); }
    };
    main.querySelectorAll('[data-del-photo]').forEach(function (btn) {
      btn.onclick = async function () {
        const id = btn.getAttribute('data-del-photo');
        await db.remove('photos', id);
        delete state.photos[id];
        if (state.activePhotoScreen === id) revokeActivePhotoUrl();
        applyBackgroundPhotoForCurrentTab();
        renderSettings(main);
      };
    });
  }

  /* ==================== INIT ==================== */

  function bindGlobalEvents() {
    document.querySelectorAll('.nav-item').forEach(function (btn) {
      btn.onclick = async function () {
        const nextTab = btn.getAttribute('data-tab');
        if (state.tab === 'workout' && nextTab !== 'workout') await saveDraftNow();
        if (nextTab === 'workout' && !state.workoutDraft) await prepareWorkoutDraft();
        state.tab = nextTab;
        render();
      };
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden' && state.tab === 'workout') saveDraftNow();
    });
    const updateBtn = document.getElementById('updateNowBtn');
    if (updateBtn) updateBtn.onclick = async function () {
      if (state.tab === 'workout') await saveDraftNow();
      if (state.waitingSW) state.waitingSW.postMessage({ type: 'SKIP_WAITING' });
    };
    window.addEventListener('online', updateHeaderAndBadges);
    window.addEventListener('offline', updateHeaderAndBadges);
  }

  async function init() {
    bindGlobalEvents();
    registerServiceWorker();
    state.persistentGranted = await DBMod.requestPersistentStorage();
    await loadAllState();
    startLiveTimers();
    render();
  }

  init().catch(function (err) {
    console.error('SEVEN init error:', err);
    const main = document.getElementById('appMain');
    if (main) main.innerHTML = '<div class="card card-neutral-alert"><p style="margin:0;">Could not open local database.</p></div>';
  });
})();
