import { locale } from './i18n.js';

export const groupColors = {
  blue: 'Синий',
  rose: 'Розовый',
  jade: 'Зелёный',
  amber: 'Янтарный',
  violet: 'Фиолетовый',
};

export function groupsOfStudent(data, studentId) {
  return (data.groups || []).filter(group => group.members.includes(studentId));
}

export function courseStudentIds(data, course) {
  const ids = new Set(course.students || []);
  for (const group of data.groups || []) {
    if (course.groups?.includes(group.id)) {
      for (const id of group.members) ids.add(id);
    }
  }
  return ids;
}

export function coursesOfStudent(data, studentId) {
  return (data.courses || []).filter(course => courseStudentIds(data, course).has(studentId));
}

export function studentAssignmentList(data, studentId, groups, courses) {
  const submissions = new Map(data.submissions.filter(work => work.studentId === studentId)
    .map(work => [work.assignmentId, work]));
  return data.assignments.filter(({id, archived, audience}) => {
    if (submissions.has(id)) return true;
    if (archived) return false;
    return !audience || audience.students?.includes(studentId)
      || groups.some(group => audience.groups?.includes(group.id))
      || courses.some(course => audience.courses?.includes(course.id));
  })
    .map(assignment => ({assignment, work: submissions.get(assignment.id)}))
    .sort((a, b) => {
      const when = item => Date.parse(item.work?.gradedAt || item.work?.submittedAt || item.assignment.dueAt);
      return when(b) - when(a) || b.assignment.id - a.assignment.id;
    });
}

const pluralRules = new Map();
export function countLabel(count, one, few, many) {
  const tag = locale();
  if (!pluralRules.has(tag)) pluralRules.set(tag, new Intl.PluralRules(tag));
  const word = { one, few, many }[pluralRules.get(tag).select(count)] || many;
  return count + ' ' + word;
}
