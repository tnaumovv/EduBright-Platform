import { useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, CloudUpload, FileUp, LoaderCircle, Trash2 } from 'lucide-react';
import { locale, t } from '@/i18n.js';
import { Button } from './button';
import { Progress } from './progress';
import './file-upload-card.css';

interface FileUploadCardProps {
  title?: string;
  description?: string;
  browseLabel?: string;
  name?: string;
  accept: string;
  file: File | null;
  onChange: (file: File | null) => void;
  validate?: (file: File) => string | undefined;
  busy?: boolean;
  disabled?: boolean;
  progress?: number | null;
}

function formatSize(bytes: number) {
  const units = ['byte', 'kilobyte', 'megabyte'];
  const index = bytes >= 1024 * 1024 ? 2 : bytes >= 1024 ? 1 : 0;
  return new Intl.NumberFormat(locale(), {
    style: 'unit', unit: units[index], unitDisplay: 'short', maximumFractionDigits: 1,
  }).format(bytes / 1024 ** index);
}

export function FileUploadCard({
  title = t('Файл'), description, browseLabel = t('Выбрать файл'), name = 'file',
  accept, file, onChange, validate, busy = false, disabled = false, progress,
}: FileUploadCardProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const browse = useRef<HTMLButtonElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const reduceMotion = useReducedMotion();
  const locked = busy || disabled;
  const percent = progress != null && Number.isFinite(progress) ? Math.max(0, Math.min(100, Math.round(progress))) : null;
  const extension = file?.name.match(/\.([\p{L}\d]{1,8})$/u)?.[1].toUpperCase();

  function choose(files: FileList | null) {
    if (locked || !files?.length) return;
    const next = files[0];
    const issue = files.length > 1 ? t('Прикрепите один файл.') : validate?.(next);
    setError(issue || '');
    onChange(issue ? null : next);
  }

  function remove() {
    setError('');
    onChange(null);
    browse.current?.focus();
  }

  return <section className="upload-card" aria-labelledby={id + '-title'}>
    <div className="upload-card-head">
      <span className="upload-card-emblem" aria-hidden="true"><CloudUpload size={23} strokeWidth={1.7} /></span>
      <div><h3 id={id + '-title'}>{title}</h3>{description && <p id={id + '-hint'}>{description}</p>}</div>
    </div>
    <div className="upload-drop" data-dragging={dragging && !locked || undefined} data-disabled={locked || undefined}
      onDragOver={event => {
        event.preventDefault();
        event.dataTransfer.dropEffect = locked ? 'none' : 'copy';
        if (!locked && event.dataTransfer.types.includes('Files')) setDragging(true);
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false);
      }}
      onDrop={event => {
        event.preventDefault();
        setDragging(false);
        choose(event.dataTransfer.files);
      }}>
      <FileUp size={21} strokeWidth={1.65} aria-hidden="true" />
      <span>{t('Перетащите файл сюда')}</span>
      <Button type="button" variant="outline" className="upload-browse" ref={browse} disabled={locked}
        aria-describedby={description ? id + '-hint' : undefined} onClick={() => input.current?.click()}>{browseLabel}</Button>
      <input hidden ref={input} type="file" name={name} accept={accept} disabled={locked} aria-label={title}
        onChange={event => { choose(event.currentTarget.files); event.currentTarget.value = ''; }} />
    </div>
    {error && !file && <p className="form-error" role="alert">{error}</p>}
    <AnimatePresence initial={false} mode="wait">
      {file && <motion.div key={file.name + '/' + file.lastModified + '/' + file.size} className="upload-file"
        initial={reduceMotion ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: reduceMotion ? 0 : -3 }} transition={{ duration: reduceMotion ? 0 : .15 }}>
        <span className="upload-extension" aria-hidden="true">{extension || <FileUp size={18} />}</span>
        <div className="upload-file-copy">
          <strong title={file.name}>{file.name}</strong>
          <div className="upload-file-meta">
            <span>{formatSize(file.size)}</span><span aria-hidden="true">·</span>
            <span role="status">{busy ? percent === 100 ? t('Сохраняем…') : t('Отправляем…') : t('Готов к отправке')}</span>
            {busy && percent != null && <span>{percent}%</span>}
          </div>
          {busy && <Progress value={percent} aria-label={t('Отправка файла')} />}
        </div>
        {busy ? <LoaderCircle className="upload-spinner" size={17} aria-hidden="true" />
          : <CheckCircle2 className="upload-ready" size={17} aria-hidden="true" />}
        <Button type="button" size="icon" variant="ghost" className="upload-remove" disabled={locked}
          aria-label={t('Удалить файл {0}', file.name)} onClick={remove}><Trash2 size={16} aria-hidden="true" /></Button>
      </motion.div>}
    </AnimatePresence>
  </section>;
}

export default FileUploadCard;
