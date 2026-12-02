import { RiseTitle } from "./components/ui/dashboard-motion";
import { AvatarCrop } from './avatar-crop.jsx';
import { useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { ProfileAvatar } from './profile-avatar.jsx';
import { setTheme, useThemePreference } from './theme.js';
import { isTeacher } from './classroom.js';

export function Settings({data, open, mutate, busy}) {
  const preference = useThemePreference();
  const { user } = data;
  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName);
  const [avatar, setAvatar] = useState(user.avatar || '');
  const [error, setError] = useState('');
  const [cropFile, setCropFile] = useState(null);
  const picker = useRef(null);
  const photoChanged = avatar !== (user.avatar || '');
  const changed = photoChanged || firstName.trim() !== user.firstName || lastName.trim() !== user.lastName;
  const initials = [firstName, lastName].map(name => Array.from(name.trim())[0] || '').join('').toLocaleUpperCase();
  function choose(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Выберите JPG, PNG или WebP.'); return; }
    if (file.size > 8 * 1024 * 1024) { setError('Выберите фото размером до 8 МБ.'); return; }
    setError('');
    setCropFile(file);
  }
  async function save(event) {
    event.preventDefault();
    if (cropFile) return;
    setError('');
    try {
      await mutate('/profile', {firstName, lastName, ...(photoChanged ? {avatar} : {})}, 'Профиль сохранён.', 'PUT');
    } catch (issue) { setError(issue.message); }
  }
  return <>
    <div className="page-heading"><div><RiseTitle className="page-title" text="Настройки" /><p className="page-subtitle">Профиль и оформление кабинета</p></div></div>
    <div className="grid-two settings-grid">
      <section className="panel widget"><div className="section-head"><h2 className="panel-title">Мой профиль</h2></div>
        <form className="form-stack" onSubmit={save}>
          <fieldset className="profile-fields" disabled={busy}>
            {cropFile ? <AvatarCrop file={cropFile} onCancel={() => setCropFile(null)}
              onApply={photo => { setAvatar(photo); setCropFile(null); }} /> : <div className="profile-photo-editor">
              <ProfileAvatar user={{avatar, initials}} className="avatar settings-avatar" />
              <div><div className="profile-photo-actions">
                <input hidden type="file" ref={picker} onChange={choose} accept="image/jpeg,image/png,image/webp" />
                <button className="button secondary" type="button" onClick={() => picker.current.click()}>{avatar ? 'Заменить фото' : 'Загрузить фото'}</button>
                {avatar && <button className="profile-remove" type="button" onClick={() => {setAvatar(''); setError('');}}>Убрать фото</button>}
              </div><small>JPG, PNG или WebP, до 8 МБ</small></div>
            </div>}
            <div className="profile-name-fields">
              <label className="field">Имя<input required maxLength={60} autoComplete="given-name" value={firstName} onChange={e => setFirstName(e.target.value)} /></label>
              <label className="field">Фамилия<input required maxLength={60} autoComplete="family-name" value={lastName} onChange={e => setLastName(e.target.value)} /></label>
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div><button type="submit" className="button primary" disabled={!!cropFile || !changed || !firstName.trim() || !lastName.trim()}>{busy ? 'Сохраняем…' : 'Сохранить изменения'}</button></div>
          </fieldset>
        </form>
      </section>
      <div className="settings-side">
        <section className="panel widget"><div className="section-head"><h2 className="panel-title">Оформление</h2></div>
          <label className="field">Тема кабинета<select value={preference} onChange={event => setTheme(event.target.value)}>
            <option value="system">Как на устройстве</option><option value="light">Светлая</option><option value="dark">Тёмная</option>
          </select></label>
        </section>
        <section className="panel widget"><div className="section-head"><h2 className="panel-title">Кабинет</h2></div>
          <p className="page-subtitle">{isTeacher(data) ? 'Преподаватель' : data.enrollment.mode === 'group' ? data.enrollment.groupName : 'Индивидуальные занятия'}</p>
          <button className="button secondary mt-4" type="button" onClick={event => open('account', null, event)}>Открыть профиль <Icon name="chevron" size={16}/></button>
        </section>
      </div>
    </div>
  </>;
}
