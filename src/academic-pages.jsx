import { locale, t } from './i18n.js';
import { SelectField } from "./components/ui/language-selector-dropdown";
import { useState } from 'react';
import { RiseTitle } from './components/ui/dashboard-motion';
import { Button, Empty, GradePoints } from './views.jsx';
import { day, isTeacher, isUpcoming, time } from './classroom.js';
import { GroupInvitation } from './accounts';
import { Icon } from './icons.jsx';
import { countLabel, coursesOfStudent, courseStudentIds, groupsOfStudent, studentAssignmentList } from './academic-data';
import './academic.css';

function PageHeading({ title, summary, children }) {
  return <header className="page-heading">
    <div><RiseTitle text={title} className="page-title" /><p className="page-subtitle">{summary}</p></div>
    {children}
  </header>;
}

function Initials({ student }) {
  const letters = student.studentName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('');
  return <span className="academic-avatar" aria-hidden="true">{letters}</span>;
}

function GroupTag({ group }) {
  return <span className="academic-tag" data-accent={group.color || 'blue'}><i />{group.name}</span>;
}

const studentCount = n => countLabel(n, t("ученик"), t("ученика"), t("учеников"));
const groupCount = n => countLabel(n, t("группа"), t("группы"), t("групп"));

const publicationActions = [
  {kind: 'lesson-form', icon: 'video', label: 'Урок', action: 'Назначить урок'},
  {kind: 'assignment-form', icon: 'assignment', label: 'Задание', action: 'Дать задание'},
  {kind: 'material-form', icon: 'file', label: 'Материал', action: 'Добавить материал'},
];

function PublicationActions({ audience, name, open }) {
  return <div className="academic-publications" role="group" aria-label={t("Публикации для «") + name + '»'}>
    {publicationActions.map(({kind, icon, label, action}) =>
      <button key={kind} type="button" aria-label={t(action)} title={t(action)}
        onClick={event => open(kind, null, event, audience)}>
        <Icon name={icon} size={17} /><span>{t(label)}</span>
      </button>
    )}
  </div>;
}

function CoursesPage({ data, open }) {
  const courses = data.courses || [];
  const teacher = isTeacher(data);
  return <>
    <PageHeading title={teacher ? t("Курсы") : t("Мои курсы")} summary={teacher ? t("Программы обучения и участники каждого курса.") : t("Программы, на которые вы записаны.")}>
      {teacher && <Button kind="primary" symbol="plus" onClick={e => open('course-form', null, e)}>{t("Создать курс")}</Button>}
    </PageHeading>
    {courses.length ? <div className="academic-grid">{courses.map(course => (
      <article key={course.id} className="panel academic-card academic-course">
        <button type="button" className="academic-course-overview" onClick={e => open('course', course.id, e)}>
          <span className="academic-card-head"><span className="academic-icon"><Icon name="book" size={24} /></span>
            {course.level && <span className="academic-level">{course.level}</span>}</span>
          <strong className="academic-card-title">{course.name}</strong>
          {course.description && <span className="academic-description">{course.description}</span>}
          <span className="academic-card-foot">{teacher
            ? <span><Icon name="users" size={16} />{studentCount(courseStudentIds(data, course).size)} · {groupCount(course.groups?.length || 0)}</span>
            : <span>{t("Открыть курс")}</span>}
            <Icon name="arrow" size={17} /></span>
        </button>
        {teacher && <PublicationActions audience={{courses: [course.id]}} name={course.name} open={open} />}
      </article>
    ))}</div> : <Empty title={teacher ? t("Создайте первый курс") : t("Вы пока не записаны на курсы")}>
      {teacher ? t("Объедините группы и отдельных учеников в одной программе.") : t("Здесь появятся курсы, на которые вас запишет преподаватель.")}
    </Empty>}
  </>;
}

function GroupsPage({ data, open }) {
  const groups = data.groups || [];
  const students = data.students || [];
  const individual = students.filter(student => !groups.some(group => group.members.includes(student.studentId)));
  return <>
    <PageHeading title={t("Группы")} summary={groupCount(groups.length) + ' · ' + studentCount(students.length)}>
      <Button kind="primary" symbol="plus" onClick={e => open('group-form', null, e)}>{t("Создать группу")}</Button>
    </PageHeading>
    {groups.length ? <div className="academic-grid">{groups.map(group => {
      const members = students.filter(student => group.members.includes(student.studentId));
      return <section className="panel academic-card academic-group" data-accent={group.color || 'blue'} key={group.id}>
        <div className="academic-card-head"><span className="academic-icon"><Icon name="users" size={23} /></span>
          <button type="button" className="icon-button" aria-label={t("Редактировать группу ") + group.name} title={t("Редактировать группу")}
            onClick={e => open('group-form', group.id, e)}><Icon name="edit" size={17} /></button></div>
        <h2 className="academic-card-title">{group.name}</h2>
        {group.level && <p className="academic-level">{group.level}</p>}
        {group.topic && <p className="academic-description">{group.topic}</p>}
        <div className="academic-roster">
          <strong>{studentCount(members.length)}</strong>
          {members.length > 0 && <ul>{members.map(student => <li key={student.studentId}>
            <button type="button" onClick={e => open('student', student.studentId, e)}>{student.studentName}</button>
          </li>)}</ul>}
        </div>
        {group.inviteCode && <GroupInvitation code={group.inviteCode} name={group.name} />}
        <PublicationActions audience={{groups: [group.id]}} name={group.name} open={open} />
      </section>;
    })}</div> : <Empty title={t("Групп пока нет")}>{t("Создайте группу и добавьте учеников из своего списка.")}</Empty>}
    {individual.length > 0 && <section className="panel academic-individual">
      <h2 className="panel-title">{t("Индивидуальные занятия")}</h2>
      <ul>{individual.map(student => <li key={student.studentId}>
        <button type="button" className="academic-person" onClick={e => open('student', student.studentId, e)}>
          <Initials student={student} /><span>{student.studentName}</span><Icon name="chevron" size={16} />
        </button>
      </li>)}</ul>
    </section>}
  </>;
}

function StudentsPage({ data, open }) {
  const [query, setQuery] = useState('');
  const [groupId, setGroupId] = useState('all');
  const students = data.students || [];
  const normalized = query.trim().toLocaleLowerCase(locale());
  const visible = students.map(student => ({student, groups: groupsOfStudent(data, student.studentId)}))
    .filter(({student, groups}) => {
      const matchesGroup = groupId === 'all' || (groupId === 'individual' ? !groups.length : groups.some(g => String(g.id) === groupId));
      return matchesGroup && [student.studentName, student.email, ...groups.map(g => g.name)]
        .some(value => value?.toLocaleLowerCase(locale()).includes(normalized));
    });
  return <>
    <PageHeading title={t("Ученики")} summary={studentCount(students.length) + ' · ' + groupCount(data.groups?.length || 0)} />
    <section className="panel academic-directory">
      <div className="academic-tools">
        <label className="academic-search"><Icon name="search" size={18} /><span className="sr-only">{t("Найти ученика")}</span>
          <input type="search" placeholder={t("Имя, почта или группа")} value={query} onChange={e => setQuery(e.target.value)} /></label>
        <label className="academic-filter"><span className="sr-only">{t("Фильтр по группе")}</span>
          <SelectField aria-label={t("Фильтр по группе")} value={groupId} onChange={e => setGroupId(e.target.value)}>
            <option value="all">{t("Все группы")}</option><option value="individual">{t("Без группы")}</option>
            {(data.groups || []).map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
          </SelectField>
        </label>
      </div>
      {visible.length ? <>
        <div className="academic-directory-head" aria-hidden="true"><span>{t("Ученик")}</span><span>{t("Группы")}</span></div>
        <ul className="academic-directory-list">{visible.map(({student, groups}) => (
          <li key={student.studentId}><button type="button" className="academic-directory-row" onClick={e => open('student', student.studentId, e)}>
            <span className="academic-directory-id"><Initials student={student} /><span><strong>{student.studentName}</strong>
              {student.email && <small>{student.email}</small>}</span></span>
            <span className="academic-tags">{groups.length ? groups.map(group => <GroupTag key={group.id} group={group} />)
              : <small>{t("Индивидуально")}</small>}</span><Icon name="chevron" size={16} />
          </button></li>
        ))}</ul>
      </> : <Empty title={students.length ? t("Учеников не найдено") : t("Учеников пока нет")}>
        {students.length ? t("Измените запрос или выберите другую группу.") : t("Зарегистрированные по вашему приглашению ученики появятся здесь.")}
      </Empty>}
    </section>
  </>;
}

function RosterArchive({ entries, groups, mutate, busy }) {
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState('');
  if (!entries?.length) return null;
  async function restore(id) {
    setError('');
    try {
      await mutate('/' + (groups ? 'groups' : 'courses') + '/' + id + '/restore', {},
        groups ? t("Группа восстановлена.") : t("Курс восстановлен."));
      setConfirm(null);
    } catch (issue) { setError(issue.message); }
  }
  return <details className="panel roster-archive">
    <summary>{groups ? t("Архив групп") : t("Архив курсов")} ({entries.length})</summary>
    <ul className="rows">{entries.map(item => <li key={item.id} className="roster-archive-controls">
      <strong>{item.name}</strong>
      {confirm === item.id ? <div>
        <p>{t("Прежние участники снова получат доступ.")}</p>
        <div className="roster-archive-controls"><button type="button" className="button secondary" disabled={busy} onClick={() => setConfirm(null)}>{t("Отмена")}</button>
          <button type="button" className="button primary" disabled={busy} onClick={() => restore(item.id)}>{t("Подтвердить восстановление")}</button></div>
      </div> : <button type="button" className="text-link" onClick={() => { setConfirm(item.id); setError(''); }}>{t("Восстановить")}</button>}
    </li>)}</ul>
    {error && <p className="form-error" role="alert">{error}</p>}
  </details>;
}

export function AcademicPage({ route, data, open, mutate, busy }) {
  if (route === 'students' && isTeacher(data)) return <StudentsPage data={data} open={open} />;
  if (route === 'groups' && isTeacher(data)) return <><GroupsPage data={data} open={open} />
    <RosterArchive key="groups" entries={data.archivedGroups} groups mutate={mutate} busy={busy} /></>;
  return <><CoursesPage data={data} open={open} />
    {isTeacher(data) && <RosterArchive key="courses" entries={data.archivedCourses} mutate={mutate} busy={busy} />}</>;
}

function CourseResources({ course, data, open, teacher }) {
  const sections = [
    {title: t("Расписание"), symbol: 'calendar', items: data.lessons, kind: 'lesson'},
    {title: t("Домашние задания"), symbol: 'assignment', items: data.assignments, kind: 'assignment'},
    {title: t("Материалы"), symbol: 'file', items: data.materials, kind: 'material'},
  ].map(section => ({...section, items: section.items.filter(item =>
    !item.archived && (teacher ? item.audience?.courses : item.courseIds)?.includes(course.id))}))
    .filter(section => section.items.length);
  if (!sections.length) return <p className="muted">{t("Для этого курса пока нет отдельных уроков, заданий и материалов.")}</p>;
  return sections.map(section => <ResourceSection key={section.kind} {...section} open={open} />);
}

function ResourceSection({ title, symbol, kind, items, empty, open }) {
  return <section aria-label={title}><h3>{title}</h3>
    {items.length ? <ul className="rows">{items.map(item => <li key={item.id}>
      {kind === 'material'
        ? <a className="row" href={'/api/materials/' + item.id + '/file'} download>
          <Icon name="file" size={17} /><span className="row-copy"><strong>{item.title}</strong><small>{item.fileName}</small></span>
          <Icon name="download" size={16} /></a>
        : <button type="button" className="row" onClick={e => open(kind, item.id, e)}>
          <Icon name={symbol} size={17} /><span className="row-copy"><strong>{item.title}</strong>
            <small>{kind === 'lesson' ? day(item.startsAt) + ' · ' + time(item.startsAt) : t("До ") + day(item.dueAt) + ' · ' + time(item.dueAt)}</small></span>
          <Icon name="chevron" size={16} />
        </button>}
    </li>)}</ul> : <p className="muted">{empty}</p>}
  </section>;
}

export function CourseDetails({ course, data, open }) {
  const teacher = isTeacher(data);
  const groups = (data.groups || []).filter(group => course.groups?.includes(group.id));
  const students = (data.students || []).filter(student => course.students?.includes(student.studentId));
  return <div className="academic-details">
    {course.level && <div className="academic-fact"><span>{t("Уровень")}</span><strong>{course.level}</strong></div>}
    {course.description && <p className="academic-full-description">{course.description}</p>}
    {teacher && <PublicationActions audience={{courses: [course.id]}} name={course.name} open={open} />}
    <CourseResources data={data} course={course} teacher={teacher} open={open} />
    {teacher && <>
      <section><h3>{t("Группы")}</h3><div className="academic-tags">{groups.length ? groups.map(group => <GroupTag group={group} key={group.id} />)
        : <span className="muted">{t("Группы не добавлены.")}</span>}</div></section>
      <section><h3>{t("Зачислены отдельно")}</h3>{students.length ? <ul className="academic-name-list">{students.map(student => (
        <li key={student.studentId}><button type="button" className="text-link" onClick={e => open('student', student.studentId, e)}>{student.studentName}</button></li>
      ))}</ul> : <p className="muted">{t("Нет индивидуальных зачислений.")}</p>}</section>
      <div className="dialog-actions"><Button symbol="edit" onClick={e => open('course-form', course.id, e)}>{t("Редактировать курс")}</Button></div>
    </>}
  </div>;
}

export function StudentDetails({ student, data, open }) {
  const groups = groupsOfStudent(data, student.studentId);
  const courses = coursesOfStudent(data, student.studentId);
  const recent = studentAssignmentList(data, student.studentId, groups, courses).slice(0, 6);
  const assignedDirectly = item => !item.archived && item.audience?.students?.includes(student.studentId);
  const lessons = data.lessons.filter(item => assignedDirectly(item) && isUpcoming(item))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const assignments = data.assignments.filter(assignedDirectly)
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
  const materials = data.materials.filter(assignedDirectly);
  return <div className="academic-details">
    <div className="academic-fact"><span>{t("Электронная почта")}</span><strong>{student.email || t("Не указана")}</strong></div>
    <button type="button" className="text-link" onClick={e => open('student-name', student.studentId, e)}>{t("Исправить имя ученика")}</button>
    <PublicationActions audience={{students: [student.studentId]}} name={student.studentName} open={open} />
    <ResourceSection title={t("Ближайшие индивидуальные уроки")} kind="lesson" symbol="calendar" items={lessons}
      empty={t("Предстоящих индивидуальных уроков нет.")} open={open} />
    <ResourceSection title={t("Индивидуальные задания")} kind="assignment" symbol="assignment" items={assignments}
      empty={t("Индивидуальных заданий пока нет.")} open={open} />
    <ResourceSection title={t("Индивидуальные материалы")} kind="material" items={materials}
      empty={t("Индивидуальных материалов пока нет.")} open={open} />
    <section><div className="academic-section-head"><h3>{t("Группы")}</h3>
      <button type="button" className="text-link" onClick={e => open('student-groups', student.studentId, e)}>{t("Изменить группы")}</button></div>
      <div className="academic-tags">{groups.length ? groups.map(group => <GroupTag key={group.id} group={group} />)
        : <span className="muted">{t("Индивидуальные занятия")}</span>}</div></section>
    <section><h3>{t("Курсы")}</h3>{courses.length ? <ul className="academic-name-list">{courses.map(course => (
      <li key={course.id}><button type="button" className="text-link" onClick={e => open('course', course.id, e)}>{course.name}</button></li>
    ))}</ul> : <p className="muted">{t("Ученик пока не записан на курсы.")}</p>}</section>
    <section><h3>{t("Последние задания и результаты")}</h3>{recent.length ? <ul className="rows">
      {recent.map(({assignment, work}) => <li key={assignment.id}>
        <button type="button" className="row" onClick={e => open(work ? 'grade-form' : 'assignment', work?.id ?? assignment.id, e)}>
          <span className="row-copy"><strong>{assignment.title}</strong><small>{work ? t("Сдано ") + day(work.submittedAt) : t("До ") + day(assignment.dueAt)}</small></span>
          {work?.score != null ? <GradePoints score={work.score} maxScore={assignment.maxScore} />
            : <span className="academic-result">{work?.returned ? t("На доработке") : work ? t("На проверке") : t("Не сдано")}</span>}
          <Icon name="chevron" size={16} />
        </button>
      </li>)}</ul> : <p className="muted">{t("У ученика пока нет заданий.")}</p>}</section>
  </div>;
}
