import { t } from './i18n.js';
import { useId, useRef } from 'react';
import { Menu } from '@base-ui/react/menu';
import { day, isTeacher, reviewedAssignments } from './classroom';
import { Icon } from './icons';

export function HeaderNotifications({data, open, onOpenChange, onRefresh, openDialog, trigger}) {
  const teacher = isTeacher(data);
  const countLabel = useId();
  const focusDialog = useRef(false);
  const items = teacher ? data.submissions.filter(item => item.score == null && !item.returned) : reviewedAssignments(data.assignments);
  const unread = teacher ? items.length : items.filter(item => !item.submission.feedbackRead).length;
  return <Menu.Root modal={false} open={open} onOpenChange={next => {
    if (next) {
      focusDialog.current = false;
      void onRefresh();
    }
    onOpenChange(next);
  }}>
    <Menu.Trigger ref={trigger} className="topbar-icon" aria-label={t("Уведомления")} title={t("Уведомления")} aria-describedby={unread > 0 ? countLabel : undefined}>
      <Icon name="bell" size={20}/>{unread > 0 && <><i className="notification-dot"/><span id={countLabel} className="sr-only">{t("Новых уведомлений:")} {unread}</span></>}
    </Menu.Trigger>
    <Menu.Portal>
      <Menu.Positioner align="end" sideOffset={8} collisionPadding={8} className="header-popup-layer">
        <Menu.Popup className="header-tray notification-tray" aria-label={t("Уведомления")} finalFocus={() => !focusDialog.current}>
          <div className="header-inset">
            <div className="notification-heading"><span className="header-result-icon"><Icon name="bell" size={18}/></span>
              <div><h2>{t("Уведомления")}</h2><p>{teacher ? t("Работы на проверку") : t("Результаты проверки работ")}</p></div>
              {unread > 0 && <span className="unread-count" aria-label={t("Новых: {0}", unread)}>{unread}</span>}
            </div>
            <Menu.Separator className="header-menu-rule" />
            {items.length ? items.map(item => {
              const title = teacher ? data.assignments.find(a => a.id === item.assignmentId)?.title : item.title;
              const description = teacher ? `${item.studentName} · ${day(item.submittedAt)}` :
                `${item.submission.returned ? t("Нужна доработка · ") : ''}${item.submission.feedbackRead ? t("Просмотрено") : t("Новое")} · ${day(item.submission.gradedAt)}`;
              return <Menu.Item className="header-result" key={item.id} onClick={() => {
                focusDialog.current = true;
                openDialog(teacher ? 'grade-form' : 'feedback', item.id, {currentTarget: trigger.current});
              }}>
                <span className="header-result-icon"><Icon name={teacher ? 'review' : 'grade'} size={18}/></span>
                <span className="header-result-copy"><strong>{title}</strong><small>{description}</small></span>
                <Icon name="chevron" size={15}/>
              </Menu.Item>;
            }) : <p className="header-empty">{t("Уведомлений пока нет.")}</p>}
          </div>
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  </Menu.Root>;
}
