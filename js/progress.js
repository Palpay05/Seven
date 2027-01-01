/* SEVEN - Progress, PR graph, weight summary, protein & running logic (Guide v2) */
(function (root) {
  'use strict';

  function computeEstimated1RM(weight, reps) {
    const w = Number(weight);
    const r = Number(reps);
    if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(r) || r <= 0) return 0;
    if (r === 1) return Math.round(w * 10) / 10;
    return Math.round(w * (1 + r / 30) * 10) / 10;
  }

  function exerciseKey(ex) {
    if (ex && ex.name && ex.name.trim()) return ex.name.trim().toLowerCase();
    return (ex && ex.id) ? String(ex.id).toLowerCase() : '';
  }

  function isExerciseCountable(ex) {
    // Skipped or explicitly unconfirmed draft exercises never count.
    // Legacy v1-v4 saved workouts have confirmed === undefined -> treated as confirmed!
    return Boolean(ex && !ex.skipped && ex.confirmed !== false);
  }

  function getHistoricalBests(workoutsList, excludeDate) {
    const bests = {};
    for (let i = 0; i < (workoutsList || []).length; i++) {
      const w = workoutsList[i];
      if (!w || !Array.isArray(w.exercises)) continue;
      if (excludeDate && w.date >= excludeDate) continue;

      for (let j = 0; j < w.exercises.length; j++) {
        const ex = w.exercises[j];
        if (!isExerciseCountable(ex)) continue;
        const key = exerciseKey(ex);
        if (!key || !Array.isArray(ex.sets)) continue;

        for (let s = 0; s < ex.sets.length; s++) {
          const st = ex.sets[s];
          const weight = Number(st.weight);
          const reps = Number(st.reps);
          if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(reps) || reps <= 0) continue;

          const cur = bests[key];
          if (!cur || weight > cur.weight || (weight === cur.weight && reps > cur.reps)) {
            bests[key] = {
              weight: weight,
              reps: reps,
              estimated1RM: computeEstimated1RM(weight, reps),
              date: w.date
            };
          }
        }
      }
    }
    return bests;
  }

  function detectWorkoutPRs(workout, allWorkouts, nowMs) {
    const createdAt = typeof nowMs === 'number' ? nowMs : Date.now();
    const priorBests = getHistoricalBests(allWorkouts || [], workout.date);
    const newPRs = [];

    const exercises = Array.isArray(workout.exercises) ? workout.exercises : [];
    for (let i = 0; i < exercises.length; i++) {
      const ex = exercises[i];
      if (!isExerciseCountable(ex)) continue;
      const key = exerciseKey(ex);
      if (!key || !Array.isArray(ex.sets)) continue;

      let sessionBest = null;
      for (let s = 0; s < ex.sets.length; s++) {
        const st = ex.sets[s];
        const weight = Number(st.weight);
        const reps = Number(st.reps);
        if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(reps) || reps <= 0) continue;

        if (!sessionBest || weight > sessionBest.weight || (weight === sessionBest.weight && reps > sessionBest.reps)) {
          sessionBest = { weight: weight, reps: reps };
        }
      }

      if (!sessionBest) continue;
      const prev = priorBests[key] || null;
      const isPR = !prev ||
        sessionBest.weight > prev.weight ||
        (sessionBest.weight === prev.weight && sessionBest.reps > prev.reps);

      if (isPR) {
        newPRs.push({
          id: 'pr-' + workout.date + '-' + key.replace(/[^a-z0-9]+/g, '-'),
          date: workout.date,
          exerciseId: ex.id || key,
          exerciseName: ex.name || key,
          weight: sessionBest.weight,
          reps: sessionBest.reps,
          estimated1RM: computeEstimated1RM(sessionBest.weight, sessionBest.reps),
          previousWeight: prev ? prev.weight : null,
          previousReps: prev ? prev.reps : null,
          previousDate: prev ? prev.date : null,
          createdAt: createdAt
        });
      }
    }

    return newPRs;
  }

  /**
   * Builds chronological best set per session for an exercise, filtered to rangeDays.
   */
  function getExerciseProgressSeries(exerciseName, workoutsList, prsList, rangeDays, todayKey) {
    const targetKey = (exerciseName || '').trim().toLowerCase();
    const byDate = {};

    (workoutsList || []).forEach(function (w) {
      if (!w || !Array.isArray(w.exercises)) return;
      w.exercises.forEach(function (ex) {
        if (!ex || ex.skipped) return;
        if (exerciseKey(ex) !== targetKey) return;
        (ex.sets || []).forEach(function (st) {
          const weight = Number(st.weight);
          const reps = Number(st.reps);
          if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(reps) || reps <= 0) return;
          const cur = byDate[w.date];
          if (!cur || weight > cur.weight || (weight === cur.weight && reps > cur.reps)) {
            byDate[w.date] = {
              date: w.date,
              weight: weight,
              reps: reps,
              estimated1RM: computeEstimated1RM(weight, reps)
            };
          }
        });
      });
    });

    (prsList || []).forEach(function (p) {
      if (!p || exerciseKey({ name: p.exerciseName, id: p.exerciseId }) !== targetKey) return;
      const cur = byDate[p.date];
      if (!cur || p.weight > cur.weight || (p.weight === cur.weight && p.reps > cur.reps)) {
        byDate[p.date] = {
          date: p.date,
          weight: Number(p.weight),
          reps: Number(p.reps),
          estimated1RM: p.estimated1RM || computeEstimated1RM(p.weight, p.reps)
        };
      }
    });

    const allDates = Object.keys(byDate).sort();
    const cutoff = rangeDays && todayKey ? root.SevenDates.addDays(todayKey, -rangeDays) : null;
    const filtered = allDates
      .filter(function (d) { return (!cutoff || d >= cutoff) && (!todayKey || d <= todayKey); })
      .map(function (d) { return byDate[d]; });

    function bestAtOrBefore(cutoffDate) {
      let best = null;
      for (let i = 0; i < allDates.length; i++) {
        const d = allDates[i];
        if (d > cutoffDate) break;
        const rec = byDate[d];
        if (!best || rec.weight > best.weight || (rec.weight === best.weight && rec.reps > best.reps)) {
          best = rec;
        }
      }
      return best;
    }

    const nowBest = todayKey ? bestAtOrBefore(todayKey) : (allDates.length > 0 ? bestAtOrBefore(allDates[allDates.length - 1]) : null);
    const oneMonthAgo = todayKey ? bestAtOrBefore(root.SevenDates.addDays(todayKey, -30)) : null;
    const twoMonthsAgo = todayKey ? bestAtOrBefore(root.SevenDates.addDays(todayKey, -60)) : null;

    return {
      series: filtered,
      compare: {
        twoMonthsAgo: twoMonthsAgo,
        oneMonthAgo: oneMonthAgo,
        now: nowBest
      }
    };
  }

  function computeWeightSeries(weightsList) {
    const sorted = (weightsList || [])
      .filter(function (w) { return w && w.date && Number.isFinite(Number(w.weight)) && Number(w.weight) > 0; })
      .map(function (w) { return { date: w.date, weight: Number(w.weight), note: w.note || '' }; })
      .sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });

    const series = [];
    for (let i = 0; i < sorted.length; i++) {
      const cur = sorted[i];
      const windowStart = root.SevenDates.addDays(cur.date, -6);
      let sum = 0;
      let count = 0;
      for (let j = i; j >= 0; j--) {
        if (sorted[j].date < windowStart) break;
        sum += sorted[j].weight;
        count++;
      }
      series.push({
        date: cur.date,
        weight: cur.weight,
        avg7: Math.round((sum / count) * 100) / 100,
        note: cur.note
      });
    }
    return series;
  }

  function getWeightSummary(weightsList) {
    const series = computeWeightSeries(weightsList);
    if (series.length === 0) {
      return { series: [], lowest: null, current: null, highest: null };
    }
    const current = series[series.length - 1];
    let lowest = series[0].weight;
    let highest = series[0].weight;
    for (let i = 1; i < series.length; i++) {
      if (series[i].weight < lowest) lowest = series[i].weight;
      if (series[i].weight > highest) highest = series[i].weight;
    }
    return {
      series: series,
      lowest: lowest,
      current: current,
      highest: highest
    };
  }

  function computeWeeklyReview(weekDates, daysMap, workoutsList, prsList, journalsMap, todayKey, earliestTrackedDate, options) {
    const stats = {
      full: 0,
      minimum: 0,
      shield: 0,
      recovery: 0,
      missed: 0,
      future: 0,
      unmarked: 0,
      planned: 0,
      completedPlanned: 0,
      completionPct: null,
      sundayStretch: 'pending', // 'done' | 'missed' | 'pending' | 'shield'
      workouts: 0,
      totalSets: 0,
      skippedExercises: 0,
      boxing: 0,
      tendon: 0,
      journalsSaved: 0,
      prs: 0,
      volumeByTemplate: {}
    };

    const weekSet = {};
    for (let i = 0; i < weekDates.length; i++) {
      const d = weekDates[i];
      weekSet[d] = true;
      const wd = root.SevenDates.getWeekday(d);
      const st = root.SevenDates.getCalendarDayStatus(d, daysMap, todayKey, earliestTrackedDate, options);

      if (wd !== 0) {
        // Mon–Sat: 6 planned workouts for weekly completion %
        stats.planned++;
        if (st === 'full') stats.completedPlanned++;
      } else {
        // Sunday stretch tracked separately (counts as training day for streaks!)
        if (st === 'minimum' || st === 'full') stats.sundayStretch = 'done';
        else if (st === 'shield') stats.sundayStretch = 'shield';
        else if (st === 'missed') stats.sundayStretch = 'missed';
        else stats.sundayStretch = 'pending';
      }

      if (st === 'full') stats.full++;
      else if (st === 'minimum') stats.minimum++;
      else if (st === 'shield') stats.shield++;
      else if (st === 'recovery') stats.recovery++;
      else if (st === 'missed') stats.missed++;
      else if (st === 'future') stats.future++;
      else stats.unmarked++;

      const j = journalsMap[d];
      if (j && root.SevenDates.hasJournalContent(j)) stats.journalsSaved++;
    }

    stats.completionPct = stats.planned > 0
      ? Math.round((stats.completedPlanned / stats.planned) * 100)
      : null;

    for (let i = 0; i < (workoutsList || []).length; i++) {
      const w = workoutsList[i];
      if (!weekSet[w.date]) continue;
      stats.workouts++;
      if (w.boxing) stats.boxing++;
      if (w.tendonDone) stats.tendon++;

      let workoutSets = 0;
      const exList = Array.isArray(w.exercises) ? w.exercises : [];
      for (let e = 0; e < exList.length; e++) {
        if (exList[e] && exList[e].skipped) {
          stats.skippedExercises++;
          continue; // Skipped exercises never count in volume/sets
        }
        if (exList[e] && exList[e].confirmed === false) continue;
        const sList = Array.isArray(exList[e].sets) ? exList[e].sets : [];
        for (let s = 0; s < sList.length; s++) {
          if (sList[s] && sList[s].reps !== '' && sList[s].reps != null && Number(sList[s].reps) > 0) {
            workoutSets++;
          }
        }
      }
      stats.totalSets += workoutSets;
      const tName = w.templateName || w.templateId || 'Session';
      stats.volumeByTemplate[tName] = (stats.volumeByTemplate[tName] || 0) + workoutSets;
    }

    for (let i = 0; i < (prsList || []).length; i++) {
      if (weekSet[prsList[i].date]) stats.prs++;
    }

    return stats;
  }

  /**
   * Computes weekly primary-muscle coverage: planned target sets vs actual confirmed non-skipped sets.
   * Skips & unconfirmed exercises are excluded; Abs video & Tendon block tracked separately.
   */
  function computeWeeklyMuscleCoverage(weekDates, workoutsList, options) {
    const plan = root.SevenDefaults.EXERCISE_PLAN;
    const muscles = {};
    function ensure(id, label) {
      if (!muscles[id]) muscles[id] = { id: id, label: label, plannedSets: 0, actualSets: 0, sessions: 0, _sessionDates: {} };
      return muscles[id];
    }

    Object.keys(plan).forEach(function (gk) {
      plan[gk].muscles.forEach(function (m) {
        if (!m.isAbsBox) ensure(m.id, m.name.replace(/\s*\(.*?\)\s*/g, '').trim() || m.id);
      });
    });

    // Planned target sets from that week's effective schedule snapshot
    weekDates.forEach(function (dk) {
      const sched = root.SevenDates.getScheduleForDate(dk, options && options.scheduleHistory, options && options.weekSchedule);
      const wd = root.SevenDates.getWeekday(dk);
      const tplId = sched[wd];
      if (!tplId || tplId === 'rest' || tplId === 'recovery') return;
      const tpl = root.SevenDefaults.DEFAULT_TEMPLATES[tplId];
      if (!tpl || !Array.isArray(tpl.exercises)) return;
      tpl.exercises.forEach(function (ex) {
        if (ex.muscle === 'abs') return;
        const m = ensure(ex.muscle || 'other', ex.muscle ? ex.muscle : 'Other');
        m.plannedSets += Number(ex.sets) || 0;
      });
    });

    const weekSet = {};
    weekDates.forEach(function (d) { weekSet[d] = true; });
    let absVideos = 0;
    let tendonSessions = 0;

    (workoutsList || []).forEach(function (w) {
      if (!w || !weekSet[w.date]) return;
      if (w.absVideo) absVideos++;
      if (w.tendonDone) tendonSessions++;
      (w.exercises || []).forEach(function (ex) {
        if (!isExerciseCountable(ex) || ex.muscle === 'abs') return;
        const mId = ex.muscle || 'other';
        const m = ensure(mId, mId === 'other' ? 'Other' : mId);
        let cnt = 0;
        (ex.sets || []).forEach(function (st) {
          if (st && (Number(st.reps) > 0 || Number(st.timeSeconds) > 0 || Number(st.weight) > 0)) cnt++;
        });
        if (cnt > 0) {
          m.actualSets += cnt;
          if (!m._sessionDates[w.date]) {
            m._sessionDates[w.date] = true;
            m.sessions++;
          }
        }
      });
    });

    const rows = Object.keys(muscles).map(function (k) {
      const m = muscles[k];
      return { id: m.id, label: m.label, plannedSets: m.plannedSets, actualSets: m.actualSets, sessions: m.sessions };
    }).filter(function (r) { return r.plannedSets > 0 || r.actualSets > 0; });

    return { rows: rows, absVideos: absVideos, tendonSessions: tendonSessions };
  }

  /**
   * Compact monthly report inside Progress.
   */
  function computeMonthlyReport(monthKey, daysMap, workoutsList, prsList, journalsMap, proteinList, runsList, todayKey, options, earliestTrackedDate) {
    const parts = monthKey.split('-').map(Number);
    const dim = root.SevenDates.getDaysInMonth(parts[0], parts[1]);
    let planned = 0, completedPlanned = 0, full = 0, minimum = 0, shield = 0, recovery = 0, missed = 0;
    let journalsSaved = 0, satSum = 0, satCount = 0;

    for (let d = 1; d <= dim; d++) {
      const dk = monthKey + '-' + (d < 10 ? '0' + d : String(d));
      const isRest = options && root.SevenDates.isPlannedRestDay(dk, options.scheduleHistory, options.weekSchedule, options.recoveryRuleStartDate);
      const st = root.SevenDates.getCalendarDayStatus(dk, daysMap, todayKey, earliestTrackedDate, options);
      if (!isRest && dk <= todayKey) {
        planned++;
        if (st === 'full') completedPlanned++;
      }
      if (st === 'full') full++;
      else if (st === 'minimum') minimum++;
      else if (st === 'shield') shield++;
      else if (st === 'recovery') recovery++;
      else if (st === 'missed') missed++;

      const j = journalsMap[dk];
      if (j && root.SevenDates.hasJournalContent(j)) {
        journalsSaved++;
        const sat = Number(j.satisfaction);
        if (Number.isFinite(sat) && sat >= 1 && sat <= 5) { satSum += sat; satCount++; }
      }
    }

    let workouts = 0, totalSets = 0;
    (workoutsList || []).forEach(function (w) {
      if (!w || w.date.slice(0, 7) !== monthKey) return;
      workouts++;
      (w.exercises || []).forEach(function (ex) {
        if (!isExerciseCountable(ex)) return;
        (ex.sets || []).forEach(function (st) {
          if (st && (Number(st.reps) > 0 || Number(st.timeSeconds) > 0)) totalSets++;
        });
      });
    });

    const prsCount = (prsList || []).filter(function (p) { return p && p.date.slice(0, 7) === monthKey && !p.manual; }).length;

    let protDays = {}, protSum = 0;
    (proteinList || []).forEach(function (p) {
      if (!p || p.date.slice(0, 7) !== monthKey) return;
      protDays[p.date] = true;
      protSum += Number(p.grams) || 0;
    });
    const protDayCount = Object.keys(protDays).length;

    let runKm = 0, runCount = 0;
    (runsList || []).forEach(function (r) {
      if (!r || r.date.slice(0, 7) !== monthKey) return;
      runCount++;
      runKm += Number(r.km) || 0;
    });

    return {
      monthKey: monthKey,
      planned: planned,
      completedPlanned: completedPlanned,
      completionPct: planned > 0 ? Math.round((completedPlanned / planned) * 100) : null,
      full: full,
      minimum: minimum,
      shield: shield,
      recovery: recovery,
      missed: missed,
      workouts: workouts,
      totalSets: totalSets,
      prs: prsCount,
      journalsSaved: journalsSaved,
      avgSatisfaction: satCount > 0 ? Math.round((satSum / satCount) * 10) / 10 : null,
      proteinAvg: protDayCount > 0 ? Math.round((protSum / protDayCount) * 10) / 10 : null,
      runKm: Math.round(runKm * 100) / 100,
      runCount: runCount
    };
  }

  /**
   * Recomputes all workout-derived PRs from scratch after editing/deleting a historical workout.
   * Preserves ALL manual PR entries (`manual === true`).
   */
  function recomputeAllDerivedPRs(workoutsList, existingPRs, prStarts, nowMs) {
    const manualPRs = (existingPRs || []).filter(function (p) { return p && p.manual === true; });
    const sortedWorkouts = (workoutsList || []).slice().sort(function (a, b) {
      return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0);
    });
    const accruedWorkouts = [];
    const accruedPRs = manualPRs.slice();

    for (let i = 0; i < sortedWorkouts.length; i++) {
      const w = sortedWorkouts[i];
      const coreFound = detectCorePRsFromWorkout(w, prStarts, accruedPRs, nowMs);
      const regFound = detectWorkoutPRs(w, accruedWorkouts, nowMs);
      const coreKeys = {};
      coreFound.forEach(function (cp) { coreKeys[cp.coreKey] = true; accruedPRs.push(cp); });
      regFound.forEach(function (rp) {
        const isCoreMatch = root.SevenDefaults.CORE_PRS.some(function (def) {
          return coreKeys[def.key] && def.matchRegex.test(rp.exerciseName || '');
        });
        if (!isCoreMatch) accruedPRs.push(rp);
      });
      accruedWorkouts.push(w);
    }

    return accruedPRs;
  }

  /**
   * Protein daily totals, weekly average, monthly average, and days target hit.
   */
  function computeProteinStats(proteinEntries, targetGrams, todayKey) {
    const target = Number(targetGrams) > 0 ? Number(targetGrams) : 115;
    const byDate = {};

    (proteinEntries || []).forEach(function (entry) {
      if (!entry || !entry.date) return;
      const g = Number(entry.grams);
      if (!Number.isFinite(g) || g <= 0) return;
      byDate[entry.date] = Math.round(((byDate[entry.date] || 0) + g) * 10) / 10;
    });

    const todayTotal = byDate[todayKey] || 0;
    const datesAsc = Object.keys(byDate).sort();
    const dailySeries = datesAsc.map(function (d) {
      return { date: d, grams: byDate[d] };
    });

    const weekStart = root.SevenDates.addDays(todayKey, -6);
    const monthPrefix = todayKey.slice(0, 7);

    let weekSum = 0;
    let weekDays = 0;
    let monthSum = 0;
    let monthDays = 0;
    let daysHit = 0;

    datesAsc.forEach(function (d) {
      const val = byDate[d];
      if (val >= target) daysHit++;
      if (d >= weekStart && d <= todayKey) {
        weekSum += val;
        weekDays++;
      }
      if (d.slice(0, 7) === monthPrefix && d <= todayKey) {
        monthSum += val;
        monthDays++;
      }
    });

    return {
      target: target,
      todayTotal: todayTotal,
      dailySeries: dailySeries,
      weeklyAvg: weekDays > 0 ? Math.round((weekSum / weekDays) * 10) / 10 : 0,
      monthlyAvg: monthDays > 0 ? Math.round((monthSum / monthDays) * 10) / 10 : 0,
      daysHit: daysHit,
      totalDaysLogged: datesAsc.length
    };
  }

  /**
   * Running totals (week Mon-Sun, month, year) for a single runner.
   */
  function computeRunningTotals(runsList, runnerId, todayKey) {
    const weekDates = root.SevenDates.getWeekDatesMonSun(todayKey);
    const weekStart = weekDates[0];
    const weekEnd = weekDates[6];
    const monthPrefix = todayKey.slice(0, 7);
    const yearPrefix = todayKey.slice(0, 4);

    let weekKm = 0;
    let monthKm = 0;
    let yearKm = 0;
    let weekCount = 0;
    let monthCount = 0;
    let yearCount = 0;

    (runsList || []).forEach(function (r) {
      if (!r || r.runnerId !== runnerId || !r.date) return;
      const km = Number(r.km);
      if (!Number.isFinite(km) || km < 0) return;

      if (r.date >= weekStart && r.date <= weekEnd) {
        weekKm += km;
        weekCount++;
      }
      if (r.date.slice(0, 7) === monthPrefix) {
        monthKm += km;
        monthCount++;
      }
      if (r.date.slice(0, 4) === yearPrefix) {
        yearKm += km;
        yearCount++;
      }
    });

    return {
      weekKm: Math.round(weekKm * 100) / 100,
      monthKm: Math.round(monthKm * 100) / 100,
      yearKm: Math.round(yearKm * 100) / 100,
      weekCount: weekCount,
      monthCount: monthCount,
      yearCount: yearCount
    };
  }

  /**
   * Detects core 5 PRs (Bench Press, Squat, Deadlift by weight; Pull-Up, Push-Up by SINGLE unbroken set max reps)
   * AND any regular weighted exercise PRs from a saved workout.
   * Skipped exercises never count.
   */
  function detectCorePRsFromWorkout(workout, prStarts, existingPRs, nowMs) {
    const createdAt = typeof nowMs === 'number' ? nowMs : Date.now();
    const coreDefs = root.SevenDefaults.CORE_PRS;
    const starts = Object.assign({}, root.SevenDefaults.DEFAULT_PR_STARTS, prStarts || {});
    const found = [];

    const exercises = Array.isArray(workout.exercises) ? workout.exercises : [];
    coreDefs.forEach(function (def) {
      let bestSetVal = null;
      let bestSetReps = null;
      let bestSetWeight = null;

      exercises.forEach(function (ex) {
        if (!isExerciseCountable(ex)) return;
        const name = (ex.name || '').trim();
        if (!def.matchRegex.test(name)) return;
        // Avoid matching Incline/Close-Grip Bench as flat Bench Press
        if (def.key === 'bench' && /incline|close-?grip|decline/i.test(name)) return;
        // Avoid matching Hack/Pendulum/Smith/Split Squat as Back Squat
        if (def.key === 'squat' && /hack|pendulum|bulgarian|split|smith/i.test(name)) return;

        (ex.sets || []).forEach(function (st) {
          if (!st) return;
          if (def.type === 'reps') {
            // Pull-Up and Push-Up: SINGLE unbroken set max reps ONLY (never sum of all sets!)
            const reps = Number(st.reps);
            if (!Number.isFinite(reps) || reps <= 0) return;
            if (bestSetVal === null || reps > bestSetVal) {
              bestSetVal = reps;
              bestSetReps = reps;
              bestSetWeight = 0;
            }
          } else {
            const w = Number(st.weight);
            const r = Number(st.reps);
            if (!Number.isFinite(w) || w <= 0) return;
            if (bestSetVal === null || w > bestSetVal || (w === bestSetVal && r > (bestSetReps || 0))) {
              bestSetVal = w;
              bestSetWeight = w;
              bestSetReps = Number.isFinite(r) && r > 0 ? r : 1;
            }
          }
        });
      });

      if (bestSetVal === null) return;

      // Determine current best to beat (null if unset and no prior PRs!)
      const rawStart = starts[def.key];
      let currentBest = (rawStart !== null && rawStart !== undefined && rawStart !== '' && Number.isFinite(Number(rawStart)) && Number(rawStart) > 0)
        ? Number(rawStart)
        : null;
      (existingPRs || []).forEach(function (p) {
        if (!p || p.date >= workout.date) return;
        if (p.coreKey !== def.key && !def.matchRegex.test(p.exerciseName || '')) return;
        const pVal = def.type === 'reps' ? Number(p.reps) : Number(p.weight);
        if (Number.isFinite(pVal) && pVal > 0 && (currentBest === null || pVal > currentBest)) currentBest = pVal;
      });

      if (currentBest === null || bestSetVal > currentBest) {
        found.push({
          id: 'pr-core-' + def.key + '-' + workout.date,
          coreKey: def.key,
          date: workout.date,
          exerciseId: 'core-' + def.key,
          exerciseName: def.name,
          prType: def.type,
          weight: def.type === 'weight' ? bestSetWeight : 0,
          reps: bestSetReps,
          estimated1RM: def.type === 'weight' ? computeEstimated1RM(bestSetWeight, bestSetReps) : 0,
          previousBest: currentBest,
          createdAt: createdAt
        });
      }
    });

    return found;
  }

  /**
   * Builds summary state for all 5 core PRs (Bench, Squat, Deadlift, Pull-Up, Push-Up).
   */
  function getCorePRSummary(prStarts, prsList) {
    const starts = Object.assign({}, root.SevenDefaults.DEFAULT_PR_STARTS, prStarts || {});
    return root.SevenDefaults.CORE_PRS.map(function (def) {
      const rawStart = starts[def.key];
      const startVal = (rawStart !== null && rawStart !== undefined && rawStart !== '' && Number.isFinite(Number(rawStart)) && Number(rawStart) > 0)
        ? Number(rawStart)
        : null;
      let currentVal = startVal;
      let currentDate = null;
      let currentReps = null;
      const history = [];

      (prsList || []).forEach(function (p) {
        if (!p) return;
        const matches = p.coreKey === def.key || (
          !p.coreKey &&
          def.matchRegex.test(p.exerciseName || '') &&
          !(def.key === 'bench' && /incline|close-?grip|decline/i.test(p.exerciseName || '')) &&
          !(def.key === 'squat' && /hack|pendulum|bulgarian|split|smith/i.test(p.exerciseName || ''))
        );
        if (!matches) return;
        const val = def.type === 'reps' ? Number(p.reps) : Number(p.weight);
        if (!Number.isFinite(val) || val <= 0) return;
        history.push({ date: p.date, value: val, reps: Number(p.reps) || 0, weight: Number(p.weight) || 0 });
        if (currentVal === null || val > currentVal || (val === currentVal && !currentDate)) {
          currentVal = val;
          currentDate = p.date;
          currentReps = Number(p.reps) || null;
        }
      });

      history.sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
      return {
        key: def.key,
        name: def.name,
        type: def.type,
        unit: def.unit,
        startValue: startVal,
        currentValue: currentVal,
        currentDate: currentDate,
        currentReps: currentReps,
        history: history
      };
    });
  }

  root.SevenProgress = {
    computeEstimated1RM: computeEstimated1RM,
    getHistoricalBests: getHistoricalBests,
    detectWorkoutPRs: detectWorkoutPRs,
    detectCorePRsFromWorkout: detectCorePRsFromWorkout,
    getCorePRSummary: getCorePRSummary,
    getExerciseProgressSeries: getExerciseProgressSeries,
    computeWeightSeries: computeWeightSeries,
    getWeightSummary: getWeightSummary,
    computeWeeklyReview: computeWeeklyReview,
    computeWeeklyMuscleCoverage: computeWeeklyMuscleCoverage,
    computeMonthlyReport: computeMonthlyReport,
    recomputeAllDerivedPRs: recomputeAllDerivedPRs,
    computeProteinStats: computeProteinStats,
    computeRunningTotals: computeRunningTotals
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
