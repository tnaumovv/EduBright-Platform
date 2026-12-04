import { LanguagePicker } from "./language-picker";
import { t, useLanguage } from './i18n.js';
import { useEffect, useState } from 'react';
import { request } from './classroom.js';
import { Icon } from './icons.jsx';

const pages = {
  teacher: 'Регистрация преподавателя',
  student: 'Регистрация ученика',
  login: 'Вход в EduBright',
};

export function AccountPage({ mode, code }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const language = useLanguage();
  useEffect(() => { document.title = t(pages[mode]) + ' · EduBright'; }, [mode, language]);
  const login = mode === 'login';
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setError('');
    setBusy(true);
    try {
      await request(login ? '/login' : '/register', login ? fields : {...fields, role: mode});
      window.location.replace('/#overview');
    } catch (issue) {
      setError(issue.message);
      setBusy(false);
    }
  }
  return <main className="account-page">
    <section className="panel account-form">
      <a className="account-brand" href="/"><img src="/assets/favicon.png" alt=""/>EduBright</a>
      <h1 className="page-title">{t(pages[mode])}</h1>
      {mode === 'teacher' && <p>{t("Ученики увидят ваше имя в карточке урока.")}</p>}
      <form onSubmit={submit}>
        {!login && <div className="profile-name-fields">
          <label className="field">{t("Имя")}<input name="firstName" autoComplete="given-name" required maxLength={60}/></label>
          <label className="field">{t("Фамилия")}<input name="lastName" autoComplete="family-name" required maxLength={60}/></label>
        </div>}
        <label className="field">{t("Электронная почта")}<input type="email" name="email" autoComplete="email" required maxLength={254}/></label>
        <label className="field">{t("Пароль")}<input type="password" name="password" autoComplete={login ? 'current-password' : 'new-password'} required minLength={login ? 1 : 8} maxLength={128} aria-describedby={login ? undefined : 'password-hint'}/></label>
        {!login && <small id="password-hint">{t("Минимум 8 символов")}</small>}
        {mode === 'student' && <label className="field">{t("Код приглашения преподавателя")}<input name="code" defaultValue={code} autoCapitalize="characters" required maxLength={32}/></label>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>{busy ? t("Подождите…") : login ? t("Войти") : t("Создать аккаунт")}</button>
      </form>
      <LanguagePicker />
      <div className="account-links">
        {!login && <a href="/?account=login">{t("Уже есть аккаунт? Войти")}</a>}
        {mode !== 'teacher' && <a href="/?account=teacher">{t("Регистрация преподавателя")}</a>}
        {mode !== 'student' && <a href="/?account=student">{t("Я ученик · Ввести код")}</a>}
      </div>
    </section>
  </main>;
}

export function GroupInvitation({ code, name }) {
  const [show, setShow] = useState(false);
  return <div className="roster-invite">
    <button type="button" className="text-link" aria-expanded={show} onClick={() => setShow(!show)}>{t("Пригласить в группу")}</button>
    {show && <InviteLink code={code} groupName={name} />}
  </div>;
}

export function Invitation({ code }) {
  return <section className="panel widget course-invitation">
    <h2 className="panel-title">{t("Пригласить учеников")}</h2>
    <InviteLink code={code} />
  </section>;
}

function InviteLink({ code, groupName }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const link = new URL('/', window.location.origin);
  link.searchParams.set('account', 'student');
  link.searchParams.set('code', code);
  async function copy() {
    try { await navigator.clipboard.writeText(link.href); setCopied(true); }
    catch { setManual(true); }
  }
  return <>
    <p>{groupName ? t("По этому коду ученик попадёт в группу «{0}».", groupName) : t("Отправьте ссылку или код приглашения")} <strong>{code}</strong></p>
    <button type="button" className="button secondary" onClick={copy}><Icon name={copied ? 'check' : 'users'} size={16}/>{copied ? t("Ссылка скопирована") : t("Скопировать приглашение")}</button>
    {manual && <label className="field">{t("Ссылка для ученика")}<input readOnly value={link.href} onFocus={e => e.target.select()}/></label>}
  </>;
}

export async function logoutAccount() {
  await request('/logout', {});
  window.location.replace('/?account=login');
}

export function LogoutButton() {
  const [error,setError] = useState('');
  async function logout() {
    try { await logoutAccount(); }
    catch(issue) { setError(issue.message); }
  }
  return <><button className="button secondary" onClick={logout}>{t("Выйти из аккаунта")}</button>{error && <p role="alert">{error}</p>}</>;
}
