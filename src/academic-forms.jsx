import { t } from './i18n.js';
import { useEffect, useState } from 'react';
import { Field, MutationForm } from './dialog-form';
import { Icon } from './icons';
import { groupColors, groupsOfStudent } from './academic-data';
import { MemberPicker } from './member-picker';
import { request } from './classroom.js';

function sameSelection(first, second) {
  if (first.length !== second.length) return false;
  const ids = new Set(first);
  return second.every(id => ids.has(id));
}

function useMemberSelection(live = []) {
  const [draft, setDraft] = useState(null);
  const liveKey = JSON.stringify([...live].sort((a, b) => a - b));
  useEffect(() => {
    setDraft(previous => previous && sameSelection(previous.base, previous.selected) ? null : previous);
  }, [liveKey]);
  const base = draft?.base ?? live;
  const selected = draft?.selected ?? live;
  const edited = !sameSelection(base, selected);
  return {
    selected, edited,
    onChange(next) { setDraft(sameSelection(next, base) ? null : { base, selected: next }); },
    reset(current) { setDraft({ base: current, selected: current }); },
    fields(key, baselineKey, creating = false) {
      if (creating) return { [key]: selected };
      return edited ? { [key]: selected, [baselineKey]: base } : {};
    },
  };
}

function MemberOptions({ selection, name, ...props }) {
  return <>
    <input type="hidden" name={name} value={selection.edited ? JSON.stringify(selection.selected) : ''} />
    <MemberPicker {...props} selected={selection.selected} onChange={selection.onChange} />
  </>;
}

function useRosterConflict(loadMembers) {
  const [conflict, setConflict] = useState('');
  async function reload() {
    try {
      loadMembers(await request('/classroom'));
      setConflict('');
    } catch (issue) { setConflict(issue.message); }
  }
  async function save(operation) {
    setConflict('');
    try { await operation(); }
    catch (issue) {
      if (issue.status !== 409 || issue.message !== t("Состав изменился в другом окне. Обновите список участников и проверьте выбор.")) throw issue;
      setConflict(issue.message);
    }
  }
  const warning = conflict && <div role="alert"><p className="form-error">{conflict}</p>
    <button type="button" className="text-link" onClick={reload}>{t("Загрузить актуальный состав")}</button></div>;
  return { save, warning };
}

function ArchiveAction({ path, name, action, explanation, success, mutate, busy }) {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  async function archive() {
    try { await mutate(path, {}, success); }
    catch (issue) { setError(issue.message); }
  }
  return <section className="roster-archive" aria-label={action}>
    {confirm ? <>
      <p>{t("Перенести «{0}» в архив?", name)} {explanation}</p>
      <div className="roster-archive-controls">
        <button type="button" className="button secondary" disabled={busy} onClick={() => setConfirm(false)}>{t("Отмена")}</button>
        <button type="button" className="button primary" disabled={busy} onClick={archive}>{t("Подтвердить архивирование")}</button>
      </div>
      {error && <p role="alert" className="form-error">{error}</p>}
    </> : <button type="button" className="text-link" onClick={() => setConfirm(true)}>{action}</button>}
  </section>;
}

function studentOptions(data) {
  return (data.students || []).map(s => ({id: s.studentId, name: s.studentName, email: s.email}));
}

export function GroupForm({ group, data, mutate, busy }) {
  const [color, setColor] = useState(group?.color || 'blue');
  const members = useMemberSelection(group?.members);
  const conflict = useRosterConflict(current => {
    const updated = current.groups?.find(item => item.id === group.id);
    if (!updated) throw new Error(t("Группа не найдена."));
    members.reset(updated.members);
  });
  return <><MutationForm action={group ? t("Сохранить изменения") : t("Создать группу")} busy={busy}
    save={form => conflict.save(() => mutate(group ? '/groups/' + group.id : '/groups', {
      name: form.get('name'), level: form.get('level'), topic: form.get('topic'), color,
      ...members.fields('members', 'baseMembers', !group),
    }, group ? t("Группа обновлена.") : t("Группа создана."), group ? 'PUT' : 'POST'))}>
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
    {conflict.warning}
    <MemberOptions title={t("Ученики группы")} name="members" options={studentOptions(data)} selection={members}
      empty={t("Здесь появятся ученики, зарегистрированные по вашему приглашению.")} />
  </MutationForm>
    {group && <ArchiveAction path={'/groups/' + group.id + '/archive'} name={group.name} action={t("Архивировать группу")}
      explanation={t("Доступ через группу и приглашение будут приостановлены. Состав группы, сданные работы и оценки сохранятся.")}
      success={t("Группа перенесена в архив.")} mutate={mutate} busy={busy} />}
  </>;
}

export function CourseForm({ course, data, mutate, busy }) {
  const groups = useMemberSelection(course?.groups);
  const students = useMemberSelection(course?.students);
  const conflict = useRosterConflict(current => {
    const updated = current.courses.find(item => item.id === course.id);
    if (!updated) throw new Error(t("Курс не найден."));
    groups.reset(updated.groups);
    students.reset(updated.students);
  });
  return <><MutationForm action={course ? t("Сохранить изменения") : t("Создать курс")} busy={busy}
    save={form => conflict.save(() => mutate(course ? '/courses/' + course.id : '/courses', {
      name: form.get('name'), level: form.get('level'), description: form.get('description'),
      ...groups.fields('groups', 'baseGroups', !course), ...students.fields('students', 'baseStudents', !course),
    }, course ? t("Курс обновлён.") : t("Курс создан."), course ? 'PUT' : 'POST'))}>
    <Field label={t("Название курса")} name="name" placeholder={t("Например, разговорный китайский")} maxLength={120} defaultValue={course?.name} required />
    <Field label={t("Уровень")} name="level" placeholder={t("Например, HSK 2")} maxLength={80} defaultValue={course?.level} />
    <Field label={t("Описание курса")} name="description" type="textarea" maxLength={2000} defaultValue={course?.description} />
    {conflict.warning}
    <MemberOptions title={t("Группы курса")} name="group" options={data.groups || []} selection={groups}
      empty={t("Вы сможете добавить группы после их создания.")} />
    <MemberOptions title={t("Зачислить отдельных учеников")} name="student" options={studentOptions(data)} selection={students}
      empty={t("Пока нет зарегистрированных учеников.")} />
  </MutationForm>
    {course && <ArchiveAction path={'/courses/' + course.id + '/archive'} name={course.name} action={t("Архивировать курс")}
      explanation={t("Доступ через курс будет приостановлен. Список групп и учеников, сданные работы и оценки сохранятся.")}
      success={t("Курс перенесён в архив.")} mutate={mutate} busy={busy} />}
  </>;
}

export function StudentGroupsForm({ student, data, mutate, busy }) {
  const groupIds = current => groupsOfStudent(current, student.studentId).map(group => group.id);
  const groups = useMemberSelection(groupIds(data));
  const conflict = useRosterConflict(current => groups.reset(groupIds(current)));
  return <MutationForm action={t("Сохранить группы")} busy={busy}
    save={() => conflict.save(() => mutate('/students/' + student.studentId + '/groups',
      groups.fields('groups', 'baseGroups'), t("Группы ученика обновлены."), 'PUT'))}>
    {conflict.warning}
    <MemberOptions title={t("Группы ученика")} name="groups" options={data.groups || []} selection={groups}
      empty={t("Создайте группу в разделе «Группы».")} />
  </MutationForm>;
}

export function StudentNameForm({ student, mutate, busy }) {
  return <MutationForm action={t("Сохранить изменения")} busy={busy} save={form => mutate('/students/' + student.studentId + '/name',
    {firstName: form.get('firstName'), lastName: form.get('lastName')}, t("Имя ученика обновлено."), 'PUT')}>
    <Field label={t("Имя")} name="firstName" defaultValue={student.firstName} maxLength={60} required />
    <Field label={t("Фамилия")} name="lastName" defaultValue={student.lastName} maxLength={60} required />
  </MutationForm>;
}
