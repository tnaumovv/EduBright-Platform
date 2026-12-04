import { t } from './i18n.js';
import { motion, AnimatePresence } from "motion/react";
import { enrollmentLabel, isTeacher } from './classroom.js';
import { UserDropdown } from './components/ui/user-dropdown';
import { useTheme, setTheme } from './theme.js';
import { useEffect, useRef, useState } from 'react';
import { HeaderSearch } from './header-search';
import { HeaderNotifications } from './header-notifications';
import { Icon } from './icons.jsx';

function ThemeSwitch() {
  const theme = useTheme();
  const dark = theme === 'dark';
  const label = dark ? t("Включить светлую тему") : t("Включить тёмную тему");
  function toggle() {
    const next = dark ? 'light' : 'dark';
    setTheme(next);
  }
  return <button className="theme-trigger" type="button" aria-label={label} title={label} onClick={toggle}>
    <AnimatePresence mode="wait" initial={false}><motion.span key={theme} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{duration: .15}}><Icon name={dark ? 'sun' : 'moon'} size={20} /></motion.span></AnimatePresence>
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
    <nav className="mobile-nav" aria-label={t("Основная навигация")}>
      {mobileItems.map(([id, icon, label]) => (
        <a key={id} href={`#${id}`} className={`mobile-link${id === current ? ' active' : ''}`}
          aria-current={id === current ? 'page' : undefined}>{id === current && <motion.span className="mobile-selected" layoutId="mobile-selected" transition={{ type: "spring", stiffness: 410, damping: 35 }} />}<Icon name={icon} size={19} />{t(label)}</a>
      ))}
      <button type="button" className={`mobile-link${mobileItems.some(([id]) => id === current) ? '' : ' active'}`}
        aria-haspopup="dialog" aria-expanded={menuOpen} aria-controls="mobile-navigation" ref={menuButton}
        aria-label={t("Открыть меню")} onClick={onMenu}><Icon name="menu" size={19} />{t("Ещё")}</button>
    </nav>
  );
}

export function Topbar({ data, open, onError, onRefresh, shortcutsEnabled }) {
  const [panel, setPanel] = useState(null);
  const searchTrigger = useRef(null);
  const noticeTrigger = useRef(null);
  const searchAnchor = useRef(null);

  function changePanel(name, next) {
    setPanel(current => next ? name : current === name ? null : current);
  }
  useEffect(() => {
    function keyDown(event) {
      const editing = event.target.closest?.('input, textarea, [role="combobox"], [role="listbox"], [contenteditable="true"], [role="menu"]');
      if (shortcutsEnabled && !editing && event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        setPanel('search');
      }
    }
    const navigate = () => setPanel(null);
    window.addEventListener('keydown', keyDown);
    window.addEventListener('hashchange', navigate);
    return () => {
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('hashchange', navigate);
    };
  }, [shortcutsEnabled]);

  useEffect(() => {
    if (panel !== 'search') return;
    function outside(event) {
      if (!searchAnchor.current?.contains(event.target) && !event.target.closest('.search-tray')) setPanel(null);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [panel]);

  return <header className="topbar" data-search-expanded={panel === 'search' || undefined}>
    <div className="topbar-start" ref={searchAnchor}>
      <HeaderSearch data={data} openDialog={open} expanded={panel === 'search'} trigger={searchTrigger} onOpenChange={next => changePanel('search', next)} />
    </div>
    <div className="topbar-actions">
      <ThemeSwitch />
      <HeaderNotifications data={data} open={panel === 'notifications'} onOpenChange={next => changePanel('notifications', next)}
        onRefresh={onRefresh} openDialog={open} trigger={noticeTrigger} />
      <UserDropdown user={data.user} enrollment={isTeacher(data) ? undefined : enrollmentLabel(data.enrollment)} open={panel === 'account'} onOpenChange={next => changePanel('account', next)} onError={onError}
        onNotifications={() => requestAnimationFrame(() => noticeTrigger.current?.click())}
        onDialog={(kind, origin) => open(kind, null, {currentTarget: origin})}/>
    </div>
  </header>;
}
