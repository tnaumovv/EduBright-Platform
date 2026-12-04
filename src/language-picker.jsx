import { SelectField } from './components/ui/language-selector-dropdown';
import { setLanguage, t, useLanguage } from './i18n.js';

export function LanguagePicker() {
  const language = useLanguage();
  const label = t('Язык интерфейса');
  return <label className="field"><span>{label}</span>
    <SelectField aria-label={label} value={language} onChange={event => setLanguage(event.target.value)}>
      <option value="ru">RU · Русский</option>
      <option value="en">EN · English</option>
      <option value="kk">KZ · Қазақша</option>
    </SelectField>
  </label>;
}
