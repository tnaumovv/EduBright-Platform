import { locale, t } from './i18n.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Autocomplete } from '@base-ui/react/autocomplete';
import { isTeacher, request } from './classroom';
import { Icon } from './icons';

function searchEntries(data, books) {
  const categories = [
    [data.assignments, 'assignment', t("Домашнее задание"), 'assignment'],
    [books, 'book', t("Книга"), 'book'],
    [data.materials, 'material', t("Материал курса"), 'file'],
    [data.lessons, 'lesson', t("Онлайн-урок"), 'video'],
    [data.courses, 'course', t("Курс"), 'library'],
  ];
  if (isTeacher(data)) categories.push([data.groups, 'group-form', t("Группа"), 'users'], [data.students, 'student', t("Ученик"), 'user']);
  return categories.flatMap(([items, kind, label, icon]) => (items || []).map(item => {
    const title = item.title || item.name || item.studentName;
    return {
      id: item.id ?? item.studentId, kind, icon, title, label: item.level ? label + ' · ' + item.level : label,
      keywords: [title, item.module, item.description, item.fileName, item.topic, item.level, item.email]
        .filter(Boolean).join(' ').toLocaleLowerCase(locale()),
    };
  }));
}

export function HeaderSearch({data, openDialog, expanded, onOpenChange, trigger}) {
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState({books: [], state: 'idle'});
  const input = useRef(null);
  const anchor = useRef(null);
  const pendingFocus = useRef(false);
  const queryText = query.trim().toLocaleLowerCase(locale());

  useLayoutEffect(() => {
    if (expanded) input.current?.focus();
    else if (pendingFocus.current) {
      trigger.current?.focus();
      pendingFocus.current = false;
    }
  }, [expanded, trigger]);

  useEffect(() => {
    if (!expanded) {
      setQuery('');
      return;
    }
    let active = true;
    setCatalog(previous => ({...previous, state: 'loading'}));
    request('/books')
      .then(books => { if (active) setCatalog({books, state: 'ready'}); })
      .catch(() => { if (active) setCatalog(previous => ({...previous, state: 'error'})); });
    return () => { active = false; };
  }, [expanded]);

  const language = locale();
  const entries = useMemo(() => searchEntries(data, catalog.books), [data, catalog.books, language]);
  const results = useMemo(() => queryText ? entries.filter(item => item.keywords.includes(queryText)) : [], [entries, queryText]);
  function close(restoreFocus = false) {
    pendingFocus.current = restoreFocus;
    onOpenChange(false);
  }

  function select(item) {
    close(item.kind === 'material');
    if (item.kind !== 'material' && item.kind !== 'book') openDialog(item.kind, item.id, {currentTarget: trigger.current});
  }

  return <div className="header-search" ref={anchor} data-expanded={expanded || undefined}>
    <button className="search-trigger" hidden={expanded} type="button" ref={trigger} aria-label={t("Поиск по кабинету")}
      aria-keyshortcuts="/" onClick={() => onOpenChange(true)}>
      <Icon name="search" size={18}/><span>{t("Поиск по кабинету")}</span><kbd aria-hidden="true">/</kbd>
    </button>
    {expanded && <Autocomplete.Root value={query} onValueChange={setQuery} filteredItems={results}
      open={Boolean(queryText)} autoHighlight modal={false} itemToStringValue={item => item.title}
      onOpenChange={(next, details) => {
        if (!next && ['outside-press','focus-out'].includes(details.reason)) close();
      }}>
      <div className="header-search-field" onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
      }} onKeyDownCapture={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
      }}>
        <Icon name="search" size={18}/>
        <Autocomplete.Input aria-label={t("Поиск по кабинету")} placeholder={t("Поиск по кабинету")} ref={input} />
        <button type="button" className="search-close" onClick={() => close(true)} aria-label={t("Закрыть поиск")}><Icon name="close" size={17}/></button>
      </div>
      <Autocomplete.Portal>
        <Autocomplete.Positioner anchor={anchor} align="start" sideOffset={8} collisionPadding={8} className="header-popup-layer">
          <Autocomplete.Popup className="header-tray search-tray" aria-label={t("Результаты поиска")}>
            <div className="header-inset">
              <Autocomplete.List>
                {item => <Autocomplete.Item key={item.kind + ':' + item.id} value={item} onClick={() => select(item)} className="header-result"
                  render={item.kind === 'book' ? <a href={`#books/${item.id}`}/> : item.kind === 'material' ? <a href={`/api/materials/${item.id}/file`} download/> : undefined}>
                  <span className="header-result-icon"><Icon name={item.icon} size={18}/></span>
                  <span className="header-result-copy"><strong>{item.title}</strong><small>{item.label}</small></span>
                  <Icon name={item.kind === 'material' ? 'download' : 'chevron'} size={15}/>
                </Autocomplete.Item>}
              </Autocomplete.List>
              {!results.length && <p className="header-empty" role="status">{catalog.state === 'loading' ? t("Ищем в библиотеке…") : t("Ничего не найдено.")}</p>}
              {catalog.state === 'error' && <p className="header-empty" role="status">{t("Не удалось обновить список книг.")}</p>}
            </div>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>}
  </div>;
}
