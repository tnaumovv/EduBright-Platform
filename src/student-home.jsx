import { t } from './i18n.js';
import { FeaturedLesson } from './featured-lesson';
import { nearestLesson } from './teacher-agenda.js';
import { WeekAgenda } from './week-agenda';
import { CourseSummary } from "./course-summary";
import { MagneticButton, RiseTitle } from "./components/ui/dashboard-motion";
import { useEffect, useState } from 'react';
import { reviewedAssignments, request, shortDay, time } from './classroom.js';
import { Icon } from './icons.jsx';
import { olderBookIds, recentBook, recentBookKey, savedPage } from './reading-progress.js';
import { studentAgenda } from './student-agenda.js';

function useRecentBook(userId) {
  const [book, setBook] = useState(() => recentBook(userId));
  useEffect(() => {
    let active = true;
    function sync() { setBook(recentBook(userId)); }
    function storage(event) { if (!event.key || event.key === recentBookKey(userId)) sync(); }
    window.addEventListener('storage', storage);
    const ids = olderBookIds(userId);
    if (!recentBook(userId) && ids.length) {
      request('/books').then(books => {
        const previous = books.find(item => ids.includes(item.id));
        if (active && previous && !recentBook(userId)) setBook({ ...previous, page: savedPage(userId, previous.id) });
      }).catch(() => {});
    }
    return () => { active = false; window.removeEventListener('storage', storage); };
  }, [userId]);
  return book;
}

function nextAction(task, book, now) {
  if (task) return {
    label: t("Домашнее задание"), title: task.title,
    detail: `${Date.parse(task.dueAt) < now ? t("Срок прошёл") : t("Сдать до")} · ${shortDay(task.dueAt)}, ${time(task.dueAt)}`,
    action: task.submission?.returned ? t("Исправить работу") : t("Сдать задание"), taskId: task.id, icon: 'assignment',
  };
  if (book) return { label: t("Продолжить чтение"), title: book.title, detail: t("Закладка · страница {0}", book.page + 1),
    action: t("Продолжить книгу"), href: `#books/${book.id}`, icon: 'book' };
  return { label: t("Практика чтения"), title: t("Выберите книгу"), detail: t("Рассказы и книги на китайском по уровням HSK."),
    action: t("Открыть библиотеку"), href: '#books', icon: 'book' };
}

export function StudentHome({ data, open }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 15000);
    window.addEventListener('focus', tick);
    return () => { clearInterval(timer); window.removeEventListener('focus', tick); };
  }, []);
  const book = useRecentBook(data.user.id);
  const agenda = studentAgenda(data, now);
  const lesson = nearestLesson(data.lessons, now);
  const next = nextAction(agenda.task, book, now);
  const comments = reviewedAssignments(data.assignments).filter(({submission}) => !submission.feedbackRead && submission.feedback?.trim());
  return <div className="student-home">
    <header className="page-heading"><div><RiseTitle className="page-title" text={t("Привет, {0}!", data.user.firstName)} />
      <p className="page-subtitle">{t("Китайский язык ·")} {data.enrollment.mode === 'group' ? data.enrollment.groupName : t("Индивидуальные занятия")}</p></div></header>
    <FeaturedLesson lesson={lesson} now={now} teacherName={data.enrollment.teacherName} open={open} />
    <CourseSummary data={data} />
    <section className="student-followup panel" aria-label={t("Ближайшее действие")}>
      <div><div className="student-action-label"><Icon name={next.icon} size={17}/>{next.label}</div>
        <h2>{next.title}</h2><p>{next.detail}</p></div>
      {next.href ? <a className="button primary" href={next.href}>{next.action}<Icon name="arrow" size={16}/></a>
        : <MagneticButton className="button primary" type="button" onClick={event => open('assignment', next.taskId, event)}>{next.action}<Icon name="arrow" size={16}/></MagneticButton>}
    </section>
    <div className="student-columns">
      <WeekAgenda agenda={agenda} now={now} open={open} />
      <section className="panel widget"><div className="section-head"><h2 className="panel-title">{t("Новые комментарии преподавателя")}</h2></div>
        {comments.length ? comments.map(item => <button className="home-feedback" key={item.id} type="button" onClick={event => open('feedback', item.id, event)}>
          <small>{shortDay(item.submission.gradedAt)} · {item.submission.returned ? t("Нужна доработка") : t("{0} из {1}", item.submission.score, item.maxScore)}</small><strong>{item.title}</strong>
          <span>{item.submission.feedback}</span></button>) : <p className="widget-empty">{t("Новых комментариев пока нет.")}</p>}
        <a className="text-link" href="#grades">{t("Все оценки")} <Icon name="chevron" size={14}/></a>
      </section>
    </div>
  </div>;
}
