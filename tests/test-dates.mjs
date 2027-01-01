// Focused automated test suite for SEVEN v5.1 (Sunday training day, Shield sick/injured, Backup round-trip)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const context = { globalThis: null, console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Error, URL, encodeURIComponent };
context.globalThis = context;
context.window = context;
vm.createContext(context);

for (const rel of ['js/defaults.js', 'js/dates.js', 'js/backup.js', 'js/progress.js', 'js/running.js', 'js/step3.js']) {
  vm.runInContext(fs.readFileSync(path.join(rootDir, rel), 'utf8'), context, { filename: rel });
}

const D = context.SevenDefaults;
const Dates = context.SevenDates;
const Backup = context.SevenBackup;
const Prog = context.SevenProgress;
const S3 = context.SevenStep3;

const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, pass: true }); console.log('PASS:', name); }
  catch (err) { results.push({ name, pass: false, err }); console.error('FAIL:', name, '-', err.message); }
}

test('Saturday -> Monday streak WITH Sunday stretch (Minimum: +1 streak, +4 XP, journal open)', () => {
  const satMs = new Date(2027, 0, 9, 18, 0, 0).getTime();  // Sat Jan 9
  const sunMs = new Date(2027, 0, 10, 18, 0, 0).getTime(); // Sun Jan 10
  const monMs = new Date(2027, 0, 11, 18, 0, 0).getTime(); // Mon Jan 11
  const days = {
    '2027-01-09': { date: '2027-01-09', status: 'full', markedAt: satMs },
    '2027-01-10': { date: '2027-01-10', status: 'minimum', markedAt: sunMs, minReason: 'Sunday stretching', minItems: ['Stretching with YouTube'] },
    '2027-01-11': { date: '2027-01-11', status: 'full', markedAt: monMs }
  };
  assert.equal(Dates.computeShowUpStreak(days, '2027-01-11').current, 3);
  assert.equal(S3.computeXP(days, {}, []).total, 10 + 4 + 10); // 24 XP
  const openSun = Dates.getJournalWindowState(days['2027-01-10'], null, sunMs + 2 * 3600000);
  assert.equal(openSun.isOpen, true);
});

test('Saturday -> Monday streak WITHOUT Sunday stretch (unmarked Sunday = Missed -> resets)', () => {
  const days = {
    '2027-01-09': { date: '2027-01-09', status: 'full', markedAt: 1 },
    // 2027-01-10 (Sunday) unmarked!
    '2027-01-11': { date: '2027-01-11', status: 'full', markedAt: 3 }
  };
  assert.equal(Dates.getCalendarDayStatus('2027-01-10', days, '2027-01-11', '2027-01-09'), 'missed');
  assert.equal(Dates.computeShowUpStreak(days, '2027-01-11').current, 1); // Reset on missed Sunday!
});

test('Weekly completion is Full out of 6 workouts; Sunday stretch shown separately', () => {
  const wk = Dates.getWeekDatesMonSun('2027-01-04'); // Mon Jan 4 - Sun Jan 10
  const days = {
    '2027-01-04': { date: '2027-01-04', status: 'full' },
    '2027-01-05': { date: '2027-01-05', status: 'full' },
    '2027-01-06': { date: '2027-01-06', status: 'full' },
    '2027-01-07': { date: '2027-01-07', status: 'full' },
    '2027-01-08': { date: '2027-01-08', status: 'full' },
    '2027-01-09': { date: '2027-01-09', status: 'shield', shieldReason: 'Fever' },
    '2027-01-10': { date: '2027-01-10', status: 'minimum', minReason: 'Sunday stretching' }
  };
  const rev = Prog.computeWeeklyReview(wk, days, [], [], {}, '2027-01-10', '2027-01-04');
  assert.equal(rev.planned, 6);
  assert.equal(rev.completedPlanned, 5);
  assert.equal(rev.completionPct, 83);
  assert.equal(rev.sundayStretch, 'done');
});

test('DB version kept at 5; old records & backup export/import work; Shield sick/injured copy', () => {
  assert.equal(D.DB_VERSION, 5);
  assert.equal(D.BACKUP_SCHEMA_VERSION, 5);
  const v4 = Backup.validateBackupObject({
    app: 'SEVEN', schemaVersion: 4, exportedDateLocal: '2027-01-01',
    data: {
      settings: [{ id: 'main' }],
      days: [{ date: '2027-01-01', status: 'full' }],
      workouts: [{ date: '2027-01-01', templateName: 'Push A', durationMinutes: 55, exercises: [{ name: 'Bench Press (A)', rir: '2', sets: [{ weight: 80, reps: 6 }] }] }],
      journals: [{ date: '2027-01-01', bestSet: '80x6', satisfaction: 4, savedInWindow: true }],
      templates: [], prs: [], weights: [{ date: '2027-01-01', weight: 71 }], goals: [], protein: [],
      runs: [{ id: 'r1', runnerId: 'me', date: '2027-01-01', km: 1, durationSeconds: 235, category: 'Time trial', splits: [] }],
      customExercises: [], skills: [], customLinks: [], photos: []
    }
  });
  assert.equal(v4.valid, true);
  assert.equal(v4.normalizedData.workouts[0].durationMinutes, 55);
  assert.equal(v4.normalizedData.journals[0].satisfaction, 4);
  assert.equal(v4.normalizedData.runs[0].category, 'Time trial');

  const appJs = fs.readFileSync(path.join(rootDir, 'js/app.js'), 'utf8');
  assert.ok(appJs.includes('Shield is only for sick or injured days'));
  assert.ok(fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8').includes('seven-v5.4.0'));
});

const failed = results.filter(r => !r.pass).length;
console.log(`\nSummary: ${results.length - failed}/${results.length} passed`);
if (failed > 0) process.exit(1);
