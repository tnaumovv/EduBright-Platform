import { enrollmentLabel } from '../classroom.js';
import { t } from '../i18n.js';
import { useState } from "react";
import {
  ArrowLeftRight, Award, BookMarked, BookOpen, CalendarDays, ChartNoAxesCombined,
  CircleHelp, ClipboardCheck, ClipboardList, FolderOpen, GraduationCap,
  LayoutDashboard, Settings, Target, Users, UserRound, type LucideIcon,
} from "lucide-react";
import {
  Sidebar, SidebarFooter, SidebarHeader, SidebarItem, SidebarNav,
  SidebarSection, SidebarToggle, useSidebar,
} from "@/components/ui/sidebar";

const routeIcons: Record<string, LucideIcon> = {
  courses: GraduationCap, students: UserRound, groups: Users, overview: LayoutDashboard, assignments: ClipboardList, materials: FolderOpen,
  lessons: CalendarDays, grades: Award, books: BookOpen, vocabulary: BookMarked,
  progress: ChartNoAxesCombined, achievements: Target, settings: Settings,
};
const sections = [
  { label: "Учёба", routes: ["overview", "courses", "assignments", "materials", "lessons", "grades"] },
  { label: "Управление", routes: ["students", "groups"] },
  { label: "Практика", routes: ["books", "vocabulary", "progress", "achievements"] },
  { label: "Кабинет", routes: ["settings"] },
];
const preferenceKey = "edubright.sidebar.collapsed";

interface ClassroomSidebarProps {
  data: { courses?: { name: string }[]; enrollment: { mode: string; groupName: string } };
  nav: string[][];
  route: string;
  teacher: boolean;
  registered: boolean;
  switching: boolean;
  mobile?: boolean;
  open: (kind: string, id: null, event: React.MouseEvent<HTMLButtonElement>) => void;
  switchRole: (role: "student" | "teacher") => void;
  closeMenu: () => void;
}

function Contents({ data, nav, route, teacher, registered, switching, mobile, open, switchRole, closeMenu }: ClassroomSidebarProps) {
  const { collapsed } = useSidebar();
  const current = route.split("/")[0];
  const accountAction = teacher ? t("Кабинет ученика") : t("Кабинет преподавателя");
  const singleCourse = data.courses?.length === 1 ? data.courses[0].name : '';
  const sidebarTitle = !teacher && singleCourse ? singleCourse : t("Китайский язык");
  const sidebarDetail = teacher ? singleCourse || t("Кабинет преподавателя") : enrollmentLabel(data.enrollment);
  return <>
    <SidebarHeader className="classroom-rail-header">
      <a href="#overview" className="brand" aria-label={t("EduBright — обзор")} onClick={closeMenu}>
        <img src="/assets/favicon.png" alt="" />
        {!collapsed && <span className="brand-name">Edu<strong>Bright</strong><small>.cn</small></span>}
      </a>
      {!mobile && <SidebarToggle className="classroom-rail-toggle" />}
    </SidebarHeader>
    {!collapsed && <div className="sidebar-course">
      <span className="sidebar-course-icon"><GraduationCap size={19} /></span>
      <div className="sidebar-course-copy"><strong title={sidebarTitle}>{sidebarTitle}</strong><small title={sidebarDetail}>{sidebarDetail}</small></div>
    </div>}
    <SidebarNav className="classroom-rail-scroll">
      {sections.map(({ label, routes }) => {
        const items = nav.filter(([id]) => routes.includes(id));
        if (!items.length) return null;
        return <SidebarSection key={label} label={t(label)} className="classroom-rail-section">
          {items.map(([id, , name]) => {
            const Glyph = teacher && id === "grades" ? ClipboardCheck : routeIcons[id];
            return <SidebarItem key={id} href={`#${id}`} aria-label={t(name)} active={current === id}
              icon={<Glyph size={18} strokeWidth={1.75} />} onClick={closeMenu}>{t(name)}</SidebarItem>;
          })}
        </SidebarSection>;
      })}
    </SidebarNav>
    <SidebarFooter className="classroom-rail-footer">
      <SidebarItem aria-label={t("Помощь")} icon={<CircleHelp size={18} />} aria-haspopup="dialog"
        onClick={(event) => open("help", null, event)}>{t("Помощь")}</SidebarItem>
      {!registered && <>
      <SidebarItem href="/?account=teacher" icon={<GraduationCap size={18}/>} aria-label={t("Регистрация преподавателя")}>{t("Регистрация преподавателя")}</SidebarItem>
      <SidebarItem href="/?account=login" icon={<ArrowLeftRight size={18}/>} aria-label={t("Войти")}>{t("Войти")}</SidebarItem>
      <SidebarItem aria-label={accountAction} icon={<ArrowLeftRight size={18} />} disabled={switching}
        onClick={() => switchRole(teacher ? "student" : "teacher")}>{accountAction}</SidebarItem>
      </>}
      {!collapsed && !registered && <span className="brand-caption"><i className="demo-indicator" />{t("Демо-кабинет")}</span>}
    </SidebarFooter>
  </>;
}

export function ClassroomSidebar(props: ClassroomSidebarProps) {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(preferenceKey) === "true"; }
    catch { return false; }
  });
  function onCollapsedChange(next: boolean) {
    setCollapsed(next);
    try { localStorage.setItem(preferenceKey, String(next)); } catch { /* The rail still works within the tab. */ }
  }
  return <Sidebar variant={props.mobile ? "default" : "collapsible"} width={240} collapsedWidth={64}
    className="sidebar" aria-label={t("Разделы кабинета")} collapsed={collapsed} onCollapsedChange={onCollapsedChange}>
    <Contents {...props} />
  </Sidebar>;
}
