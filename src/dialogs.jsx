import { canDiscard, DialogDraft } from './dialog-draft';
import { t } from './i18n.js';
import { keepDialogOnSelectEscape } from "./components/ui/language-selector-dropdown";
import { AudioPlayer } from './audio-player';
import { CourseDetails, StudentDetails } from './academic-pages';
import { GroupForm, CourseForm, StudentGroupsForm, StudentNameForm } from './academic-forms';
import { Field, MutationForm } from './dialog-form';
import { AudiencePicker } from './course-groups';
import { LocalAudio, VoiceRecorder, isAudioFile } from './audio-homework.jsx';
import { LogoutButton } from './accounts';
import { ProfileAvatar } from './profile-avatar.jsx';
import { useState } from 'react';
import { FileUploadCard } from './components/ui/file-upload-card';
import * as Dialog from '@radix-ui/react-dialog';
import { Icon } from './icons.jsx';
import {
  canSubmitAssignment, enrollmentLabel, groupLabel, dateTimeInput, day, fromAstanaInput, isTeacher, platformName, time,
} from './classroom.js';
import { Button, GradePoints, LessonDate, PlatformBadge, Status, Tile } from './views.jsx';

const formats = '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.txt,.md,.jpg,.jpeg,.png,.webp,.mp3,.m4a,.ogg,.wav,.webm,.mp4';
const acceptedExtensions = new Set(formats.slice(1).split(',.'));
const maxFileSize = 15 * 1024 * 1024;

function validateFile(file) {
  if (!file?.size) return t("Прикрепите файл с содержимым.");
  if (file.size > maxFileSize) return t("Файл должен весить до 15 МБ.");
  const lastDot = file.name.lastIndexOf('.');
  if (lastDot < 0 || !acceptedExtensions.has(file.name.slice(lastDot + 1).toLowerCase())) {
    return t("Выберите документ, изображение, архив, аудио или видео из списка форматов.");
  }
  if (file.name.length > 200) return t("Имя файла должно содержать до 200 символов.");
  return '';
}

function FileDrop({ file, onChange, busy, disabled, progress }) {
  return <FileUploadCard title={t("Файл")} description={t("Документ, изображение, архив, аудио или видео до 15 МБ")}
    accept={formats} file={file} onChange={onChange} validate={validateFile} busy={busy} disabled={disabled} progress={progress} />;
}

function AssignmentForm({ data, assignment, initialAudience, mutate, busy }) {
  const graded = assignment && data.submissions.some(item => item.assignmentId === assignment.id && item.score != null);
  return (
    <MutationForm action={assignment ? t("Сохранить изменения") : t("Опубликовать задание")} busy={busy}
      save={form => mutate(assignment ? `/assignments/${assignment.id}` : '/assignments', {
        ...Object.fromEntries(form),
        dueAt: fromAstanaInput(form.get('dueAt')),
        maxScore: Number(form.get('maxScore')),
        allowRecording: form.has('allowRecording'), strictDeadline: form.has('strictDeadline'),
      }, assignment ? t("Задание обновлено.") : t("Задание опубликовано."), assignment ? 'PUT' : 'POST')}>
      <Field label={t("Название")} name="title" defaultValue={assignment?.title} maxLength={120} required />
      <Field label={t("Модуль")} name="module" defaultValue={assignment?.module} maxLength={80} required />
      <Field label={t("Условие")} name="description" defaultValue={assignment?.description} type="textarea" maxLength={6000} required />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Срок сдачи (Астана)")} name="dueAt" defaultValue={dateTimeInput(assignment?.dueAt)} type="datetime-local" required />
        <Field label={t("Максимальный балл")} name="maxScore" type="number" min="1" max="1000" defaultValue={assignment?.maxScore ?? 100} readOnly={graded} required />
      </div>
      {graded && <p className="muted">{t("Максимальный балл зафиксирован после первой оценки.")}</p>}
      <label className="prep-option"><input type="checkbox" name="allowRecording" defaultChecked={assignment?.allowRecording}/>{t("Разрешить запись с микрофона")}</label>
      <label className="prep-option"><input type="checkbox" name="strictDeadline" defaultChecked={assignment?.strictDeadline}/>{t("Закрыть приём работ после срока сдачи")}</label>
      <AudiencePicker data={data} editing={Boolean(assignment)} initial={assignment ? assignment.audience : initialAudience} />
    </MutationForm>
  );
}

function putFile(form, file) {
  const error = validateFile(file);
  if (error) throw new Error(error);
  form.set('file', file);
  form.set('fileName', file.name);
  return form;
}

function MaterialForm({ data, material, initialAudience, mutate, busy }) {
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(null);
  return (
    <MutationForm action={material ? t("Сохранить изменения") : t("Опубликовать материал")} busy={busy} hasDraft={Boolean(file)}
      save={form => {
        setProgress(null);
        const body = material && !file ? Object.fromEntries(form) : putFile(form, file);
        return mutate(material ? `/materials/${material.id}` : '/materials', body, material ? t("Материал обновлён.") : t("Материал опубликован."), material ? 'PUT' : 'POST', setProgress);
      }}>
      <Field label={t("Название")} name="title" defaultValue={material?.title} maxLength={120} required />
      <Field label={t("Описание")} name="description" defaultValue={material?.description} type="textarea" maxLength={800} />
      {material && <p>{t("Файл «{0}» сохранится, если оставить поле пустым.", material.fileName)}</p>}
      <FileDrop file={file} onChange={setFile} busy={busy} progress={progress} />
      <AudiencePicker data={data} editing={Boolean(material)} initial={material ? material.audience : initialAudience} />
    </MutationForm>
  );
}

function LessonForm({ data, lesson, initialAudience, mutate, busy }) {
  const [platform, setPlatform] = useState(lesson?.platform ?? 'zoom');
  return (
    <MutationForm action={lesson ? t("Сохранить изменения") : t("Назначить урок")} busy={busy}
      save={(form) => mutate(lesson ? `/lessons/${lesson.id}` : '/lessons', {
        ...Object.fromEntries(form),
        startsAt: fromAstanaInput(form.get('startsAt')),
        duration: Number(form.get('duration')),
      }, lesson ? t("Урок обновлён.") : t("Урок добавлен в расписание."), lesson ? 'PUT' : 'POST')}>
      <Field label={t("Название")} name="title" maxLength={120} defaultValue={lesson?.title} required />
      <Field label={t("Описание")} name="description" type="textarea" maxLength={1500} defaultValue={lesson?.description} />
      <Field label={t("Платформа")} name="platform" type="select" value={platform} onChange={(event) => setPlatform(event.target.value)}>
        <option value="zoom">Zoom</option>
        <option value="teams">Microsoft Teams</option>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Начало урока (Астана)")} name="startsAt" type="datetime-local"
          defaultValue={dateTimeInput(lesson?.startsAt)} required />
        <Field label={t("Длительность, мин")} name="duration" type="number" min="5" max="480"
          defaultValue={lesson?.duration ?? 60} required />
      </div>
      <Field label={t("Ссылка на встречу")} name="url" type="url" maxLength={2000} defaultValue={lesson?.url ?? ''}
        placeholder={platform === 'zoom' ? 'https://zoom.us/j/…' : 'https://teams.microsoft.com/…'} required />
      <AudiencePicker data={data} editing={Boolean(lesson)} initial={lesson ? lesson.audience : initialAudience} />
    </MutationForm>
  );
}

function AttachedFile({ submission, historyId }) {
  const path = `/api/submissions/${submission.id}/file`;
  const source = historyId ? `${path}?history=${historyId}` : path;
  return (<>
    {isAudioFile(submission.fileName) && <AudioPlayer preloadWaveform title={submission.fileName} src={source + (historyId ? '&play=1' : '?play=1')} />}
    <a className="attached-file" href={source} download>
      <Icon name="file" size={20} /><span>{submission.fileName}</span><Icon name="download" size={18} />
    </a></>
  );
}

function submissionVersion(work) { return (work?.history?.length || 0) + 1; }

function VersionHistory({ work }) {
  if (!work.history?.length) return null;
  return <details className="dialog-text"><summary>{t("Предыдущие версии ·")} {work.history.length}</summary>
    {work.history.map((past, i) => <section className="notice" key={past.id}>
      <strong>{t("Версия")} {i + 1} · {day(past.submittedAt)}, {time(past.submittedAt)}{past.late && " · " + t("Сдано с опозданием")}</strong>
      <AttachedFile submission={{id: work.id, fileName: past.fileName}} historyId={past.id} />
      {past.comment && <p>{t("Комментарий ученика ·")} {past.comment}</p>}
      {past.feedback && <p>{t("На доработку ·")} {past.feedback}</p>}
    </section>)}
  </details>;
}

function GradeForm({ submission, assignment, mutate, busy }) {
  const [revisionSelected, setReturning] = useState(false);
  const revisionsOpen = canSubmitAssignment(assignment);
  const returning = revisionsOpen && revisionSelected;
  return <>
    {submission.late && <span className="status warm">{t("Сдано с опозданием")}</span>}
    <AttachedFile submission={submission} />
    <VersionHistory work={submission} />
    {submission.comment && <div className="notice"><strong>{t("Комментарий ученика")}</strong><p>{submission.comment}</p></div>}
    {submission.returned ? <div className="notice"><strong>{t("На доработке у ученика")}</strong><p>{submission.feedback}</p></div> : <>
      {submission.score == null && revisionsOpen && <div className="filter-tabs" aria-label={t("Решение преподавателя")}>
        <button type="button" className={`filter-tab ${!returning ? 'active' : ''}`} aria-pressed={!returning} disabled={busy} onClick={() => setReturning(false)}>{t("Выставить оценку")}</button>
        <button type="button" className={`filter-tab ${returning ? 'active' : ''}`} aria-pressed={returning} disabled={busy} onClick={() => setReturning(true)}>{t("Вернуть на доработку")}</button>
      </div>}
      <MutationForm action={returning ? t("Отправить на доработку") : t("Сохранить оценку")} busy={busy} save={form =>
        mutate(`/submissions/${submission.id}/${returning ? 'return' : 'grade'}`, {
          version: submissionVersion(submission), feedback: form.get('feedback'),
          ...(returning ? {} : {score: Number(form.get('score'))}),
        }, returning ? t("Работа возвращена ученику.") : t("Оценка опубликована."))}>
        {!returning && <Field label={t("Оценка из {0}", assignment.maxScore)} name="score" type="number" min="0" max={assignment.maxScore}
          defaultValue={submission.score ?? undefined} required />}
        <Field label={returning ? t("Что нужно исправить") : t("Комментарий преподавателя")} name="feedback" type="textarea"
          required={returning} maxLength={4000} defaultValue={submission.feedback ?? ''} />
      </MutationForm>
    </>}
  </>;
}

function AssignmentDetails({ assignment, teacher, submissions, mutate, busy, open }) {
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(null);
  const [recording, setRecording] = useState(false);
  const submission = assignment.submission;
  const graded = submission?.score != null;
  const deadlineClosed = assignment.strictDeadline && Date.parse(assignment.dueAt) < Date.now();
  let deadlineNote = t("Работы после срока принимаются с отметкой об опоздании.");
  if (assignment.strictDeadline) deadlineNote = deadlineClosed ? t("Срок сдачи истёк. Приём работ закрыт.") : t("После срока сдачи приём работ закроется.");
  return (
    <>
      <div className="lesson-meta">
        <span><Icon name="calendar" size={17} />{t("до")} {day(assignment.dueAt)}, {time(assignment.dueAt)}</span>
        <span><Icon name="grade" size={17} />{assignment.maxScore} {t("баллов")}</span>
        {!teacher && <Status assignment={assignment} />}
      </div>
      <div className="dialog-text">
        <h3>{t("Условие задания")}</h3>
        <p>{assignment.description}</p>
        {!assignment.historyOnly && !assignment.archived && !graded && (teacher || !deadlineClosed) &&
          <p className="muted">{deadlineNote}</p>}
      </div>
      {teacher ? (
        <div className="dialog-text">
          {assignment.archived ? <span className="status">{t("Снято с публикации")}</span> : <div className="dialog-actions">
            <Button symbol="edit" onClick={event => open('assignment-form', assignment.id, event)}>{t("Редактировать")}</Button>
            <Button onClick={event => open('withdraw-assignment', assignment.id, event)}>{t("Снять с публикации")}</Button>
          </div>}
          <h3>{t("Работы учеников")}</h3>
          {submissions.length ? submissions.map((item) => (
            <button type="button" className="search-result" key={item.id}
              onClick={(event) => open('grade-form', item.id, event)}>
              <Tile symbol="review" tone="blue" />
              <span className="row-copy"><strong>{item.studentName}</strong><small>{day(item.submittedAt)}{item.late && " · " + t("Сдано с опозданием")}</small></span>
              {item.score != null ? <GradePoints score={item.score} maxScore={assignment.maxScore} />
                : <Icon name="chevron" size={17} />}
            </button>
          )) : <p className="muted">{t("Ученики ещё не отправили работы.")}</p>}
        </div>
      ) : (
        <>
          {assignment.historyOnly && <p className="notice">{t("Работа сохранена в истории. Повторная сдача закрыта.")}</p>}
          {submission && (
            <div className="dialog-text">
              <h3>{t("Отправленная работа · версия")} {submissionVersion(submission)}</h3>
              <AttachedFile submission={submission} />
              {submission.comment && <p>{submission.comment}</p>}
              <VersionHistory work={submission} />
              {submission.returned && <div className="notice"><strong>{t("Что нужно исправить")}</strong><p>{submission.feedback}</p></div>}
            </div>
          )}
          {graded ? (
            <div className="notice">
              <strong>{t("Оценка преподавателя")}</strong>
              <GradePoints score={submission.score} maxScore={assignment.maxScore} />
              {submission.feedback && <p>{submission.feedback}</p>}
            </div>
          ) : assignment.historyOnly ? null : deadlineClosed ? (
            <p className="notice">{t("Срок сдачи истёк. Приём работ закрыт.")}</p>
          ) : (
            <MutationForm action={submission?.returned ? t("Отправить исправленную версию") : submission ? t("Заменить работу") : t("Отправить работу")} busy={busy || recording} hasDraft={Boolean(file || recording)}
              save={form => {
                setProgress(null);
                form.set('version', String(submission ? submissionVersion(submission) : 0));
                if (submission?.returned) form.set('returnedAt', submission.gradedAt);
                return mutate(`/assignments/${assignment.id}/submit`, putFile(form, file), t("Работа отправлена на проверку."), 'POST', setProgress);
              }}>
              {assignment.allowRecording && <VoiceRecorder onFile={setFile} onActive={setRecording} />}
              <FileDrop file={file} onChange={setFile} busy={busy} disabled={recording} progress={progress} />
              {file && isAudioFile(file.name) && <LocalAudio file={file} />}
              <Field label={t("Комментарий к работе")} name="comment" type="textarea" maxLength={1200}
                defaultValue={submission?.comment ?? ''} placeholder={t("По желанию")} />
            </MutationForm>
          )}
        </>
      )}
    </>
  );
}

function PreparationForm({ lesson, materials, mutate, busy }) {
  return <MutationForm action={t("Сохранить материалы")} busy={busy}
    save={form => mutate(`/lessons/${lesson.id}/materials`, {materialIds: form.getAll('material').map(Number)}, t("Материалы урока сохранены."), 'PUT')}>
    {materials.length ? materials.map(item => <label key={item.id} className="prep-option">
      <input type="checkbox" name="material" value={item.id} defaultChecked={lesson.materialIds?.includes(item.id)} />
      <span>{item.title}<small>{item.fileName}</small></span>
    </label>) : <p className="muted">{t("Сначала добавьте файл в материалы курса.")}</p>}
  </MutationForm>;
}

function LessonDetails({ lesson, open, teacher }) {
  if (lesson.archived) return <p className="notice">{t("Урок отменён.")}</p>;
  return (
    <>
      <div className="lesson-meta"><LessonDate lesson={lesson} /><PlatformBadge platform={lesson.platform} /></div>
      {lesson.description && <div className="dialog-text"><p>{lesson.description}</p></div>}
      {teacher && <Button onClick={event => open('lesson-materials', lesson.id, event)}>{t("Материалы для подготовки")}</Button>}
      {lesson.assignmentId && <section className="dialog-text">
        <h3>{t("Практика четырёх тонов")}</h3>
        <p>{t("Прослушайте слоги, затем запишите своё произношение.")}</p>
        <div className="tone-examples">{[['妈', 'mā'], ['麻', 'má'], ['马', 'mǎ'], ['骂', 'mà']].map(([word, pinyin], index) =>
          <AudioPlayer preloadWaveform key={word} title={word + " · " + pinyin}
            src={`/assets/tones/ma${index + 1}.m4a`} />)}</div>
        <Button kind="primary" onClick={event => open('assignment', lesson.assignmentId, event)}>
          {teacher ? t("Открыть работы учеников") : t("Перейти к заданию")}</Button>
      </section>}
      {lesson.url ? (
        <div className="dialog-actions">
          <a className="button primary" href={lesson.url} target="_blank" rel="noopener noreferrer">
            <Icon name="external" size={17} />{t("Подключиться")}</a>
        </div>
      ) : <div className="notice"><p>{t("Ссылка появится после публикации преподавателем.")}</p></div>}
    </>
  );
}

function Account({ data, switchRole, switching, roleError }) {
  const teacher = isTeacher(data);
  return (
    <>
      <div className="account-profile">
        <ProfileAvatar user={data.user} className="avatar" />
        <span className="row-copy"><strong>{data.user.name}</strong><small>{teacher ? t("Преподаватель") : t("Ученик")}</small></span>
      </div>
      {!teacher && <div className="notice"><strong>{t("Формат занятий")}</strong>{data.enrollment.groups?.length
        ? data.enrollment.groups.map(group => <p key={group.id}>{[groupLabel(group.name), group.level, group.topic].filter(Boolean).join(' · ')}</p>)
        : <p>{enrollmentLabel(data.enrollment)}</p>}</div>}
      {roleError && <p className="form-error" role="alert">{roleError}</p>}
      <div className="dialog-actions">
        {data.user.registered ? <LogoutButton/> : <>
        <a className="button primary" href="/?account=teacher">{t("Регистрация преподавателя")}</a>
        <a className="button secondary" href="/?account=login">{t("Войти")}</a>
        <Button symbol="switch" disabled={switching} onClick={() => switchRole(teacher ? 'student' : 'teacher')}>
          {switching ? t("Переключаем…") : teacher ? t("Кабинет ученика") : t("Кабинет преподавателя")}
        </Button>
        </>}
      </div>
    </>
  );
}

function Help({ close }) {
  return (
    <div className="dialog-text">
      <h3>{t("Сдача домашнего задания")}</h3>
      <p>{t("Откройте задание, прикрепите файл до 15 МБ и нажмите «Отправить работу». До проверки файл можно заменить.")}</p>
      <h3>{t("Подключение к уроку")}</h3>
      <p>{t("В расписании нажмите «Подключиться», когда преподаватель опубликует ссылку. Время указано по Астане.")}</p>
      <div className="dialog-actions"><a className="button secondary" href="#lessons" onClick={close}>{t("Открыть расписание")}</a></div>
    </div>
  );
}

function dialogParts(dialog, data, actions, liveData) {
  const { kind, id, initialAudience } = dialog;
  const teacher = isTeacher(data);
  switch (kind) {
    case 'feedback': {
      const assignment = data.assignments.find(item => item.id === id);
      const work = assignment?.submission;
      if (teacher || !work?.gradedAt) break;
      return [assignment.title, work.returned ? t("Нужна доработка") : t("Результат проверки"), <>
        {!work.returned && <GradePoints score={work.score} maxScore={assignment.maxScore} />}
        <div className="notice"><strong>{t("Комментарий преподавателя")}</strong>
          <p>{work.feedback || t("Преподаватель выставил балл без комментария.")}</p></div>
        <AttachedFile submission={work} />
        <Button onClick={event => actions.open('assignment', id, event)}>{work.returned && canSubmitAssignment(assignment) ? t("Исправить работу") : t("Открыть задание")}</Button>
      </>];
    }
    case 'assignment': {
      const assignment = data.assignments.find((item) => item.id === id);
      if (!assignment) break;
      return [assignment.title, assignment.module,
        <AssignmentDetails assignment={assignment} teacher={teacher} {...actions}
          submissions={data.submissions.filter((item) => item.assignmentId === id)} />];
    }
    case 'lesson': {
      const lesson = data.lessons.find((item) => item.id === id);
      if (!lesson) break;
      return [lesson.title, t("{0} · время по Астане", platformName(lesson.platform)), <LessonDetails lesson={lesson} open={actions.open} teacher={teacher} />];
    }
    case 'assignment-form': {
      const assignment = data.assignments.find(item => item.id === id);
      if (!teacher || (id != null && (!assignment || assignment.archived))) break;
      return [assignment ? t("Редактировать задание") : t("Создать задание"), t("Укажите срок сдачи и получателей."),
        <AssignmentForm assignment={assignment} initialAudience={initialAudience} data={liveData} {...actions} />];
    }
    case 'material-form': {
      const material = data.materials.find(item => item.id === id);
      if (!teacher || (id != null && (!material || material.archived))) break;
      return [material ? t("Редактировать материал") : t("Добавить материал"), t("Файл появится в материалах курса."),
        <MaterialForm material={material} initialAudience={initialAudience} data={liveData} {...actions} />];
    }
    case 'withdraw-assignment':
    case 'withdraw-material':
    case 'cancel-lesson': {
      if (!teacher) break;
      const lesson = kind === 'cancel-lesson';
      const table = lesson ? 'lessons' : kind === 'withdraw-material' ? 'materials' : 'assignments';
      const item = data[table].find(entry => entry.id === id);
      if (!item || item.archived) break;
      const label = lesson ? t("Отменить урок") : t("Снять с публикации");
      const message = lesson ? t("Урок отменён.") : t("Публикация снята.");
      return [label, item.title, <MutationForm action={label} busy={actions.busy}
        save={() => actions.mutate(`/${table}/${id}`, undefined, message, 'DELETE')}>
        <p>{lesson ? t("Урок исчезнет из расписания учеников.") : table === 'materials'
          ? t("Ученики потеряют доступ к материалу.") : t("Приём работ закроется. Сданные работы и оценки останутся в истории.")}</p>
      </MutationForm>];
    }
    case 'lesson-materials': {
      const lesson = data.lessons.find(item => item.id === id);
      if (!teacher || !lesson || lesson.archived) break;
      return [t("Материалы для подготовки"), lesson.title, <PreparationForm lesson={lesson} materials={liveData.materials.filter(item => !item.archived)} {...actions} />];
    }
    case 'lesson-form': {
      if (!teacher) break;
      const lesson = data.lessons.find((item) => item.id === id);
      if (id != null && (!lesson || lesson.archived)) break;
      return [lesson ? t("Редактировать урок") : t("Назначить урок"), t("Время начала указывается по Астане."),
        <LessonForm initialAudience={initialAudience} data={liveData} lesson={lesson} {...actions} />];
    }
    case 'grade-form': {
      const submission = data.submissions.find((item) => item.id === id);
      const assignment = data.assignments.find((item) => item.id === submission?.assignmentId);
      if (!assignment) break;
      return [assignment.title, `${submission.studentName} · ${day(submission.submittedAt)}`,
        <GradeForm key={submissionVersion(submission)} submission={submission} assignment={assignment} {...actions} />];
    }
    case 'group-form': {
      if (!teacher) break;
      const group = data.groups?.find(g => g.id === id);
      if (id != null && !group) break;
      return [group ? t("Редактировать группу") : t("Создать группу"), t("Настройки и участники группы."),
        <GroupForm group={group} data={liveData} {...actions} />];
    }
    case 'course-form': {
      if (!teacher) break;
      const course = data.courses?.find(c => c.id === id);
      if (id != null && !course) break;
      return [course ? t("Редактировать курс") : t("Создать курс"), t("Программа курса и состав участников."),
        <CourseForm course={course} data={liveData} {...actions} />];
    }
    case 'course': {
      const course = data.courses?.find(c => c.id === id);
      if (!course) break;
      return [course.name, t("Учебный курс"), <CourseDetails course={course} data={data} open={actions.open} />];
    }
    case 'student':
    case 'student-name':
    case 'student-groups': {
      const student = data.students?.find(s => s.studentId === id);
      if (!teacher || !student) break;
      if (kind === 'student-name') return [t("Исправить имя ученика"), student.studentName,
        <StudentNameForm student={student} {...actions} />];
      if (kind === 'student-groups') return [t("Группы ученика"), student.studentName,
        <StudentGroupsForm student={student} data={liveData} {...actions} />];
      return [student.studentName, t("Профиль ученика"), <StudentDetails student={student} data={data} open={actions.open} />];
    }
    case 'account':
      return [t("Профиль"), data.user.registered ? t("Личный кабинет EduBright.") : t("Демонстрационный кабинет EduBright."), <Account data={data} {...actions} />];
    case 'help':
      return [t("Помощь"), t("Как пользоваться кабинетом EduBright."), <Help {...actions} />];
    default:
      break;
  }
  return [t("Запись недоступна"), t("Обновите страницу и попробуйте снова."), null];
}

export function ClassroomDialog({ dialog, data, restoreFocus, draftCheck, ...actions }) {
  if (!dialog) return null;
  function requestClose() {
    if (!actions.busy && !actions.switching && canDiscard(draftCheck)) actions.close();
  }
  const [title, description, body] = dialogParts(dialog, dialog.data, {
    ...actions, close: requestClose, open: (...args) => { if (canDiscard(draftCheck)) actions.open(...args); },
  }, data);
  const blockWhileSaving = (event) => {
    if (actions.busy || actions.switching) event.preventDefault();
  };

  return (
    <Dialog.Root open onOpenChange={(nextOpen) => { if (!nextOpen) requestClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content" key={`${dialog.kind}:${dialog.id ?? ''}`}
          onEscapeKeyDown={event => { keepDialogOnSelectEscape(event); blockWhileSaving(event); }} onPointerDownOutside={blockWhileSaving}
          onOpenAutoFocus={(event) => {
            const input = event.currentTarget.querySelector('[data-dialog-focus]');
            if (input) {
              event.preventDefault();
              input.focus();
            }
          }}
          onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
          <div className="dialog-heading">
            <Dialog.Title className="dialog-title">{title}</Dialog.Title>
            <Dialog.Description className="dialog-description">{description}</Dialog.Description>
          </div>
          <Dialog.Close asChild>
            <button type="button" className="icon-button dialog-close" aria-label={t("Закрыть")}
              disabled={actions.busy || actions.switching}><Icon name="close" size={20} /></button>
          </Dialog.Close>
          <div className="dialog-main"><DialogDraft.Provider value={draftCheck}>{body}</DialogDraft.Provider></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
