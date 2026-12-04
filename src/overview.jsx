import { t } from './i18n.js';
import { RiseTitle, useCountUp } from "./components/ui/dashboard-motion";
import { TeacherAgenda } from './teacher-home.jsx';
import { StudentHome } from './student-home.jsx';
import { Icon } from './icons.jsx';
import { gradedAssignments, isTeacher, shortDay } from './classroom.js';

export function SectionHeader({ title, icon, tone = 'blue', route, link }) {
  return (
    <div className="section-head">
      <div className="section-title"><span className={`section-icon tone-${tone}`}><Icon name={icon} size={17} /></span>
        <h2 className="panel-title">{title}</h2></div>
      {route && <a className="text-link" href={`#${route}`}>{link}<Icon name="chevron" size={15} /></a>}
    </div>
  );
}

function Progress({ teacher, total, submitted, checked, returned }) {
  const percent = teacher ? percentage(checked, submitted) : percentage(submitted, total);
  const ringValue = useCountUp(percent);
  const legend = [[t("Проверено"), checked, 'key-navy'], [t("На проверке"), submitted - checked - returned, 'key-blue']];
  if (returned) legend.push([t("На доработке"), returned, 'key-rose']);
  if (!teacher) legend.push([t("К выполнению"), total - submitted, 'key-rose']);
  return (
    <section className="panel widget progress-widget">
      <SectionHeader title={teacher ? t("Проверка работ") : t("Прогресс обучения")} icon="activity" route={teacher ? 'grades' : 'assignments'} link={teacher ? t("Работы") : t("Задания")} />
      <div className="progress-layout">
        <div className="dashboard-ring" style={{ '--ring-percent': ringValue }}>
          <div className="ring-face"><strong>{Math.round(ringValue)}%</strong><span>{teacher ? t("Проверено работ") : t("Сдано работ")}</span></div>
        </div>
        <dl className="progress-keys">{legend.map(([label, number, color]) => (
          <div className="progress-key" key={label}><dt><i className={color} />{label}</dt><dd>{number}</dd></div>
        ))}</dl>
      </div>
    </section>
  );
}

function percentage(count, total) { return total ? Math.round(count / total * 100) : 0; }

function Goals({ total, submitted, checked, teacher, open }) {
  return (
    <section className="panel widget goals-widget">
      <SectionHeader title={teacher ? t("Публикации") : t("Учебные цели")} icon="target" tone="rose" />
      {teacher ? <div className="quick-actions">
        <button className="button secondary" type="button" onClick={(event) => open('assignment-form', null, event)}><Icon name="plus" size={16} />{t("Создать задание")}</button>
        <button className="button secondary" type="button" onClick={(event) => open('lesson-form', null, event)}><Icon name="calendar" size={16} />{t("Назначить урок")}</button>
        <button className="button secondary" type="button" onClick={(event) => open('material-form', null, event)}><Icon name="upload" size={16} />{t("Добавить материал")}</button>
      </div> : [
        [t("Сдать домашние задания"), submitted, t("заданий"), 'meter'],
        [t("Получить обратную связь"), checked, t("проверено"), 'meter meter-secondary'],
      ].map(([label, count, caption, meter]) => <div className="goal-row" key={label}>
        <div><strong>{label}</strong><span>{percentage(count, total)}%</span></div>
        <progress className={meter} value={count} max={total || 1} aria-label={label} />
        <small>{count} {t("из")} {total} {caption}</small>
      </div>)}
    </section>
  );
}

function ReadingCard() {
  return <section className="reading-widget" aria-label={t("Практика чтения")}>
    <a className="reading-main" href="#books">
      <span className="reading-emblem"><Icon name="book" size={29} /></span>
      <strong>{t("Чтение")}</strong>
      <span className="reading-link">{t("Открыть книги")} <Icon name="chevron" size={13} /></span>
    </a>
    <a className="reading-vocab" href="#vocabulary"><Icon name="vocabulary" size={14} />{t("Мой словарь")}</a>
  </section>;
}

function Performance({ history, teacher, open }) {
  const latest = history.at(-1);
  const lowestGrade = history.reduce((lowest, item) => Math.min(lowest, item.percent), 70);
  const chartStart = Math.floor(lowestGrade / 10) * 10;
  const step = Math.ceil((100 - chartStart) / 3 / 5) * 5;
  const min = Math.max(0, 100 - step * 3);
  const marks = [100, 100 - (100 - min) / 3, 100 - 2 * (100 - min) / 3, min];
  const points = history.map((item, i) => ({
    x: history.length === 1 ? 218 : 48 + 346 * i / (history.length - 1),
    y: 126 - (item.percent - min) / (100 - min) * 104,
  }));
  const line = points.map(({x,y}, i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
  return (
    <section className="panel widget performance-widget">
      <SectionHeader title={t("Динамика оценок")} icon="chart" route="grades" link={teacher ? t("Работы") : t("Оценки")} />
      {latest ? <>
        <div className="performance-chart" role="img" aria-label={t("Результаты в процентах: {0}", history.map((i) => `${i.title} — ${Math.round(i.percent)}%`).join(', '))}>
          <svg viewBox="0 0 430 155" aria-hidden="true" preserveAspectRatio="none">
            <defs><linearGradient id="grade-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity=".24" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
            {marks.map((mark, i) => <g key={i}>
              <path className="chart-guide" d={`M38 ${22 + 104 * i / 3}h370`} />
              <text className="chart-axis" x="30" textAnchor="end" y={27 + 104 * i / 3}>{Math.round(mark)}%</text>
            </g>)}
            {points.length > 1 && <>
              <path d={`${line} L${points.at(-1).x} 127 H${points[0].x} Z`} fill="url(#grade-area)" />
              <path className="chart-line" pathLength="1" d={line} />
            </>}
            {points.map(({x,y}, i) => <circle key={history[i].id} className="chart-point" cx={x} cy={y} r={points.length > 15 ? 2 : 4} />)}
            {points.length > 1 && <text className="chart-axis" x="43" y="151">{shortDay(history[0].gradedAt)}</text>}
            <text className="chart-axis" x={points.at(-1).x} y="151" textAnchor={points.length > 1 ? 'end' : 'middle'}>{shortDay(latest.gradedAt)}</text>
          </svg>
        </div>
        <button className="performance-latest" type="button" onClick={(event) => open(teacher ? 'grade-form' : 'assignment', latest.id, event)}>
          <span>{t("Последняя оценка")}</span><strong>{latest.score} {t("из")} {latest.maxScore}</strong>
        </button>
      </> : <p className="widget-empty">{t("График появится после первой оценки.")}</p>}
    </section>
  );
}

function gradeHistory(data) {
  return gradedAssignments(data.assignments).reverse().map(({ id, title, maxScore, submission }) => ({
    id, title, maxScore, score: submission.score, gradedAt: submission.gradedAt, percent: submission.score / maxScore * 100,
  }));
}

export function LearningProgress({ data, route, open }) {
  const history = gradeHistory(data);
  const submitted = data.assignments.filter((item) => item.submission).length;
  const total = data.assignments.length;
  const returned = data.assignments.filter(item => item.submission?.returned).length;
  const checked = history.length;
  const achievements = [
    [t("Первая работа"), t("Отправьте первое домашнее задание."), submitted >= 1, 'assignment', 'rose', 'assignments'],
    [t("Обратная связь"), t("Получите первую оценку преподавателя."), checked >= 1, 'grade', 'amber', 'grades'],
    [t("Отличный результат"), t("Наберите минимум 90% за одно задание."), history.some((grade) => grade.percent >= 90), 'target', 'mint', 'grades'],
    [t("Полный комплект"), t("Сдайте все опубликованные задания курса."), total > 0 && submitted === total, 'check', 'blue', 'assignments'],
  ];
  if (route === 'achievements') return <>
    <div className="page-heading"><div><RiseTitle className="page-title" text={t("Достижения")} /><p className="page-subtitle">{t("Открыто")} {achievements.filter((a) => a[2]).length} {t("из")} {achievements.length}</p></div></div>
    <div className="grid-two">{achievements.map(([label, hint, earned, icon, tone, link]) =>
      <a key={label} className="panel widget" href={`#${link}`}>
        <SectionHeader title={label} icon={icon} tone={tone} />
        <p className="page-subtitle">{hint}</p><p className={earned ? 'status green mt-4' : 'status blue mt-4'}>{earned ? t("Получено") : t("В процессе")}</p>
      </a>
    )}</div></>;
  return <>
    <div className="page-heading"><div><RiseTitle className="page-title" text={t("Мой прогресс")} /><p className="page-subtitle">{t("Домашние задания и оценки")}</p></div></div>
    <div className="grid-two"><Progress {...{ total, submitted, checked, returned }} /><Performance history={history} open={open} /></div>
    <div className="grid-two mt-4"><Goals {...{ total, submitted, checked }} />
      <section className="panel widget"><SectionHeader title={t("Достижения")} icon="grade" tone="mint" route="achievements" link={t("Все")} />
        <p className="page-subtitle">{t("Открыто")} {achievements.filter((award) => award[2]).length} {t("из")} {achievements.length}</p></section></div>
  </>;
}

export function Overview({ data, open }) {
  const teacher = isTeacher(data);
  if (!teacher) return <StudentHome key={data.user.id} data={data} open={open} />;
  const total = data.assignments.length;
  const submitted = data.submissions.length;
  const returned = data.submissions.filter(work => work.returned).length;
  const checked = data.submissions.filter(work => work.score != null).length;
  return (
    <div className="overview">
      <div className="page-heading dashboard-heading">
        <div><RiseTitle className="page-title" text={t("Привет, {0}!", data.user.firstName)} />
          <p className="page-subtitle">{t("Китайский язык · Кабинет преподавателя")}</p></div>
        <a className="overview-date" href="#lessons"><Icon name="calendar" size={17} />{shortDay(new Date())}</a>
      </div>
      <TeacherAgenda data={data} open={open} />
      <div className="dashboard-grid">
        <Progress {...{teacher, total, submitted, checked, returned}} />
        <div className="dashboard-goals">
          <Goals {...{teacher, total, submitted, checked, open}} /><ReadingCard />
        </div>
      </div>
    </div>
  );
}
