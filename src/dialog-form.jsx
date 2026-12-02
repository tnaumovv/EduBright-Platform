import { useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Button } from './views.jsx';

export function Field({ label, name, type = 'text', children, ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      {type === 'textarea' ? <textarea name={name} rows={4} {...props} />
        : type === 'select' ? <select name={name} {...props}>{children}</select>
          : <input name={name} type={type} {...props} />}
    </label>
  );
}

function FormActions({ action, pending, error }) {
  return (
    <>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <Dialog.Close asChild><Button disabled={pending}>Отмена</Button></Dialog.Close>
        <Button kind="primary" type="submit" disabled={pending}>{pending ? 'Сохраняем…' : action}</Button>
      </div>
    </>
  );
}

export function MutationForm({ action, busy, children, save }) {
  const [error, setError] = useState('');
  const submitted = useRef(false);

  async function submit(event) {
    event.preventDefault();
    if (submitted.current || busy) return;
    submitted.current = true;
    setError('');
    try {
      await save(new FormData(event.currentTarget));
    } catch (issue) {
      setError(issue.message || 'Не удалось сохранить изменения. Попробуйте ещё раз.');
    } finally {
      submitted.current = false;
    }
  }

  return (
    <form className="form-stack" onSubmit={submit} aria-busy={busy}>
      {children}
      <FormActions action={action} pending={busy} error={error} />
    </form>
  );
}
