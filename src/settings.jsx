import { FileUploadCard } from "./components/ui/file-upload-card";
import { LanguagePicker } from "./language-picker";
import { t } from './i18n.js';
import { SelectField } from "./components/ui/language-selector-dropdown";
import { RiseTitle } from "./components/ui/dashboard-motion";
import { AvatarCrop } from './avatar-crop.jsx';
import { useState } from 'react';
import { Icon } from './icons.jsx';
import { ProfileAvatar } from './profile-avatar.jsx';
import { setTheme, useThemePreference } from './theme.js';
import { isTeacher } from './classroom.js';

function photoFileError(file) {
  if (!file?.size) return t("Выберите непустой файл.");
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return t("Выберите JPG, PNG или WebP.");
  if (file.size > 8 * 1024 * 1024) return t("Выберите фото размером до 8 МБ.");
  return '';
}

export function Settings({data, open, mutate, busy}) {
  const preference = useThemePreference();
  const { user } = data;
  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName);
  const [avatar, setAvatar] = useState(user.avatar || '');
  const [error, setError] = useState('');
  const [cropFile, setCropFile] = useState(null);
  const photoChanged = avatar !== (user.avatar || '');
  const changed = photoChanged || firstName.trim() !== user.firstName || lastName.trim() !== user.lastName;
  const initials = [firstName, lastName].map(name => Array.from(name.trim())[0] || '').join('').toLocaleUpperCase();
  async function save(event) {
    event.preventDefault();
    if (cropFile) return;
    setError('');
    try {
      await mutate('/profile', {firstName, lastName, ...(photoChanged ? {avatar} : {})}, t("Профиль сохранён."), 'PUT');
    } catch (issue) { setError(issue.message); }
  }
  return <>
    <div className="page-heading"><div><RiseTitle className="page-title" text={t("Настройки")} /><p className="page-subtitle">{t("Профиль и оформление кабинета")}</p></div></div>
    <div className="grid-two settings-grid">
      <section className="panel widget"><div className="section-head"><h2 className="panel-title">{t("Мой профиль")}</h2></div>
        <form className="form-stack" onSubmit={save}>
          <fieldset className="profile-fields" disabled={busy}>
            {cropFile ? <AvatarCrop file={cropFile} onCancel={() => setCropFile(null)}
              onApply={photo => { setAvatar(photo); setCropFile(null); }} /> : <div className="profile-photo-editor">
              <div className="profile-photo-actions">
                <ProfileAvatar user={{avatar, initials}} className="avatar settings-avatar" />
                {avatar && <button className="profile-remove" type="button" onClick={() => {setAvatar(''); setError('');}}>{t("Убрать фото")}</button>}
              </div>
              <FileUploadCard title={avatar ? t("Заменить фото") : t("Загрузить фото")} description={t("JPG, PNG или WebP, до 8 МБ")}
                accept="image/jpeg,image/png,image/webp" file={null} validate={photoFileError} disabled={busy}
                onChange={file => { setError(''); setCropFile(file); }} />
            </div>}
            <div className="profile-name-fields">
              <label className="field">{t("Имя")}<input required maxLength={60} autoComplete="given-name" value={firstName} onChange={e => setFirstName(e.target.value)} /></label>
              <label className="field">{t("Фамилия")}<input required maxLength={60} autoComplete="family-name" value={lastName} onChange={e => setLastName(e.target.value)} /></label>
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div><button type="submit" className="button primary" disabled={!!cropFile || !changed || !firstName.trim() || !lastName.trim()}>{busy ? t("Сохраняем…") : t("Сохранить изменения")}</button></div>
          </fieldset>
        </form>
      </section>
      <div className="settings-side">
        <section className="panel widget"><div className="section-head"><h2 className="panel-title">{t("Оформление")}</h2></div>
          <label className="field">{t("Тема кабинета")}<SelectField aria-label={t("Тема кабинета")} value={preference} onChange={event => setTheme(event.target.value)}>
            <option value="system">{t("Как на устройстве")}</option><option value="light">{t("Светлая")}</option><option value="dark">{t("Тёмная")}</option>
          </SelectField></label>
          <LanguagePicker />
        </section>
        <section className="panel widget"><div className="section-head"><h2 className="panel-title">{t("Кабинет")}</h2></div>
          <p className="page-subtitle">{isTeacher(data) ? t("Преподаватель") : data.enrollment.mode === 'group' ? data.enrollment.groupName : t("Индивидуальные занятия")}</p>
          <button className="button secondary mt-4" type="button" onClick={event => open('account', null, event)}>{t("Открыть профиль")} <Icon name="chevron" size={16}/></button>
        </section>
      </div>
    </div>
  </>;
}
