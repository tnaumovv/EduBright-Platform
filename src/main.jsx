import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as Dialog from '@radix-ui/react-dialog';
import { isTeacher, request, routeFromLocation, studentNav, teacherNav } from './classroom.js';
import { ClassroomDialog } from './dialogs.jsx';
import { Icon } from './icons.jsx';
import { ReadingArea } from './reading.jsx';
import { Button, MobileNav, RouteView, Sidebar, Topbar } from './views.jsx';
import './styles.css';

const defaultFilters = { assignments: 'all', lessons: 'upcoming', grades: 'pending' };

function App() {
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
  const lastRoute = useRef(route);
  const operation = useRef(null);
  const refreshVersion = useRef(0);
  const toastTimeout = useRef(null);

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
      operation.current = null;
    }
  }

  async function refreshClassroom(owningOperation = null) {
    if (operation.current !== owningOperation) return;
    const version = ++refreshVersion.current;
    try {
      const classroom = await request('/classroom');
      if (version !== refreshVersion.current) return;
      setData(classroom);
      setRefreshError('');
    } catch (error) {
      if (version === refreshVersion.current) setRefreshError(error.message);
    }
  }

  async function mutate(path, body, message, method = 'POST') {
    if (operation.current) return;
    operation.current = 'mutation';
    refreshVersion.current += 1;
    setBusy(true);
    try {
      await request(path, body, method);
      await refreshClassroom('mutation');
      closeDialog();
      showToast(message);
    } finally {
      operation.current = null;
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
      setMenuOpen(false);
      closeDialog();
      showToast(role === 'teacher' ? 'Открыт кабинет преподавателя.' : 'Открыт кабинет ученика.');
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
      operation.current = null;
      setSwitching(false);
    }
  }

  function openDialog(kind, id, event) {
    if (operation.current === 'mutation' || operation.current === 'role') return;
    if (!activeDialog.current) focusOrigin.current = event?.currentTarget ?? document.activeElement;
    const next = { kind, id };
    activeDialog.current = next;
    setRoleError('');
    setDialog(next);
    if (kind === 'notifications') void refreshClassroom();
    if (kind === 'feedback') {
      const work = data.assignments.find(item => item.id === id)?.submission;
      if (work && !work.feedbackRead) {
        request(`/submissions/${work.id}/feedback-read`, { gradedAt: work.gradedAt }, 'PUT')
          .then(() => refreshClassroom()).catch(() => showToast('Не удалось отметить уведомление прочитанным.'));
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
      setRoute(routeFromLocation());
      setMenuOpen(false);
    }
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.clearTimeout(toastTimeout.current);
    };
  }, []);

  useEffect(() => {
    if (!data) return;
    function onFocus() {
      if (document.visibilityState === 'visible') void refreshClassroom();
    }
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [Boolean(data)]);

  useEffect(() => {
    if (route === lastRoute.current || !data) return;
    lastRoute.current = route;
    document.title = `${main.current?.querySelector('h1')?.textContent ?? 'Учебный кабинет'} · EduBright`;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [route, data]);

  useEffect(() => {
    if (!menuOpen) return;
    const mobile = window.matchMedia('(max-width: 760px)');
    const closeOnDesktop = (event) => { if (!event.matches) setMenuOpen(false); };
    mobile.addEventListener('change', closeOnDesktop);
    return () => mobile.removeEventListener('change', closeOnDesktop);
  }, [menuOpen]);

  useEffect(() => {
    function keyDown(event) {
      const editing = event.target.closest('input, textarea, select, [contenteditable="true"]');
      if (event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey && !editing && !activeDialog.current && !document.querySelector('[role="dialog"]') && !menuOpen && data) {
        event.preventDefault();
        openDialog('search', null);
      }
    }
    window.addEventListener('keydown', keyDown);
    return () => window.removeEventListener('keydown', keyDown);
  }, [data, menuOpen]);

  if (!data) {
    return (
      <div className="initial-loading" role={initialError ? 'alert' : 'status'}>
        {initialError ? (
          <div className="initial-error">
            <p>{initialError}</p>
            <Button kind="primary" onClick={loadClassroom}>Попробовать снова</Button>
          </div>
        ) : 'Открываем кабинет EduBright…'}
      </div>
    );
  }

  const teacher = isTeacher(data);
  const sidebarProps = {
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
      }}>Перейти к содержанию</a>
      <div className="app-shell">
        <Sidebar {...sidebarProps} />
        <div className="workspace">
          <Topbar data={data} route={route} menuOpen={menuOpen} setMenuOpen={setMenuOpen} menuButton={menuButton} open={openDialog} />
          <main className="content" id="main-content" tabIndex={-1} ref={main}>
            {refreshError && (
              <div className="notice my-3" role="alert">
                <p>Не удалось обновить данные. {refreshError}</p>
                <Button onClick={() => refreshClassroom()}>Обновить</Button>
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
            <Dialog.Title className="sr-only">Разделы кабинета</Dialog.Title>
            <Sidebar {...sidebarProps} mobile />
            <Dialog.Close asChild>
              <button type="button" className="icon-button navigation-close" aria-label="Закрыть меню">
                <Icon name="close" size={22} />
              </button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <ClassroomDialog dialog={dialog} data={data} close={closeDialog} open={openDialog} mutate={mutate}
        restoreFocus={restoreFocus} switchRole={switchRole} busy={busy} switching={switching} roleError={roleError} />
      <div className={`toast${toast ? ' visible' : ''}`} role="status">
        {toast && <><Icon name="check" size={18} /><span>{toast}</span></>}
      </div>
    </>
  );
}

createRoot(document.getElementById('app')).render(<App />);
