/* SEVEN - Local date, streak, and 48-hour journal window rules */
(function (root) {
  'use strict';

  const JOURNAL_WINDOW_MS = 48 * 60 * 60 * 1000;
  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  /**
   * Returns YYYY-MM-DD in the phone's LOCAL timezone (never UTC).
   */
  function toLocalDateKey(date) {
    const d = date ? new Date(date) : new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /**
   * Parses YYYY-MM-DD into a local Date at 12:00:00 (safe against DST shifts).
   */
  function parseLocalDateKey(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) {
      throw new Error('Invalid date key: ' + key);
    }
    const parts = key.split('-');
    const year = Number(parts[0]);
    const month = Number(parts[1]);
    const day = Number(parts[2]);
    return new Date(year, month - 1, day, 12, 0, 0, 0);
  }

  /**
   * Adds integer days to a local YYYY-MM-DD key.
   */
  function addDays(key, delta) {
    const d = parseLocalDateKey(key);
    d.setDate(d.getDate() + delta);
    return toLocalDateKey(d);
  }

  /**
   * Calendar-day difference (toKey - fromKey), DST-safe.
   */
  function diffDays(fromKey, toKey) {
    const a = fromKey.split('-').map(Number);
    const b = toKey.split('-').map(Number);
    const utcA = Date.UTC(a[0], a[1] - 1, a[2]);
    const utcB = Date.UTC(b[0], b[1] - 1, b[2]);
    return Math.round((utcB - utcA) / 86400000);
  }

  function getWeekday(key) {
    return parseLocalDateKey(key).getDay();
  }

  function isSunday(key) {
    return getWeekday(key) === 0;
  }

  function formatDisplayDate(key) {
    const d = parseLocalDateKey(key);
    return DAY_NAMES[d.getDay()] + ', ' + d.getDate() + ' ' + MONTH_NAMES[d.getMonth()] + ' ' + d.getFullYear();
  }

  function formatShortDate(key) {
    const d = parseLocalDateKey(key);
    return d.getDate() + ' ' + MONTH_NAMES[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear();
  }

  function formatCountdown(msRemaining) {
    if (msRemaining <= 0) return '00h 00m 00s';
    const totalSeconds = Math.floor(msRemaining / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return pad2(hours) + 'h ' + pad2(minutes) + 'm ' + pad2(seconds) + 's';
  }

  function normalizeDaysMap(daysInput) {
    if (!daysInput) return {};
    if (Array.isArray(daysInput)) {
      const map = {};
      for (let i = 0; i < daysInput.length; i++) {
        const rec = daysInput[i];
        if (rec && rec.date) map[rec.date] = rec;
      }
      return map;
    }
    return daysInput;
  }

  function normalizeJournalsMap(journalsInput) {
    if (!journalsInput) return {};
    if (Array.isArray(journalsInput)) {
      const map = {};
      for (let i = 0; i < journalsInput.length; i++) {
        const rec = journalsInput[i];
        if (rec && rec.date) map[rec.date] = rec;
      }
      return map;
    }
    return journalsInput;
  }

  function hasJournalContent(journal) {
    if (!journal) return false;
    return Boolean(
      (journal.bestSet && journal.bestSet.trim()) ||
      (journal.wentRight && journal.wentRight.trim()) ||
      (journal.wentWrong && journal.wentWrong.trim())
    );
  }

  /**
   * Returns window state for a single marked day.
   * Safely falls back to updatedAt or local noon if a legacy full/minimum record lacks markedAt.
   */
  function getJournalWindowState(dayRecord, journalRecord, nowMs) {
    if (!dayRecord || (dayRecord.status !== 'full' && dayRecord.status !== 'minimum')) {
      return {
        applicable: false,
        windowStart: null,
        windowEnd: null,
        msRemaining: 0,
        isOpen: false,
        isExpired: false,
        saved: hasJournalContent(journalRecord),
        savedInWindow: Boolean(journalRecord && journalRecord.savedInWindow)
      };
    }

    const windowStart = Number(dayRecord.markedAt) ||
      Number(dayRecord.updatedAt) ||
      (dayRecord.date ? parseLocalDateKey(dayRecord.date).getTime() : 0);
    if (!windowStart) {
      return {
        applicable: false,
        windowStart: null,
        windowEnd: null,
        msRemaining: 0,
        isOpen: false,
        isExpired: false,
        saved: hasJournalContent(journalRecord),
        savedInWindow: Boolean(journalRecord && journalRecord.savedInWindow)
      };
    }

    const windowEnd = windowStart + JOURNAL_WINDOW_MS;
    const msRemaining = Math.max(0, windowEnd - nowMs);
    const isOpen = nowMs <= windowEnd;
    const saved = hasJournalContent(journalRecord);
    const savedInWindow = Boolean(
      saved &&
      journalRecord &&
      (journalRecord.savedInWindow === true ||
        (typeof journalRecord.savedAt === 'number' && journalRecord.savedAt <= windowEnd))
    );

    return {
      applicable: true,
      windowStart: windowStart,
      windowEnd: windowEnd,
      msRemaining: msRemaining,
      isOpen: isOpen,
      isExpired: !isOpen,
      saved: saved,
      savedInWindow: savedInWindow
    };
  }

  /**
   * Computes the current show-up streak using local calendar dates.
   * - full: +1
   * - minimum: +1
   * - shield: frozen (no increment, no reset)
   * - recovery (scheduled rest day under active schedule): frozen (no increment, no reset)
   * - missed (or unmarked past scheduled training day after earliest record): resets to 0
   * - today unmarked: never counts as missed until the day is over
   */
  function computeShowUpStreak(daysInput, todayKey, options) {
    const daysMap = normalizeDaysMap(daysInput);
    const today = todayKey || toLocalDateKey();
    const keys = Object.keys(daysMap).filter(function (k) {
      return k <= today;
    }).sort();

    if (keys.length === 0) {
      return { current: 0, earliestDate: null, statusToday: null };
    }

    const earliest = keys[0];
    const todayRec = daysMap[today];
    let streak = 0;
    let cursor = today;

    while (cursor >= earliest) {
      const rec = daysMap[cursor];
      if (!rec || !rec.status) {
        if (cursor === today) {
          cursor = addDays(cursor, -1);
          continue;
        }
        if (options && isPlannedRestDay(cursor, options.scheduleHistory, options.weekSchedule, options.recoveryRuleStartDate)) {
          // Scheduled recovery freezes streak without incrementing or resetting
          cursor = addDays(cursor, -1);
          continue;
        }
        break;
      }

      if (rec.status === 'full' || rec.status === 'minimum') {
        streak += 1;
      } else if (rec.status === 'shield' || rec.status === 'recovery') {
        // Frozen: keep going without incrementing or resetting
      } else if (rec.status === 'missed') {
        break;
      } else if (cursor !== today) {
        break;
      }

      cursor = addDays(cursor, -1);
    }

    return {
      current: streak,
      earliestDate: earliest,
      statusToday: todayRec ? todayRec.status : null
    };
  }

  /**
   * Computes the journal streak using the 48-hour window rule.
   * - Saved inside the 48-hour window: +1
   * - Window still open (and not yet saved): frozen / never breaks streak early
   * - Window expired empty: resets to 0
   * - Notes added after window closes: do NOT restore the streak
   * - Shield day: frozen (does not break streak)
   * - Missed or unmarked past day: resets to 0
   * - Today unmarked: skipped (never breaks streak early)
   */
  function computeJournalStreak(daysInput, journalsInput, nowMs, todayKey, options) {
    const daysMap = normalizeDaysMap(daysInput);
    const journalsMap = normalizeJournalsMap(journalsInput);
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    const today = todayKey || toLocalDateKey(new Date(now));
    const keys = Object.keys(daysMap).filter(function (k) {
      return k <= today;
    }).sort();

    if (keys.length === 0) {
      return { current: 0, openWindows: [] };
    }

    const earliest = keys[0];
    let streak = 0;
    let cursor = today;

    while (cursor >= earliest) {
      const dayRec = daysMap[cursor];
      if (!dayRec || !dayRec.status) {
        if (cursor === today) {
          cursor = addDays(cursor, -1);
          continue;
        }
        if (options && isPlannedRestDay(cursor, options.scheduleHistory, options.weekSchedule, options.recoveryRuleStartDate)) {
          cursor = addDays(cursor, -1);
          continue;
        }
        break;
      }

      if (dayRec.status === 'missed') {
        break;
      }

      if (dayRec.status === 'shield' || dayRec.status === 'recovery') {
        // Frozen on shield and scheduled recovery days
        cursor = addDays(cursor, -1);
        continue;
      }

      if (dayRec.status === 'full' || dayRec.status === 'minimum') {
        const journalRec = journalsMap[cursor];
        const win = getJournalWindowState(dayRec, journalRec, now);
        if (win.savedInWindow) {
          streak += 1;
        } else if (win.isOpen) {
          // Open window never breaks the streak early
        } else {
          // Window expired without an in-window journal save -> reset
          break;
        }
      }

      cursor = addDays(cursor, -1);
    }

    const openWindows = listOpenJournalWindows(daysMap, journalsMap, now, today);
    return { current: streak, openWindows: openWindows };
  }

  /**
   * Lists all marked full/minimum days whose 48-hour window is currently open.
   * Ordered oldest first so several open days (e.g. two days ago, yesterday, today) show in order.
   * Includes days even if already saved so the user can edit while open,
   * and flags whether savedInWindow is true.
   */
  function listOpenJournalWindows(daysInput, journalsInput, nowMs, todayKey) {
    const daysMap = normalizeDaysMap(daysInput);
    const journalsMap = normalizeJournalsMap(journalsInput);
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    const today = todayKey || toLocalDateKey(new Date(now));

    const results = [];
    const keys = Object.keys(daysMap).filter(function (k) {
      return k <= today;
    }).sort();

    for (let i = 0; i < keys.length; i++) {
      const date = keys[i];
      const dayRec = daysMap[date];
      if (!dayRec || (dayRec.status !== 'full' && dayRec.status !== 'minimum')) continue;
      const journalRec = journalsMap[date] || null;
      const win = getJournalWindowState(dayRec, journalRec, now);
      if (win.isOpen && !win.saved) {
        results.push({
          date: date,
          dayStatus: dayRec.status,
          windowStart: win.windowStart,
          windowEnd: win.windowEnd,
          msRemaining: win.msRemaining,
          saved: win.saved,
          savedInWindow: win.savedInWindow
        });
      }
    }

    return results;
  }

  /**
   * Lists all unsaved full/minimum days whose 48-hour window is currently expired.
   */
  function listExpiredUnsavedJournals(daysInput, journalsInput, nowMs, todayKey) {
    const daysMap = normalizeDaysMap(daysInput);
    const journalsMap = normalizeJournalsMap(journalsInput);
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    const today = todayKey || toLocalDateKey(new Date(now));
    const results = [];
    const keys = Object.keys(daysMap).filter(function (k) { return k <= today; }).sort().reverse();
    for (let i = 0; i < keys.length; i++) {
      const date = keys[i];
      const dayRec = daysMap[date];
      if (!dayRec || (dayRec.status !== 'full' && dayRec.status !== 'minimum')) continue;
      const win = getJournalWindowState(dayRec, journalsMap[date] || null, now);
      if (win.applicable && win.isExpired && !win.saved) {
        results.push({ date: date, dayStatus: dayRec.status, windowEnd: win.windowEnd });
      }
    }
    return results;
  }

  /**
   * Checks if backup reminder is due (>= 14 days since last backup or never backed up).
   */
  function isBackupReminderDue(lastBackupDate, todayKey, thresholdDays) {
    const limit = typeof thresholdDays === 'number' ? thresholdDays : 30;
    const today = todayKey || toLocalDateKey();
    if (!lastBackupDate) {
      return { due: true, daysSince: null };
    }
    const days = diffDays(lastBackupDate, today);
    return { due: days >= limit, daysSince: days };
  }

  function getMonthKey(key) {
    return key.slice(0, 7);
  }

  function getDaysInMonth(year, month1Based) {
    return new Date(year, month1Based, 0).getDate();
  }

  function getMonthName(month1Based) {
    return MONTH_NAMES[month1Based - 1] || '';
  }

  /**
   * Returns YYYY-MM-DD for the Monday of the week containing dateKey.
   */
  function getMondayOfWeek(key) {
    const wd = getWeekday(key); // 0=Sun, 1=Mon, ..., 6=Sat
    const diff = wd === 0 ? -6 : (1 - wd);
    return addDays(key, diff);
  }

  /**
   * Returns 7 YYYY-MM-DD keys from Monday to Sunday for the week containing dateKey.
   */
  function getWeekDatesMonSun(key) {
    const mon = getMondayOfWeek(key);
    const out = [];
    for (let i = 0; i < 7; i++) {
      out.push(addDays(mon, i));
    }
    return out;
  }

  /**
   * Returns { start, end } for fortnight 1 (1–15) or fortnight 2 (16–month end).
   */
  function getFortnightRange(monthKey, which) {
    const parts = monthKey.split('-').map(Number);
    const lastDay = getDaysInMonth(parts[0], parts[1]);
    if (which === 'fortnight1') {
      return { start: monthKey + '-01', end: monthKey + '-15', label: '1–15' };
    }
    return { start: monthKey + '-16', end: monthKey + '-' + pad2(lastDay), label: '16–' + lastDay };
  }

  /**
   * Shifts a YYYY-MM month key by delta months.
   */
  function addMonths(monthKey, delta) {
    const parts = monthKey.split('-').map(Number);
    const d = new Date(parts[0], parts[1] - 1 + delta, 1, 12, 0, 0, 0);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  }

  /**
   * Returns the effective weekly schedule for a given local YYYY-MM-DD date.
   * Uses prospective scheduleHistory snapshots sorted by effectiveFrom.
   */
  function getScheduleForDate(dateKey, scheduleHistory, fallbackSchedule) {
    const def = fallbackSchedule || { 1: 'pushA', 2: 'pullA', 3: 'legsA', 4: 'pushB', 5: 'pullB', 6: 'legsB', 0: 'rest' };
    if (!Array.isArray(scheduleHistory) || scheduleHistory.length === 0) return def;
    const sorted = scheduleHistory.slice().sort(function (a, b) {
      return a.effectiveFrom < b.effectiveFrom ? -1 : (a.effectiveFrom > b.effectiveFrom ? 1 : 0);
    });
    let chosen = null;
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i] && sorted[i].effectiveFrom <= dateKey && sorted[i].weekSchedule) {
        chosen = sorted[i].weekSchedule;
      }
    }
    return chosen || def;
  }

  function isPlannedRestDay(dateKey, scheduleHistory, fallbackSchedule, recoveryRuleStartDate) {
    // Sunday is now a training day for streaks (stretch = Minimum, unmarked = Missed after day ends).
    return false;
  }

  /**
   * Returns calendar-aware status for a date: 'full', 'minimum', 'shield', 'recovery', 'missed', 'future', or 'unmarked'.
   * - Today never counts as missed until the day is over.
   * - Designated rest/recovery days (on/after recoveryRuleStartDate) return 'recovery' instead of 'missed'.
   * - Unmarked past scheduled training days on or after earliestTrackedDate count as 'missed'.
   */
  function getCalendarDayStatus(dateKey, daysMap, todayKey, earliestTrackedDate, options) {
    const rec = daysMap[dateKey];
    if (rec && rec.status) return rec.status;
    if (dateKey > todayKey) return 'future';
    if (dateKey === todayKey) {
      if (options && isPlannedRestDay(dateKey, options.scheduleHistory, options.weekSchedule, options.recoveryRuleStartDate)) {
        return 'recovery';
      }
      return 'unmarked';
    }
    if (options && isPlannedRestDay(dateKey, options.scheduleHistory, options.weekSchedule, options.recoveryRuleStartDate)) {
      return 'recovery';
    }
    if (earliestTrackedDate && dateKey >= earliestTrackedDate) return 'missed';
    return 'unmarked';
  }

  root.SevenDates = {
    JOURNAL_WINDOW_MS: JOURNAL_WINDOW_MS,
    toLocalDateKey: toLocalDateKey,
    parseLocalDateKey: parseLocalDateKey,
    addDays: addDays,
    addMonths: addMonths,
    diffDays: diffDays,
    getWeekday: getWeekday,
    isSunday: isSunday,
    getMonthKey: getMonthKey,
    getDaysInMonth: getDaysInMonth,
    getMonthName: getMonthName,
    getMondayOfWeek: getMondayOfWeek,
    getWeekDatesMonSun: getWeekDatesMonSun,
    getFortnightRange: getFortnightRange,
    getScheduleForDate: getScheduleForDate,
    isPlannedRestDay: isPlannedRestDay,
    getCalendarDayStatus: getCalendarDayStatus,
    formatDisplayDate: formatDisplayDate,
    formatShortDate: formatShortDate,
    formatCountdown: formatCountdown,
    hasJournalContent: hasJournalContent,
    getJournalWindowState: getJournalWindowState,
    computeShowUpStreak: computeShowUpStreak,
    computeJournalStreak: computeJournalStreak,
    listOpenJournalWindows: listOpenJournalWindows,
    listExpiredUnsavedJournals: listExpiredUnsavedJournals,
    isBackupReminderDue: isBackupReminderDue
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
