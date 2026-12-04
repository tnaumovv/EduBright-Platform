import { t } from './i18n.js';
import { SelectField } from "./components/ui/language-selector-dropdown";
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
    <label className="field">{t("Кому назначить")}<SelectField aria-label={t("Кому назначить")} value={mode} required onChange={event => setMode(event.target.value)}>
      <option value="" disabled>{t("Выберите получателей")}</option>
      <option value="selected">{t("Курсы, группы и отдельные ученики")}</option><option value="all">{t("Всем моим ученикам")}</option>
    </SelectField></label>
    {mode === 'selected' && <>
      {choiceList(t("Курсы"), data.courses || [], courses, setCourses)}
      {choiceList(t("Группы"), data.groups || [], groups, setGroups)}
      {choiceList(t("Отдельные ученики"), roster, students, setStudents)}
      {!data.courses?.length && !data.groups?.length && !roster.length && <p>{t("Создайте курс или группу либо пригласите ученика.")}</p>}
    </>}
    <input type="hidden" name="audience" value={JSON.stringify(mode === 'all' ? null : {courses, groups, students})}/>
  </div>;
}

export function audienceLabel(data, audience) {
  if (!audience) return t("Всем моим ученикам");
  return [
    ...(data.courses || []).filter(c => audience.courses?.includes(c.id)).map(c => t("Курс ") + c.name),
    ...(data.groups || []).filter(g => audience.groups?.includes(g.id)).map(g => t("Группа ") + g.name),
    ...(data.students || []).filter(s => audience.students?.includes(s.studentId)).map(s => s.studentName),
  ].join(' · ');
}
