import { useSyncExternalStore } from 'react';

const key = 'edubright-classroom-theme';
const system = window.matchMedia('(prefers-color-scheme: dark)');
const browserTheme = document.querySelector('meta[name="theme-color"]');
const lightBrowserColor = browserTheme?.content;
let localPreference;
function preference() {
  if (localPreference) return localPreference;
  try { return localStorage.getItem(key) || 'system'; }
  catch { return localPreference || 'system'; }
}
function resolve() {
  const mode = preference();
  return mode === 'dark' || mode === 'light' ? mode : system.matches ? 'dark' : 'light';
}
function apply() {
  const theme = resolve();
  document.documentElement.dataset.theme = theme;
  if (browserTheme) browserTheme.content = theme === 'dark' ? '#000000' : lightBrowserColor;
}
apply();
system.addEventListener('change', apply);
window.addEventListener('storage', () => { localPreference = undefined; apply(); });
function subscribe(notify) {
  for (const event of ['storage', 'edubright-theme']) window.addEventListener(event, notify);
  system.addEventListener('change', notify);
  return () => {
    for (const event of ['storage', 'edubright-theme']) window.removeEventListener(event, notify);
    system.removeEventListener('change', notify);
  };
}
export function setTheme(mode) {
  localPreference = mode;
  try { localStorage.setItem(key, mode); } catch { /* Preference lasts for the open tab. */ }
  apply();
  window.dispatchEvent(new Event('edubright-theme'));
}
export const useTheme = () => useSyncExternalStore(subscribe, resolve);
export const useThemePreference = () => useSyncExternalStore(subscribe, preference);
