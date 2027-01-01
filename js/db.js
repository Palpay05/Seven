/* SEVEN - IndexedDB storage with versioning and safe migrations */
(function (root) {
  'use strict';

  const STORES = [
    'settings', 'days', 'workouts', 'journals', 'templates',
    'photos', 'prs', 'weights', 'goals',
    'protein', 'runs', 'customExercises',
    'skills', 'customLinks',
    'drafts', 'achievements', 'scheduleHistory'
  ];

  function openDatabase(dbName, dbVersion) {
    const name = dbName || root.SevenDefaults.DB_NAME;
    const version = dbVersion || root.SevenDefaults.DB_VERSION;

    return new Promise(function (resolve, reject) {
      const request = indexedDB.open(name, version);

      request.onupgradeneeded = function (event) {
        const db = event.target.result;
        const oldVersion = event.oldVersion;

        // Version 1 schema — never deletes existing object stores or user data
        if (oldVersion < 1) {
          if (!db.objectStoreNames.contains('settings')) {
            db.createObjectStore('settings', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('days')) {
            db.createObjectStore('days', { keyPath: 'date' });
          }
          if (!db.objectStoreNames.contains('workouts')) {
            db.createObjectStore('workouts', { keyPath: 'date' });
          }
          if (!db.objectStoreNames.contains('journals')) {
            db.createObjectStore('journals', { keyPath: 'date' });
          }
          if (!db.objectStoreNames.contains('templates')) {
            db.createObjectStore('templates', { keyPath: 'id' });
          }
          // Reserved store for Step 3 photos so backups carry schema cleanly
          if (!db.objectStoreNames.contains('photos')) {
            db.createObjectStore('photos', { keyPath: 'id' });
          }
        }

        // Version 2 schema — add Step 2 stores (prs, weights, goals) without touching v1 data
        if (oldVersion < 2) {
          if (!db.objectStoreNames.contains('prs')) {
            db.createObjectStore('prs', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('weights')) {
            db.createObjectStore('weights', { keyPath: 'date' });
          }
          if (!db.objectStoreNames.contains('goals')) {
            db.createObjectStore('goals', { keyPath: 'id' });
          }
        }

        // Version 3 schema — add Guide v2 stores (protein, runs, customExercises) without touching v1/v2 data
        if (oldVersion < 3) {
          if (!db.objectStoreNames.contains('protein')) {
            db.createObjectStore('protein', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('runs')) {
            db.createObjectStore('runs', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('customExercises')) {
            db.createObjectStore('customExercises', { keyPath: 'id' });
          }
        }

        // Version 4 schema — add Step 3 stores (skills, customLinks) without touching v1-v3 data
        if (oldVersion < 4) {
          if (!db.objectStoreNames.contains('skills')) {
            db.createObjectStore('skills', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('customLinks')) {
            db.createObjectStore('customLinks', { keyPath: 'id' });
          }
        }

        // Version 5 schema — add v3 guide stores (drafts, achievements, scheduleHistory) without touching v1-v4 data
        if (oldVersion < 5) {
          if (!db.objectStoreNames.contains('drafts')) {
            db.createObjectStore('drafts', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('achievements')) {
            db.createObjectStore('achievements', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('scheduleHistory')) {
            db.createObjectStore('scheduleHistory', { keyPath: 'effectiveFrom' });
          }
        }

        // Future migrations (oldVersion < 6, ...) must ONLY add stores/indexes
        // or transform records in-place, never delete existing data.
      };

      request.onsuccess = function () {
        resolve(request.result);
      };

      request.onerror = function () {
        reject(request.error || new Error('Failed to open IndexedDB'));
      };
    });
  }

  function reqToPromise(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function txComplete(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error || new Error('Transaction aborted')); };
    });
  }

  function createDB(dbName, dbVersion) {
    let dbPromise = null;
    const resolvedName = dbName || root.SevenDefaults.DB_NAME;
    const resolvedVersion = dbVersion || root.SevenDefaults.DB_VERSION;

    function getDB() {
      if (!dbPromise) {
        dbPromise = openDatabase(resolvedName, resolvedVersion);
      }
      return dbPromise;
    }

    async function get(storeName, key) {
      const db = await getDB();
      const tx = db.transaction(storeName, 'readonly');
      return reqToPromise(tx.objectStore(storeName).get(key));
    }

    async function getAll(storeName) {
      const db = await getDB();
      const tx = db.transaction(storeName, 'readonly');
      return reqToPromise(tx.objectStore(storeName).getAll());
    }

    async function put(storeName, value) {
      const db = await getDB();
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      await txComplete(tx);
      return value;
    }

    async function remove(storeName, key) {
      const db = await getDB();
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      await txComplete(tx);
    }

    async function ensureDefaults() {
      const existingSettings = await get('settings', 'main');
      if (!existingSettings) {
        await put('settings', root.SevenDefaults.clone(root.SevenDefaults.DEFAULT_SETTINGS));
      }
      const existingTemplates = await getAll('templates');
      if (!existingTemplates || existingTemplates.length === 0) {
        const db = await getDB();
        const tx = db.transaction('templates', 'readwrite');
        const store = tx.objectStore('templates');
        const tplMap = root.SevenDefaults.DEFAULT_TEMPLATES;
        Object.keys(tplMap).forEach(function (key) {
          store.put(root.SevenDefaults.clone(tplMap[key]));
        });
        await txComplete(tx);
      }
    }

    async function getSettings() {
      await ensureDefaults();
      const settings = await get('settings', 'main');
      const defaults = root.SevenDefaults.clone(root.SevenDefaults.DEFAULT_SETTINGS);
      const merged = Object.assign(defaults, settings || {});
      if (!merged.playlistUrl) merged.playlistUrl = root.SevenDefaults.DEFAULT_PLAYLIST_URL;
      if (!Number.isFinite(Number(merged.proteinTarget)) || Number(merged.proteinTarget) <= 0) {
        merged.proteinTarget = root.SevenDefaults.DEFAULT_PROTEIN_TARGET;
      }
      if (!Array.isArray(merged.runners) || merged.runners.length < 2) {
        merged.runners = root.SevenDefaults.clone(root.SevenDefaults.DEFAULT_RUNNERS);
      }
      if (typeof merged.userName !== 'string') merged.userName = '';
      if (!merged.primaryRunnerId) merged.primaryRunnerId = 'me';
      if (!merged.prStarts || typeof merged.prStarts !== 'object') {
        merged.prStarts = {
          bench: (merged.maxes && Number(merged.maxes.bench) > 0) ? Number(merged.maxes.bench) : null,
          squat: (merged.maxes && Number(merged.maxes.squat) > 0) ? Number(merged.maxes.squat) : null,
          deadlift: (merged.maxes && Number(merged.maxes.deadlift) > 0) ? Number(merged.maxes.deadlift) : null,
          pullup: null,
          pushup: null
        };
      }
      if (!merged.runPrStarts || typeof merged.runPrStarts !== 'object') {
        merged.runPrStarts = root.SevenDefaults.clone(root.SevenDefaults.DEFAULT_RUN_PR_STARTS);
      }
      const pv = Number(merged.photoVisibility);
      merged.photoVisibility = Number.isFinite(pv) ? Math.max(10, Math.min(70, Math.round(pv))) : 35;
      const co = Number(merged.cardOpacity);
      merged.cardOpacity = Number.isFinite(co) ? Math.max(40, Math.min(95, Math.round(co))) : 65;
      const d = Number(merged.overlayDarkness);
      merged.overlayDarkness = Number.isFinite(d) ? Math.max(30, Math.min(95, Math.round(d))) : (100 - merged.photoVisibility);
      merged.showWallpaper = merged.showWallpaper !== false;
      merged.lowPerfMode = Boolean(merged.lowPerfMode);
      if (!merged.runTargets || typeof merged.runTargets !== 'object') {
        merged.runTargets = root.SevenDefaults.clone(root.SevenDefaults.DEFAULT_RUN_TARGETS);
      }
      if (!merged.runReferences || typeof merged.runReferences !== 'object') {
        merged.runReferences = root.SevenDefaults.clone(root.SevenDefaults.DEFAULT_RUN_REFERENCES);
      }
      if (!Number.isFinite(Number(merged.highestRankDays))) {
        merged.highestRankDays = 0;
      }
      return merged;
    }

    async function ensureInitialWeight() {
      // Do not seed a hardcoded body weight on fresh installs so any user starts cleanly.
      // Existing saved weights are always preserved untouched.
      return;
    }

    async function saveSettings(settings) {
      const next = Object.assign({ id: 'main' }, settings);
      return put('settings', next);
    }

    async function getAllTemplatesMap() {
      await ensureDefaults();
      const list = await getAll('templates');
      const map = {};
      for (let i = 0; i < list.length; i++) {
        map[list[i].id] = list[i];
      }
      return map;
    }

    async function getAllDaysMap() {
      const list = await getAll('days');
      const map = {};
      for (let i = 0; i < list.length; i++) {
        map[list[i].date] = list[i];
      }
      return map;
    }

    async function getAllJournalsMap() {
      const list = await getAll('journals');
      const map = {};
      for (let i = 0; i < list.length; i++) {
        map[list[i].date] = list[i];
      }
      return map;
    }

    async function getAllWorkoutsSortedDesc() {
      const list = await getAll('workouts');
      list.sort(function (a, b) {
        return a.date < b.date ? 1 : (a.date > b.date ? -1 : 0);
      });
      return list;
    }

    /**
     * Finds the last logged weight and reps for a given exercise name/id
     * prior to (or excluding) excludeDate.
     */
    async function getLastExercisePerformance(exerciseId, exerciseName, excludeDate) {
      const workouts = await getAllWorkoutsSortedDesc();
      const lowerName = (exerciseName || '').trim().toLowerCase();

      for (let i = 0; i < workouts.length; i++) {
        const w = workouts[i];
        if (excludeDate && w.date >= excludeDate) continue;
        if (!Array.isArray(w.exercises)) continue;

        for (let j = 0; j < w.exercises.length; j++) {
          const ex = w.exercises[j];
          if (ex.skipped) continue; // Skipped exercises never count as last performance
          const matchId = exerciseId && ex.id === exerciseId;
          const matchName = lowerName && (ex.name || '').trim().toLowerCase() === lowerName;
          if (!matchId && !matchName) continue;

          if (Array.isArray(ex.sets) && ex.sets.length > 0) {
            const validSets = ex.sets.filter(function (s) {
              return s && (s.weight !== '' && s.weight != null || s.reps !== '' && s.reps != null);
            });
            if (validSets.length > 0) {
              return {
                date: w.date,
                note: ex.note || '',
                sets: validSets.map(function (s) {
                  return { weight: s.weight, reps: s.reps };
                })
              };
            }
          }
        }
      }
      return null;
    }

    async function getAllPRsSortedDesc() {
      const list = await getAll('prs');
      list.sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
      return list;
    }

    async function getAllWeightsSortedAsc() {
      const list = await getAll('weights');
      list.sort(function (a, b) {
        return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0);
      });
      return list;
    }

    async function getAllGoalsSorted() {
      const list = await getAll('goals');
      list.sort(function (a, b) {
        if (a.monthKey !== b.monthKey) return a.monthKey < b.monthKey ? 1 : -1;
        const order = { month: 0, fortnight1: 1, fortnight2: 2 };
        return (order[a.periodType] || 0) - (order[b.periodType] || 0);
      });
      return list;
    }

    async function getAllProteinSortedDesc() {
      const list = await getAll('protein');
      list.sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
      return list;
    }

    async function getAllRunsSortedDesc() {
      const list = await getAll('runs');
      list.sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
      return list;
    }

    async function getAllCustomExercises() {
      return getAll('customExercises');
    }

    async function ensureDefaultSkills() {
      const existing = await getAll('skills');
      if (!existing || existing.length === 0) {
        const db = await getDB();
        const tx = db.transaction('skills', 'readwrite');
        const store = tx.objectStore('skills');
        const list = root.SevenDefaults.DEFAULT_SKILLS;
        for (let i = 0; i < list.length; i++) {
          store.put({
            id: list[i].id,
            name: list[i].name,
            category: list[i].category,
            unlocked: false,
            unlockedDate: null
          });
        }
        await txComplete(tx);
      }
    }

    async function getAllSkills() {
      await ensureDefaultSkills();
      return getAll('skills');
    }

    async function getAllCustomLinksMap() {
      const list = await getAll('customLinks');
      const map = {};
      for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].id && list[i].url) map[list[i].id] = list[i].url;
      }
      return map;
    }

    async function getAllPhotosMap() {
      const list = await getAll('photos');
      const map = {};
      for (let i = 0; i < list.length; i++) {
        const rec = list[i];
        if (rec && rec.id && (rec.blob || rec.dataUrl)) {
          map[rec.id] = rec;
        }
      }
      return map;
    }

    async function getAllDrafts() {
      return getAll('drafts');
    }

    async function getAllAchievementsMap() {
      const list = await getAll('achievements');
      const map = {};
      for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].id) map[list[i].id] = list[i];
      }
      return map;
    }

    async function getAllScheduleHistory() {
      const list = await getAll('scheduleHistory');
      list.sort(function (a, b) {
        return a.effectiveFrom < b.effectiveFrom ? -1 : (a.effectiveFrom > b.effectiveFrom ? 1 : 0);
      });
      return list;
    }

    async function getStorageEstimate() {
      try {
        if (navigator.storage && typeof navigator.storage.estimate === 'function') {
          return await navigator.storage.estimate();
        }
      } catch (e) {
        // Ignore on unsupported browsers
      }
      return null;
    }

    async function exportAll() {
      const data = {};
      for (let i = 0; i < STORES.length; i++) {
        data[STORES[i]] = await getAll(STORES[i]);
      }
      return data;
    }

    async function replaceAll(data) {
      const db = await getDB();
      const tx = db.transaction(STORES, 'readwrite');
      for (let i = 0; i < STORES.length; i++) {
        const storeName = STORES[i];
        const store = tx.objectStore(storeName);
        store.clear();
        const items = Array.isArray(data[storeName]) ? data[storeName] : [];
        for (let j = 0; j < items.length; j++) {
          store.put(items[j]);
        }
      }
      await txComplete(tx);
    }

    async function close() {
      if (dbPromise) {
        const db = await dbPromise;
        db.close();
        dbPromise = null;
      }
    }

    return {
      name: resolvedName,
      version: resolvedVersion,
      getDB: getDB,
      get: get,
      getAll: getAll,
      put: put,
      remove: remove,
      ensureDefaults: ensureDefaults,
      ensureInitialWeight: ensureInitialWeight,
      getSettings: getSettings,
      saveSettings: saveSettings,
      getAllTemplatesMap: getAllTemplatesMap,
      getAllDaysMap: getAllDaysMap,
      getAllJournalsMap: getAllJournalsMap,
      getAllWorkoutsSortedDesc: getAllWorkoutsSortedDesc,
      getAllPRsSortedDesc: getAllPRsSortedDesc,
      getAllWeightsSortedAsc: getAllWeightsSortedAsc,
      getAllGoalsSorted: getAllGoalsSorted,
      getAllProteinSortedDesc: getAllProteinSortedDesc,
      getAllRunsSortedDesc: getAllRunsSortedDesc,
      getAllCustomExercises: getAllCustomExercises,
      ensureDefaultSkills: ensureDefaultSkills,
      getAllSkills: getAllSkills,
      getAllCustomLinksMap: getAllCustomLinksMap,
      getAllPhotosMap: getAllPhotosMap,
      getAllDrafts: getAllDrafts,
      getAllAchievementsMap: getAllAchievementsMap,
      getAllScheduleHistory: getAllScheduleHistory,
      getStorageEstimate: getStorageEstimate,
      getLastExercisePerformance: getLastExercisePerformance,
      exportAll: exportAll,
      replaceAll: replaceAll,
      close: close
    };
  }

  async function requestPersistentStorage() {
    try {
      if (navigator.storage && typeof navigator.storage.persist === 'function') {
        return await navigator.storage.persist();
      }
    } catch (e) {
      // Ignore storage permission errors on unsupported browsers
    }
    return false;
  }

  root.SevenDB = {
    STORES: STORES,
    createDB: createDB,
    requestPersistentStorage: requestPersistentStorage
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
