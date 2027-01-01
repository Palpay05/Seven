// Comprehensive test suite for SEVEN v6.0 (Personalization, Running, PRs, Journal 5-state fix)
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
const Run = context.SevenRunning;
const S3 = context.SevenStep3;

const HOUR = 60 * 60 * 1000;
const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, pass: true }); console.log('PASS:', name); }
  catch (err) { results.push({ name, pass: false, err }); console.error('FAIL:', name, '-', err.message); }
}

test('1. Fresh install has NO hardcoded PRs, NO running reference, NO target, NO 71kg seed', () => {
  assert.equal(D.DEFAULT_PR_STARTS.bench, null);
  assert.equal(D.DEFAULT_PR_STARTS.squat, null);
  assert.equal(D.DEFAULT_PR_STARTS.deadlift, null);
  assert.equal(D.DEFAULT_PR_STARTS.pullup, null);
  assert.equal(D.DEFAULT_PR_STARTS.pushup, null);
  assert.equal(D.DEFAULT_RUN_TARGETS.me, null);
  assert.equal(D.DEFAULT_RUN_REFERENCES.me, null);
  assert.equal(D.DEFAULT_RUN_PR_STARTS[1000], null);
  const dbCode = fs.readFileSync(path.join(rootDir, 'js/db.js'), 'utf8');
  assert.equal(dbCode.includes('INITIAL_WEIGHT_ENTRY'), false, 'Must not auto-seed 71kg on fresh install');
});

test('2. Running screen has NO Me/Brother selector, Names button, or Compare button', () => {
  const appCode = fs.readFileSync(path.join(rootDir, 'js/app.js'), 'utf8');
  assert.equal(appCode.includes('data-pick-runner'), false);
  assert.equal(appCode.includes('editRunnersBtn'), false);
  assert.equal(appCode.includes('toggleCompareRunBtn'), false);
});

test('3. Empty PR summary shows null (Not set) & first logged set becomes PR without fake baseline', () => {
  const emptySum = Prog.getCorePRSummary(D.DEFAULT_PR_STARTS, []);
  emptySum.forEach(s => assert.equal(s.currentValue, null));
  const wk = { date: '2027-01-05', exercises: [{ name: 'Bench Press (A)', confirmed: true, sets: [{ weight: 60, reps: 5 }] }] };
  const found = Prog.detectCorePRsFromWorkout(wk, D.DEFAULT_PR_STARTS, [], 1000);
  assert.equal(found.length, 1);
  assert.equal(found[0].weight, 60);
});

test('4. PR graph ranges are exactly 1W, 1M, 3M, 6M, 1Y (no 2M)', () => {
  const appCode = fs.readFileSync(path.join(rootDir, 'js/app.js'), 'utf8');
  assert.ok(appCode.includes("{ d: 7, l: '1W' }"));
  assert.ok(appCode.includes("{ d: 30, l: '1M' }"));
  assert.ok(appCode.includes("{ d: 90, l: '3M' }"));
  assert.ok(appCode.includes("{ d: 180, l: '6M' }"));
  assert.ok(appCode.includes("{ d: 365, l: '1Y' }"));
  assert.equal(appCode.includes("l: '2M'"), false);
});

test('5. Journal 48h window: State A (unsaved open), State D (multiple open), State E (expired), legacy missing markedAt', () => {
  assert.equal(D.JOURNAL_WINDOW_HOURS, 48);
  const now = new Date(2027, 0, 5, 18, 0, 0).getTime();
  const days = {
    '2027-01-01': { date: '2027-01-01', status: 'full', markedAt: now - 60 * HOUR }, // Expired (>48h)
    '2027-01-04': { date: '2027-01-04', status: 'full', markedAt: now - 20 * HOUR }, // Open
    '2027-01-05': { date: '2027-01-05', status: 'minimum' } // Missing markedAt — MUST still be eligible!
  };
  const open = Dates.listOpenJournalWindows(days, {}, now, '2027-01-05');
  assert.equal(open.length, 2, 'Both Jan 4 and Jan 5 (even without markedAt) must be open');
  const expired = Dates.listExpiredUnsavedJournals(days, {}, now, '2027-01-05');
  assert.equal(expired.length, 1);
  assert.equal(expired[0].date, '2027-01-01');

  // After saving Jan 4, Jan 5 remains open (State D)
  const journals = { '2027-01-04': { date: '2027-01-04', bestSet: '80x6', savedAt: now, savedInWindow: true } };
  const afterOne = Dates.listOpenJournalWindows(days, journals, now, '2027-01-05');
  assert.equal(afterOne.length, 1);
  assert.equal(afterOne[0].date, '2027-01-05');
});

test('6. Journal completion screen wording distinguishes State B (All caught up) & State C (No journal due yet)', () => {
  const appCode = fs.readFileSync(path.join(rootDir, 'js/app.js'), 'utf8');
  assert.ok(appCode.includes('No journal due yet'));
  assert.ok(appCode.includes('All caught up'));
  assert.ok(appCode.includes('Set your starting weight'));
});

test('7. SW bumped to seven-v6.0.0; DB/Backup remain v5; legacy backup imports cleanly', () => {
  assert.equal(D.DB_VERSION, 5);
  assert.equal(D.BACKUP_SCHEMA_VERSION, 5);
  assert.ok(fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8').includes('seven-v6.0.0'));
  const old = Backup.validateBackupObject({
    app: 'SEVEN', schemaVersion: 4, exportedDateLocal: '2027-01-01',
    data: { settings: [{ id: 'main' }], days: [{ date: '2027-01-01', status: 'full' }], workouts: [], journals: [], templates: [] }
  });
  assert.equal(old.valid, true);
});

const failed = results.filter(r => !r.pass).length;
console.log(`\nSummary: ${results.length - failed}/${results.length} passed`);
if (failed > 0) process.exit(1);
