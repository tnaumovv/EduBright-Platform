import { locale, t } from './i18n.js';
import { AudioPlayer } from './audio-player';
import { isAudioFile } from './audio-homework';
import { AcademicPage } from './academic-pages';
import { audienceLabel } from './course-groups';
import { motion } from "motion/react";
import { MagneticButton, RiseTitle } from "./components/ui/dashboard-motion";
import { waitingSubmissions } from './teacher-agenda.js';
import { Icon } from './icons.jsx';
import {
  assignmentState, canSubmitAssignment, day, gradedAssignments, isTeacher, isUpcoming, platformName, shortDay,
  sortAssignments, time,
} from './classroom.js';

import { Overview, LearningProgress, SectionHeader } from './overview.jsx';
import { Settings } from './settings.jsx';
import { CourseCalendar } from './course-calendar.jsx';
export { Sidebar, Topbar, MobileNav } from './shell.jsx';

const stateInfo = {
  open: ['К выполнению', 'warm'],
  revision: ['Нужна доработка', 'warm'],
  submitted: ['На проверке', 'blue'],
  graded: ['Проверено', 'green'],
  overdue: ['Просрочено', 'red'],
};

const assignmentFilters = [
  ['all', 'Все'], ['open', 'К выполнению'], ['revision', 'На доработке'], ['submitted', 'На проверке'], ['graded', 'Проверено'],
];
const lessonFilters = [['upcoming', 'Предстоящие'], ['past', 'Прошедшие']];
const reviewFilters = [['pending', 'На проверке'], ['revision', 'На доработке'], ['graded', 'Проверено']];

export function Button({ children, symbol, kind = 'secondary', className = '', ...props }) {
  const Control = kind === 'primary' ? MagneticButton : 'button';
  return (
    <Control type="button" className={`button ${kind} ${className}`.trim()} {...props}>
      {symbol && <Icon name={symbol} size={17} />}{children}
    </Control>
  );
}

export function Tile({ symbol, tone }) {
  return <span className={`tile ${tone}`}><Icon name={symbol} size={20} /></span>;
}

export function Empty({ title, children }) {
  return (
    <div className="empty-card">
      <span className="tile neutral"><Icon name="folder" size={22} /></span>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

export function Status({ assignment }) {
  const [label, color] = stateInfo[assignmentState(assignment)];
  return <span className={`status ${color}`}><span />{t(label)}</span>;
}

export function PlatformBadge({ platform }) {
  return <span className={`platform ${platform}`}><Icon name="video" size={14} />{platformName(platform)}</span>;
}

export function LessonDate({ lesson }) {
  return (
    <>
      <span><Icon name="calendar" size={17} />{day(lesson.startsAt)}</span>
      <span><Icon name="clock" size={17} />{time(lesson.startsAt)} · {lesson.duration} {t("мин")}</span>
    </>
  );
}

function LessonAction({ lesson, teacher, open }) {
  if (lesson.archived) return <span className="status">{t("Отменён")}</span>;
  if (teacher) {
    return <><Button symbol="edit" onClick={(event) => open('lesson-form', lesson.id, event)}>{t("Редактировать")}</Button>
      <Button onClick={event => open('cancel-lesson', lesson.id, event)}>{t("Отменить урок")}</Button></>;
  }
  if (!lesson.url) {
    return <Button symbol="arrow" onClick={(event) => open('lesson', lesson.id, event)}>{t("Подробнее")}</Button>;
  }
  return (
    <a className="button secondary" href={lesson.url} target="_blank" rel="noopener noreferrer">
      <Icon name="external" size={17} /> {t("Подключиться")}</a>
  );
}

function Heading({ title, subtitle, trailing }) {
  return <div className="page-heading"><div><RiseTitle className="page-title" text={title} /><p className="page-subtitle">{subtitle}</p></div>{trailing}</div>;
}

function AssignmentRow({ data, item, teacher, open }) {
  const tones = { revision: 'rose', open: 'rose', overdue: 'rose', submitted: 'blue', graded: 'green' };
  return (
    <li>
      <button className="row assignment-row" type="button" onClick={(event) => open('assignment', item.id, event)}>
        <Tile symbol="assignment" tone={teacher ? 'neutral' : tones[assignmentState(item)]} />
        <span className="row-copy"><strong>{item.title}</strong><small>{item.module} {t("· до")} {shortDay(item.dueAt)}{teacher && ' · ' + audienceLabel(data, item.audience)}</small></span>
        {item.archived && <span className="status">{t("Снято с публикации")}</span>}
        {teacher ? <span className="row-date">{item.maxScore} {t("баллов")}</span> : item.submission?.score != null
          ? <span className="status green">{item.submission.score} / {item.maxScore}</span> : <Status assignment={item} />}
        <span className="row-chevron"><Icon name="chevron" size={16} /></span>
      </button>
    </li>
  );
}

function AssignmentList({ data, items, teacher, open }) {
  return (
    <ul className="rows">
      {items.map((item) => <AssignmentRow data={data} key={item.id} item={item} teacher={teacher} open={open} />)}
    </ul>
  );
}

function bytes(size) {
  return size < 1024 * 1024
    ? Math.max(1, Math.round(size / 1024)) + t(" КБ")
    : (size / (1024 * 1024)).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + t(" МБ");
}

function MaterialCard({ item, data, open }) {
  return (
    <article className="panel material-card">
      <div className="material-top">
        <Tile symbol={item.id % 2 ? 'file' : 'book'} tone={item.id % 2 ? 'rose' : 'blue'} />
        <div>
          <h3>{item.title}</h3>
          <p className="file-meta">{item.fileName.split('.').at(-1).toUpperCase()} <span>·</span> {bytes(item.bytes)}</p>
        </div>
        <a className="icon-button download-button" href={`/api/materials/${item.id}/file`} download
          aria-label={t("Скачать {0}", item.title)} title={t("Скачать материал")}>
          <Icon name="download" size={19} />
        </a>
      </div>
      {isTeacher(data) && <p className="recipient-summary">{audienceLabel(data,item.audience)}</p>}
      {isAudioFile(item.fileName) && <AudioPlayer title={item.fileName} src={`/api/materials/${item.id}/file?play=1`} />}
      {item.description && <p className="material-description">{item.description}</p>}
      {isTeacher(data) && (item.archived ? <span className="status">{t("Снято с публикации")}</span> : <div className="dialog-actions">
        <Button symbol="edit" onClick={event => open('material-form', item.id, event)}>{t("Редактировать")}</Button>
        <Button onClick={event => open('withdraw-material', item.id, event)}>{t("Снять с публикации")}</Button>
      </div>)}
    </article>
  );
}

export function GradePoints({ score, maxScore }) {
  return <span className="grade-points"><b>{score}</b><small>/ {maxScore}</small></span>;
}

function FilterTabs({ tabs, selected, onChange }) {
  return (
    <div className="filter-tabs" role="group" aria-label={t("Фильтр")}>
      {tabs.map(([id, label]) => (
        <button type="button" key={id} className={`filter-tab${id === selected ? ' active' : ''}`}
          aria-pressed={id === selected} onClick={() => onChange(id)}>{id === selected && <motion.span className="filter-selected" layoutId="course-filter" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}{t(label)}</button>
      ))}
    </div>
  );
}

function AssignmentsPage({ data, filter, onFilter, open }) {
  const teacher = isTeacher(data);
  const history = filter === 'archive';
  const tabs = teacher ? [['all', 'Опубликованные'], ['archive', 'Архив']] : [...assignmentFilters, ['archive', 'Архив']];
  const items = teacher ? data.assignments.filter(item => Boolean(item.archived) === history) : sortAssignments(data.assignments).filter((item) => {
    if (history || item.historyOnly) return history && item.historyOnly;
    const state = assignmentState(item);
    if (filter === 'open') return (state === 'open' || state === 'overdue') && canSubmitAssignment(item);
    return filter === 'all' || state === filter;
  });
  return (
    <>
      <Heading title={t("Домашние задания")}
        subtitle={teacher ? t("Назначайте задания курсам, группам и отдельным ученикам.") : t("Отправляйте работы и следите за их проверкой.")}
        trailing={teacher && <Button symbol="plus" kind="primary" onClick={(event) => open('assignment-form', null, event)}>{t("Создать задание")}</Button>} />
      <section className="panel page-panel">
        <SectionHeader title={t("Задания курса")} icon="assignment" />
        <FilterTabs tabs={tabs} selected={filter} onChange={onFilter} />
        {items.length ? <AssignmentList data={data} items={items} teacher={teacher} open={open} />
          : <Empty title={t("Заданий пока нет")}>{t("В этом разделе появятся задания с выбранным статусом.")}</Empty>}
      </section>
    </>
  );
}

function MaterialsPage({ data, open, filter, onFilter }) {
  const teacher = isTeacher(data);
  const history = filter === 'archive';
  const items = data.materials.filter(item => Boolean(item.archived) === (teacher && history));
  return (
    <>
      <Heading title={t("Материалы курса")} subtitle={t("Скачивайте конспекты и упражнения по китайскому языку.")}
        trailing={isTeacher(data) && <Button symbol="plus" kind="primary" onClick={(event) => open('material-form', null, event)}>{t("Добавить материал")}</Button>} />
      {teacher && <FilterTabs tabs={[['all', 'Опубликованные'], ['archive', 'Архив']]} selected={history ? 'archive' : 'all'} onChange={onFilter} />}
      {items.length ? (
        <div className="material-grid full-material-grid">{items.map((item) => <MaterialCard data={data} open={open} key={item.id} item={item} />)}</div>
      ) : <Empty title={t("Материалов пока нет")}>{t("Преподаватель сможет загрузить файлы для курса.")}</Empty>}
    </>
  );
}

function LessonsPage({ data, filter, onFilter, open }) {
  const teacher = isTeacher(data);
  const items = data.lessons.filter(item => filter === 'cancelled' ? item.archived : !item.archived && isUpcoming(item) === (filter === 'upcoming'));
  if (filter === 'past') items.reverse();
  return (
    <>
      <Heading title={t("Онлайн-уроки")} subtitle={t("Занятия и сроки сдачи по времени Астаны.")}
        trailing={teacher && <Button symbol="plus" kind="primary" onClick={(event) => open('lesson-form', null, event)}>{t("Назначить урок")}</Button>} />
      <CourseCalendar data={data} open={open} />
      <SectionHeader title={t("Занятия курса")} icon="video" />
      <FilterTabs tabs={teacher ? [...lessonFilters, ['cancelled', 'Отменённые']] : lessonFilters} selected={filter} onChange={onFilter} />
      {items.length ? (
        <div className="lesson-grid">
          {items.map((lesson) => (
            <article className="panel lesson-tile" key={lesson.id}>
              <div className="card-heading"><Tile symbol="video" tone="rose" /><PlatformBadge platform={lesson.platform} /></div>
              <h2>{lesson.title}</h2>{teacher && <p className="recipient-summary">{audienceLabel(data,lesson.audience)}</p>}<p>{lesson.description}</p>
              <div className="lesson-meta"><LessonDate lesson={lesson} /></div>
              <div className="lesson-bottom">
                <LessonAction lesson={lesson} teacher={teacher} open={open} />
                {!lesson.archived && !lesson.url && <small>{t("Ссылка появится после публикации")}</small>}
              </div>
            </article>
          ))}
        </div>
      ) : <Empty title={t("Уроков пока нет")}>{filter === 'past' ? t("Здесь появятся прошедшие встречи.") : t("Запланированные встречи появятся в расписании.")}</Empty>}
    </>
  );
}

function GradesPage({ assignments, open }) {
  const graded = gradedAssignments(assignments);
  return (
    <>
      <Heading title={t("Мои оценки")} subtitle={t("Баллы за домашние задания и комментарии преподавателя.")} />
      {graded.length ? (
        <ul className="panel rows page-list">
          {graded.map((item) => (
            <li key={item.id}>
              <button type="button" className="row grade-list-row" onClick={(event) => open('assignment', item.id, event)}>
                <Tile symbol="grade" tone="green" />
                <span className="row-copy"><strong>{item.title}</strong><small>{day(item.submission.gradedAt)}</small></span>
                <GradePoints score={item.submission.score} maxScore={item.maxScore} /><Icon name="chevron" size={17} />
              </button>
            </li>
          ))}
        </ul>
      ) : <Empty title={t("Оценок пока нет")}>{t("Оценки и комментарии появятся после проверки заданий.")}</Empty>}
    </>
  );
}

function ReviewsPage({ data, filter, onFilter, open }) {
  const items = filter === 'pending' ? waitingSubmissions(data.submissions) : data.submissions.filter(item => filter === 'revision' ? item.returned : item.score != null);
  return (
    <>
      <Heading title={t("Проверка работ")} subtitle={t("Скачивайте работы учеников и публикуйте оценки.")} />
      <FilterTabs tabs={reviewFilters} selected={filter} onChange={onFilter} />
      {items.length ? (
        <ul className="panel rows page-list">
          {items.map((item) => {
            const assignment = data.assignments.find((entry) => entry.id === item.assignmentId);
            const pending = item.score == null;
            return (
              <li key={item.id}>
                <button type="button" className="row grade-list-row" onClick={(event) => open('grade-form', item.id, event)}>
                  <Tile symbol={pending ? 'review' : 'grade'} tone={pending ? 'blue' : 'green'} />
                  <span className="row-copy"><strong>{assignment.title}</strong><small>{item.studentName} · {day(item.submittedAt)}{item.late && " · " + t("Сдано с опозданием")}</small></span>
                  {item.returned ? <span className="status warm">{t("На доработке")}</span> : pending ? <span className="status blue"><span />{t("На проверке")}</span>
                    : <GradePoints score={item.score} maxScore={assignment.maxScore} />}
                  <Icon name="chevron" size={17} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : <Empty title={t("Работ в этом разделе пока нет")}>{t("Отправленные учениками работы появятся здесь.")}</Empty>}
    </>
  );
}

export function RouteView({ mutate, busy, data, route, filter, onFilter, open }) {
  switch (route) {
    case 'groups':
    case 'students':
    case 'courses':
      return route === 'courses' || isTeacher(data)
        ? <AcademicPage route={route} data={data} open={open} mutate={mutate} busy={busy}/>
        : <Overview data={data} open={open}/>;
    case 'settings': return <Settings key={data.user.id} data={data} open={open} mutate={mutate} busy={busy} />;
    case 'achievements':
    case 'progress': return isTeacher(data) ? <Overview data={data} open={open} /> : <LearningProgress data={data} route={route} open={open} />;
    case 'assignments': return <AssignmentsPage data={data} filter={filter} onFilter={onFilter} open={open} />;
    case 'materials': return <MaterialsPage data={data} open={open} filter={filter} onFilter={onFilter} />;
    case 'lessons': return <LessonsPage data={data} filter={filter} onFilter={onFilter} open={open} />;
    case 'grades': return isTeacher(data)
      ? <ReviewsPage data={data} filter={filter} onFilter={onFilter} open={open} />
      : <GradesPage assignments={data.assignments} open={open} />;
    default: return <Overview data={data} open={open} />;
  }
}
