import { motion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { CountUp, cardV } from './components/ui/dashboard-motion';
import { isTeacher, isUpcoming } from './classroom.js';

export function CourseSummary({ data }) {
  const { assignments, lessons, materials } = data;
  const teacher = isTeacher(data);
  const pending = teacher
    ? data.submissions.filter(work => work.score == null && !work.returned).length
    : assignments.filter(work => !work.submission || work.submission.returned).length;
  const cards = [
    [teacher ? 'На проверке' : 'К выполнению', pending, teacher ? 'grades' : 'assignments', teacher ? 'Работы учеников' : 'Домашние задания'],
    ['Предстоящие уроки', lessons.filter(isUpcoming).length, 'lessons', 'В расписании'],
    [teacher ? 'Задания курса' : 'Получено оценок', teacher ? assignments.length : assignments.filter(a => a.submission?.score != null).length, teacher ? 'assignments' : 'grades', teacher ? 'Опубликовано' : 'Проверенные работы'],
    ['Материалы', materials.length, 'materials', 'Файлы курса'],
  ];
  return <motion.section className="course-summary" aria-label="Курс в цифрах"
    initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: .07, delayChildren: .08 } } }}>
    {cards.map(([title, value, route, caption]) => <motion.a key={title} href={'#' + route}
      className="course-metric" variants={cardV} whileHover={{ y: -4 }} whileTap={{ scale: .985 }}
      aria-label={title + ' · ' + value}>
      <span className="metric-title">{title}</span><ArrowUpRight className="metric-arrow" size={28} />
      <strong aria-hidden="true"><CountUp value={value} /></strong><small>{caption}</small>
    </motion.a>)}
  </motion.section>;
}
