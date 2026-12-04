import { Children, isValidElement, useRef, type AriaAttributes, type ReactNode } from 'react';
import { Select } from '@base-ui/react/select';
import { Check, ChevronDown } from 'lucide-react';
import './language-selector-dropdown.css';

interface Choice {
  value: string | number;
  label: ReactNode;
  disabled?: boolean;
}

interface SelectFieldProps extends AriaAttributes {
  id?: string;
  name?: string;
  form?: string;
  className?: string;
  value?: string | number;
  defaultValue?: string | number;
  disabled?: boolean;
  required?: boolean;
  options?: Choice[];
  children?: ReactNode;
  onChange?: (event: { target: { name?: string; value: string } }) => void;
}

function choicesFromChildren(children: ReactNode): Choice[] {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement<{value?: string | number; children?: ReactNode; disabled?: boolean}>(child) || child.type !== 'option') return [];
    const {value, children: label, disabled} = child.props;
    return [{value: value ?? String(label), label, disabled}];
  });
}

export function SelectField({
  children, options, value, defaultValue, onChange, id, name, form,
  className = '', required, disabled, ...aria
}: SelectFieldProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const portal = useRef<HTMLElement | null>(null);
  const items = (options ?? choicesFromChildren(children)).map(item => ({ ...item, value: String(item.value) }));
  const initial = defaultValue ?? items.find(item => !item.disabled)?.value;

  return <Select.Root<string> id={id} name={name} form={form} required={required} disabled={disabled}
    items={items} value={value === undefined ? undefined : String(value)}
    defaultValue={initial === undefined ? undefined : String(initial)} modal={false}
    onValueChange={next => onChange?.({ target: { name, value: next ?? '' } })}
    onOpenChange={open => {
      if (open) portal.current = trigger.current?.closest<HTMLElement>('[role="dialog"], .fy-root') ?? document.body;
    }}>
    <Select.Trigger ref={trigger} className={`choice-trigger ${className}`} {...aria}>
      <Select.Value className="choice-value" />
      <ChevronDown aria-hidden="true" size={16} className="choice-chevron" />
    </Select.Trigger>
    <Select.Portal container={portal}>
      <Select.Positioner className="choice-positioner" align="start" alignItemWithTrigger={false}
        sideOffset={6} collisionPadding={8}>
        <Select.Popup className="choice-popup">
          <Select.List className="choice-list">
            {items.map(item => <Select.Item key={item.value} value={item.value} disabled={item.disabled} className="choice-option">
              <Select.ItemText>{item.label}</Select.ItemText>
              <Select.ItemIndicator className="choice-indicator"><Check size={15} aria-hidden="true" /></Select.ItemIndicator>
            </Select.Item>)}
          </Select.List>
        </Select.Popup>
      </Select.Positioner>
    </Select.Portal>
  </Select.Root>;
}

/** A parent dialog receives Escape in the capture phase, before its open listbox. */
export function keepDialogOnSelectEscape(event: KeyboardEvent) {
  if (event.target instanceof Element && event.target.closest('[role="dialog"]')?.querySelector('[role="combobox"][aria-expanded="true"]')) {
    event.preventDefault();
  }
}
