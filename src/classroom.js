import { dateFormatter, serverMessage, t } from './i18n.js';
const zone = 'Asia/Almaty';
const dayFormat = dateFormatter({ day: 'numeric', month: 'long', timeZone: zone });
const shortDayFormat = dateFormatter({ day: 'numeric', month: 'short', timeZone: zone });
const longDayFormat = dateFormatter({ weekday: 'long', day: 'numeric', month: 'long', timeZone: zone });
const clockFormat = dateFormatter({ hour: '2-digit', minute: '2-digit', timeZone: zone });
const dateInput = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: zone,
});

export const studentNav = [
  ['overview', 'dashboard', 'Обзор'],
  ['courses', 'book', 'Курсы'],
  ['assignments', 'assignment', 'Домашние задания'],
  ['materials', 'folder', 'Материалы курса'],
  ['lessons', 'calendar', 'Расписание'],
  ['grades', 'grade', 'Мои оценки'],
  ['books', 'library', 'Книги'],
  ['vocabulary', 'vocabulary', 'Мой словарь'],
  ['progress', 'activity', 'Мой прогресс'],
  ['achievements', 'target', 'Достижения'],
  ['settings', 'sun', 'Настройки'],
];

export const teacherNav = [
  ...studentNav.filter(([id]) => !['achievements', 'progress'].includes(id))
    .map(item => item[0] === 'grades' ? ['grades', 'review', 'Проверка работ'] : item),
  ['students', 'user', 'Ученики'],
  ['groups', 'users', 'Группы'],
];
export const day = (value) => dayFormat.format(new Date(value));
export const shortDay = (value) => shortDayFormat.format(new Date(value)).replace(/\.$/, '');
export const time = (value) => clockFormat.format(new Date(value));
export const today = () => {
  const text = longDayFormat.format(new Date());
  return text[0].toUpperCase() + text.slice(1);
};
export const dateTimeInput = (value) => value ? dateInput.format(new Date(value)).replace(' ', 'T') : '';
export const fromAstanaInput = (value) => new Date(value + '+05:00').toISOString();
export const platformName = (platform) => platform === 'zoom' ? 'Zoom' : 'Microsoft Teams';
export const groupLabel = name => /^\d+$/.test(name) ? t("Группа {0}", name) : name;

export function enrollmentLabel(enrollment) {
  if (enrollment.groups?.length) return enrollment.groups.map(group => groupLabel(group.name)).join(', ');
  return enrollment.mode === 'group' ? enrollment.groupName : t("Индивидуальные занятия");
}

export const isTeacher = (data) => data.user.role === 'teacher';
export const isUpcoming = (lesson) => !lesson.archived && Date.parse(lesson.startsAt) + lesson.duration * 60_000 > Date.now();

export function canSubmitAssignment(assignment, now = Date.now()) {
  return !assignment.historyOnly && !assignment.archived
    && (!assignment.strictDeadline || Date.parse(assignment.dueAt) >= now)
    && (!assignment.submission || assignment.submission.returned === true);
}

export function routeFromLocation() {
  const hash = window.location.hash.slice(1);
  return /^books\/[1-9]\d*(?:\/at\/\d+)?$/.test(hash) || teacherNav.some(([id]) => id === hash) || studentNav.some(([id]) => id === hash) ? hash : 'overview';
}

export function assignmentState(assignment) {
  if (assignment.submission?.score != null) return 'graded';
  if (assignment.submission?.returned) return 'revision';
  if (assignment.submission) return 'submitted';
  return Date.parse(assignment.dueAt) < Date.now() ? 'overdue' : 'open';
}

export function sortAssignments(items) {
  const order = { revision: -1, open: 0, overdue: 1, submitted: 2, graded: 3 };
  return [...items].sort((first, second) => {
    const firstStatus = order[assignmentState(first)];
    const secondStatus = order[assignmentState(second)];
    const dueDifference = Date.parse(first.dueAt) - Date.parse(second.dueAt);
    return firstStatus - secondStatus || (firstStatus < 2 ? dueDifference : -dueDifference);
  });
}

export function reviewedAssignments(items) {
  return items.filter(item => item.submission?.gradedAt)
    .sort((a, b) => Date.parse(b.submission.gradedAt) - Date.parse(a.submission.gradedAt));
}

export function gradedAssignments(items) {
  return items.filter((item) => item.submission?.score != null)
    .sort((a, b) => Date.parse(b.submission.gradedAt) - Date.parse(a.submission.gradedAt));
}

function responseError(status, result) {
  const message = serverMessage(result?.error) || t("Не удалось связаться с кабинетом. Попробуйте ещё раз.");
  const error = new Error(message);
  error.status = status;
  return error;
}

function uploadFile(path, body, method, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, '/api' + path);
    xhr.responseType = 'json';
    xhr.upload.onprogress = event => {
      if (event.lengthComputable && event.total) onProgress(Math.round(100 * event.loaded / event.total));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response !== null) resolve(xhr.response);
      else reject(responseError(xhr.status, xhr.response));
    };
    xhr.onerror = xhr.onabort = () => reject(responseError(xhr.status));
    xhr.send(body);
  });
}

export async function request(path, body, method = body === undefined ? 'GET' : 'POST', onUploadProgress) {
  const isMultipart = body instanceof FormData;
  if (isMultipart && onUploadProgress) return uploadFile(path, body, method, onUploadProgress);
  const response = await fetch('/api' + path, {
    method,
    body: isMultipart || body === undefined ? body : JSON.stringify(body),
    headers: body !== undefined && !isMultipart ? { 'Content-Type': 'application/json' } : undefined,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result === null) throw responseError(response.status, result);
  return result;
}
