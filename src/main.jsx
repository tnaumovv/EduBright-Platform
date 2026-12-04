import { t, useLanguage } from './i18n.js';
import { AccountPage } from "./accounts";
import { MotionConfig } from "motion/react";
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import * as Dialog from '@radix-ui/react-dialog';
import { isTeacher, request, routeFromLocation, studentNav, teacherNav } from './classroom.js';
import { ClassroomDialog } from './dialogs.jsx';
import { Icon } from './icons.jsx';
import { ReadingArea } from './reading.jsx';
import { Button, MobileNav, RouteView, Sidebar, Topbar } from './views.jsx';
import './styles.css';
import './dashboard.css';
import './header.css';

const defaultFilters = { assignments: 'all', lessons: 'upcoming', grades: 'pending' };

function App() {
  const language = useLanguage();
  const [data, setData] = useState(null);
  const [initialError, setInitialError] = useState('');
  const [refreshError, setRefreshError] = useState('');
  const [route, setRoute] = useState(routeFromLocation);
  const [filters, setFilters] = useState(defaultFilters);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [roleError, setRoleError] = useState('');
  const [toast, setToast] = useState('');
  const main = useRef(null);
  const menuButton = useRef(null);
  const focusOrigin = useRef(null);
  const activeDialog = useRef(null);
  const draftCheck = useRef(null);
  const lastRoute = useRef(route);
  const operation = useRef(null);
  const refreshVersion = useRef(0);
  const toastTimeout = useRef(null);
  const refreshPending = useRef(false);

  function showToast(message) {
    window.clearTimeout(toastTimeout.current);
    setToast(message);
    toastTimeout.current = window.setTimeout(() => setToast(''), 5200);
  }

  async function loadClassroom() {
    if (operation.current) return;
    operation.current = 'initial';
    setInitialError('');
    try {
      let classroom;
      try {
        classroom = await request('/classroom');
      } catch (error) {
        if (error.status !== 401) throw error;
        await request('/session', { role: 'student' });
        classroom = await request('/classroom');
      }
      setData(classroom);
    } catch (error) {
      setInitialError(error.message);
    } finally {
      finishOperation();
    }
  }

  async function refreshClassroom(owningOperation = null) {
    if (operation.current !== owningOperation) {
      refreshPending.current = true;
      return;
    }
    refreshPending.current = false;
    const version = ++refreshVersion.current;
    try {
      const classroom = await request('/classroom');
      if (version !== refreshVersion.current) return;
      setData(classroom);
      // Keep the version a person is currently editing until they save or discard their draft.
      if (activeDialog.current && !draftCheck.current?.()) {
        setDialog(current => current && { ...current, data: classroom });
      }
      setRefreshError('');
    } catch (error) {
      if (version === refreshVersion.current) setRefreshError(error.message);
    }
  }

  function finishOperation() {
    operation.current = null;
    if (refreshPending.current) void refreshClassroom();
  }

  async function mutate(path, body, message, method = 'POST', onUploadProgress) {
    if (operation.current) return;
    operation.current = 'mutation';
    refreshVersion.current += 1;
    setBusy(true);
    try {
      await request(path, body, method, onUploadProgress);
      await refreshClassroom('mutation');
      closeDialog();
      showToast(message);
    } finally {
      finishOperation();
      setBusy(false);
    }
  }

  async function switchRole(role) {
    if (operation.current) return;
    operation.current = 'role';
    refreshVersion.current += 1;
    setSwitching(true);
    setRoleError('');
    let sessionChanged = false;
    try {
      await request('/session', { role });
      sessionChanged = true;
      setData(await request('/classroom'));
      setRefreshError('');
      setFilters(defaultFilters);
      if (role === 'teacher' && ['achievements', 'progress'].includes(routeFromLocation())) window.location.hash = 'overview';
      if (role === 'student' && ['groups', 'students'].includes(routeFromLocation())) window.location.hash = 'overview';
      setMenuOpen(false);
      closeDialog();
      showToast(role === 'teacher' ? t("Открыт кабинет преподавателя.") : t("Открыт кабинет ученика."));
    } catch (error) {
      if (sessionChanged) {
        setData(null);
        setInitialError(error.message);
        setMenuOpen(false);
        closeDialog();
      } else if (activeDialog.current?.kind === 'account') {
        setRoleError(error.message);
      } else {
        showToast(error.message);
      }
    } finally {
      finishOperation();
      setSwitching(false);
    }
  }

  function openDialog(kind, id, event, initialAudience) {
    if (operation.current === 'mutation' || operation.current === 'role') return;
    if (!activeDialog.current) focusOrigin.current = event?.currentTarget ?? document.activeElement;
    const next = { kind, id, initialAudience, data };
    activeDialog.current = next;
    setRoleError('');
    setDialog(next);
    if (kind === 'feedback') {
      const work = data.assignments.find(item => item.id === id)?.submission;
      if (work && !work.feedbackRead) {
        request(`/submissions/${work.id}/feedback-read`, { gradedAt: work.gradedAt }, 'PUT')
          .then(() => refreshClassroom()).catch(() => showToast(t("Не удалось отметить уведомление прочитанным.")));
      }
    }
    if (menuOpen) {
      focusOrigin.current = menuButton.current;
      setMenuOpen(false);
    }
  }

  function closeDialog() {
    activeDialog.current = null;
    setDialog(null);
  }

  function restoreFocus() {
    if (activeDialog.current) return;
    if (focusOrigin.current?.isConnected && focusOrigin.current.getClientRects().length) {
      focusOrigin.current.focus();
    } else {
      main.current?.focus({ preventScroll: true });
    }
    focusOrigin.current = null;
  }

  function closeMenu() {
    setMenuOpen(false);
  }

  useEffect(() => {
    void loadClassroom();
    function onHashChange() {
      const next = routeFromLocation();
      const navigate = () => {
        setRoute(next);
        setMenuOpen(false);
      };
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (document.startViewTransition && !reduce && !document.querySelector('[role="dialog"]')) {
        const transition = document.startViewTransition(() => flushSync(navigate));
        // A second navigation may skip this animation after the route has changed.
        transition.ready.catch(error => {
          if (error.name !== 'AbortError') console.warn(t("Анимация перехода недоступна"), error);
        });
      } else {
        navigate();
      }
    }
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.clearTimeout(toastTimeout.current);
    };
  }, []);

  const userId = data?.user.id;
  const role = data?.user.role;
  useEffect(() => {
    if (!userId) return;
    const updates = window.EventSource ? new EventSource('/api/classroom/updates') : null;
    if (updates) updates.onmessage = () => { void refreshClassroom(); };
    function onFocus() {
      if (document.visibilityState === 'visible') void refreshClassroom();
    }
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('focus', onFocus);
    const timer = window.setInterval(onFocus, 30000);
    return () => {
      updates?.close();
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('focus', onFocus);
      window.clearInterval(timer);
    };
  }, [userId, role]);

  useEffect(() => {
    document.title = `${main.current?.querySelector('h1')?.textContent ?? t("Учебный кабинет")} · EduBright`;
    if (route === lastRoute.current || !data) return;
    lastRoute.current = route;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [route, data, language]);

  useEffect(() => {
    if (!menuOpen) return;
    const mobile = window.matchMedia('(max-width: 760px)');
    const closeOnDesktop = (event) => { if (!event.matches) setMenuOpen(false); };
    mobile.addEventListener('change', closeOnDesktop);
    return () => mobile.removeEventListener('change', closeOnDesktop);
  }, [menuOpen]);

  if (!data) {
    return (
      <div className="initial-loading" role={initialError ? 'alert' : 'status'}>
        {initialError ? (
          <div className="initial-error">
            <p>{initialError}</p>
            <Button kind="primary" onClick={loadClassroom}>{t("Попробовать снова")}</Button>
          </div>
        ) : t("Открываем кабинет EduBright…")}
      </div>
    );
  }

  const teacher = isTeacher(data);
  const sidebarProps = {
    registered: Boolean(data.user.registered),
    nav: teacher ? teacherNav : studentNav,
    data,
    route,
    teacher,
    open: openDialog,
    switchRole,
    switching: switching || busy,
    closeMenu,
  };
  return (
    <>
      <a className="skip-link" href="#main-content" onClick={(event) => {
        event.preventDefault();
        main.current?.focus();
      }}>{t("Перейти к содержанию")}</a>
      <div className="app-shell">
        <Sidebar {...sidebarProps} />
        <div className="workspace">
          <Topbar key={data.user.id} data={data} open={openDialog} onError={showToast}
            onRefresh={refreshClassroom} shortcutsEnabled={!dialog && !menuOpen && !busy && !switching} />
          <main key={route.split('/')[0] + data.user.id} className="content" id="main-content" tabIndex={-1} ref={main}>
            {refreshError && (
              <div className="notice my-3" role="alert">
                <p>{t("Не удалось обновить данные.")} {refreshError}</p>
                <Button onClick={() => refreshClassroom()}>{t("Обновить")}</Button>
              </div>
            )}
            {route === 'books' || route.startsWith('books/') || route === 'vocabulary'
              ? <ReadingArea key={data.user.id} route={route} data={data} />
              : <RouteView mutate={mutate} busy={busy || switching} data={data} route={route} filter={filters[route]} open={openDialog}
              onFilter={(value) => setFilters((current) => ({ ...current, [route]: value }))} />}
          </main>
          <MobileNav route={route} menuOpen={menuOpen} menuButton={menuButton} onMenu={() => setMenuOpen(true)} />
        </div>
      </div>
      <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="sidebar-scrim" />
          <Dialog.Content id="mobile-navigation" className="navigation-dialog" aria-describedby={undefined}
            onOpenAutoFocus={(event) => {
              const activeLink = event.currentTarget.querySelector('[aria-current="page"]');
              if (activeLink) {
                event.preventDefault();
                activeLink.focus();
              }
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (!activeDialog.current && routeFromLocation() === route && menuButton.current?.getClientRects().length) {
                menuButton.current.focus();
              }
            }}>
            <Dialog.Title className="sr-only">{t("Разделы кабинета")}</Dialog.Title>
            <Sidebar {...sidebarProps} mobile />
            <Dialog.Close asChild>
              <button type="button" className="icon-button navigation-close" aria-label={t("Закрыть меню")}>
                <Icon name="close" size={22} />
              </button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <ClassroomDialog dialog={dialog} draftCheck={draftCheck} data={data} close={closeDialog} open={openDialog} mutate={mutate}
        restoreFocus={restoreFocus} switchRole={switchRole} busy={busy} switching={switching} roleError={roleError} />
      <div className={`toast${toast ? ' visible' : ''}`} role="status">
        {toast && <><Icon name="check" size={18} /><span>{toast}</span></>}
      </div>
    </>
  );
}

const params = new URLSearchParams(location.search);
const mode = params.get('account');
createRoot(document.getElementById('app')).render(<MotionConfig reducedMotion="user">
  {['teacher','student','login'].includes(mode) ? <AccountPage mode={mode} code={params.get('code') || ''}/> : <App />}
</MotionConfig>);
