import { canSubmitAssignment, dateTimeInput } from './classroom.js';

const minute = 60_000;
const schoolDay = value => dateTimeInput(value).slice(0, 10);

export function studentAgenda(data, now) {
  const lessons = data.lessons.filter(lesson => !lesson.archived && Date.parse(lesson.startsAt) + lesson.duration * minute > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const join = lessons.find(lesson => lesson.url && Date.parse(lesson.startsAt) <= now + 15 * minute);
  const pending = data.assignments.filter(task => canSubmitAssignment(task, now))
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
  const today = schoolDay(now);
  const end = schoolDay(now + 6 * 86400000);
  const events = [
    ...lessons.map(item => ({kind: 'lesson', at: item.startsAt, item})),
    ...pending.map(item => ({kind: 'assignment', at: item.dueAt, item})),
  ].filter(event => {
    const day = schoolDay(event.at);
    return day >= today && day <= end;
  }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const days = new Map();
  for (const event of events) {
    const day = schoolDay(event.at);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(event);
  }
  return { join, task: pending[0], days, today };
}
