import { dateFormatter, t } from './i18n.js';
import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { dateTimeInput, shortDay, time } from './classroom.js';
import { Icon } from './icons.jsx';
import { E_P4 } from './components/ui/dashboard-motion';

const weekday = dateFormatter({ weekday: 'short', timeZone: 'Asia/Almaty' });

export function WeekAgenda({ agenda, now, open }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const at = now + i * 86400000;
    const date = dateTimeInput(at).slice(0, 10);
    return { at, date, events: agenda.days.get(date) || [] };
  });
  const [chosen, select] = useState(null);
  const active = days.find(d => d.date === chosen) || days.find(d => d.events.length) || days[0];
  const max = Math.max(1, ...days.map(d => d.events.length));
  return <section className="panel widget weekly-agenda">
    <div className="section-head"><h2 className="panel-title">{t("Дела на неделю")}</h2><a className="text-link" href="#lessons">{t("Календарь")} <Icon name="chevron" size={14}/></a></div>
    <div className="week-bars" role="group" aria-label={t("Уроки и сроки сдачи по дням")}>
      {days.map(({date, at, events}, i) => <button type="button" key={date} aria-pressed={date === active.date}
        aria-label={shortDay(at) + t(", событий: ") + events.length} onClick={() => select(date)}>
        <span className="bar-track"><motion.span className={'day-volume' + (events.length ? ' has-events' : '')}
          initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: .8, delay: .12 + i * .06, ease: E_P4 }}
          style={{ height: events.length ? (26 + 74 * events.length / max) + '%' : '8%' }}/></span>
        <span>{weekday.format(at)}</span>
      </button>)}
    </div>
    <AnimatePresence mode="wait" initial={false}><motion.div key={active.date} className="agenda-day"
      initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: .16 }}>
      <h3>{active.date === agenda.today ? t("Сегодня · ") : ''}{shortDay(active.at)}</h3>
      {active.events.length ? active.events.map(({kind, item, at}) => <button type="button" key={kind + item.id} onClick={e => open(kind, item.id, e)}>
        <time dateTime={at}>{time(at)}</time><span><small>{kind === 'lesson' ? t("Урок") : t("Срок сдачи")}</small><strong>{item.title}</strong></span><Icon name="chevron" size={16}/></button>)
        : <p className="widget-empty">{t("На этот день уроков и сроков сдачи нет.")}</p>}
    </motion.div></AnimatePresence>
  </section>;
}
