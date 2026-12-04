import { useState } from 'react';
import { locale, t } from './i18n.js';
import './roster.css';

export function MemberPicker({ title, options, selected, onChange, empty }) {
  const [query, setQuery] = useState('');
  const search = query.trim().toLocaleLowerCase(locale());
  const visible = options.filter(option => [option.name, option.email].some(
    field => field?.toLocaleLowerCase(locale()).includes(search)));
  const selectedSet = new Set(selected);
  const visibleIds = visible.map(option => option.id);
  const allVisible = visible.length > 0 && visible.every(option => selectedSet.has(option.id));

  function toggle(ids, enable) {
    const next = new Set(selected);
    for (const id of ids) {
      if (enable) next.add(id);
      else next.delete(id);
    }
    onChange([...next]);
  }

  return <fieldset className="roster-picker"><legend>{title}</legend>
    {options.length > 0 ? <>
      <label className="field roster-search"><span className="sr-only">{t("Поиск в списке «{0}»", title)}</span>
        <input type="search" placeholder={t("Найти в списке")} value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <div className="roster-tools">
        <button type="button" className="text-link" disabled={!visible.length}
          onClick={() => toggle(visibleIds, !allVisible)}>{allVisible ? t("Снять выбор с найденных") : t("Выбрать всех найденных")}</button>
        <small aria-live="polite">{t("Выбрано: {0}", selected.length)}</small>
      </div>
      <div className="roster-options">{visible.length ? visible.map(option => <label key={option.id}>
        <input type="checkbox" checked={selectedSet.has(option.id)} onChange={e => toggle([option.id], e.target.checked)} />
        <span>{option.name}{option.email && <small>{option.email}</small>}</span>
      </label>) : <p className="muted">{t("Совпадений нет.")}</p>}</div>
    </> : <p className="muted">{empty}</p>}
  </fieldset>;
}
