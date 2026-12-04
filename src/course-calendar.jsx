import { dateFormatter, t } from './i18n.js';
import { useMemo, useState } from 'react';
import { dateTimeInput, time } from './classroom.js';
import { Icon } from './icons.jsx';
import { SectionHeader } from './overview.jsx';

const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const monthFormat = dateFormatter({ month: 'long', year: 'numeric', timeZone: 'UTC' });
const fullDate = dateFormatter({ weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const isoDay = (date) => date.toISOString().slice(0, 10);
const capitalize = (value) => value.charAt(0).toUpperCase() + value.slice(1);

function eventsByDate(data) {
  const entries = [
    ...data.lessons.filter(item => !item.archived).map((lesson) => ({ kind: 'lesson', id: lesson.id, at: lesson.startsAt, title: lesson.title })),
    ...data.assignments.filter(item => !item.historyOnly && !item.archived).map((assignment) => ({ kind: 'assignment', id: assignment.id, at: assignment.dueAt, title: assignment.title })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const dates = new Map();
  for (const item of entries) {
    const key = dateTimeInput(item.at).slice(0, 10);
    if (!dates.has(key)) dates.set(key, []);
    dates.get(key).push(item);
  }
  return dates;
}

export function CourseCalendar({ data, open }) {
  const today = dateTimeInput(new Date()).slice(0, 10);
  const [selected, setSelected] = useState(today);
  const date = new Date(selected + 'T00:00:00Z');
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const offset = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const weeks = Math.ceil((count + offset) / 7);
  const dates = useMemo(() => eventsByDate(data), [data.lessons, data.assignments]);
  const items = dates.get(selected) || [];

  function changeMonth(delta) {
    const maxDay = new Date(Date.UTC(year, month + delta + 1, 0)).getUTCDate();
    setSelected(isoDay(new Date(Date.UTC(year, month + delta, Math.min(date.getUTCDate(), maxDay)))));
  }

  return (
    <div className="grid-two course-calendar">
      <section className="panel" aria-label={t("Календарь занятий и сроков сдачи")}>
        <div className="section-head"><div className="section-title">
          <span className="section-icon"><Icon name="calendar" size={17} /></span>
          <h2 className="panel-title" aria-live="polite">{capitalize(monthFormat.format(date).replace(/\s*г\.$/, ''))}</h2>
        </div>
          <div className="calendar-controls">
            <button type="button" className="icon-button" onClick={() => changeMonth(-1)} aria-label={t("Предыдущий месяц")}><Icon name="chevron-left" size={16} /></button>
            <button type="button" className="icon-button" onClick={() => changeMonth(1)} aria-label={t("Следующий месяц")}><Icon name="chevron" size={16} /></button>
          </div>
        </div>
        <div key={year + "-" + month} className="calendar-grid">
          {weekdays.map((label) => <span className="day-label" key={label}>{t(label)}</span>)}
          {Array.from({length: weeks * 7}, (_, index) => {
            const cell = new Date(Date.UTC(year, month, index - offset + 1));
            const key = isoDay(cell);
            const events = dates.get(key) || [];
            const types = new Set(events.map((event) => event.kind));
            return <button type="button" key={key}
              className={`day-cell${cell.getUTCMonth() !== month ? ' inactive' : ''}${key === today ? ' today' : ''}${key === selected ? ' selected' : ''}`}
              aria-pressed={selected === key} aria-current={key === today ? 'date' : undefined}
              aria-label={`${fullDate.format(cell)}${events.length ? t(", событий: ") + events.length : ''}`}
              onClick={() => setSelected(key)}>
              <span className="day-number">{cell.getUTCDate()}</span><span className="event-dots" aria-hidden="true">
                {types.has('lesson') && <i className="event-dot" />}{types.has('assignment') && <i className="event-dot tone-rose" />}
              </span>
            </button>;
          })}
        </div>
        <div className="calendar-legend">
          <span><i className="event-dot" />{t("Занятие")}</span><span><i className="event-dot tone-rose" />{t("Срок сдачи")}</span>
        </div>
      </section>
      <section key={selected} className="panel calendar-events" aria-live="polite">
        <SectionHeader title={capitalize(fullDate.format(date))} icon="clock" />
        {items.length ? items.map((item) => <button type="button" className="item-row" key={item.kind + item.id}
          onClick={(event) => open(item.kind, item.id, event)}>
          <span className={`item-icon tone-${item.kind === 'lesson' ? 'blue' : 'rose'}`}>
            <Icon name={item.kind === 'lesson' ? 'video' : 'assignment'} size={18} /></span>
          <span className="row-main"><strong className="row-title">{item.title}</strong>
            <small className="row-meta">{time(item.at)} · {item.kind === 'lesson' ? t("Онлайн-урок") : t("Срок сдачи")}</small></span>
          <Icon name="chevron" size={15} />
        </button>) : <p className="widget-empty">{t("На этот день занятий и сроков сдачи нет.")}</p>}
      </section>
    </div>
  );
}
