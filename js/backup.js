/* SEVEN - Backup export, validation, preview, Blob<->Base64 photo conversion & safe restore (v5) */
(function (root) {
  'use strict';

  function getBackupFilename(dateKey) {
    const d = dateKey || root.SevenDates.toLocalDateKey();
    return 'seven-backup-' + d + '.json';
  }

  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('Failed to encode photo blob')); };
      reader.readAsDataURL(blob);
    });
  }

  function dataUrlToBlob(dataUrl) {
    if (typeof dataUrl !== 'string' || dataUrl.indexOf('data:') !== 0) return null;
    const parts = dataUrl.split(',');
    if (parts.length !== 2) return null;
    const mimeMatch = parts[0].match(/data:([^;]+);base64/i);
    if (!mimeMatch) return null;
    const mime = mimeMatch[1];
    try {
      const binary = atob(parts[1]);
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mime });
    } catch (e) {
      return null;
    }
  }

  async function serializePhotosForBackup(photosList) {
    const out = [];
    for (let i = 0; i < (photosList || []).length; i++) {
      const p = photosList[i];
      if (!p || !p.id) continue;
      let dataUrl = p.dataUrl || null;
      if (!dataUrl && p.blob && typeof Blob !== 'undefined' && p.blob instanceof Blob) {
        dataUrl = await blobToDataUrl(p.blob);
      }
      if (dataUrl) {
        out.push({
          id: p.id,
          dataUrl: dataUrl,
          approxBytes: p.approxBytes || (p.blob ? p.blob.size : Math.round((p.approxKB || 0) * 1024)),
          approxKB: p.approxKB || Math.round(((p.approxBytes || 0) / 1024)),
          width: p.width || null,
          height: p.height || null,
          mimeType: p.mimeType || 'image/webp',
          updatedAt: p.updatedAt || Date.now()
        });
      }
    }
    return out;
  }

  function deserializePhotosFromBackup(photosList) {
    const out = [];
    for (let i = 0; i < (photosList || []).length; i++) {
      const p = photosList[i];
      if (!p || !p.id || typeof p.dataUrl !== 'string') continue;
      const blob = typeof Blob !== 'undefined' ? dataUrlToBlob(p.dataUrl) : null;
      if (blob) {
        out.push({
          id: p.id,
          blob: blob,
          approxBytes: blob.size,
          approxKB: Math.round(blob.size / 1024),
          width: p.width || null,
          height: p.height || null,
          mimeType: blob.type || p.mimeType || 'image/webp',
          updatedAt: p.updatedAt || Date.now()
        });
      } else {
        // Node test environment fallback where Blob/atob may differ
        out.push(p);
      }
    }
    return out;
  }

  async function buildBackupPayload(db) {
    const today = root.SevenDates.toLocalDateKey();
    const stores = await db.exportAll();
    const serializedPhotos = await serializePhotosForBackup(stores.photos || []);
    return {
      app: 'SEVEN',
      schemaVersion: root.SevenDefaults.BACKUP_SCHEMA_VERSION,
      dbVersion: db.version,
      exportedAt: new Date().toISOString(),
      exportedDateLocal: today,
      data: {
        settings: stores.settings || [],
        days: stores.days || [],
        workouts: stores.workouts || [],
        journals: stores.journals || [],
        templates: stores.templates || [],
        photos: serializedPhotos,
        prs: stores.prs || [],
        weights: stores.weights || [],
        goals: stores.goals || [],
        protein: stores.protein || [],
        runs: stores.runs || [],
        customExercises: stores.customExercises || [],
        skills: stores.skills || [],
        customLinks: stores.customLinks || [],
        drafts: stores.drafts || [],
        achievements: stores.achievements || [],
        scheduleHistory: stores.scheduleHistory || []
      }
    };
  }

  function validateBackupObject(parsed) {
    if (!parsed || typeof parsed !== 'object') {
      return { valid: false, error: 'Backup file is not valid JSON data.' };
    }
    if (parsed.app !== 'SEVEN') {
      return { valid: false, error: 'This file does not look like a SEVEN backup.' };
    }
    if (typeof parsed.schemaVersion !== 'number' || parsed.schemaVersion < 1) {
      return { valid: false, error: 'Backup schema version is missing or invalid.' };
    }
    if (!parsed.data || typeof parsed.data !== 'object') {
      return { valid: false, error: 'Backup data section is missing.' };
    }

    const requiredArrays = ['settings', 'days', 'workouts', 'journals', 'templates'];
    for (let i = 0; i < requiredArrays.length; i++) {
      const key = requiredArrays[i];
      if (!Array.isArray(parsed.data[key])) {
        return { valid: false, error: 'Backup is missing "' + key + '" records.' };
      }
    }

    const rawPhotos = Array.isArray(parsed.data.photos) ? parsed.data.photos : [];
    for (let i = 0; i < rawPhotos.length; i++) {
      const p = rawPhotos[i];
      if (p && p.dataUrl && typeof p.dataUrl !== 'string') {
        return { valid: false, error: 'Backup contains an invalid photo entry.' };
      }
    }

    const prs = Array.isArray(parsed.data.prs) ? parsed.data.prs : [];
    const weights = Array.isArray(parsed.data.weights) ? parsed.data.weights : [];
    const goals = Array.isArray(parsed.data.goals) ? parsed.data.goals : [];
    const protein = Array.isArray(parsed.data.protein) ? parsed.data.protein : [];
    const runs = Array.isArray(parsed.data.runs) ? parsed.data.runs : [];
    const customExercises = Array.isArray(parsed.data.customExercises) ? parsed.data.customExercises : [];
    const skills = Array.isArray(parsed.data.skills) ? parsed.data.skills : [];
    const customLinks = Array.isArray(parsed.data.customLinks) ? parsed.data.customLinks : [];
    const drafts = Array.isArray(parsed.data.drafts) ? parsed.data.drafts : [];
    const achievements = Array.isArray(parsed.data.achievements) ? parsed.data.achievements : [];
    const scheduleHistory = Array.isArray(parsed.data.scheduleHistory) ? parsed.data.scheduleHistory : [];

    const summary = {
      schemaVersion: parsed.schemaVersion,
      exportedDateLocal: parsed.exportedDateLocal || 'Unknown date',
      daysCount: parsed.data.days.length,
      workoutsCount: parsed.data.workouts.length,
      journalsCount: parsed.data.journals.length,
      templatesCount: parsed.data.templates.length,
      photosCount: rawPhotos.length,
      prsCount: prs.length,
      weightsCount: weights.length,
      goalsCount: goals.length,
      proteinCount: protein.length,
      runsCount: runs.length,
      customExercisesCount: customExercises.length,
      skillsCount: skills.length,
      customLinksCount: customLinks.length,
      draftsCount: drafts.length,
      achievementsCount: achievements.length,
      scheduleHistoryCount: scheduleHistory.length,
      hasSettings: parsed.data.settings.length > 0
    };

    return {
      valid: true,
      summary: summary,
      normalizedData: {
        settings: parsed.data.settings,
        days: parsed.data.days,
        workouts: parsed.data.workouts,
        journals: parsed.data.journals,
        templates: parsed.data.templates,
        photos: deserializePhotosFromBackup(rawPhotos),
        prs: prs,
        weights: weights,
        goals: goals,
        protein: protein,
        runs: runs,
        customExercises: customExercises,
        skills: skills,
        customLinks: customLinks,
        drafts: drafts,
        achievements: achievements,
        scheduleHistory: scheduleHistory
      }
    };
  }

  function downloadJsonFile(payload, filename) {
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  root.SevenBackup = {
    getBackupFilename: getBackupFilename,
    blobToDataUrl: blobToDataUrl,
    dataUrlToBlob: dataUrlToBlob,
    serializePhotosForBackup: serializePhotosForBackup,
    deserializePhotosFromBackup: deserializePhotosFromBackup,
    buildBackupPayload: buildBackupPayload,
    validateBackupObject: validateBackupObject,
    downloadJsonFile: downloadJsonFile
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
