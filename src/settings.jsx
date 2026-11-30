import { useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { ProfileAvatar } from './profile-avatar.jsx';
import { setTheme, useThemePreference } from './theme.js';
import { isTeacher } from './classroom.js';

async function preparePhoto(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Выберите JPG, PNG или WebP.');
  if (file.size > 8 * 1024 * 1024) throw new Error('Выберите фото размером до 8 МБ.');
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('Не удалось открыть фото. Попробуйте другой файл.'); });
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 192;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 192, 192);
    ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 192, 192);
    const photo = canvas.toDataURL('image/jpeg', 0.82);
    return photo.length < 30000 ? photo : canvas.toDataURL('image/jpeg', 0.48);
  } finally { bitmap.close(); }
}

export function Settings({data, open, mutate, busy}) {
  const preference = useThemePreference();
  const { user } = data;
  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName);
  const [avatar, setAvatar] = useState(user.avatar || '');
  const [error, setError] = useState('');
  const [processing, setProcessing] = useState(false);
  const picker = useRef(null);
  const photoChanged = avatar !== (user.avatar || '');
  const changed = photoChanged || firstName.trim() !== user.firstName || lastName.trim() !== user.lastName;
  const initials = [firstName, lastName].map(name => Array.from(name.trim())[0] || '').join('').toLocaleUpperCase();
  async function choose(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setProcessing(true);
    setError('');
    try { setAvatar(await preparePhoto(file)); }
    catch (issue) { setError(issue.message); }
    finally { setProcessing(false); }
  }
  async function save(event) {
    event.preventDefault();
    setError('');
    try {
      await mutate('/profile', {firstName, lastName, ...(photoChanged ? {avatar} : {})}, 'Профиль сохранён.', 'PUT');
    } catch (issue) { setError(issue.message); }
  }
  return <>
    <div className="page-heading"><div><h1 className="page-title">Настройки</h1><p className="page-subtitle">Профиль и оформление кабинета</p></div></div>
    <div className="grid-two settings-grid">
      <section className="panel widget"><div className="section-head"><h2 className="panel-title">Мой профиль</h2></div>
        <form className="form-stack" onSubmit={save}>
          <fieldset className="profile-fields" disabled={busy || processing}>
            <div className="profile-photo-editor">
              <ProfileAvatar user={{avatar, initials}} className="avatar settings-avatar" />
              <div><div className="profile-photo-actions">
                <input hidden type="file" ref={picker} onChange={choose} accept="image/jpeg,image/png,image/webp" />
                <button className="button secondary" type="button" onClick={() => picker.current.click()}>{processing ? 'Обработка…' : avatar ? 'Заменить фото' : 'Загрузить фото'}</button>
                {avatar && <button className="profile-remove" type="button" onClick={() => {setAvatar(''); setError('');}}>Убрать фото</button>}
              </div><small>JPG, PNG или WebP, до 8 МБ</small></div>
            </div>
            <div className="profile-name-fields">
              <label className="field">Имя<input required maxLength={60} autoComplete="given-name" value={firstName} onChange={e => setFirstName(e.target.value)} /></label>
              <label className="field">Фамилия<input required maxLength={60} autoComplete="family-name" value={lastName} onChange={e => setLastName(e.target.value)} /></label>
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div><button type="submit" className="button primary" disabled={!changed || !firstName.trim() || !lastName.trim()}>{busy ? 'Сохраняем…' : 'Сохранить изменения'}</button></div>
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
