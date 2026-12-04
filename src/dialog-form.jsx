import { useFormDraft } from './dialog-draft';
import { t } from './i18n.js';
import { SelectField } from "./components/ui/language-selector-dropdown";
import { useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Button } from './views.jsx';

export function Field({ label, name, type = 'text', children, ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      {type === 'textarea' ? <textarea name={name} rows={4} {...props} />
        : type === 'select' ? <SelectField aria-label={label} name={name} {...props}>{children}</SelectField>
          : <input name={name} type={type} {...props} />}
    </label>
  );
}

function FormActions({ action, pending, error }) {
  return (
    <>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <Dialog.Close asChild><Button disabled={pending}>{t("Отмена")}</Button></Dialog.Close>
        <Button kind="primary" type="submit" disabled={pending}>{pending ? t("Сохраняем…") : action}</Button>
      </div>
    </>
  );
}

export function MutationForm({ action, busy, children, save, hasDraft = false }) {
  const [error, setError] = useState('');
  const submitted = useRef(false);
  const {form} = useFormDraft(hasDraft);

  async function submit(event) {
    event.preventDefault();
    if (submitted.current || busy) return;
    submitted.current = true;
    setError('');
    try {
      await save(new FormData(event.currentTarget));
    } catch (issue) {
      setError(issue.message || t("Не удалось сохранить изменения. Попробуйте ещё раз."));
    } finally {
      submitted.current = false;
    }
  }

  return (
    <form ref={form} className="form-stack" onSubmit={submit} aria-busy={busy}>
      {children}
      <FormActions action={action} pending={busy} error={error} />
    </form>
  );
}
