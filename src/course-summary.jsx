import { t } from './i18n.js';
import { motion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { CountUp, cardV } from './components/ui/dashboard-motion';
import { canSubmitAssignment, isTeacher, isUpcoming } from './classroom.js';

export function CourseSummary({ data }) {
  const { assignments, lessons, materials } = data;
  const teacher = isTeacher(data);
  const pending = teacher
    ? data.submissions.filter(work => work.score == null && !work.returned).length
    : assignments.filter(work => canSubmitAssignment(work)).length;
  const cards = [
    [teacher ? t("На проверке") : t("К выполнению"), pending, teacher ? 'grades' : 'assignments', teacher ? t("Работы учеников") : t("Домашние задания")],
    [t("Предстоящие уроки"), lessons.filter(isUpcoming).length, 'lessons', t("В расписании")],
    [teacher ? t("Задания курса") : t("Получено оценок"), teacher ? assignments.filter(item => !item.archived).length : assignments.filter(a => a.submission?.score != null).length, teacher ? 'assignments' : 'grades', teacher ? t("Опубликовано") : t("Проверенные работы")],
    [t("Материалы"), materials.filter(item => !item.archived).length, 'materials', t("Файлы курса")],
  ];
  return <motion.section className="course-summary" aria-label={t("Курс в цифрах")}
    initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: .07, delayChildren: .08 } } }}>
    {cards.map(([title, value, route, caption]) => <motion.a key={title} href={'#' + route}
      className="course-metric" variants={cardV} whileHover={{ y: -4 }} whileTap={{ scale: .985 }}
      aria-label={title + ' · ' + value}>
      <span className="metric-title">{title}</span><ArrowUpRight className="metric-arrow" size={28} />
      <strong aria-hidden="true"><CountUp value={value} /></strong><small>{caption}</small>
    </motion.a>)}
  </motion.section>;
}
