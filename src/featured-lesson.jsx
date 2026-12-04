import { t } from './i18n.js';
import { day, platformName, time } from './classroom.js';
import { Icon } from './icons.jsx';

export function FeaturedLesson({ lesson, now, teacherName, teacher = false, open }) {
  const started = lesson && Date.parse(lesson.startsAt) <= now;
  return <section className="featured-lesson panel" aria-label={t("Ближайший урок")}>
    <div className="featured-lesson-info">
      <span className="featured-lesson-label"><Icon name="video" size={19}/>{started ? t("Урок уже идёт") : t("Ближайший урок")}</span>
      <h2>{lesson?.title || t("Пока нет запланированных уроков")}</h2>
      {lesson && <div className="featured-lesson-time"><Icon name="calendar" size={20}/>
        <time dateTime={lesson.startsAt}>{day(lesson.startsAt)} · {time(lesson.startsAt)}–{time(Date.parse(lesson.startsAt) + lesson.duration * 60000)}</time>
        <small>{t("по Астане")}</small>
      </div>}
      <p className="featured-lesson-teacher"><Icon name="user" size={17}/><span>{t("Преподаватель ·")} <strong>{teacherName}</strong></span></p>
    </div>
    <div className="featured-lesson-actions">
      {lesson?.url && <a className="button primary" href={lesson.url} target="_blank" rel="noopener noreferrer">{t("Войти в")} {platformName(lesson.platform)}<Icon name="external" size={17}/></a>}
      {lesson && !lesson.url && (teacher
        ? <button className="button primary" type="button" onClick={e => open('lesson-form', lesson.id, e)}>{t("Добавить ссылку")}<Icon name="edit" size={16}/></button>
        : <span>{t("Ссылка на урок появится здесь")}</span>)}
      {lesson && <button type="button" className="lesson-details-link" onClick={e => open('lesson', lesson.id, e)}>{t("Об уроке")} <Icon name="chevron" size={14}/></button>}
      {!lesson && (teacher
        ? <button className="button primary" type="button" onClick={e => open('lesson-form', null, e)}>{t("Назначить урок")}</button>
        : <a className="lesson-details-link" href="#lessons">{t("Расписание")} <Icon name="chevron" size={14}/></a>)}
    </div>
  </section>;
}
