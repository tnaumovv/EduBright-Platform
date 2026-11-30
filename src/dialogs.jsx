import { LocalAudio, VoiceRecorder, isAudioFile } from './audio-homework.jsx';
import { ProfileAvatar } from './profile-avatar.jsx';
import { useEffect, useId, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Icon } from './icons.jsx';
import {
  dateTimeInput, day, fromAstanaInput, reviewedAssignments, isTeacher, platformName, request, time,
} from './classroom.js';
import { Button, GradePoints, LessonDate, PlatformBadge, Status, Tile } from './views.jsx';

const formats = '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.txt,.md,.jpg,.jpeg,.png,.webp,.mp3,.m4a,.ogg,.wav,.webm,.mp4';
const acceptedExtensions = new Set(formats.slice(1).split(',.'));
const maxFileSize = 15 * 1024 * 1024;

function validateFile(file) {
  if (!file?.size) return 'Прикрепите файл с содержимым.';
  if (file.size > maxFileSize) return 'Файл должен весить до 15 МБ.';
  const lastDot = file.name.lastIndexOf('.');
  if (lastDot < 0 || !acceptedExtensions.has(file.name.slice(lastDot + 1).toLowerCase())) {
    return 'Выберите документ, изображение, архив, аудио или видео из списка форматов.';
  }
  if (file.name.length > 200) return 'Имя файла должно содержать до 200 символов.';
  return '';
}

function FileDrop({ file, onChange }) {
  const input = useRef(null);
  const helpId = useId();
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState('');

  function choose(files) {
    const selected = files[0];
    if (!selected) return;
    const error = files.length === 1 ? validateFile(selected) : 'Прикрепите один файл.';
    onChange(error ? null : selected);
    setFileError(error);
  }

  return (
    <div className="field">
      <span>Файл</span>
      <input type="file" name="file" accept={formats} ref={input} className="sr-only" tabIndex={-1}
        aria-label="Файл" onChange={(event) => {
          choose(event.currentTarget.files);
          event.currentTarget.value = '';
        }} />
      <button className="file-drop" data-dragging={dragging} type="button" aria-describedby={helpId}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          choose(event.dataTransfer.files);
        }}>
        <Icon name="upload" size={22} />
        <strong>{file ? file.name : 'Выберите или перетащите файл'}</strong>
        <small id={helpId}>Документ, изображение, архив, аудио или видео до 15 МБ</small>
      </button>
      {fileError && <p className="form-error" role="alert">{fileError}</p>}
    </div>
  );
}

function Field({ label, name, type = 'text', children, ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      {type === 'textarea' ? <textarea name={name} rows={4} {...props} />
        : type === 'select' ? <select name={name} {...props}>{children}</select>
          : <input name={name} type={type} {...props} />}
    </label>
  );
}

function FormActions({ action, pending, error }) {
  return (
    <>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <Dialog.Close asChild><Button disabled={pending}>Отмена</Button></Dialog.Close>
        <Button kind="primary" type="submit" disabled={pending}>{pending ? 'Сохраняем…' : action}</Button>
      </div>
    </>
  );
}

function MutationForm({ action, busy, children, save }) {
  const [error, setError] = useState('');
  const submitted = useRef(false);

  async function submit(event) {
    event.preventDefault();
    if (submitted.current || busy) return;
    submitted.current = true;
    setError('');
    try {
      await save(new FormData(event.currentTarget));
    } catch (issue) {
      setError(issue.message || 'Не удалось сохранить изменения. Попробуйте ещё раз.');
    } finally {
      submitted.current = false;
    }
  }

  return (
    <form className="form-stack" onSubmit={submit} aria-busy={busy}>
      {children}
      <FormActions action={action} pending={busy} error={error} />
    </form>
  );
}

function AssignmentForm({ mutate, busy }) {
  return (
    <MutationForm action="Опубликовать задание" busy={busy} save={(form) => mutate('/assignments', {
      ...Object.fromEntries(form),
      dueAt: fromAstanaInput(form.get('dueAt')),
      maxScore: Number(form.get('maxScore')),
    }, 'Задание опубликовано.')}>
      <Field label="Название" name="title" maxLength={120} required />
      <Field label="Модуль" name="module" maxLength={80} required />
      <Field label="Условие" name="description" type="textarea" maxLength={6000} required />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Срок сдачи (Астана)" name="dueAt" type="datetime-local" required />
        <Field label="Максимальный балл" name="maxScore" type="number" min="1" max="1000" defaultValue={100} required />
      </div>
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

function MaterialForm({ mutate, busy }) {
  const [file, setFile] = useState(null);
  return (
    <MutationForm action="Опубликовать материал" busy={busy}
      save={(form) => mutate('/materials', putFile(form, file), 'Материал опубликован.')}>
      <Field label="Название" name="title" maxLength={120} required />
      <Field label="Описание" name="description" type="textarea" maxLength={800} />
      <FileDrop file={file} onChange={setFile} />
    </MutationForm>
  );
}

function LessonForm({ lesson, mutate, busy }) {
  const [platform, setPlatform] = useState(lesson?.platform ?? 'zoom');
  return (
    <MutationForm action={lesson ? 'Сохранить изменения' : 'Назначить урок'} busy={busy}
      save={(form) => mutate(lesson ? `/lessons/${lesson.id}` : '/lessons', {
        ...Object.fromEntries(form),
        startsAt: fromAstanaInput(form.get('startsAt')),
        duration: Number(form.get('duration')),
      }, lesson ? 'Урок обновлён.' : 'Урок добавлен в расписание.', lesson ? 'PUT' : 'POST')}>
      <Field label="Название" name="title" maxLength={120} defaultValue={lesson?.title} required />
      <Field label="Описание" name="description" type="textarea" maxLength={1500} defaultValue={lesson?.description} />
      <Field label="Платформа" name="platform" type="select" value={platform} onChange={(event) => setPlatform(event.target.value)}>
        <option value="zoom">Zoom</option>
        <option value="teams">Microsoft Teams</option>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Начало урока (Астана)" name="startsAt" type="datetime-local"
          defaultValue={dateTimeInput(lesson?.startsAt)} required />
        <Field label="Длительность, мин" name="duration" type="number" min="5" max="480"
          defaultValue={lesson?.duration ?? 60} required />
      </div>
      <Field label="Ссылка на встречу" name="url" type="url" maxLength={2000} defaultValue={lesson?.url ?? ''}
        placeholder={platform === 'zoom' ? 'https://zoom.us/j/…' : 'https://teams.microsoft.com/…'} required />
    </MutationForm>
  );
}

function AttachedFile({ submission, historyId }) {
  const path = `/api/submissions/${submission.id}/file`;
  const source = historyId ? `${path}?history=${historyId}` : path;
  return (<>
    {isAudioFile(submission.fileName) && <audio className="submission-audio" controls preload="metadata" aria-label="Прослушать работу" src={source + (historyId ? '&play=1' : '?play=1')} />}
    <a className="attached-file" href={source} download>
      <Icon name="file" size={20} /><span>{submission.fileName}</span><Icon name="download" size={18} />
    </a></>
  );
}

function submissionVersion(work) { return (work?.history?.length || 0) + 1; }

function VersionHistory({ work }) {
  if (!work.history?.length) return null;
  return <details className="dialog-text"><summary>Предыдущие версии · {work.history.length}</summary>
    {work.history.map((past, i) => <section className="notice" key={past.id}>
      <strong>Версия {i + 1} · {day(past.submittedAt)}, {time(past.submittedAt)}</strong>
      <AttachedFile submission={{id: work.id, fileName: past.fileName}} historyId={past.id} />
      {past.comment && <p>Комментарий ученика · {past.comment}</p>}
      {past.feedback && <p>На доработку · {past.feedback}</p>}
    </section>)}
  </details>;
}

function GradeForm({ submission, assignment, mutate, busy }) {
  const [returning, setReturning] = useState(false);
  return <>
    <AttachedFile submission={submission} />
    <VersionHistory work={submission} />
    {submission.comment && <div className="notice"><strong>Комментарий ученика</strong><p>{submission.comment}</p></div>}
    {submission.returned ? <div className="notice"><strong>На доработке у ученика</strong><p>{submission.feedback}</p></div> : <>
      {submission.score == null && <div className="filter-tabs" aria-label="Решение преподавателя">
        <button type="button" className={`filter-tab ${!returning ? 'active' : ''}`} aria-pressed={!returning} disabled={busy} onClick={() => setReturning(false)}>Выставить оценку</button>
        <button type="button" className={`filter-tab ${returning ? 'active' : ''}`} aria-pressed={returning} disabled={busy} onClick={() => setReturning(true)}>Вернуть на доработку</button>
      </div>}
      <MutationForm action={returning ? 'Отправить на доработку' : 'Сохранить оценку'} busy={busy} save={form =>
        mutate(`/submissions/${submission.id}/${returning ? 'return' : 'grade'}`, {
          version: submissionVersion(submission), feedback: form.get('feedback'),
          ...(returning ? {} : {score: Number(form.get('score'))}),
        }, returning ? 'Работа возвращена ученику.' : 'Оценка опубликована.')}>
        {!returning && <Field label={`Оценка из ${assignment.maxScore}`} name="score" type="number" min="0" max={assignment.maxScore}
          defaultValue={submission.score ?? undefined} required />}
        <Field label={returning ? 'Что нужно исправить' : 'Комментарий преподавателя'} name="feedback" type="textarea"
          required={returning} maxLength={4000} defaultValue={submission.feedback ?? ''} />
      </MutationForm>
    </>}
  </>;
}

function AssignmentDetails({ assignment, toneLesson, teacher, submissions, mutate, busy, open }) {
  const [file, setFile] = useState(null);
  const [recording, setRecording] = useState(false);
  const submission = assignment.submission;
  const graded = submission?.score != null;
  return (
    <>
      <div className="lesson-meta">
        <span><Icon name="calendar" size={17} />до {day(assignment.dueAt)}, {time(assignment.dueAt)}</span>
        <span><Icon name="grade" size={17} />{assignment.maxScore} баллов</span>
        {!teacher && <Status assignment={assignment} />}
      </div>
      <div className="dialog-text">
        <h3>Условие задания</h3>
        <p>{assignment.description}</p>
      </div>
      {teacher ? (
        <div className="dialog-text">
          <h3>Работы учеников</h3>
          {submissions.length ? submissions.map((item) => (
            <button type="button" className="search-result" key={item.id}
              onClick={(event) => open('grade-form', item.id, event)}>
              <Tile symbol="review" tone="blue" />
              <span className="row-copy"><strong>{item.studentName}</strong><small>{day(item.submittedAt)}</small></span>
              {item.score != null ? <GradePoints score={item.score} maxScore={assignment.maxScore} />
                : <Icon name="chevron" size={17} />}
            </button>
          )) : <p className="muted">Ученики ещё не отправили работы.</p>}
        </div>
      ) : (
        <>
          {submission && (
            <div className="dialog-text">
              <h3>Отправленная работа · версия {submissionVersion(submission)}</h3>
              <AttachedFile submission={submission} />
              {submission.comment && <p>{submission.comment}</p>}
              <VersionHistory work={submission} />
              {submission.returned && <div className="notice"><strong>Что нужно исправить</strong><p>{submission.feedback}</p></div>}
            </div>
          )}
          {graded ? (
            <div className="notice">
              <strong>Оценка преподавателя</strong>
              <GradePoints score={submission.score} maxScore={assignment.maxScore} />
              {submission.feedback && <p>{submission.feedback}</p>}
            </div>
          ) : (
            <MutationForm action={submission?.returned ? 'Отправить исправленную версию' : submission ? 'Заменить работу' : 'Отправить работу'} busy={busy || recording}
              save={form => {
                form.set('version', String(submission ? submissionVersion(submission) : 0));
                if (submission?.returned) form.set('returnedAt', submission.gradedAt);
                return mutate(`/assignments/${assignment.id}/submit`, putFile(form, file), 'Работа отправлена на проверку.');
              }}>
              {toneLesson && <VoiceRecorder onFile={setFile} onActive={setRecording} />}
              <fieldset disabled={recording || busy}><FileDrop file={file} onChange={setFile} /></fieldset>
              {file && isAudioFile(file.name) && <LocalAudio file={file} />}
              <Field label="Комментарий к работе" name="comment" type="textarea" maxLength={1200}
                defaultValue={submission?.comment ?? ''} placeholder="По желанию" />
            </MutationForm>
          )}
        </>
      )}
    </>
  );
}

function PreparationForm({ lesson, materials, mutate, busy }) {
  return <MutationForm action="Сохранить материалы" busy={busy}
    save={form => mutate(`/lessons/${lesson.id}/materials`, {materialIds: form.getAll('material').map(Number)}, 'Материалы урока сохранены.', 'PUT')}>
    {materials.length ? materials.map(item => <label key={item.id} className="prep-option">
      <input type="checkbox" name="material" value={item.id} defaultChecked={lesson.materialIds?.includes(item.id)} />
      <span>{item.title}<small>{item.fileName}</small></span>
    </label>) : <p className="muted">Сначала добавьте файл в материалы курса.</p>}
  </MutationForm>;
}

function LessonDetails({ lesson, open, teacher }) {
  return (
    <>
      <div className="lesson-meta"><LessonDate lesson={lesson} /><PlatformBadge platform={lesson.platform} /></div>
      {lesson.description && <div className="dialog-text"><p>{lesson.description}</p></div>}
      {teacher && <Button onClick={event => open('lesson-materials', lesson.id, event)}>Материалы для подготовки</Button>}
      {lesson.assignmentId && <section className="dialog-text">
        <h3>Практика четырёх тонов</h3>
        <p>Прослушайте слоги, затем запишите своё произношение.</p>
        <div className="tone-examples">{[['妈', 'mā'], ['麻', 'má'], ['马', 'mǎ'], ['骂', 'mà']].map(([word, pinyin], index) =>
          <div key={word}><strong lang="zh">{word} · {pinyin}</strong><audio controls preload="none" aria-label={pinyin}
            src={`/assets/tones/ma${index + 1}.m4a`} /></div>)}</div>
        <Button kind="primary" onClick={event => open('assignment', lesson.assignmentId, event)}>
          {teacher ? 'Открыть работы учеников' : 'Перейти к заданию'}</Button>
      </section>}
      {lesson.url ? (
        <div className="dialog-actions">
          <a className="button primary" href={lesson.url} target="_blank" rel="noopener noreferrer">
            <Icon name="external" size={17} />Подключиться
          </a>
        </div>
      ) : <div className="notice"><p>Ссылка появится после публикации преподавателем.</p></div>}
    </>
  );
}

function Search({ data, open, close }) {
  const [books, setBooks] = useState([]);
  useEffect(() => {
    let active = true;
    request('/books').then((items) => { if (active) setBooks(items); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const [query, setQuery] = useState('');
  const normalized = query.trim().toLocaleLowerCase('ru-RU');
  const results = normalized ? [
    ...data.assignments.map((item) => ({ ...item, label: 'Домашнее задание', kind: 'assignment', symbol: 'assignment', tone: 'rose' })),
    ...books.map((item) => ({ ...item, label: 'Книга · ' + item.level, kind: 'book', symbol: 'book', tone: 'green' })),
    ...data.materials.map((item) => ({ ...item, label: 'Материал курса', kind: 'material', symbol: 'file', tone: 'blue' })),
    ...data.lessons.map((item) => ({ ...item, label: 'Онлайн-урок', kind: 'lesson', symbol: 'video', tone: 'rose' })),
  ].filter((item) => [item.title, item.module, item.description, item.fileName].filter(Boolean).join(' ')
    .toLocaleLowerCase('ru-RU').includes(normalized)) : [];

  return (
    <>
      <label className="search-box">
        <Icon name="search" size={20} />
        <span className="sr-only">Поиск по курсу</span>
        <input type="search" placeholder="Например, тоны" value={query} data-dialog-focus
          onChange={(event) => setQuery(event.target.value)} />
      </label>
      {normalized && !results.length && <p className="muted" role="status">Ничего не найдено.</p>}
      <div className="search-results">
        {results.map((item) => {
          const contents = (
            <><Tile symbol={item.symbol} tone={item.tone} />
              <span className="row-copy"><strong>{item.title}</strong><small>{item.label}</small></span>
              <Icon name={item.kind === 'material' ? 'download' : 'chevron'} size={18} /></>
          );
          if (item.kind === 'book') return <a key={`book:${item.id}`} href={`#books/${item.id}`} onClick={close} className="search-result">{contents}</a>;
          return item.kind === 'material' ? (
            <a key={`material:${item.id}`} href={`/api/materials/${item.id}/file`} download className="search-result">{contents}</a>
          ) : (
            <button key={`${item.kind}:${item.id}`} className="search-result" type="button"
              onClick={(event) => open(item.kind, item.id, event)}>{contents}</button>
          );
        })}
      </div>
    </>
  );
}

function Notifications({ data, open }) {
  const teacher = isTeacher(data);
  const items = teacher ? data.submissions.filter((item) => item.score == null && !item.returned) : reviewedAssignments(data.assignments);
  return items.length ? (
    <div className="search-results">
      {items.map((item) => {
        const assignment = teacher ? data.assignments.find((entry) => entry.id === item.assignmentId) : item;
        return (
          <button className="search-result" type="button" key={item.id}
            onClick={(event) => open(teacher ? 'grade-form' : 'feedback', item.id, event)}>
            <Tile symbol={teacher ? 'review' : 'grade'} tone={teacher ? 'blue' : 'green'} />
            <span className="row-copy">
              <strong>{assignment.title}</strong>
              <small>{teacher ? `${item.studentName} · ${day(item.submittedAt)}` : `${item.submission.returned ? 'Нужна доработка · ' : ''}${item.submission.feedbackRead ? 'Просмотрено' : 'Новое'} · ${day(item.submission.gradedAt)}`}</small>
            </span>
            <Icon name="chevron" size={18} />
          </button>
        );
      })}
    </div>
  ) : <p className="muted">Уведомлений пока нет.</p>;
}

function EnrollmentForm({ data, mutate, busy }) {
  const enrollment = data.enrollment;
  const [mode, setMode] = useState(enrollment.mode);
  return (
    <MutationForm action="Сохранить формат" busy={busy} save={(form) => mutate('/enrollment', {
      studentId: enrollment.studentId, mode, groupName: form.get('groupName') || '',
    }, 'Формат занятий сохранён.', 'PUT')}>
      <Field label="Формат занятий" type="select" name="mode" value={mode} onChange={(event) => setMode(event.target.value)}>
        <option value="group">В группе</option><option value="individual">Индивидуально</option>
      </Field>
      {mode === 'group' && <Field label="Название группы" name="groupName" required maxLength={80} defaultValue={enrollment.groupName} />}
    </MutationForm>
  );
}

function Account({ data, switchRole, switching, roleError }) {
  const teacher = isTeacher(data);
  return (
    <>
      <div className="account-profile">
        <ProfileAvatar user={data.user} className="avatar" />
        <span className="row-copy"><strong>{data.user.name}</strong><small>{teacher ? 'Преподаватель' : 'Ученик'}</small></span>
      </div>
      {!teacher && <div className="notice"><strong>Формат занятий</strong><p>{data.enrollment.mode === 'group' ? data.enrollment.groupName : 'Индивидуальные занятия'}</p></div>}
      {roleError && <p className="form-error" role="alert">{roleError}</p>}
      <div className="dialog-actions">
        <Button symbol="switch" disabled={switching} onClick={() => switchRole(teacher ? 'student' : 'teacher')}>
          {switching ? 'Переключаем…' : teacher ? 'Кабинет ученика' : 'Кабинет преподавателя'}
        </Button>
      </div>
    </>
  );
}

function Help({ close }) {
  return (
    <div className="dialog-text">
      <h3>Сдача домашнего задания</h3>
      <p>Откройте задание, прикрепите файл до 15 МБ и нажмите «Отправить работу». До проверки файл можно заменить.</p>
      <h3>Подключение к уроку</h3>
      <p>В расписании нажмите «Подключиться», когда преподаватель опубликует ссылку. Время указано по Астане.</p>
      <div className="dialog-actions"><a className="button secondary" href="#lessons" onClick={close}>Открыть расписание</a></div>
    </div>
  );
}

function dialogParts(dialog, data, actions) {
  const { kind, id } = dialog;
  const teacher = isTeacher(data);
  switch (kind) {
    case 'feedback': {
      const assignment = data.assignments.find(item => item.id === id);
      const work = assignment?.submission;
      if (teacher || !work?.gradedAt) break;
      return [assignment.title, work.returned ? 'Нужна доработка' : 'Результат проверки', <>
        {!work.returned && <GradePoints score={work.score} maxScore={assignment.maxScore} />}
        <div className="notice"><strong>Комментарий преподавателя</strong>
          <p>{work.feedback || 'Преподаватель выставил балл без комментария.'}</p></div>
        <AttachedFile submission={work} />
        <Button onClick={event => actions.open('assignment', id, event)}>{work.returned ? 'Исправить работу' : 'Открыть задание'}</Button>
      </>];
    }
    case 'assignment': {
      const assignment = data.assignments.find((item) => item.id === id);
      if (!assignment) break;
      return [assignment.title, assignment.module,
        <AssignmentDetails toneLesson={data.lessons.some(lesson => lesson.assignmentId === id)} assignment={assignment} teacher={teacher} {...actions}
          submissions={data.submissions.filter((item) => item.assignmentId === id)} />];
    }
    case 'lesson': {
      const lesson = data.lessons.find((item) => item.id === id);
      if (!lesson) break;
      return [lesson.title, `${platformName(lesson.platform)} · время по Астане`, <LessonDetails lesson={lesson} open={actions.open} teacher={teacher} />];
    }
    case 'assignment-form':
      return ['Создать задание', 'Новое домашнее задание для курса HSK 1.', <AssignmentForm {...actions} />];
    case 'material-form':
      return ['Добавить материал', 'Файл появится в материалах курса.', <MaterialForm {...actions} />];
    case 'lesson-materials': {
      const lesson = data.lessons.find(item => item.id === id);
      if (!teacher || !lesson) break;
      return ['Материалы для подготовки', lesson.title, <PreparationForm lesson={lesson} materials={data.materials} {...actions} />];
    }
    case 'lesson-form': {
      const lesson = data.lessons.find((item) => item.id === id);
      return [lesson ? 'Редактировать урок' : 'Назначить урок', 'Время начала указывается по Астане.',
        <LessonForm lesson={lesson} {...actions} />];
    }
    case 'grade-form': {
      const submission = data.submissions.find((item) => item.id === id);
      const assignment = data.assignments.find((item) => item.id === submission?.assignmentId);
      if (!assignment) break;
      return [assignment.title, `${submission.studentName} · ${day(submission.submittedAt)}`,
        <GradeForm key={submissionVersion(submission)} submission={submission} assignment={assignment} {...actions} />];
    }
    case 'search':
      return ['Поиск по курсу', 'Найдите задания, книги, материалы и онлайн-уроки.', <Search data={data} {...actions} />];
    case 'notifications':
      return ['Уведомления', teacher ? 'Работы учеников, которые ждут проверки.' : 'Последние результаты проверки работ.',
        <Notifications data={data} {...actions} />];
    case 'enrollment':
      if (!teacher) break;
      return ['Формат занятий', data.enrollment.studentName, <EnrollmentForm data={data} {...actions} />];
    case 'account':
      return ['Профиль', 'Демонстрационный кабинет EduBright.', <Account data={data} {...actions} />];
    case 'help':
      return ['Помощь', 'Как пользоваться кабинетом EduBright.', <Help {...actions} />];
    default:
      break;
  }
  return ['Запись недоступна', 'Обновите страницу и попробуйте снова.', null];
}

export function ClassroomDialog({ dialog, data, restoreFocus, ...actions }) {
  if (!dialog) return null;
  const [title, description, body] = dialogParts(dialog, data, actions);
  const blockWhileSaving = (event) => {
    if (actions.busy || actions.switching) event.preventDefault();
  };

  return (
    <Dialog.Root open onOpenChange={(nextOpen) => { if (!nextOpen && !actions.busy && !actions.switching) actions.close(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content" key={`${dialog.kind}:${dialog.id ?? ''}`}
          onEscapeKeyDown={blockWhileSaving} onPointerDownOutside={blockWhileSaving}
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
            <button type="button" className="icon-button dialog-close" aria-label="Закрыть"
              disabled={actions.busy || actions.switching}><Icon name="close" size={20} /></button>
          </Dialog.Close>
          <div className="dialog-main">{body}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
