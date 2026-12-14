import test from 'node:test';
import assert from 'node:assert/strict';
import { lastDays, addDays, weekOf, daily, weekly, streak, change, vocabSummary, docTable, sourceMix, duration, toCSV, iso } from '../../public/app/lib/stats.js';

const readLog = { '2026-12-01': { a: 600 }, '2026-12-07': { a: 300, b: 900 }, '2026-12-08': { b: 120 }, '2026-12-13': { a: 60 }, '2026-12-14': { b: 240 } };
const learnDays = { '2026-12-07': { r: 10, a: 3 }, '2026-12-08': { r: 20, m: 8, a: 6 }, '2026-12-14': { r: 5, m: 0, a: 0 } };

test('calendar helpers: day lists, offsets and weeks start on Monday', () => {
  assert.deepEqual(lastDays('2026-12-14', 3), ['2026-12-12', '2026-12-13', '2026-12-14']);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-29', 1), '2026-03-30');                 // across a daylight-saving change
  assert.equal(weekOf('2026-12-14'), '2026-12-14');                      // a Monday
  assert.equal(weekOf('2026-12-20'), '2026-12-14');                      // its Sunday
  assert.equal(iso(new Date(2026, 0, 5, 23, 59).getTime()), '2026-01-05');
});

test('daily rows combine reading time and paragraphs; old days without m count r as read in 学', () => {
  const rows = daily(readLog, learnDays, '2026-12-08', 2);
  assert.deepEqual(rows, [{ d: '2026-12-07', sec: 1200, paras: 10, learn: 10, alone: 3 }, { d: '2026-12-08', sec: 120, paras: 20, learn: 8, alone: 6 }]);
});

test('weekly rows add up Monday to Sunday and give the share read without Chinese', () => {
  const w = weekly(readLog, learnDays, '2026-12-14', 3);
  assert.deepEqual(w.map((r) => r.w), ['2026-11-30', '2026-12-07', '2026-12-14']);
  assert.deepEqual(w.map((r) => r.sec), [600, 1200 + 120 + 60, 240]);   // 7 December 2026 is a Monday
  assert.equal(w[1].paras, 30);
  assert.equal(w[1].learn, 10 + 8);
  assert.equal(w[1].rate, (3 + 6) / 18);
  assert.equal(w[0].rate, null);                                         // nothing read in 学 that week
  assert.equal(w[2].rate, null);
  assert.equal(w[1].days, 3);
});

test('streak counts days in a row, from today or from yesterday', () => {
  assert.equal(streak(readLog, learnDays, '2026-12-14'), 2);
  assert.equal(streak({ '2026-12-13': { a: 1 }, '2026-12-12': { a: 1 } }, {}, '2026-12-14'), 2);
  assert.equal(streak({}, {}, '2026-12-14'), 0);
});

test('change against the previous period', () => {
  assert.deepEqual(change(150, 100), { dir: 1, pct: 50 });
  assert.deepEqual(change(50, 100), { dir: -1, pct: -50 });
  assert.deepEqual(change(5, 0), { dir: 1, pct: null });
  assert.deepEqual(change(0, 0), { dir: 0, pct: null });
});

test('vocabulary: boxes, words due this week (overdue counted today), words added this week', () => {
  const now = new Date(2026, 11, 14, 12).getTime(), day = 864e5;
  const v = {
    a: { box: 0, at: now - day, due: now - 2 * day },
    b: { box: 1, at: now - 30 * day, due: now + day },
    c: { box: 2, at: now - 30 * day, due: now + 3 * day },
    d: { box: 3, at: now - 30 * day, due: now + 20 * day },
    e: { box: 5, at: now - 90 * day, due: now + 2 * day },
  };
  const s = vocabSummary(v, now, '2026-12-14');
  assert.deepEqual(s.boxes.map((b) => b.n), [1, 2, 1, 1]);
  assert.equal(s.total, 5);
  assert.equal(s.mastered, 1);
  assert.equal(s.dueNow, 1);
  assert.equal(s.addedWeek, 1);
  assert.deepEqual(s.due.map((x) => x.n), [1, 1, 1, 1, 0, 0, 0]);
});

test('documents: most read first, with progress and last reading day', () => {
  const t = docTable([{ id: 'a', title: 'A', kind: 'pdf' }, { id: 'b', title: 'B', kind: 'url' }, { id: 'c', title: 'C', kind: 'url' }],
    { a: { pct: 40.4, at: new Date(2026, 11, 13).getTime() }, c: { done: true } }, readLog);
  assert.deepEqual(t.map((r) => [r.id, r.sec, r.pct, r.last]), [['b', 1260, 0, '2026-12-14'], ['a', 960, 40, '2026-12-13'], ['c', 0, 100, '']]);
  assert.deepEqual(sourceMix([{ kind: 'url' }, { kind: 'pdf' }, { kind: 'url' }]), [{ kind: 'url', n: 2 }, { kind: 'pdf', n: 1 }]);
});

test('durations and CSV', () => {
  assert.equal(duration(0), '0 分');
  assert.equal(duration(20), '不到 1 分');
  assert.equal(duration(45 * 60), '45 分');
  assert.equal(duration(3 * 3600 + 20 * 60), '3 小时 20 分');
  assert.equal(duration(2 * 3600), '2 小时');
  assert.equal(toCSV([{ d: '2026-12-14', sec: 90, paras: 3, learn: 2, alone: 1 }]), 'date,minutes,paragraphs,paragraphs_in_learning_mode,without_chinese\n2026-12-14,1.5,3,2,1\n');
});
