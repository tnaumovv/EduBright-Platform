import { Icon } from './icons.jsx';
import { setTheme, useThemePreference } from './theme.js';
import { isTeacher } from './classroom.js';

export function Settings({data, open}) {
  const preference = useThemePreference();
  return <>
    <div className="page-heading"><div><h1 className="page-title">Настройки</h1><p className="page-subtitle">Профиль и оформление кабинета</p></div></div>
    <div className="grid-two">
      <section className="panel widget"><div className="section-head"><h2 className="panel-title">Мой профиль</h2></div>
        <div className="account-profile"><span className="avatar">{data.user.initials}</span><span className="row-copy"><strong>{data.user.name}</strong>
          <small>{isTeacher(data) ? 'Преподаватель' : data.enrollment.mode === 'group' ? data.enrollment.groupName : 'Индивидуальные занятия'}</small></span></div>
        <button className="button secondary mt-4" type="button" onClick={(event) => open('account', null, event)}>Открыть профиль <Icon name="chevron" size={16}/></button>
      </section>
      <section className="panel widget"><div className="section-head"><h2 className="panel-title">Оформление</h2></div>
        <label className="field">Тема кабинета<select value={preference} onChange={(event) => setTheme(event.target.value)}>
          <option value="system">Как на устройстве</option><option value="light">Светлая</option><option value="dark">Тёмная</option>
        </select></label>
      </section>
    </div>
  </>;
}
