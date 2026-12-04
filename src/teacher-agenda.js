export function nearestLesson(lessons, now) {
  return lessons.filter(lesson => !lesson.archived && Date.parse(lesson.startsAt) + lesson.duration * 60000 > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id - b.id)[0];
}

export function waitingSubmissions(submissions) {
  return submissions.filter(work => work.score == null && !work.returned)
    .sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt) || a.id - b.id);
}
