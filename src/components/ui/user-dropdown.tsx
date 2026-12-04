import { t } from '../../i18n.js';
import { useRef } from 'react';
import { Menu } from '@base-ui/react/menu';
import { Bell, Check, ChevronDown, ChevronRight, CircleHelp, LogIn, LogOut, Monitor, Moon, Palette, Settings, Sun, UserRound } from 'lucide-react';
import { ProfileAvatar } from '../../profile-avatar';
import { logoutAccount } from '../../accounts';
import { setTheme, useThemePreference } from '../../theme';

interface UserDropdownProps {
  user: { name: string; initials: string; avatar?: string; role: string; registered?: boolean };
  enrollment?: string;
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
    <Menu.SubmenuTrigger className="header-menu-row"><Palette/>{t("Оформление")}<ChevronRight className="header-row-end"/></Menu.SubmenuTrigger>
    <Menu.Portal>
      <Menu.Positioner side="left" align="start" sideOffset={7} collisionPadding={8} className="header-popup-layer">
        <Menu.Popup className="header-tray appearance-tray" aria-label={t("Оформление")}>
          <Menu.RadioGroup className="header-inset" value={preference} onValueChange={setTheme}>
            {themes.map(({value, label, Icon}) => <Menu.RadioItem className="header-menu-row" key={value} value={value} closeOnClick>
              <Icon/>{t(label)}<Menu.RadioItemIndicator className="header-row-end"><Check/></Menu.RadioItemIndicator>
            </Menu.RadioItem>)}
          </Menu.RadioGroup>
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  </Menu.SubmenuRoot>;
}

export function UserDropdown({user, enrollment, open, onOpenChange, onDialog, onNotifications, onError}: UserDropdownProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const handingOffFocus = useRef(false);
  const role = user.role === 'teacher' ? t("Преподаватель") : t("Ученик");

  function showDialog(kind: string) {
    handingOffFocus.current = true;
    onDialog(kind, trigger.current);
  }

  const subtitle = enrollment ? role + " · " + enrollment : role;
  const identity = <>
    <ProfileAvatar user={user} className="profile-avatar" />
    <span className="profile-copy"><strong>{user.name}</strong><small title={subtitle}>{subtitle}</small></span>
  </>;

  return <Menu.Root modal={false} open={open} onOpenChange={next => {
    if (next) handingOffFocus.current = false;
    onOpenChange(next);
  }}>
    <Menu.Trigger ref={trigger} className="profile-trigger" aria-label={t("Профиль: {0}, {1}", user.name, subtitle)}>
      {identity}<ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />
    </Menu.Trigger>
    <Menu.Portal>
      <Menu.Positioner align="end" sideOffset={8} collisionPadding={8} className="header-popup-layer">
        <Menu.Popup className="header-tray account-tray" aria-label={t("Меню профиля")} finalFocus={() => !handingOffFocus.current}>
          <div className="header-inset">
            <div className="header-identity">{identity}
              <span className={`account-status${user.registered ? ' signed-in' : ''}`}>{user.registered ? t("Вход выполнен") : t("Демо")}</span>
            </div>
            <Menu.Separator className="header-menu-rule"/>
            <Menu.Group>
              <Menu.Item className="header-menu-row" onClick={() => showDialog('account')}><UserRound/>{t("Мой профиль")}</Menu.Item>
              <AppearanceMenu/>
              <Menu.LinkItem className="header-menu-row" href="#settings" onClick={() => { handingOffFocus.current = location.hash !== '#settings'; }}><Settings/>{t("Настройки")}</Menu.LinkItem>
              <Menu.Item className="header-menu-row" onClick={() => { handingOffFocus.current = true; onNotifications(); }}><Bell/>{t("Уведомления")}</Menu.Item>
            </Menu.Group>
            <Menu.Separator className="header-menu-rule" />
            <Menu.Item className="header-menu-row" onClick={() => showDialog('help')}><CircleHelp/>{t("Помощь")}</Menu.Item>
          </div>
          <Menu.Group className="header-account-actions">
            {user.registered
              ? <Menu.Item className="header-menu-row" onClick={() => logoutAccount().catch((error: Error) => onError(error.message))}><LogOut/>{t("Выйти из аккаунта")}</Menu.Item>
              : <Menu.LinkItem className="header-menu-row" href="/?account=login"><LogIn/>{t("Войти в аккаунт")}</Menu.LinkItem>}
          </Menu.Group>
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  </Menu.Root>;
}
