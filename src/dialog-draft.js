import { createContext, useCallback, useContext, useLayoutEffect, useRef } from 'react';
import { t } from './i18n.js';

export const DialogDraft = createContext(null);

function formValues(form) {
  // Selected uploads and microphone recordings live in React state, outside the file input.
  return JSON.stringify(Array.from(new FormData(form)).filter(([, value]) => typeof value === 'string'));
}

export function useFormDraft(hasAttachment = false) {
  const sharedCheck = useContext(DialogDraft);
  const form = useRef(null);
  const initial = useRef('');
  const check = useRef(null);

  const attachForm = useCallback(node => {
    form.current = node;
    // A portal may attach the form after its parent has already mounted.
    if (node) initial.current = formValues(node);
  }, []);

  useLayoutEffect(() => {
    const isDirty = () => hasAttachment || (form.current && formValues(form.current) !== initial.current);
    check.current = isDirty;
    if (sharedCheck) sharedCheck.current = isDirty;
    function beforeUnload(event) {
      if (isDirty()) {
        event.preventDefault();
        event.returnValue = '';
      }
    }
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      if (sharedCheck?.current === isDirty) sharedCheck.current = null;
    };
  }, [hasAttachment, sharedCheck]);

  return {form: attachForm, check};
}

export function canDiscard(check) {
  return !check.current?.() || window.confirm(t('Закрыть форму и потерять несохранённые изменения?'));
}
