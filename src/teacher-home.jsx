import { t } from './i18n.js';
import { Invitation } from './accounts';
import { FeaturedLesson } from './featured-lesson';
import { CourseSummary } from './course-summary';
import { useEffect, useState } from 'react';
import { shortDay, time } from './classroom.js';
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
  const materials = data.materials.filter(item => !item.archived && lesson?.materialIds?.includes(item.id));
  const assignments = new Map(data.assignments.map(item => [item.id, item.title]));
  const queue = waitingSubmissions(data.submissions);
  return <div className="teacher-agenda">
    <FeaturedLesson lesson={lesson} now={now} teacherName={data.enrollment.teacherName} teacher open={open} />
    {data.user.inviteCode && <Invitation code={data.user.inviteCode} />}
    <CourseSummary data={data} />
    <a className="text-link" href="#groups"><Icon name="users" size={16}/>{t("Мои группы")}</a>
    {lesson && <section className="panel widget lesson-preparation">
      <div className="teacher-prep"><h3 className="panel-title">{t("Материалы для подготовки")}</h3>
        {materials.length ? materials.map(item => <a className="teacher-file" key={item.id} href={`/api/materials/${item.id}/file`} download>
          <Icon name="file" size={18}/><span>{item.title}</span><Icon name="download" size={16}/></a>) : <p className="widget-empty">{t("К уроку ещё не прикреплены материалы.")}</p>}
        <button type="button" className="text-link" onClick={event => open('lesson-materials', lesson.id, event)}>{t("Выбрать материалы")}</button>
      </div>
    </section>}
    <section className="panel widget teacher-queue" aria-label={t("Работы на проверку")}>
      <div className="section-head"><h2 className="panel-title">{t("Работы на проверку ·")} {queue.length}</h2><a className="text-link" href="#grades">{t("Все работы")}</a></div>
      {queue.length ? queue.map(work => <button key={work.id} className="teacher-work" type="button" onClick={event => open('grade-form', work.id, event)}>
        <span><strong>{assignments.get(work.assignmentId)}</strong><small>{work.studentName}{work.late && " · " + t("Сдано с опозданием")}</small></span>
        <time dateTime={work.submittedAt}>{t("Сдано")} {shortDay(work.submittedAt)}, {time(work.submittedAt)}</time><Icon name="chevron" size={16}/>
      </button>) : <p className="widget-empty">{t("Все работы проверены.")}</p>}
    </section>
  </div>;
}
