/* SEVEN - Step 3: Idempotent XP, Streak Ranks, Permanent Achievements, Comeback Mission, Weekend Reminders */
(function (root) {
  'use strict';

  /**
   * Computes total XP idempotently from real saved records (no XP for skills/runs/protein/recovery!).
   * Rules: Full +10, Minimum +4 (never double-counted per day), timely Journal +2, genuine new PR +25.
   */
  function computeXP(daysMap, journalsMap, prsList) {
    const rules = root.SevenDefaults.XP_RULES;
    let xp = 0;
    const breakdown = { full: 0, minimum: 0, journals: 0, prs: 0 };

    Object.keys(daysMap || {}).forEach(function (date) {
      const rec = daysMap[date];
      if (!rec) return;
      if (rec.status === 'full') {
        xp += rules.full;
        breakdown.full++;
      } else if (rec.status === 'minimum') {
        xp += rules.minimum;
        breakdown.minimum++;
      }
    });

    Object.keys(journalsMap || {}).forEach(function (date) {
      const j = journalsMap[date];
      if (!j || !root.SevenDates.hasJournalContent(j)) return;
      // Count timely saved journals (+2 once per workout date)
      if (j.savedInWindow === false) return;
      xp += rules.journal;
      breakdown.journals++;
    });

    // Only genuine new strength PRs (exclude manual reference entries if flagged)
    const genuinePRs = (prsList || []).filter(function (p) { return p && !p.manual; });
    xp += genuinePRs.length * rules.pr;
    breakdown.prs = genuinePRs.length;

    return { total: xp, breakdown: breakdown };
  }

  /**
   * Computes best historical earned show-up streak.
   * Shield and scheduled recovery days FREEZE the streak without incrementing or resetting.
   */
  function computeBestStreak(daysMap, todayKey, options) {
    const keys = Object.keys(daysMap || {}).filter(function (k) { return k <= todayKey; }).sort();
    if (keys.length === 0) return 0;

    let best = 0;
    let run = 0;
    let cursor = keys[0];
    while (cursor <= todayKey) {
      const rec = daysMap[cursor];
      if (!rec || !rec.status) {
        if (cursor !== todayKey) {
          if (options && root.SevenDates.isPlannedRestDay(cursor, options.scheduleHistory, options.weekSchedule, options.recoveryRuleStartDate)) {
            // Frozen on scheduled recovery
          } else {
            run = 0;
          }
        }
      } else if (rec.status === 'full' || rec.status === 'minimum') {
        run++;
        if (run > best) best = run;
      } else if (rec.status === 'shield' || rec.status === 'recovery') {
        // Frozen
      } else if (rec.status === 'missed') {
        run = 0;
      }
      cursor = root.SevenDates.addDays(cursor, 1);
    }
    return best;
  }

  /**
   * Computes current rank from best earned streak (never lost once unlocked).
   * Combines persistedHighestRankDays so upgrades/edits never erase an earned rank.
   */
  function computeStreakRank(daysMap, todayKey, options, persistedHighestRankDays) {
    const calcBest = computeBestStreak(daysMap, todayKey, options);
    const floor = Number(persistedHighestRankDays) || 0;
    const effectiveBest = Math.max(calcBest, floor);
    const ranks = root.SevenDefaults.RANKS;
    let current = { days: 0, name: 'Day One' };
    let next = ranks[0] || null;

    for (let i = 0; i < ranks.length; i++) {
      if (effectiveBest >= ranks[i].days) {
        current = ranks[i];
        next = ranks[i + 1] || null;
      }
    }

    const daysLeft = next ? Math.max(0, next.days - effectiveBest) : 0;
    const prevThreshold = current.days || 0;
    const progressPct = next
      ? Math.max(0, Math.min(100, Math.round(((effectiveBest - prevThreshold) / (next.days - prevThreshold)) * 100)))
      : 100;

    return {
      name: current.name,
      bestStreak: effectiveBest,
      calculatedBest: calcBest,
      next: next,
      daysLeft: daysLeft,
      progressPct: progressPct,
      ladder: ranks.map(function (r) {
        return { days: r.days, name: r.name, unlocked: effectiveBest >= r.days };
      })
    };
  }

  /**
   * Checks whether a missed scheduled training day precedes today (even with intervening recovery days!).
   */
  function checkComebackMission(daysMap, todayKey, options) {
    const keys = Object.keys(daysMap || {}).filter(function (k) { return k <= todayKey; }).sort();
    if (keys.length === 0) return { active: false };
    const earliest = keys[0];

    const todayRec = daysMap[todayKey];
    const alreadyRecoveredToday = todayRec && (todayRec.status === 'full' || todayRec.status === 'minimum' || todayRec.status === 'shield');
    if (alreadyRecoveredToday) return { active: false };

    let cursor = root.SevenDates.addDays(todayKey, -1);
    while (cursor >= earliest) {
      const rec = daysMap[cursor];
      if (!rec || !rec.status) {
        if (options && root.SevenDates.isPlannedRestDay(cursor, options.scheduleHistory, options.weekSchedule, options.recoveryRuleStartDate)) {
          cursor = root.SevenDates.addDays(cursor, -1);
          continue;
        }
        return {
          active: true,
          missedDate: cursor,
          title: 'Comeback mission',
          message: 'A scheduled training day was missed. Complete a Full session or Bare minimum today to bounce back.'
        };
      }
      if (rec.status === 'missed') {
        return {
          active: true,
          missedDate: cursor,
          title: 'Comeback mission',
          message: 'A scheduled training day was missed. Complete a Full session or Bare minimum today to bounce back.'
        };
      }
      if (rec.status === 'recovery' || rec.status === 'shield') {
        cursor = root.SevenDates.addDays(cursor, -1);
        continue;
      }
      // Hit a valid Full/Minimum before any missed day -> no comeback needed
      break;
    }

    return { active: false };
  }

  /**
   * Evaluates all 8 permanent once-only achievements from actual saved records.
   * Returns newly unlocked records to persist AND full collection status.
   */
  function evaluateAchievements(ctx) {
    const existing = ctx.achievementsMap || {};
    const daysMap = ctx.daysMap || {};
    const workoutsList = ctx.workoutsList || [];
    const prsList = ctx.prsList || [];
    const journalsMap = ctx.journalsMap || {};
    const runsList = ctx.runsList || [];
    const runTargets = ctx.runTargets || {};
    const todayKey = ctx.todayKey;
    const options = ctx.options || null;

    const bestStreak = computeBestStreak(daysMap, todayKey, options);
    const newlyUnlocked = [];

    function unlock(id, date) {
      if (existing[id]) return existing[id];
      const rec = { id: id, unlockedAt: date || todayKey };
      existing[id] = rec;
      newlyUnlocked.push(rec);
      return rec;
    }

    // Iron Will: 30 earned streak days
    if (bestStreak >= 30) unlock('iron_will', todayKey);

    // The Centurion: 100 earned streak days
    if (bestStreak >= 100) unlock('the_centurion', todayKey);

    // Resilient: valid Full/Minimum after a missed scheduled day
    const sortedDates = Object.keys(daysMap).filter(function (k) { return k <= todayKey; }).sort();
    if (sortedDates.length > 0) {
      let sawMiss = false;
      let cursor = sortedDates[0];
      while (cursor <= todayKey) {
        const rec = daysMap[cursor];
        if (!rec || !rec.status) {
          if (cursor !== todayKey && !(options && root.SevenDates.isPlannedRestDay(cursor, options.scheduleHistory, options.weekSchedule, options.recoveryRuleStartDate))) {
            sawMiss = true;
          }
        } else if (rec.status === 'missed') {
          sawMiss = true;
        } else if (rec.status === 'full' || rec.status === 'minimum') {
          if (sawMiss) {
            unlock('resilient', cursor);
            break;
          }
        }
        cursor = root.SevenDates.addDays(cursor, 1);
      }
    }

    // Personal Best: first genuine new strength PR beyond reference
    const genuinePRs = prsList.filter(function (p) { return p && !p.manual; });
    if (genuinePRs.length > 0) {
      const oldest = genuinePRs.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; })[0];
      unlock('personal_best', oldest.date);
    }

    // Perfect Week: all scheduled training dates in a completed week are Full (>= 1 planned day)
    if (sortedDates.length > 0) {
      const seenWeeks = {};
      sortedDates.forEach(function (d) {
        const mon = root.SevenDates.getMondayOfWeek(d);
        seenWeeks[mon] = true;
      });
      Object.keys(seenWeeks).sort().forEach(function (mon) {
        const sun = root.SevenDates.addDays(mon, 6);
        if (sun >= todayKey) return; // Week not completed yet
        const wk = root.SevenDates.getWeekDatesMonSun(mon);
        let planned = 0;
        let fullPlanned = 0;
        wk.forEach(function (dk) {
          const isRest = options && root.SevenDates.isPlannedRestDay(dk, options.scheduleHistory, options.weekSchedule, options.recoveryRuleStartDate);
          if (!isRest) {
            planned++;
            if (daysMap[dk] && daysMap[dk].status === 'full') fullPlanned++;
          }
        });
        if (planned >= 1 && fullPlanned === planned) {
          unlock('perfect_week', sun);
        }
      });
    }

    // Century Club: 100 valid saved workout sessions (deduped by date)
    const validWorkoutDates = {};
    workoutsList.forEach(function (w) { if (w && w.date) validWorkoutDates[w.date] = true; });
    if (Object.keys(validWorkoutDates).length >= 100) unlock('century_club', todayKey);

    // Speed Demon: Me reaches saved 1 km target via verified recorded run/split (no reference!)
    const meTarget = Number(runTargets.me);
    if (root.SevenRunning && Number.isFinite(meTarget) && meTarget > 0) {
      const mePRs = root.SevenRunning.computeRunnerPRs(runsList, 'me');
      const best1k = mePRs[1000];
      if (best1k && best1k.durationSeconds <= meTarget) {
        unlock('speed_demon', best1k.date);
      }
    }

    // The Analyst: 30 timely saved journals (distinct workout dates)
    let timelyCount = 0;
    Object.keys(journalsMap).forEach(function (d) {
      const j = journalsMap[d];
      if (j && root.SevenDates.hasJournalContent(j) && j.savedInWindow !== false) {
        timelyCount++;
      }
    });
    if (timelyCount >= 30) unlock('the_analyst', todayKey);

    const collection = root.SevenDefaults.ACHIEVEMENTS.map(function (def) {
      const rec = existing[def.id] || null;
      return {
        id: def.id,
        name: def.name,
        description: def.description,
        unlocked: Boolean(rec),
        unlockedAt: rec ? rec.unlockedAt : null
      };
    });

    const unlockedList = collection.filter(function (c) { return c.unlocked; });
    const latest = unlockedList.length > 0
      ? unlockedList.slice().sort(function (a, b) { return a.unlockedAt < b.unlockedAt ? 1 : -1; })[0]
      : null;

    return {
      newlyUnlocked: newlyUnlocked,
      collection: collection,
      latest: latest,
      unlockedCount: unlockedList.length,
      totalCount: collection.length
    };
  }

  function checkWeeklyAbsNeckReminder(workoutsList, todayKey) {
    const wd = root.SevenDates.getWeekday(todayKey);
    const isWeekend = (wd === 6 || wd === 0);
    const weekDates = root.SevenDates.getWeekDatesMonSun(todayKey);
    const weekSet = {};
    weekDates.forEach(function (d) { weekSet[d] = true; });

    let absDone = false;
    let neckDone = false;

    (workoutsList || []).forEach(function (w) {
      if (!w || !weekSet[w.date]) return;
      if (w.absVideo) absDone = true;
      (w.exercises || []).forEach(function (ex) {
        if (!ex || ex.skipped || ex.confirmed === false) return;
        if (ex.muscle === 'abs') absDone = true;
        if (ex.muscle === 'neck') neckDone = true;
      });
    });

    return {
      isWeekend: isWeekend,
      absDone: absDone,
      neckDone: neckDone,
      remindAbs: isWeekend && !absDone,
      remindNeck: isWeekend && !neckDone
    };
  }

  root.SevenStep3 = {
    computeXP: computeXP,
    computeBestStreak: computeBestStreak,
    computeStreakRank: computeStreakRank,
    checkComebackMission: checkComebackMission,
    evaluateAchievements: evaluateAchievements,
    checkWeeklyAbsNeckReminder: checkWeeklyAbsNeckReminder
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
