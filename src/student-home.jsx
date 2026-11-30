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

function nextAction({join, task}, book, now) {
  if (join) return {
    label: Date.parse(join.startsAt) <= now ? 'Урок уже идёт' : 'Скоро начнётся урок',
    title: join.title, detail: `${time(join.startsAt)}–${time(Date.parse(join.startsAt) + join.duration * 60000)} · Астана`,
    action: 'Подключиться', href: join.url, external: true, icon: 'video',
  };
  if (task) return {
    label: 'Домашнее задание', title: task.title,
    detail: `${Date.parse(task.dueAt) < now ? 'Срок прошёл' : 'Сдать до'} · ${shortDay(task.dueAt)}, ${time(task.dueAt)}`,
    action: task.submission?.returned ? 'Исправить работу' : 'Сдать задание', taskId: task.id, icon: 'assignment',
  };
  if (book) return { label: 'Продолжить чтение', title: book.title, detail: `Закладка · страница ${book.page + 1}`,
    action: 'Продолжить книгу', href: `#books/${book.id}`, icon: 'book' };
  return { label: 'Практика чтения', title: 'Выберите книгу', detail: 'Рассказы и книги на китайском по уровням HSK.',
    action: 'Открыть библиотеку', href: '#books', icon: 'book' };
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
  const next = nextAction(agenda, book, now);
  const comments = reviewedAssignments(data.assignments).filter(({submission}) => !submission.feedbackRead && submission.feedback?.trim());
  return <div className="student-home">
    <header className="page-heading"><div><h1 className="page-title">Привет, {data.user.firstName}!</h1>
      <p className="page-subtitle">Китайский язык · {data.enrollment.mode === 'group' ? data.enrollment.groupName : 'HSK 1 · Индивидуальные занятия'}</p></div></header>
    <section className="student-next panel" aria-label="Ближайшее действие">
      <div><div className="student-action-label"><Icon name={next.icon} size={17}/>{next.label}</div>
        <h2>{next.title}</h2><p>{next.detail}</p></div>
      {next.href ? <a className="button primary" href={next.href} target={next.external ? '_blank' : undefined} rel={next.external ? 'noopener noreferrer' : undefined}>{next.action}<Icon name={next.external ? 'external' : 'arrow'} size={16}/></a>
        : <button className="button primary" type="button" onClick={event => open('assignment', next.taskId, event)}>{next.action}<Icon name="arrow" size={16}/></button>}
    </section>
    <div className="student-columns">
      <section className="panel widget"><div className="section-head"><h2 className="panel-title">Дела на неделю</h2><a className="text-link" href="#lessons">Календарь</a></div>
        {agenda.days.size ? [...agenda.days].map(([date, events]) => <div key={date} className="agenda-day">
          <h3>{date === agenda.today ? 'Сегодня · ' : ''}{shortDay(events[0].at)}</h3>
          {events.map(({ item, kind, at }) => <button type="button" key={kind + item.id} onClick={event => open(kind, item.id, event)}>
            <time dateTime={at}>{time(at)}</time><span><small>{kind === 'lesson' ? 'Урок' : 'Срок сдачи'}</small><strong>{item.title}</strong></span><Icon name="chevron" size={16}/></button>)}
        </div>) : <p className="widget-empty">На ближайшие семь дней уроков и сроков сдачи нет.</p>}
      </section>
      <section className="panel widget"><div className="section-head"><h2 className="panel-title">Новые комментарии преподавателя</h2></div>
        {comments.length ? comments.map(item => <button className="home-feedback" key={item.id} type="button" onClick={event => open('feedback', item.id, event)}>
          <small>{shortDay(item.submission.gradedAt)} · {item.submission.returned ? 'Нужна доработка' : `${item.submission.score} из ${item.maxScore}`}</small><strong>{item.title}</strong>
          <span>{item.submission.feedback}</span></button>) : <p className="widget-empty">Новых комментариев пока нет.</p>}
        <a className="text-link" href="#grades">Все оценки <Icon name="chevron" size={14}/></a>
      </section>
    </div>
  </div>;
}
