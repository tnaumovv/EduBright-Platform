import { useSyncExternalStore } from 'react';
import roster from './locales/roster.json' with { type: 'json' };
import academic from './locales/academic.json' with { type: 'json' };
import draft from './locales/draft.json' with { type: 'json' };
import audio from './locales/audio.json' with { type: 'json' };
import classroom from './locales/classroom.json' with { type: 'json' };
import upload from './locales/upload.json' with { type: 'json' };
import server from './locales/server.json' with { type: 'json' };

const catalog = { ...roster, ...academic, ...draft, ...classroom, ...audio, ...upload, ...server };
const locales = { ru: 'ru-RU', en: 'en-GB', kk: 'kk-KZ' };
const preferenceKey = 'edubright.language';
const listeners = new Set();

function readPreference() {
  if (typeof window === 'undefined') return 'ru';
  try {
    const saved = window.localStorage.getItem(preferenceKey);
    return Object.hasOwn(locales, saved) ? saved : 'ru';
  } catch {
    return 'ru';
  }
}

let language = readPreference();

function applyLanguage(next) {
  language = next;
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  for (const listener of listeners) listener();
}

if (typeof window !== 'undefined') {
  document.documentElement.lang = language;
  window.addEventListener('storage', event => {
    if (event.key === preferenceKey || event.key === null) applyLanguage(readPreference());
  });
}

export function setLanguage(next) {
  if (!Object.hasOwn(locales, next)) return;
  try { if (typeof window !== 'undefined') window.localStorage.setItem(preferenceKey, next); } catch { /* The preference still applies to this tab. */ }
  applyLanguage(next);
}

const subscribe = listener => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useLanguage = () => useSyncExternalStore(subscribe, () => language);
export const locale = () => locales[language];

export function t(source, ...values) {
  const translated = language === 'ru' || !Object.hasOwn(catalog, source)
    ? source : catalog[source][language === 'en' ? 0 : 1];
  return values.length ? translated.replace(/\{(\d+)\}/g, (_, index) => String(values[index])) : translated;
}

// Only server-owned message templates are matched. Captures retain their original values.
const serverTemplates = Object.keys(server).filter(key => key.includes('{0}')).map(key => {
  const pattern = key.split(/\{\d+\}/g).map(text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)');
  return { key, expression: new RegExp('^' + pattern + '$') };
});

export function serverMessage(message) {
  if (!message || language === 'ru') return message;
  if (Object.hasOwn(server, message) || Object.hasOwn(roster, message)) return t(message);
  for (const { key, expression } of serverTemplates) {
    const captures = expression.exec(message);
    if (captures) return t(key, ...captures.slice(1).map(value => t(value)));
  }
  return message;
}

export function dateFormatter(options) {
  const formatters = new Map();
  return { format(value) {
    if (!formatters.has(language)) formatters.set(language, new Intl.DateTimeFormat(locale(), options));
    return formatters.get(language).format(value);
  } };
}
