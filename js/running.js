/* SEVEN - Pure Running metrics, legacy conversion, validation & PR engine (Guide v3) */
(function (root) {
  'use strict';

  const PR_DISTANCES = [400, 1000, 3000, 5000];

  /**
   * Formats integer seconds as m:ss (carries 59.5s+ into next minute cleanly).
   */
  function formatTimeSec(totalSeconds) {
    if (totalSeconds == null || !Number.isFinite(Number(totalSeconds)) || Number(totalSeconds) <= 0) {
      return '—';
    }
    const rounded = Math.round(Number(totalSeconds));
    const m = Math.floor(rounded / 60);
    const s = rounded % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  /**
   * Formats pace (seconds per km) as m:ss/km.
   */
  function formatPace(secondsPerKm) {
    if (secondsPerKm == null || !Number.isFinite(Number(secondsPerKm)) || Number(secondsPerKm) <= 0) {
      return '—';
    }
    return formatTimeSec(secondsPerKm) + '/km';
  }

  /**
   * Formats speed (km/h) to 2 decimals when needed, clean trimmed representation.
   */
  function formatSpeed(kmh) {
    if (kmh == null || !Number.isFinite(Number(kmh)) || Number(kmh) <= 0) {
      return '—';
    }
    const rounded = Math.round(Number(kmh) * 100) / 100;
    return rounded.toFixed(rounded % 1 === 0 ? 0 : 2) + ' km/h';
  }

  /**
   * Computes pace (sec/km) and speed (km/h) for a single distance + duration.
   */
  function computePaceAndSpeed(distanceKm, durationSeconds) {
    const km = Number(distanceKm);
    const sec = Number(durationSeconds);
    if (!Number.isFinite(km) || km <= 0 || !Number.isFinite(sec) || sec <= 0) {
      return { paceSecPerKm: null, speedKmh: null, paceLabel: '—', speedLabel: '—' };
    }
    const paceSec = sec / km;
    const speed = (km * 3600) / sec;
    return {
      paceSecPerKm: paceSec,
      speedKmh: Math.round(speed * 100) / 100,
      paceLabel: formatPace(paceSec),
      speedLabel: formatSpeed(speed)
    };
  }

  /**
   * Normalizes a run record (including legacy v3/v4 records with decimal `timeMinutes` and `km`).
   * Never fabricates a time for untimed runs.
   */
  function normalizeRun(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const km = Number(raw.km);
    const meters = Number.isFinite(Number(raw.distanceMeters)) && Number(raw.distanceMeters) > 0
      ? Math.round(Number(raw.distanceMeters))
      : (Number.isFinite(km) && km > 0 ? Math.round(km * 1000) : 0);

    let durSec = null;
    if (raw.durationSeconds != null && Number.isFinite(Number(raw.durationSeconds)) && Number(raw.durationSeconds) > 0) {
      durSec = Math.round(Number(raw.durationSeconds));
    } else if (raw.timeMinutes != null && raw.timeMinutes !== '' && Number.isFinite(Number(raw.timeMinutes)) && Number(raw.timeMinutes) > 0) {
      // Verified conversion from legacy decimal minutes field in js/app.js
      durSec = Math.round(Number(raw.timeMinutes) * 60);
    }

    const splits = Array.isArray(raw.splits)
      ? raw.splits.filter(function (sp) {
          return sp && Number(sp.distanceMeters) > 0 && Number(sp.durationSeconds) > 0;
        }).map(function (sp) {
          return {
            distanceMeters: Math.round(Number(sp.distanceMeters)),
            durationSeconds: Math.round(Number(sp.durationSeconds))
          };
        })
      : [];

    return {
      id: raw.id,
      runnerId: raw.runnerId || 'me',
      date: raw.date,
      distanceMeters: meters,
      km: Math.round((meters / 1000) * 1000) / 1000,
      durationSeconds: durSec,
      category: raw.category || 'Easy',
      note: raw.note || '',
      splits: splits,
      createdAt: raw.createdAt || 0,
      updatedAt: raw.updatedAt || 0
    };
  }

  /**
   * Validates user input for a run entry.
   */
  function validateRunInput(input, todayKey) {
    if (!input || !/^\d{4}-\d{2}-\d{2}$/.test(input.date || '')) {
      return { valid: false, error: 'Use a valid YYYY-MM-DD local date.' };
    }
    if (todayKey && input.date > todayKey) {
      return { valid: false, error: 'Future run dates are not allowed.' };
    }

    const km = Number(input.km);
    if (!Number.isFinite(km) || km <= 0) {
      return { valid: false, error: 'Distance must be greater than 0 km.' };
    }
    const distanceMeters = Math.round(km * 1000);
    if (distanceMeters <= 0) {
      return { valid: false, error: 'Distance is too small.' };
    }

    const minRaw = input.minutes !== undefined && input.minutes !== null ? String(input.minutes).trim() : '';
    const secRaw = input.seconds !== undefined && input.seconds !== null ? String(input.seconds).trim() : '';
    let durationSeconds = null;

    if (minRaw !== '' || secRaw !== '') {
      const m = minRaw === '' ? 0 : Number(minRaw);
      const s = secRaw === '' ? 0 : Number(secRaw);
      if (!Number.isInteger(m) || m < 0) {
        return { valid: false, error: 'Minutes must be a whole number 0 or higher.' };
      }
      if (!Number.isInteger(s) || s < 0 || s > 59) {
        return { valid: false, error: 'Seconds must be a whole number between 0 and 59.' };
      }
      const total = m * 60 + s;
      if (total <= 0) {
        return { valid: false, error: 'Time must be greater than 0 seconds, or leave blank for untimed.' };
      }
      durationSeconds = total;
    }

    // Validate optional measured splits
    const splits = [];
    if (Array.isArray(input.splits) && input.splits.length > 0) {
      let splitDistSum = 0;
      let splitTimeSum = 0;
      for (let i = 0; i < input.splits.length; i++) {
        const sp = input.splits[i];
        const sm = Math.round(Number(sp.distanceMeters));
        const st = Math.round(Number(sp.durationSeconds));
        if (!Number.isFinite(sm) || sm <= 0 || !Number.isFinite(st) || st <= 0) {
          return { valid: false, error: 'Each split needs positive distance (m) and time (s).' };
        }
        if (sm > distanceMeters) {
          return { valid: false, error: 'Split distance cannot exceed total run distance.' };
        }
        splitDistSum += sm;
        splitTimeSum += st;
        splits.push({ distanceMeters: sm, durationSeconds: st });
      }
      if (splitDistSum > distanceMeters) {
        return { valid: false, error: 'Combined split distances cannot exceed total run distance.' };
      }
      if (durationSeconds !== null && splitTimeSum > durationSeconds) {
        return { valid: false, error: 'Combined split times cannot exceed total run duration.' };
      }
    }

    return {
      valid: true,
      distanceMeters: distanceMeters,
      km: Math.round((distanceMeters / 1000) * 1000) / 1000,
      durationSeconds: durationSeconds,
      splits: splits
    };
  }

  /**
   * Computes exact per-runner aggregates (week Mon-Sun, month, year, all-time).
   * Untimed runs count toward distance & run count, NEVER toward aggregate pace/speed denominator!
   */
  function computeRunnerMetrics(runsList, runnerId, todayKey) {
    const weekDates = root.SevenDates.getWeekDatesMonSun(todayKey);
    const weekStart = weekDates[0];
    const weekEnd = weekDates[6];
    const monthPrefix = todayKey.slice(0, 7);
    const yearPrefix = todayKey.slice(0, 4);

    let weekMeters = 0, monthMeters = 0, yearMeters = 0, totalMeters = 0;
    let weekRuns = 0, monthRuns = 0, yearRuns = 0, totalRuns = 0;
    let timedMeters = 0, timedSeconds = 0;
    let weekTimedMeters = 0, weekTimedSeconds = 0;
    let monthTimedMeters = 0, monthTimedSeconds = 0;
    let yearTimedMeters = 0, yearTimedSeconds = 0;

    (runsList || []).forEach(function (raw) {
      const r = normalizeRun(raw);
      if (!r || r.runnerId !== runnerId || !r.date) return;

      totalMeters += r.distanceMeters;
      totalRuns++;
      const hasTime = r.durationSeconds != null && r.durationSeconds > 0;
      if (hasTime) {
        timedMeters += r.distanceMeters;
        timedSeconds += r.durationSeconds;
      }

      if (r.date >= weekStart && r.date <= weekEnd) {
        weekMeters += r.distanceMeters;
        weekRuns++;
        if (hasTime) { weekTimedMeters += r.distanceMeters; weekTimedSeconds += r.durationSeconds; }
      }
      if (r.date.slice(0, 7) === monthPrefix) {
        monthMeters += r.distanceMeters;
        monthRuns++;
        if (hasTime) { monthTimedMeters += r.distanceMeters; monthTimedSeconds += r.durationSeconds; }
      }
      if (r.date.slice(0, 4) === yearPrefix) {
        yearMeters += r.distanceMeters;
        yearRuns++;
        if (hasTime) { yearTimedMeters += r.distanceMeters; yearTimedSeconds += r.durationSeconds; }
      }
    });

    const overallPS = computePaceAndSpeed(timedMeters / 1000, timedSeconds);
    const weekPS = computePaceAndSpeed(weekTimedMeters / 1000, weekTimedSeconds);
    const monthPS = computePaceAndSpeed(monthTimedMeters / 1000, monthTimedSeconds);
    const yearPS = computePaceAndSpeed(yearTimedMeters / 1000, yearTimedSeconds);

    const records = computeRunnerPRs(runsList, runnerId);

    return {
      weekKm: Math.round((weekMeters / 1000) * 100) / 100,
      monthKm: Math.round((monthMeters / 1000) * 100) / 100,
      yearKm: Math.round((yearMeters / 1000) * 100) / 100,
      totalKm: Math.round((totalMeters / 1000) * 100) / 100,
      weekRuns: weekRuns,
      monthRuns: monthRuns,
      yearRuns: yearRuns,
      totalRuns: totalRuns,
      avgPaceLabel: overallPS.paceLabel,
      avgSpeedLabel: overallPS.speedLabel,
      avgPaceSecPerKm: overallPS.paceSecPerKm,
      avgSpeedKmh: overallPS.speedKmh,
      weekPaceLabel: weekPS.paceLabel,
      monthPaceLabel: monthPS.paceLabel,
      yearPaceLabel: yearPS.paceLabel,
      records: records
    };
  }

  /**
   * Computes exact verified PRs for 400m, 1km, 3km, 5km.
   * ONLY exact full-distance timed runs OR explicitly recorded measured splits qualify.
   * NEVER infers a 1 km PR from the average pace of a longer run!
   */
  function computeRunnerPRs(runsList, runnerId) {
    const bests = {};
    PR_DISTANCES.forEach(function (d) { bests[d] = null; });

    function consider(distMeters, durationSeconds, date, source, runId) {
      if (!Object.prototype.hasOwnProperty.call(bests, distMeters)) return;
      if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return;
      const cur = bests[distMeters];
      if (!cur || durationSeconds < cur.durationSeconds || (durationSeconds === cur.durationSeconds && date < cur.date)) {
        bests[distMeters] = {
          distanceMeters: distMeters,
          durationSeconds: Math.round(durationSeconds),
          timeLabel: formatTimeSec(durationSeconds),
          paceLabel: computePaceAndSpeed(distMeters / 1000, durationSeconds).paceLabel,
          speedLabel: computePaceAndSpeed(distMeters / 1000, durationSeconds).speedLabel,
          date: date,
          source: source, // 'run' | 'split'
          runId: runId
        };
      }
    }

    (runsList || []).forEach(function (raw) {
      const r = normalizeRun(raw);
      if (!r || r.runnerId !== runnerId) return;

      if (r.durationSeconds != null && r.durationSeconds > 0) {
        consider(r.distanceMeters, r.durationSeconds, r.date, 'run', r.id);
      }

      if (Array.isArray(r.splits)) {
        r.splits.forEach(function (sp) {
          consider(sp.distanceMeters, sp.durationSeconds, r.date, 'split', r.id);
        });
      }
    });

    return bests;
  }

  /**
   * Builds chronological distance & pace trend points for simple SVG charts.
   */
  function getRunnerTrends(runsList, runnerId, rangeMode, todayKey) {
    const normalized = (runsList || [])
      .map(normalizeRun)
      .filter(function (r) { return r && r.runnerId === runnerId && r.date && r.date <= todayKey; })
      .sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });

    const cutoff = rangeMode === 'week' ? root.SevenDates.addDays(todayKey, -6)
      : rangeMode === 'month' ? root.SevenDates.addDays(todayKey, -29)
      : root.SevenDates.addDays(todayKey, -364);

    const filtered = normalized.filter(function (r) { return r.date >= cutoff; });

    const distByDate = {};
    const pacePoints = [];
    const pr1kPoints = [];

    filtered.forEach(function (r) {
      distByDate[r.date] = Math.round(((distByDate[r.date] || 0) + r.km) * 100) / 100;
      if (r.durationSeconds != null && r.durationSeconds > 0) {
        const ps = computePaceAndSpeed(r.km, r.durationSeconds);
        pacePoints.push({ date: r.date, paceSec: Math.round(ps.paceSecPerKm), label: r.date.slice(5) });
        if (r.distanceMeters === 1000) {
          pr1kPoints.push({ date: r.date, seconds: r.durationSeconds, label: r.date.slice(5) });
        }
      }
      (r.splits || []).forEach(function (sp) {
        if (sp.distanceMeters === 1000) {
          pr1kPoints.push({ date: r.date, seconds: sp.durationSeconds, label: r.date.slice(5) });
        }
      });
    });

    const distanceSeries = Object.keys(distByDate).sort().map(function (d) {
      return { date: d, km: distByDate[d], label: d.slice(5) };
    });

    return {
      distanceSeries: distanceSeries,
      paceSeries: pacePoints,
      pr1kSeries: pr1kPoints
    };
  }

  root.SevenRunning = {
    PR_DISTANCES: PR_DISTANCES,
    formatTimeSec: formatTimeSec,
    formatPace: formatPace,
    formatSpeed: formatSpeed,
    computePaceAndSpeed: computePaceAndSpeed,
    normalizeRun: normalizeRun,
    validateRunInput: validateRunInput,
    computeRunnerMetrics: computeRunnerMetrics,
    computeRunnerPRs: computeRunnerPRs,
    getRunnerTrends: getRunnerTrends
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
