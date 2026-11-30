import { ProfileAvatar } from './profile-avatar.jsx';
import { useTheme, setTheme } from './theme.js';
import { isTeacher, studentNav, teacherNav } from './classroom.js';
import { Icon } from './icons.jsx';

function ThemeSwitch() {
  const theme = useTheme();
  const dark = theme === 'dark';
  const label = dark ? 'Включить светлую тему' : 'Включить тёмную тему';
  function toggle() {
    const next = dark ? 'light' : 'dark';
    setTheme(next);

  }
  return <button className="theme-trigger" type="button" aria-label={label} title={label} onClick={toggle}>
    <Icon name={dark ? 'sun' : 'moon'} size={20} />
  </button>;
}

export { ClassroomSidebar as Sidebar } from './components/classroom-sidebar';

const mobileItems = [
  ['overview', 'dashboard', 'Обзор'], ['lessons', 'video', 'Уроки'],
  ['books', 'book', 'Книги'], ['assignments', 'assignment', 'Задания'],
];

export function MobileNav({ route, onMenu, menuButton, menuOpen = false }) {
  const current = route.split('/')[0];
  return (
    <nav className="mobile-nav" aria-label="Основная навигация">
      {mobileItems.map(([id, icon, label]) => (
        <a key={id} href={`#${id}`} className={`mobile-link${id === current ? ' active' : ''}`}
          aria-current={id === current ? 'page' : undefined}><Icon name={icon} size={19} />{label}</a>
      ))}
      <button type="button" className={`mobile-link${mobileItems.some(([id]) => id === current) ? '' : ' active'}`}
        aria-haspopup="dialog" aria-expanded={menuOpen} aria-controls="mobile-navigation" ref={menuButton}
        aria-label="Открыть меню" onClick={onMenu}><Icon name="menu" size={19} />Ещё</button>
    </nav>
  );
}

export function Topbar({ data, route, open }) {
  const teacher = isTeacher(data);
  const hasNotice = teacher ? data.submissions.some((item) => item.score == null && !item.returned)
    : data.assignments.some((item) => item.submission?.gradedAt && !item.submission.feedbackRead);
  const nav = teacher ? teacherNav : studentNav;
  const title = nav.find(([id]) => id === route.split('/')[0])?.[2] ?? 'Обзор';
  return (
    <header className="topbar">
      <div className="topbar-start">
        <span className="topbar-breadcrumb">Кабинет {teacher ? 'преподавателя' : 'ученика'}</span>
        <span className="topbar-divider"><Icon name="chevron" size={14} /></span>
        <span className="topbar-title">{title}</span>
      </div>
      <div className="topbar-actions">
        <button className="search-trigger" type="button" aria-label="Поиск по курсу" aria-haspopup="dialog" aria-keyshortcuts="/"
          onClick={(event) => open('search', null, event)}>
          <Icon name="search" size={17} /><span>Поиск по кабинету</span>
        </button>
        <ThemeSwitch />
        <button className="topbar-icon" type="button" aria-label="Уведомления" aria-haspopup="dialog" onClick={(event) => open('notifications', null, event)}>
          <Icon name="bell" size={20} />{hasNotice && <i className="notification-dot" />}
        </button>
        <button className="profile-trigger" type="button" aria-label="Профиль" aria-haspopup="dialog" onClick={(event) => open('account', null, event)}>
          <ProfileAvatar user={data.user} className="profile-avatar" />
          <span className="profile-copy"><strong>{data.user.name}</strong><small>{teacher ? 'Преподаватель' : 'Ученица'}</small></span>
          <Icon name="down" size={14} />
        </button>
      </div>
    </header>
  );
}
