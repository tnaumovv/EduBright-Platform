import assert from 'node:assert/strict';
import test from 'node:test';
import { studentAgenda } from '../src/student-agenda.js';

const now = Date.parse('2026-11-30T23:55:00+05:00');
const at = minutes => new Date(now + minutes * 60000).toISOString();
const lesson = (id, minutes, url = '') => ({ id, startsAt: at(minutes), duration: 30, url });
const task = (id, minutes, submission) => ({ id, dueAt: at(minutes), submission });

test('offer a meeting only while joinable and prioritize the earliest unsent deadline', () => {
  const meetings = [lesson(1,-30,'ended'), lesson(2,-5), lesson(3,15,'next'), lesson(4,16,'later')];
  const assignments = [task(1,-50,{}), task(2,10), task(3,-20)];
  const agenda = studentAgenda({ lessons: meetings, assignments }, now);
  assert.equal(agenda.join.id, 3);
  assert.equal(agenda.task.id, 3);
  assert.equal(studentAgenda({ lessons: [meetings[3]], assignments: [] }, now).join, undefined);
});

test('seven local calendar dates include both an upcoming lesson and a deadline on the same day', () => {
  const agenda = studentAgenda({
    lessons: [lesson(1,6),lesson(2,6*1440+5)],
    assignments: [task(1,7),task(2,6*1440+4),task(3,1,{})],
  }, now);
  assert.deepEqual([...agenda.days.keys()], ['2026-12-01','2026-12-06']);
  assert.deepEqual(agenda.days.get('2026-12-01').map(event => event.kind), ['lesson','assignment']);
  assert.equal(agenda.days.get('2026-12-06')[0].item.id, 2);
});

test('a returned submission kept after a transfer is not an upcoming task', () => {
  const transferred = { ...task(1, 5, { returned: true }), historyOnly: true };
  const agenda = studentAgenda({ lessons: [], assignments: [transferred, task(2, 8)] }, now);
  assert.equal(agenda.task.id, 2);
  assert.deepEqual([...agenda.days.values()].flat().map(event => event.item.id), [2]);
});

test('exclude cancelled lessons and closed deadlines while keeping late submissions available by default', () => {
  const agenda = studentAgenda({
    lessons: [{ ...lesson(1, 5, 'cancelled'), archived: true }],
    assignments: [{ ...task(1, -5), strictDeadline: true }, task(2, -3)],
  }, now);
  assert.equal(agenda.task.id, 2);
  assert.equal(agenda.join, undefined);
  assert.deepEqual([...agenda.days.values()].flat().map(event => event.item.id), [2]);
});
