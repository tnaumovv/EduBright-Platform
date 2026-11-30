import { useEffect, useState } from 'react';
import { day, platformName, shortDay, time } from './classroom.js';
import { nearestLesson, waitingSubmissions } from './teacher-agenda.js';
import { Icon } from './icons.jsx';

export function TeacherAgenda({ data, open }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 15000);
    window.addEventListener('focus', update);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update); };
  }, []);
  const lesson = nearestLesson(data.lessons, now);
  const audience = data.enrollment.mode === 'group' ? data.enrollment.groupName : `Индивидуально · ${data.enrollment.studentName}`;
  const materials = data.materials.filter(item => lesson?.materialIds?.includes(item.id));
  const assignments = new Map(data.assignments.map(item => [item.id, item.title]));
  const queue = waitingSubmissions(data.submissions);
  return <div className="teacher-agenda">
    <section className="panel teacher-lesson" aria-label="Ближайший урок">
      <div className="teacher-lesson-summary">
        <div className="student-action-label"><Icon name="video" size={18}/>{lesson && Date.parse(lesson.startsAt) <= now ? 'Урок уже идёт' : 'Ближайший урок'}</div>
        <h2>{lesson?.title || 'Пока нет запланированных уроков'}</h2>
        {lesson && <p>{day(lesson.startsAt)} · {time(lesson.startsAt)}–{time(Date.parse(lesson.startsAt) + lesson.duration * 60000)} · Астана · {platformName(lesson.platform)}</p>}
        <button className="teacher-group text-link" type="button" title="Изменить формат занятий" onClick={event => open('enrollment', null, event)}><Icon name="users" size={16}/>{audience}<Icon name="edit" size={14}/></button>
        <div><button type="button" className="button primary" onClick={event => lesson ? open('lesson', lesson.id, event) : open('lesson-form', null, event)}>
          {lesson ? 'Открыть урок' : 'Назначить урок'}<Icon name="arrow" size={16}/></button></div>
      </div>
      {lesson && <div className="teacher-prep"><h3 className="panel-title">Материалы для подготовки</h3>
        {materials.length ? materials.map(item => <a className="teacher-file" key={item.id} href={`/api/materials/${item.id}/file`} download>
          <Icon name="file" size={18}/><span>{item.title}</span><Icon name="download" size={16}/></a>) : <p className="widget-empty">К уроку ещё не прикреплены материалы.</p>}
        <button type="button" className="text-link" onClick={event => open('lesson-materials', lesson.id, event)}>Выбрать материалы</button>
      </div>}
    </section>
    <section className="panel widget teacher-queue" aria-label="Работы на проверку">
      <div className="section-head"><h2 className="panel-title">Работы на проверку · {queue.length}</h2><a className="text-link" href="#grades">Все работы</a></div>
      {queue.length ? queue.map(work => <button key={work.id} className="teacher-work" type="button" onClick={event => open('grade-form', work.id, event)}>
        <span><strong>{assignments.get(work.assignmentId)}</strong><small>{work.studentName}</small></span>
        <time dateTime={work.submittedAt}>Сдано {shortDay(work.submittedAt)}, {time(work.submittedAt)}</time><Icon name="chevron" size={16}/>
      </button>) : <p className="widget-empty">Все работы проверены.</p>}
    </section>
  </div>;
}
