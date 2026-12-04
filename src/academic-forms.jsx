import { t } from './i18n.js';
import { useState } from 'react';
import { Field, MutationForm } from './dialog-form';
import { Icon } from './icons';
import { groupColors, groupsOfStudent } from './academic-data';

function MemberOptions({ title, name, options, selected, empty }) {
  return <fieldset className="recipient-list academic-options"><legend>{title}</legend>
    {options.length ? options.map(option => <label key={option.id}>
      <input name={name} type="checkbox" value={option.id} defaultChecked={selected?.includes(option.id)} />
      <span>{option.name}{option.email && <small>{option.email}</small>}</span>
    </label>) : <p className="muted">{empty}</p>}
  </fieldset>;
}

function studentOptions(data) {
  return (data.students || []).map(s => ({id: s.studentId, name: s.studentName, email: s.email}));
}

export function GroupForm({ group, data, mutate, busy }) {
  const [color, setColor] = useState(group?.color || 'blue');
  return <MutationForm action={group ? t("Сохранить изменения") : t("Создать группу")} busy={busy}
    save={form => mutate(group ? '/groups/' + group.id : '/groups', {
      name: form.get('name'), level: form.get('level'), topic: form.get('topic'), color, members: form.getAll('member').map(Number),
    }, group ? t("Группа обновлена.") : t("Группа создана."), group ? 'PUT' : 'POST')}>
    <Field label={t("Название группы")} name="name" placeholder={t("Например, вечерняя группа")} maxLength={80} defaultValue={group?.name} required />
    <Field label={t("Уровень")} name="level" placeholder={t("Например, HSK 1")} maxLength={80} defaultValue={group?.level} />
    <Field label={t("Тема занятий")} name="topic" placeholder={t("Например, китайский для путешествий")} maxLength={200} defaultValue={group?.topic} />
    <fieldset className="academic-colors"><legend>{t("Цвет группы")}</legend>
      <div>{Object.entries(groupColors).map(([value, label]) => (
        <label key={value} data-accent={value} title={t(label)}>
          <input className="academic-color-control" type="radio" name="color" value={value} checked={color === value}
            onChange={() => setColor(value)} /><span>{color === value && <Icon name="check" size={17} />}</span>
          <small className="sr-only">{t(label)}</small>
        </label>
      ))}</div>
    </fieldset>
    <MemberOptions title={t("Ученики группы")} name="member" options={studentOptions(data)} selected={group?.members}
      empty={t("Здесь появятся ученики, зарегистрированные по вашему приглашению.")} />
  </MutationForm>;
}

export function CourseForm({ course, data, mutate, busy }) {
  return <MutationForm action={course ? t("Сохранить изменения") : t("Создать курс")} busy={busy}
    save={form => mutate(course ? '/courses/' + course.id : '/courses', {
      name: form.get('name'), level: form.get('level'), description: form.get('description'),
      groups: form.getAll('group').map(Number), students: form.getAll('student').map(Number),
    }, course ? t("Курс обновлён.") : t("Курс создан."), course ? 'PUT' : 'POST')}>
    <Field label={t("Название курса")} name="name" placeholder={t("Например, разговорный китайский")} maxLength={120} defaultValue={course?.name} required />
    <Field label={t("Уровень")} name="level" placeholder={t("Например, HSK 2")} maxLength={80} defaultValue={course?.level} />
    <Field label={t("Описание курса")} name="description" type="textarea" maxLength={2000} defaultValue={course?.description} />
    <MemberOptions title={t("Группы курса")} name="group" options={data.groups || []} selected={course?.groups}
      empty={t("Вы сможете добавить группы после их создания.")} />
    <MemberOptions title={t("Зачислить отдельных учеников")} name="student" options={studentOptions(data)} selected={course?.students}
      empty={t("Пока нет зарегистрированных учеников.")} />
  </MutationForm>;
}

export function StudentGroupsForm({ student, data, mutate, busy }) {
  const groups = groupsOfStudent(data, student.studentId);
  return <MutationForm action={t("Сохранить группы")} busy={busy} save={form => mutate('/students/' + student.studentId + '/groups',
    {groups: form.getAll('group').map(Number)}, t("Группы ученика обновлены."), 'PUT')}>
    <MemberOptions title={t("Группы ученика")} name="group" options={data.groups || []} selected={groups.map(group => group.id)}
      empty={t("Создайте группу в разделе «Группы».")} />
  </MutationForm>;
}
