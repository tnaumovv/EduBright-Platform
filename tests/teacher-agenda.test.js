import assert from 'node:assert/strict';
import test from 'node:test';
import { nearestLesson, waitingSubmissions } from '../src/teacher-agenda.js';

test('the ongoing lesson stays on top until its end time', () => {
  const current = {id: 1, startsAt: '2026-12-01T18:00:00Z', duration: 45};
  const next = {id: 2, startsAt: '2026-12-01T19:00:00Z', duration: 60};
  const lessons = [next,current];
  assert.equal(nearestLesson(lessons, Date.parse('2026-12-01T18:44:59Z')), current);
  assert.equal(nearestLesson(lessons, Date.parse('2026-12-01T18:45:00Z')), next);
  assert.equal(nearestLesson(lessons, Date.parse('2026-12-01T20:00:00Z')), undefined);
});

test('oldest submissions come first and a zero grade counts as checked', () => {
  const work = [
    {id:1, submittedAt:'2026-12-01',score:0},
    {id:3, submittedAt:'2026-12-03',score:null},
    {id:2, submittedAt:'2026-12-02',score:null},
  ];
  assert.deepEqual(waitingSubmissions(work).map(item => item.id), [2,3]);
});
