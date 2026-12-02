import { useRef } from 'react';
import { Menu } from '@base-ui/react/menu';
import { Bell, Check, ChevronDown, ChevronRight, CircleHelp, LogIn, LogOut, Monitor, Moon, Palette, Settings, Sun, UserRound } from 'lucide-react';
import { ProfileAvatar } from '../../profile-avatar';
import { logoutAccount } from '../../accounts';
import { setTheme, useThemePreference } from '../../theme';

interface UserDropdownProps {
  user: { name: string; initials: string; avatar?: string; role: string; registered?: boolean };
  open: boolean;
  onOpenChange: (value: boolean) => void;
  onDialog: (kind: string, origin: HTMLButtonElement | null) => void;
  onNotifications: () => void;
  onError: (message: string) => void;
}

const themes = [
  {value: 'light', label: 'Светлая', Icon: Sun},
  {value: 'dark', label: 'Тёмная', Icon: Moon},
  {value: 'system', label: 'Как на устройстве', Icon: Monitor},
];

function AppearanceMenu() {
  const preference = useThemePreference();
  return <Menu.SubmenuRoot>
    <Menu.SubmenuTrigger className="header-menu-row"><Palette/>Оформление<ChevronRight className="header-row-end"/></Menu.SubmenuTrigger>
    <Menu.Portal>
      <Menu.Positioner side="left" align="start" sideOffset={7} collisionPadding={8} className="header-popup-layer">
        <Menu.Popup className="header-tray appearance-tray" aria-label="Оформление">
          <Menu.RadioGroup className="header-inset" value={preference} onValueChange={setTheme}>
            {themes.map(({value, label, Icon}) => <Menu.RadioItem className="header-menu-row" key={value} value={value} closeOnClick>
              <Icon/>{label}<Menu.RadioItemIndicator className="header-row-end"><Check/></Menu.RadioItemIndicator>
            </Menu.RadioItem>)}
          </Menu.RadioGroup>
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  </Menu.SubmenuRoot>;
}

export function UserDropdown({user, open, onOpenChange, onDialog, onNotifications, onError}: UserDropdownProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const handingOffFocus = useRef(false);
  const role = user.role === 'teacher' ? 'Преподаватель' : 'Ученик';

  function showDialog(kind: string) {
    handingOffFocus.current = true;
    onDialog(kind, trigger.current);
  }

  const identity = <>
    <ProfileAvatar user={user} className="profile-avatar" />
    <span className="profile-copy"><strong>{user.name}</strong><small>{role}</small></span>
  </>;

  return <Menu.Root modal={false} open={open} onOpenChange={next => {
    if (next) handingOffFocus.current = false;
    onOpenChange(next);
  }}>
    <Menu.Trigger ref={trigger} className="profile-trigger" aria-label={`Профиль: ${user.name}, ${role}`}>
      {identity}<ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />
    </Menu.Trigger>
    <Menu.Portal>
      <Menu.Positioner align="end" sideOffset={8} collisionPadding={8} className="header-popup-layer">
        <Menu.Popup className="header-tray account-tray" aria-label="Меню профиля" finalFocus={() => !handingOffFocus.current}>
          <div className="header-inset">
            <div className="header-identity">{identity}
              <span className={`account-status${user.registered ? ' signed-in' : ''}`}>{user.registered ? 'Вход выполнен' : 'Демо'}</span>
            </div>
            <Menu.Separator className="header-menu-rule"/>
            <Menu.Group>
              <Menu.Item className="header-menu-row" onClick={() => showDialog('account')}><UserRound/>Мой профиль</Menu.Item>
              <AppearanceMenu/>
              <Menu.LinkItem className="header-menu-row" href="#settings" onClick={() => { handingOffFocus.current = location.hash !== '#settings'; }}><Settings/>Настройки</Menu.LinkItem>
              <Menu.Item className="header-menu-row" onClick={() => { handingOffFocus.current = true; onNotifications(); }}><Bell/>Уведомления</Menu.Item>
            </Menu.Group>
            <Menu.Separator className="header-menu-rule" />
            <Menu.Item className="header-menu-row" onClick={() => showDialog('help')}><CircleHelp/>Помощь</Menu.Item>
          </div>
          <Menu.Group className="header-account-actions">
            {user.registered
              ? <Menu.Item className="header-menu-row" onClick={() => logoutAccount().catch((error: Error) => onError(error.message))}><LogOut/>Выйти из аккаунта</Menu.Item>
              : <Menu.LinkItem className="header-menu-row" href="/?account=login"><LogIn/>Войти в аккаунт</Menu.LinkItem>}
          </Menu.Group>
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  </Menu.Root>;
}
