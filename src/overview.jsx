import { StudentHome } from './student-home.jsx';
import { Icon } from './icons.jsx';
import { gradedAssignments, isTeacher, isUpcoming, platformName, shortDay, time } from './classroom.js';

export function SectionHeader({ title, icon, tone = 'blue', route, link }) {
  return (
    <div className="section-head">
      <div className="section-title"><span className={`section-icon tone-${tone}`}><Icon name={icon} size={17} /></span>
        <h2 className="panel-title">{title}</h2></div>
      {route && <a className="text-link" href={`#${route}`}>{link}<Icon name="chevron" size={15} /></a>}
    </div>
  );
}

function Stat({ title, value, caption, icon, tone, route, onClick, actionLabel, compact }) {
  const contents = <>
    <span className="stat-label">{title}</span>
    <span className={`item-icon tone-${tone}`}><Icon name={icon} size={20} /></span>
    <strong className={`stat-number${compact ? ' stat-word' : ''}`}>{value}</strong><span className="stat-caption">{caption}</span>
  </>;
  if (onClick) return <button type="button" className="panel stat" aria-haspopup="dialog" aria-label={actionLabel} title={actionLabel} onClick={onClick}>{contents}</button>;
  if (route) return <a href={`#${route}`} className="panel stat">{contents}</a>;
  return <div className="panel stat">{contents}</div>;
}

function Schedule({ lessons, open }) {
  return (
    <section className="panel widget schedule-widget">
      <SectionHeader title="Ближайшие занятия" icon="calendar" route="lessons" link="Календарь" />
      {lessons.length ? <div className="timeline">{lessons.slice(0, 3).map((lesson) => (
        <button className="schedule-row" type="button" key={lesson.id} onClick={(event) => open('lesson', lesson.id, event)}>
          <span className="schedule-date"><strong>{shortDay(lesson.startsAt)}</strong>
            <small>{time(lesson.startsAt)}–{time(Date.parse(lesson.startsAt) + lesson.duration * 60_000)}</small></span>
          <span className="timeline-marker" />
          <span className="schedule-copy"><strong>{lesson.title}</strong><small>Китайский язык · HSK 1</small></span>
          <span className={`platform-label platform-${lesson.platform}`}><Icon name="video" size={14} />{platformName(lesson.platform)}</span>
          <Icon name="chevron" size={14} />
        </button>
      ))}</div> : <p className="widget-empty">Ближайших уроков пока нет.</p>}
    </section>
  );
}

function Progress({ teacher, total, submitted, checked }) {
  const percent = teacher ? percentage(checked, submitted) : percentage(submitted, total);
  const legend = [['Проверено', checked, 'key-navy'], ['На проверке', submitted - checked, 'key-blue']];
  if (!teacher) legend.push(['К выполнению', total - submitted, 'key-rose']);
  return (
    <section className="panel widget progress-widget">
      <SectionHeader title={teacher ? 'Проверка работ' : 'Прогресс обучения'} icon="activity" route={teacher ? 'grades' : 'assignments'} link={teacher ? 'Работы' : 'Задания'} />
      <div className="progress-layout">
        <div className="dashboard-ring" style={{ '--ring-percent': percent }}>
          <div className="ring-face"><strong>{percent}%</strong><span>{teacher ? 'Проверено работ' : 'Сдано работ'}</span></div>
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
      <SectionHeader title={teacher ? 'Курс HSK 1' : 'Учебные цели'} icon="target" tone="rose" />
      {teacher ? <div className="quick-actions">
        <button className="button secondary" type="button" onClick={(event) => open('assignment-form', null, event)}><Icon name="plus" size={16} />Создать задание</button>
        <button className="button secondary" type="button" onClick={(event) => open('lesson-form', null, event)}><Icon name="calendar" size={16} />Назначить урок</button>
        <button className="button secondary" type="button" onClick={(event) => open('material-form', null, event)}><Icon name="upload" size={16} />Добавить материал</button>
      </div> : [
        ['Сдать работы по HSK 1', submitted, 'заданий', 'meter'],
        ['Получить обратную связь', checked, 'проверено', 'meter meter-secondary'],
      ].map(([label, count, caption, meter]) => <div className="goal-row" key={label}>
        <div><strong>{label}</strong><span>{percentage(count, total)}%</span></div>
        <progress className={meter} value={count} max={total || 1} aria-label={label} />
        <small>{count} из {total} {caption}</small>
      </div>)}
    </section>
  );
}

function ReadingCard() {
  return <section className="reading-widget" aria-label="Практика чтения">
    <a className="reading-main" href="#books">
      <span className="reading-emblem"><Icon name="book" size={29} /></span>
      <strong>Чтение</strong>
      <span className="reading-link">Открыть книги <Icon name="chevron" size={13} /></span>
    </a>
    <a className="reading-vocab" href="#vocabulary"><Icon name="vocabulary" size={14} />Мой словарь</a>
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
      <SectionHeader title="Динамика оценок" icon="chart" route="grades" link={teacher ? 'Работы' : 'Оценки'} />
      {latest ? <>
        <div className="performance-chart" role="img" aria-label={`Результаты в процентах: ${history.map((i) => `${i.title} — ${Math.round(i.percent)}%`).join(', ')}`}>
          <svg viewBox="0 0 430 155" aria-hidden="true" preserveAspectRatio="none">
            <defs><linearGradient id="grade-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity=".24" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
            {marks.map((mark, i) => <g key={i}>
              <path className="chart-guide" d={`M38 ${22 + 104 * i / 3}h370`} />
              <text className="chart-axis" x="30" textAnchor="end" y={27 + 104 * i / 3}>{Math.round(mark)}%</text>
            </g>)}
            {points.length > 1 && <>
              <path d={`${line} L${points.at(-1).x} 127 H${points[0].x} Z`} fill="url(#grade-area)" />
              <path className="chart-line" d={line} />
            </>}
            {points.map(({x,y}, i) => <circle key={history[i].id} className="chart-point" cx={x} cy={y} r={points.length > 15 ? 2 : 4} />)}
            {points.length > 1 && <text className="chart-axis" x="43" y="151">{shortDay(history[0].gradedAt)}</text>}
            <text className="chart-axis" x={points.at(-1).x} y="151" textAnchor={points.length > 1 ? 'end' : 'middle'}>{shortDay(latest.gradedAt)}</text>
          </svg>
        </div>
        <button className="performance-latest" type="button" onClick={(event) => open(teacher ? 'grade-form' : 'assignment', latest.id, event)}>
          <span>Последняя оценка</span><strong>{latest.score} из {latest.maxScore}</strong>
        </button>
      </> : <p className="widget-empty">График появится после первой оценки.</p>}
    </section>
  );
}

function gradeHistory(data, teacher) {
  if (!teacher) return gradedAssignments(data.assignments).reverse().map(({ id, title, maxScore, submission }) => ({
    id, title, maxScore, score: submission.score, gradedAt: submission.gradedAt, percent: submission.score / maxScore * 100,
  }));
  const assignments = new Map(data.assignments.map((item) => [item.id, item]));
  return data.submissions.filter((item) => item.score != null && assignments.has(item.assignmentId))
    .sort((a, b) => Date.parse(a.gradedAt) - Date.parse(b.gradedAt))
    .map(({id, assignmentId, score, gradedAt}) => {
      const {title, maxScore} = assignments.get(assignmentId);
      return {id, title, maxScore, score, gradedAt, percent: score / maxScore * 100};
    });
}

export function LearningProgress({ data, route, open }) {
  const history = gradeHistory(data, false);
  const submitted = data.assignments.filter((item) => item.submission).length;
  const total = data.assignments.length;
  const checked = history.length;
  const achievements = [
    ['Первая работа', 'Отправьте первое домашнее задание.', submitted >= 1, 'assignment', 'rose', 'assignments'],
    ['Обратная связь', 'Получите первую оценку преподавателя.', checked >= 1, 'grade', 'amber', 'grades'],
    ['Отличный результат', 'Наберите минимум 90% за одно задание.', history.some((grade) => grade.percent >= 90), 'target', 'mint', 'grades'],
    ['Полный комплект', 'Сдайте все опубликованные задания курса.', total > 0 && submitted === total, 'check', 'blue', 'assignments'],
  ];
  if (route === 'achievements') return <>
    <div className="page-heading"><div><h1 className="page-title">Достижения</h1><p className="page-subtitle">Открыто {achievements.filter((a) => a[2]).length} из {achievements.length}</p></div></div>
    <div className="grid-two">{achievements.map(([label, hint, earned, icon, tone, link]) =>
      <a key={label} className="panel widget" href={`#${link}`}>
        <SectionHeader title={label} icon={icon} tone={tone} />
        <p className="page-subtitle">{hint}</p><p className={earned ? 'status green mt-4' : 'status blue mt-4'}>{earned ? 'Получено' : 'В процессе'}</p>
      </a>
    )}</div></>;
  return <>
    <div className="page-heading"><div><h1 className="page-title">Мой прогресс</h1><p className="page-subtitle">Задания и оценки по курсу HSK 1</p></div></div>
    <div className="grid-two"><Progress {...{ total, submitted, checked }} /><Performance history={history} open={open} /></div>
    <div className="grid-two mt-4"><Goals {...{ total, submitted, checked }} />
      <section className="panel widget"><SectionHeader title="Достижения" icon="grade" tone="mint" route="achievements" link="Все" />
        <p className="page-subtitle">Открыто {achievements.filter((award) => award[2]).length} из {achievements.length}</p></section></div>
  </>;
}

export function Overview({ data, open }) {
  const teacher = isTeacher(data);
  if (!teacher) return <StudentHome key={data.user.id} data={data} open={open} />;
  const upcoming = data.lessons.filter(isUpcoming);
  const first = upcoming[0];
  const total = data.assignments.length;
  const submitted = teacher ? data.submissions.length : data.assignments.filter((item) => item.submission).length;
  const history = gradeHistory(data, teacher);
  const checked = history.length;
  const enrollment = data.enrollment;
  const group = enrollment?.mode === 'group';
  const enrollmentTitle = enrollment ? (group ? 'В группе' : '1 на 1') : '—';
  const enrollmentCaption = enrollment ? (group ? enrollment.groupName : 'Индивидуально') : 'Формат ещё не указан';
  return (
    <div className="overview">
      <div className="page-heading dashboard-heading">
        <div><h1 className="page-title">Привет, {data.user.firstName}!</h1>
          <p className="page-subtitle">Китайский язык <i className="inline-dot" /> HSK 1</p></div>
        <a className="overview-date" href="#lessons"><Icon name="calendar" size={17} />{shortDay(new Date())}</a>
      </div>
      {first && <div className="overview-mobile-next">
        <button type="button" className="mobile-next-card" onClick={(event) => open('lesson', first.id, event)}>
          <span className="mobile-next-copy"><small>Ближайший урок</small><strong>{first.title}</strong>
            <span>{shortDay(first.startsAt)} · {time(first.startsAt)}</span></span>
          <span className="mobile-next-icon"><Icon name="video" size={23} /></span>
        </button>
      </div>}
      <div className="stats-grid dashboard-stats">
        <Stat title="Мой курс" value="HSK 1" caption="Китайский язык" icon="book" tone="blue" route="materials" />
        <Stat title="Онлайн-уроки" value={upcoming.length} caption="В расписании" icon="video" tone="sky" route="lessons" />
        <Stat title={teacher ? 'На проверке' : 'К сдаче'} value={teacher ? submitted - checked : total - submitted} caption="Домашние задания"
          icon="assignment" tone="rose" route={teacher ? 'grades' : 'assignments'} />
        <Stat title="Формат занятий" value={enrollmentTitle} compact={group}
          caption={enrollmentCaption} actionLabel={`Формат занятий: ${enrollmentTitle}. Изменить формат`}
          icon={group ? 'users' : 'user'} tone="mint" onClick={teacher ? (event) => open('enrollment', null, event) : undefined} />
      </div>
      <div className="dashboard-grid">
        <Schedule lessons={upcoming} open={open} />
        <Progress {...{teacher, total, submitted, checked}} />
        <div className="dashboard-goals">
          <Goals {...{teacher, total, submitted, checked, open}} /><ReadingCard />
        </div>
        <Performance {...{history, teacher, open}} />
      </div>
    </div>
  );
}
