import { useState } from 'react';
import { RiseTitle } from './components/ui/dashboard-motion';
import { Button, Empty, GradePoints } from './views.jsx';
import { day, isTeacher, isUpcoming, time } from './classroom.js';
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

const studentCount = n => countLabel(n, 'ученик', 'ученика', 'учеников');
const groupCount = n => countLabel(n, 'группа', 'группы', 'групп');

const publicationActions = [
  {kind: 'lesson-form', icon: 'video', label: 'Урок', action: 'Назначить урок'},
  {kind: 'assignment-form', icon: 'assignment', label: 'Задание', action: 'Дать задание'},
  {kind: 'material-form', icon: 'file', label: 'Материал', action: 'Добавить материал'},
];

function PublicationActions({ audience, name, open }) {
  return <div className="academic-publications" role="group" aria-label={'Публикации для «' + name + '»'}>
    {publicationActions.map(({kind, icon, label, action}) =>
      <button key={kind} type="button" aria-label={action} title={action}
        onClick={event => open(kind, null, event, audience)}>
        <Icon name={icon} size={17} /><span>{label}</span>
      </button>
    )}
  </div>;
}

function CoursesPage({ data, open }) {
  const courses = data.courses || [];
  const teacher = isTeacher(data);
  return <>
    <PageHeading title={teacher ? 'Курсы' : 'Мои курсы'} summary={teacher ? 'Программы обучения и участники каждого курса.' : 'Программы, на которые вы записаны.'}>
      {teacher && <Button kind="primary" symbol="plus" onClick={e => open('course-form', null, e)}>Создать курс</Button>}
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
            : <span>Открыть курс</span>}
            <Icon name="arrow" size={17} /></span>
        </button>
        {teacher && <PublicationActions audience={{courses: [course.id]}} name={course.name} open={open} />}
      </article>
    ))}</div> : <Empty title={teacher ? 'Создайте первый курс' : 'Вы пока не записаны на курсы'}>
      {teacher ? 'Объедините группы и отдельных учеников в одной программе.' : 'Здесь появятся курсы, на которые вас запишет преподаватель.'}
    </Empty>}
  </>;
}

function GroupsPage({ data, open }) {
  const groups = data.groups || [];
  const students = data.students || [];
  const individual = students.filter(student => !groups.some(group => group.members.includes(student.studentId)));
  return <>
    <PageHeading title="Группы" summary={groupCount(groups.length) + ' · ' + studentCount(students.length)}>
      <Button kind="primary" symbol="plus" onClick={e => open('group-form', null, e)}>Создать группу</Button>
    </PageHeading>
    {groups.length ? <div className="academic-grid">{groups.map(group => {
      const members = students.filter(student => group.members.includes(student.studentId));
      return <section className="panel academic-card academic-group" data-accent={group.color || 'blue'} key={group.id}>
        <div className="academic-card-head"><span className="academic-icon"><Icon name="users" size={23} /></span>
          <button type="button" className="icon-button" aria-label={'Редактировать группу ' + group.name} title="Редактировать группу"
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
        <PublicationActions audience={{groups: [group.id]}} name={group.name} open={open} />
      </section>;
    })}</div> : <Empty title="Групп пока нет">Создайте группу и добавьте учеников из своего списка.</Empty>}
    {individual.length > 0 && <section className="panel academic-individual">
      <h2 className="panel-title">Индивидуальные занятия</h2>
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
  const normalized = query.trim().toLocaleLowerCase('ru');
  const visible = students.map(student => ({student, groups: groupsOfStudent(data, student.studentId)}))
    .filter(({student, groups}) => {
      const matchesGroup = groupId === 'all' || (groupId === 'individual' ? !groups.length : groups.some(g => String(g.id) === groupId));
      return matchesGroup && [student.studentName, student.email, ...groups.map(g => g.name)]
        .some(value => value?.toLocaleLowerCase('ru').includes(normalized));
    });
  return <>
    <PageHeading title="Ученики" summary={studentCount(students.length) + ' · ' + groupCount(data.groups?.length || 0)} />
    <section className="panel academic-directory">
      <div className="academic-tools">
        <label className="academic-search"><Icon name="search" size={18} /><span className="sr-only">Найти ученика</span>
          <input type="search" placeholder="Имя, почта или группа" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <label className="academic-filter"><span className="sr-only">Фильтр по группе</span>
          <select aria-label="Фильтр по группе" value={groupId} onChange={e => setGroupId(e.target.value)}>
            <option value="all">Все группы</option><option value="individual">Без группы</option>
            {(data.groups || []).map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
          </select>
        </label>
      </div>
      {visible.length ? <>
        <div className="academic-directory-head" aria-hidden="true"><span>Ученик</span><span>Группы</span></div>
        <ul className="academic-directory-list">{visible.map(({student, groups}) => (
          <li key={student.studentId}><button type="button" className="academic-directory-row" onClick={e => open('student', student.studentId, e)}>
            <span className="academic-directory-id"><Initials student={student} /><span><strong>{student.studentName}</strong>
              {student.email && <small>{student.email}</small>}</span></span>
            <span className="academic-tags">{groups.length ? groups.map(group => <GroupTag key={group.id} group={group} />)
              : <small>Индивидуально</small>}</span><Icon name="chevron" size={16} />
          </button></li>
        ))}</ul>
      </> : <Empty title={students.length ? 'Учеников не найдено' : 'Учеников пока нет'}>
        {students.length ? 'Измените запрос или выберите другую группу.' : 'Зарегистрированные по вашему приглашению ученики появятся здесь.'}
      </Empty>}
    </section>
  </>;
}

export function AcademicPage({ route, data, open }) {
  if (route === 'students' && isTeacher(data)) return <StudentsPage data={data} open={open} />;
  if (route === 'groups' && isTeacher(data)) return <GroupsPage data={data} open={open} />;
  return <CoursesPage data={data} open={open} />;
}

function CourseResources({ course, data, open, teacher }) {
  const sections = [
    {title: 'Расписание', symbol: 'calendar', items: data.lessons, kind: 'lesson'},
    {title: 'Домашние задания', symbol: 'assignment', items: data.assignments, kind: 'assignment'},
    {title: 'Материалы', symbol: 'file', items: data.materials, kind: 'material'},
  ].map(section => ({...section, items: section.items.filter(item =>
    (teacher ? item.audience?.courses : item.courseIds)?.includes(course.id))}))
    .filter(section => section.items.length);
  if (!sections.length) return <p className="muted">Для этого курса пока нет отдельных уроков, заданий и материалов.</p>;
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
            <small>{kind === 'lesson' ? day(item.startsAt) + ' · ' + time(item.startsAt) : 'До ' + day(item.dueAt) + ' · ' + time(item.dueAt)}</small></span>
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
    {course.level && <div className="academic-fact"><span>Уровень</span><strong>{course.level}</strong></div>}
    {course.description && <p className="academic-full-description">{course.description}</p>}
    {teacher && <PublicationActions audience={{courses: [course.id]}} name={course.name} open={open} />}
    <CourseResources data={data} course={course} teacher={teacher} open={open} />
    {teacher && <>
      <section><h3>Группы</h3><div className="academic-tags">{groups.length ? groups.map(group => <GroupTag group={group} key={group.id} />)
        : <span className="muted">Группы не добавлены.</span>}</div></section>
      <section><h3>Зачислены отдельно</h3>{students.length ? <ul className="academic-name-list">{students.map(student => (
        <li key={student.studentId}><button type="button" className="text-link" onClick={e => open('student', student.studentId, e)}>{student.studentName}</button></li>
      ))}</ul> : <p className="muted">Нет индивидуальных зачислений.</p>}</section>
      <div className="dialog-actions"><Button symbol="edit" onClick={e => open('course-form', course.id, e)}>Редактировать курс</Button></div>
    </>}
  </div>;
}

export function StudentDetails({ student, data, open }) {
  const groups = groupsOfStudent(data, student.studentId);
  const courses = coursesOfStudent(data, student.studentId);
  const recent = studentAssignmentList(data, student.studentId, groups, courses).slice(0, 6);
  const assignedDirectly = item => item.audience?.students?.includes(student.studentId);
  const lessons = data.lessons.filter(item => assignedDirectly(item) && isUpcoming(item))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const assignments = data.assignments.filter(assignedDirectly)
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
  const materials = data.materials.filter(assignedDirectly);
  return <div className="academic-details">
    <div className="academic-fact"><span>Электронная почта</span><strong>{student.email || 'Не указана'}</strong></div>
    <PublicationActions audience={{students: [student.studentId]}} name={student.studentName} open={open} />
    <ResourceSection title="Ближайшие индивидуальные уроки" kind="lesson" symbol="calendar" items={lessons}
      empty="Предстоящих индивидуальных уроков нет." open={open} />
    <ResourceSection title="Индивидуальные задания" kind="assignment" symbol="assignment" items={assignments}
      empty="Индивидуальных заданий пока нет." open={open} />
    <ResourceSection title="Индивидуальные материалы" kind="material" items={materials}
      empty="Индивидуальных материалов пока нет." open={open} />
    <section><div className="academic-section-head"><h3>Группы</h3>
      <button type="button" className="text-link" onClick={e => open('student-groups', student.studentId, e)}>Изменить группы</button></div>
      <div className="academic-tags">{groups.length ? groups.map(group => <GroupTag key={group.id} group={group} />)
        : <span className="muted">Индивидуальные занятия</span>}</div></section>
    <section><h3>Курсы</h3>{courses.length ? <ul className="academic-name-list">{courses.map(course => (
      <li key={course.id}><button type="button" className="text-link" onClick={e => open('course', course.id, e)}>{course.name}</button></li>
    ))}</ul> : <p className="muted">Ученик пока не записан на курсы.</p>}</section>
    <section><h3>Последние задания и результаты</h3>{recent.length ? <ul className="rows">
      {recent.map(({assignment, work}) => <li key={assignment.id}>
        <button type="button" className="row" onClick={e => open(work ? 'grade-form' : 'assignment', work?.id ?? assignment.id, e)}>
          <span className="row-copy"><strong>{assignment.title}</strong><small>{work ? 'Сдано ' + day(work.submittedAt) : 'До ' + day(assignment.dueAt)}</small></span>
          {work?.score != null ? <GradePoints score={work.score} maxScore={assignment.maxScore} />
            : <span className="academic-result">{work?.returned ? 'На доработке' : work ? 'На проверке' : 'Не сдано'}</span>}
          <Icon name="chevron" size={16} />
        </button>
      </li>)}</ul> : <p className="muted">У ученика пока нет заданий.</p>}</section>
  </div>;
}
