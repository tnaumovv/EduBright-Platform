import { useState } from 'react';

function choiceList(title, options, selected, change) {
  if (!options.length) return null;
  return <fieldset className="recipient-list"><legend>{title}</legend>
    {options.map(({id, name}) => <label key={id}><input type="checkbox" checked={selected.includes(id)}
      onChange={event => change(event.target.checked ? [...selected, id] : selected.filter(value => value !== id))}/>{name}</label>)}
  </fieldset>;
}

export function AudiencePicker({ data, editing = false, initial }) {
  const [mode, setMode] = useState(initial ? 'selected' : editing ? 'all' : '');
  const [courses, setCourses] = useState(initial?.courses || []);
  const [groups, setGroups] = useState(initial?.groups || []);
  const [students, setStudents] = useState(initial?.students || []);
  const roster = (data.students || []).map(s => ({id:s.studentId, name:s.studentName}));
  return <div className="audience-picker">
    <label className="field">Кому назначить<select value={mode} required onChange={event => setMode(event.target.value)}>
      <option value="" disabled>Выберите получателей</option>
      <option value="selected">Курсы, группы и отдельные ученики</option><option value="all">Всем моим ученикам</option>
    </select></label>
    {mode === 'selected' && <>
      {choiceList('Курсы', data.courses || [], courses, setCourses)}
      {choiceList('Группы', data.groups || [], groups, setGroups)}
      {choiceList('Отдельные ученики', roster, students, setStudents)}
      {!data.courses?.length && !data.groups?.length && !roster.length && <p>Создайте курс или группу либо пригласите ученика.</p>}
    </>}
    <input type="hidden" name="audience" value={JSON.stringify(mode === 'all' ? null : {courses, groups, students})}/>
  </div>;
}

export function audienceLabel(data, audience) {
  if (!audience) return 'Всем моим ученикам';
  return [
    ...(data.courses || []).filter(c => audience.courses?.includes(c.id)).map(c => 'Курс ' + c.name),
    ...(data.groups || []).filter(g => audience.groups?.includes(g.id)).map(g => 'Группа ' + g.name),
    ...(data.students || []).filter(s => audience.students?.includes(s.studentId)).map(s => s.studentName),
  ].join(' · ');
}
