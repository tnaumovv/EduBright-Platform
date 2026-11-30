import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { request } from './classroom.js';
import { Icon } from './icons.jsx';
import { Button } from './views.jsx';
import './reading.css';

const levels = [...Array.from({ length: 6 }, (_, index) => `HSK ${index + 1}`), 'Продвинутый+'];
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;
const han = /\p{Script=Han}/u;
const colors = ['jade', 'coral', 'blue', 'ochre', 'plum', 'pine'];

function useResource(path) {
  const [revision, setRevision] = useState(0);
  const [value, setValue] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setError('');
    request(path).then((result) => {
      if (active) setValue(result);
    }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [path, revision]);
  return { value, setValue, error, retry: () => setRevision((number) => number + 1) };
}

function LoadState({ resource }) {
  return <div className="rd-state" role={resource.error ? 'alert' : 'status'}>
    {resource.error || 'Загрузка…'}
    {resource.error && <Button onClick={resource.retry}>Попробовать снова</Button>}
  </div>;
}

function ReaderDialog({ title, description, dismiss, children, busy = false, wordStyle = false }) {
  const focusOrigin = useRef(document.activeElement);
  return <Dialog.Root open onOpenChange={(nextOpen) => { if (!nextOpen && !busy) dismiss(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className={`dialog-content rd-dialog${wordStyle ? ' rd-slip' : ''}`} onCloseAutoFocus={(event) => {
        event.preventDefault();
        const target = focusOrigin.current?.isConnected ? focusOrigin.current : document.getElementById('main-content');
        target?.focus({ preventScroll: true });
      }}>
        <div className="dialog-heading">
          <Dialog.Title className="dialog-title">{title}</Dialog.Title>
          <Dialog.Description className="dialog-description">{description}</Dialog.Description>
        </div>
        <Dialog.Close asChild><button type="button" className="icon-button dialog-close" aria-label="Закрыть" disabled={busy}><Icon name="close" /></button></Dialog.Close>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

function Heading({ title, children, action }) {
  return <header className="page-heading rd-heading"><div><h1 className="page-title">{title}</h1><p className="page-subtitle">{children}</p></div>{action}</header>;
}

function InfoBox({ title, children }) {
  return <div className="rd-empty"><span className="rd-empty-icon"><Icon name="library" size={24} /></span><h2>{title}</h2><p>{children}</p></div>;
}

function UploadDialog({ dismiss, added, genres }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const body = new FormData(event.currentTarget);
    const file = body.get('file');
    if (!file?.size) { setError('Выберите непустой файл.'); return; }
    if (file.size > 15 * 1024 * 1024) { setError('Файл должен весить до 15 МБ.'); return; }
    setBusy(true);
    setError('');
    try {
      await request('/books', body);
      added();
      dismiss();
    } catch (issue) { setError(issue.message); setBusy(false); }
  }
  return <ReaderDialog title="Загрузить книгу" description="Файл появится в вашей личной библиотеке." dismiss={dismiss} busy={busy}>
    <form className="form-stack rd-form" onSubmit={submit}>
      <label className="field"><span>Файл книги</span>
        <input name="file" required type="file" accept=".epub,.txt" onChange={(event) => {
          const file = event.target.files?.[0];
          if (file && !title) setTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 120));
        }} />
        <small className="rd-format-hint">TXT в UTF-8 или EPUB с открытым текстом, до 15 МБ.</small></label>
      <label className="field"><span>Название</span><input name="title" required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <div className="rd-field-pair">
        <label className="field"><span>Уровень</span><select name="level" defaultValue="Без уровня"><option>Без уровня</option>{levels.map((level) => <option key={level}>{level}</option>)}</select></label>
        <label className="field"><span>Жанр</span><input name="genre" list="rd-genres" required maxLength={40} placeholder="Например, рассказ" defaultValue={genres.includes('Рассказы') ? 'Рассказы' : 'Другое'} />
          <datalist id="rd-genres">{genres.map((genre) => <option key={genre}>{genre}</option>)}</datalist></label>
      </div>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="dialog-actions"><Button onClick={dismiss} disabled={busy}>Отмена</Button>
        <Button kind="primary" type="submit" disabled={busy} symbol="upload">{busy ? 'Загружаем…' : 'Загрузить'}</Button></div>
    </form>
  </ReaderDialog>;
}

const coverTitles = ["我的朋友", "两杯茶", "我的星期天", "去北京的车票", "市场的早晨", "没有名字的信", "夜班书店", "河边的路", "一把旧钥匙", "最后一班车", "城市的声音", "慢一点的钟", "纸上的桥", "论语", "千字文", "三字經", "弟子規", "曹操诗集", "幽梦影"];

function BookCover({ book, index }) {
  const [originalTitle] = book.title.split(' · ');
  const chineseTitle = han.test(originalTitle);
  const illustration = book.own ? 20 : coverTitles.indexOf(originalTitle) + 1 || 20;
  return <div className={`rd-art rd-art-${colors[index % colors.length]}`} aria-hidden="true">
    <div className="rd-cover">
      <img className="rd-cover-print" src={`/assets/books/${String(illustration).padStart(2, '0')}.webp`} alt="" loading="lazy" />
      <div className="rd-cover-head"><span>EduBright</span><span lang="zh">阅读</span></div>
      <strong className={`rd-cover-title${chineseTitle ? ' is-chinese' : ''}`} lang={chineseTitle ? 'zh' : undefined}>{originalTitle}</strong>
      <div className="rd-cover-foot"><i /><span>{book.level}</span></div>
    </div>
  </div>;
}

function Catalog() {
  const books = useResource('/books');
  const [level, setLevel] = useState('');
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('');
  const [own, setOwn] = useState(false);
  const [upload, setUpload] = useState(false);
  const all = books.value || [];
  const genres = [...new Set(all.map((book) => book.genre))].filter(Boolean).sort();
  const availableLevels = [...new Set(all.map((book) => book.level))].filter(Boolean).sort();
  const visible = all.filter((book) => (!level || level === book.level) && (!genre || genre === book.genre) && (!own || book.own) && normalizeSearch(book.title).includes(normalizeSearch(query)));
  const reset = () => { setLevel(''); setGenre(''); setOwn(false); setQuery(''); };
  return <div className="rd-area">
    <Heading title="Библиотека" action={<Button kind="primary" symbol="upload" onClick={() => setUpload(true)}>Загрузить книгу</Button>}>
      Читайте на китайском и сохраняйте новые слова из текста.
    </Heading>
    <div className="rd-tools">
      <div className="rd-tabs" aria-label="Подборка книг">
        <button type="button" aria-pressed={!own} onClick={() => setOwn(false)}>Все книги</button>
        <button type="button" aria-pressed={own} onClick={() => setOwn(true)}>Мои загрузки</button>
      </div>
      <div className="rd-filters">
        <label className="rd-search"><Icon name="search" size={16} /><span className="sr-only">Название книги</span>
          <input type="search" placeholder="Название книги" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <select aria-label="Уровень книги" value={level} onChange={(event) => setLevel(event.target.value)}>
          <option value="">Все уровни</option>{availableLevels.map((item) => <option key={item}>{item}</option>)}</select>
        <select aria-label="Жанр книги" value={genre} onChange={(event) => setGenre(event.target.value)}>
          <option value="">Все жанры</option>{genres.map((item) => <option key={item}>{item}</option>)}</select>
      </div>
    </div>
    {books.error || !books.value ? <LoadState resource={books} /> : visible.length ? <div className="rd-shelf">
      {visible.map((book) => <a className="rd-book" key={book.id} href={`#books/${book.id}`}>
        <BookCover book={book} index={(Number(book.id) - 1 + colors.length) % colors.length} />
        <div className="rd-book-info"><small>{book.level} <span>·</span> {book.genre}</small>
          <h2>{book.title}</h2><span className="rd-read">Читать <Icon name="arrow" size={16} /></span></div>
      </a>)}
    </div> : <InfoBox title={own && !genre && !level && !query ? 'Ваши книги' : 'Книги не найдены'}>
      {own && !genre && !level && !query ? 'Загрузите EPUB или TXT, чтобы прочитать его здесь.' :
        <button className="rd-text-button" type="button" onClick={reset}>Показать все книги</button>}
    </InfoBox>}
    {upload && <UploadDialog dismiss={() => setUpload(false)} genres={genres} added={() => {
      reset(); setOwn(true); books.retry();
    }} />}
  </div>;
}

function Listen({ word }) {
  const [message, setMessage] = useState('');
  const [playing, setPlaying] = useState(false);
  const audio = useRef(null);
  const attempt = useRef(0);
  useEffect(() => {
    const speech = window.speechSynthesis;
    speech?.getVoices();
    return () => {
      attempt.current++;
      speech?.cancel();
      audio.current?.pause();
    };
  }, []);
  function play() {
    const current = ++attempt.current;
    const synth = window.speechSynthesis;
    synth?.cancel();
    audio.current?.pause();
    setMessage(''); setPlaying(true);
    const finish = (problem = '') => {
      if (attempt.current !== current) return;
      setMessage(problem);
      setPlaying(false);
    };
    const player = new Audio(`/api/pronunciation?voice=baker&word=${encodeURIComponent(word)}`);
    audio.current = player;
    let fallbackStarted = false;
    function playDeviceVoice() {
      if (current !== attempt.current || fallbackStarted) return;
      fallbackStarted = true;
      const voices = (synth?.getVoices() || []).filter(({ lang }) => /^(cmn|zh(?:[-_](?:CN|SG|Hans|TW|Hant))?)(?:$|[-_])/i.test(lang));
      const voice = voices.find(({ name }) => /xiaoxiao|xiaoyi|晓晓|晓伊|ting.?ting|婷婷|meijia|美佳|hsiao.?chen/i.test(name));
      const failed = () => finish('Не удалось воспроизвести слово. Попробуйте ещё раз.');
      if (!voice || !window.SpeechSynthesisUtterance) { failed(); return; }
      const utterance = new SpeechSynthesisUtterance(word);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = 0.94;
      utterance.onend = () => finish();
      utterance.onerror = failed;
      try { synth.speak(utterance); } catch { failed(); }
    }
    player.onended = () => finish();
    player.onerror = playDeviceVoice;
    player.play().catch(playDeviceVoice);
  }
  return <div className="rd-audio"><button className="rd-text-button" type="button" onClick={play}>
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m3 9 4 0 5-5v16l-5-5H3zM15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13"/></svg>
    {message ? 'Попробовать снова' : playing ? 'Слушать ещё раз' : 'Прослушать'}</button>{message && <p role="status">{message}</p>}</div>;
}

function BookSource({ source }) {
  if (!source) return null;
  return <aside className="rd-context" aria-label="Пример из книги">
    <small>{source.title}</small>
    <blockquote lang="zh">{source.sentence}</blockquote>
    <a href={`#books/${source.bookId}/at/${source.offset}`} target="_blank" rel="noopener">
      Открыть место в книге <span className="sr-only">(в новой вкладке)</span>↗
    </a>
  </aside>;
}

function WordCard({ entry, saved, source, onSaved }) {
  const [translation, setTranslation] = useState(entry.translation || '');
  const [pinyin, setPinyin] = useState(entry.pinyin || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event) {
    event.preventDefault();
    if (busy || (saved && (!source || entry.source)) || !translation.trim()) return;
    setError(''); setBusy(true);
    try {
      const record = { source, word: entry.word, pinyin: pinyin.trim(), translation: translation.trim(), synonyms: entry.synonyms || [] };
      const savedRecord = await request('/vocabulary', record);
      onSaved(savedRecord);
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  return <form className="rd-word-detail form-stack" onSubmit={save}>
    <div className="rd-word-head"><div><strong lang="zh">{entry.word}</strong>{pinyin && <span>{pinyin}</span>}</div><Listen word={entry.word} /></div>
    {entry.translation ? <div className="rd-definition"><small>Перевод</small><p>{entry.translation}</p></div> : <>
      <p className="muted">Для этого слова пока нет перевода. Введите свой, чтобы сохранить его в словаре.</p>
      <label className="field"><span>Перевод</span><input required maxLength={500} value={translation} onChange={(event) => setTranslation(event.target.value)} /></label>
    </>}
    {!entry.pinyin && !saved && <label className="field"><span>Пиньинь (по желанию)</span>
      <input value={pinyin} maxLength={200} onChange={(event) => setPinyin(event.target.value)} /></label>}
    <BookSource source={entry.source} />
    {!!entry.synonyms?.length && <div className="rd-definition"><small>Синонимы</small><p>{entry.synonyms.join(' · ')}</p></div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="dialog-actions">{saved && (!source || entry.source) ? <span className="rd-saved" role="status"><Icon name="check" size={17} /> В вашем словаре</span> :
      <Button kind="primary" symbol="plus" type="submit" disabled={busy || !translation.trim()}>{busy ? 'Сохраняем…' : saved ? 'Сохранить место в книге' : 'Добавить в словарь'}</Button>}</div>
  </form>;
}

function Lookup({ word, source, dismiss, savedEntry, onSaved }) {
  const found = useResource(`/words?word=${encodeURIComponent(word)}`);
  const entry = savedEntry || found.value;
  return <ReaderDialog wordStyle title="Карточка слова" description="Перевод и произношение" dismiss={dismiss}>
    {entry ? <WordCard entry={entry} source={source} saved={!!savedEntry} onSaved={onSaved} /> : <LoadState resource={found} />}
  </ReaderDialog>;
}

function paginate(text, origin = 0) {
  if (text.includes('\f')) {
    const pages = [];
    let offset = origin;
    for (const scene of text.split('\f')) {
      if (scene.trim()) pages.push(...paginate(scene, offset));
      offset += scene.length + 1;
    }
    return pages.length ? pages : [{ text: '', start: origin }];
  }
  const pages = [];
  let start = 0;
  const pageSize = 650;
  while (start < text.length) {
    let end = Math.min(start + pageSize, text.length);
    if (end < text.length) {
      const minBreak = start + Math.floor(pageSize * .55);
      const matches = text.slice(minBreak, end).matchAll(/[。！？!?；;\n]/gu);
      let lastBreak = -1;
      for (const match of matches) lastBreak = minBreak + match.index + 1;
      if (lastBreak >= 0) end = lastBreak;
      else if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    }
    pages.push({ text: text.slice(start, end), start: origin + start });
    start = end;
  }
  return pages.length ? pages : [{ text: '', start: origin }];
}

function ReadingPage({ text, start, anchor, lookup }) {
  const activeWord = useRef(null);
  const fallback = useMemo(() => segmenter ? Array.from(segmenter.segment(text), ({ segment }) => segment) : Array.from(text), [text]);
  const [segmented, setSegmented] = useState(null);
  useEffect(() => {
    let current = true;
    request('/reader/segment', { text }).then((tokens) => {
      if (current && Array.isArray(tokens) && tokens.every((token) => typeof token === 'string' && token.length > 0)
          && tokens.join('') === text) setSegmented({ text, tokens });
    }).catch(() => { /* The browser segmentation remains available offline. */ });
    return () => { current = false; };
  }, [text]);
  const pieces = segmented?.text === text ? segmented.tokens : fallback;
  useEffect(() => {
    activeWord.current?.scrollIntoView({ block: 'center' });
  }, [anchor, pieces]);
  let offset = start;
  return <div className="rd-passage" lang="zh">
    {pieces.map(value => {
      const pos = offset;
      offset += value.length;
      if (!han.test(value)) return <Fragment key={pos}>{value}</Fragment>;
      const active = anchor != null && anchor >= pos && anchor < offset;
      return <button key={pos} ref={active ? activeWord : null} className={active ? 'rd-bookmark' : undefined}
        type="button" onClick={() => lookup(value, pos)}>{value}</button>;
    })}
  </div>;
}

function readPage(key) {
  try { const number = Number(localStorage.getItem(key)); return Number.isSafeInteger(number) && number >= 0 ? number : 0; }
  catch { return 0; }
}

function BookText({ book, userId, anchor }) {
  const pages = useMemo(() => paginate(book.text), [book.text]);
  const key = `edubright.reading.${userId}.${book.id}`;
  const [page, setPage] = useState(() => {
    const marked = pages.findIndex(p => anchor != null && anchor >= p.start && anchor < p.start + p.text.length);
    return marked >= 0 ? marked : Math.min(pages.length - 1, readPage(key));
  });
  const [position, setPosition] = useState(0);
  const [word, setWord] = useState('');
  const vocabulary = useResource('/vocabulary');
  const [justSaved, setJustSaved] = useState({});
  const top = useRef(null);
  function turn(nextPage) {
    setPage(nextPage);
    try { localStorage.setItem(key, String(nextPage)); } catch { /* Reading remains available without storage. */ }
    top.current?.scrollIntoView({ block: 'start' });
    top.current?.focus({ preventScroll: true });
  }
  return <>
    <Heading title={book.title}>{book.level} · {book.genre}</Heading>
    <article className="rd-paper" aria-label="Текст книги" ref={top} tabIndex={-1}>
      <header><span><Icon name="library" size={17} /> Страница {page + 1} из {pages.length}</span>
        <span>Нажмите на слово, чтобы открыть перевод.</span></header>
      <ReadingPage {...pages[page]} anchor={anchor} lookup={(value, offset) => { setWord(value); setPosition(offset); }} />
      <div className="rd-folio" aria-hidden="true"><i />{page + 1}<i /></div>
      <footer><Button disabled={page === 0} onClick={() => turn(page - 1)}>Назад</Button>
        <span aria-live="polite">{page + 1} / {pages.length}</span>
        <Button disabled={page >= pages.length - 1} onClick={() => turn(page + 1)}>Дальше <Icon name="arrow" size={15} /></Button></footer>
      <a className="rd-exit-bottom" href="#books">Вернуться в библиотеку</a>
    </article>
    {word && <Lookup key={word} word={word} source={{ bookId: book.id, offset: position }} dismiss={() => setWord('')}
      savedEntry={justSaved[word] || vocabulary.value?.find((entry) => entry.word === word)}
      onSaved={(entry) => setJustSaved((previous) => ({ ...previous, [entry.word]: entry }))} />}
  </>;
}

function Reader({ id, userId, anchor }) {
  const book = useResource(`/books/${id}`);
  return <div className="rd-area"><a className="rd-back" href="#books"><Icon name="arrow" size={16} /> Выйти из книги</a>
    {book.error || !book.value ? <LoadState resource={book} /> : <BookText book={book.value} userId={userId} anchor={anchor} />}</div>;
}

function shuffled(entries) {
  const result = entries.slice();
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function translationKey(value) {
  return (value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru');
}

function TranslationChoices({ word, translations, advance, last, busy }) {
  const [answer, setAnswer] = useState(null);
  const [options] = useState(() => {
    const alternatives = translations.filter((text) => translationKey(text) !== translationKey(word.translation));
    return shuffled([word.translation, ...shuffled(alternatives).slice(0, 3)]);
  });
  const matches = answer === word.translation;
  return <div className="rd-choice-block">
    <div className="rd-choices" role="group" aria-label="Варианты перевода">
      {options.map((text) => <button key={text} type="button" disabled={answer !== null}
        data-correct={answer !== null && text === word.translation} data-wrong={answer === text && !matches}
        onClick={() => setAnswer(text)}>{text}</button>)}
    </div>
    {answer !== null && <>
      <BookSource source={word.source} />
      <p className={matches ? 'rd-saved' : 'rd-answer'} role="status">{matches ? 'Верно!' : <>Правильный перевод — {word.translation}</>}</p>
      <div className="dialog-actions"><Button kind="primary" disabled={busy} onClick={() => advance(matches)}>
        {last ? 'Завершить' : 'Следующее слово'}</Button></div>
    </>}
  </div>;
}

function Practice({ mode, words, translations, dismiss, mark }) {
  const [deck] = useState(() => shuffled(words));
  const [index, setIndex] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [answer, setAnswer] = useState('');
  const [correct, setCorrect] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const word = deck[index];
  const cards = mode === 'cards';
  const choice = mode === 'choice';
  const showChinese = cards || choice;
  const titles = { cards: 'Карточки', quiz: 'Проверка слов', choice: 'Выбрать перевод' };
  const matches = Boolean(word && answer.normalize('NFKC').trim() === word.word.normalize('NFKC').trim());
  async function advance(learned) {
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (Boolean(word.learned) !== learned) await mark(word, learned);
      setCorrect((total) => total + Number(learned));
      setIndex((number) => number + 1); setAnswer(''); setReveal(false);
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  return <ReaderDialog title={titles[mode]}
    description={word ? `Слово ${index + 1} из ${deck.length}` : 'Тренировка завершена'} dismiss={dismiss} busy={busy}>
    {word ? <>
      <div className="rd-progress"><i style={{ width: `${100 * index / deck.length}%` }} /></div>
      <div className="rd-practice-card">
        <small>{choice ? 'Выберите перевод слова' : cards ? 'Вспомните перевод' : 'Введите слово по-китайски'}</small>
        <strong className={showChinese ? 'rd-hanzi' : 'rd-prompt'} lang={showChinese ? 'zh' : 'ru'}>{showChinese ? word.word : word.translation}</strong>
        {cards && reveal && <><span>{word.pinyin}</span><b>{word.translation}</b><Listen key={word.word} word={word.word} /></>}
      </div>
      {reveal && <BookSource source={word.source} />}
      {choice && <TranslationChoices key={word.word} word={word} translations={translations} advance={advance} last={index === deck.length - 1} busy={busy} />}
      {cards && <div className="rd-practice-actions">{reveal ? <>
        <Button disabled={busy} onClick={() => advance(false)}>Повторить позже</Button><Button kind="primary" disabled={busy} onClick={() => advance(true)}>Знаю</Button>
      </> : <Button kind="primary" onClick={() => setReveal(true)}>Показать перевод</Button>}</div>}
      {mode === 'quiz' && <form className="form-stack" onSubmit={(event) => { event.preventDefault(); if (!answer.trim()) return; if (reveal) advance(matches); else setReveal(true); }}>
          <label className="field"><span>Ответ</span><input lang="zh" key={index} value={answer} onChange={(event) => setAnswer(event.target.value)}
            required readOnly={reveal} autoComplete="off" /></label>
          {reveal && <p className={matches ? 'rd-saved' : 'rd-answer'} role="status">{matches ? 'Верно!' : <>Правильный ответ — <span lang="zh">{word.word}</span> {word.pinyin}</>}</p>}
          <div className="dialog-actions"><Button type="submit" kind="primary" disabled={busy || !answer.trim()}>{reveal ? index === deck.length - 1 ? 'Завершить' : 'Следующее слово' : 'Проверить'}</Button></div>
        </form>}
      {error && <p role="alert" className="form-error">{error}</p>}
    </> : <div className="rd-result"><span className="rd-empty-icon"><Icon name="check" size={26} /></span>
      <h3>{cards ? 'Выучено' : 'Верных ответов'} · {correct} из {deck.length}</h3>
      <Button kind="primary" onClick={dismiss}>В словарь</Button></div>}
  </ReaderDialog>;
}

function normalizeSearch(text) {
  return String(text || '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('ru').trim();
}

function Dictionary() {
  const vocabulary = useResource('/vocabulary');
  const words = vocabulary.value || [];
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [practice, setPractice] = useState(null);
  const [detail, setDetail] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const search = normalizeSearch(query);
  const visible = words.filter((item) => (filter === 'all' || Boolean(item.learned) === (filter === 'learned')) &&
    [item.word, item.pinyin, item.translation, ...(item.synonyms || [])].some((value) => normalizeSearch(value).includes(search)));
  const translations = [...new Map(words.filter((item) => translationKey(item.translation))
    .map((item) => [translationKey(item.translation), item.translation])).values()];
  const choiceWords = visible.filter((item) => translationKey(item.translation));
  let choiceHint = 'Найти верный перевод слова';
  if (translations.length < 2) choiceHint = 'Нужны два слова с разными переводами';
  else if (!choiceWords.length) choiceHint = 'В списке нет слов для тренировки';
  const learned = words.filter((item) => item.learned).length;
  async function mark(entry, next) {
    await request('/vocabulary', { word: entry.word, learned: next }, 'PATCH');
    vocabulary.setValue((all) => all.map((item) => item.word === entry.word ? { ...item, learned: next } : item));
  }
  async function change(entry, remove) {
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (remove) {
        await request('/vocabulary', { word: entry.word }, 'DELETE');
        vocabulary.setValue((all) => all.filter((item) => item.word !== entry.word));
        setDetail(null); setConfirm(null);
      } else { await mark(entry, !entry.learned); }
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  const selected = words.find((entry) => entry.word === detail);
  return <div className="rd-area">
    <Heading title="Мой словарь">Слова из ваших книг и упражнения для повторения.</Heading>
    <div className="rd-study-options">
      <button type="button" disabled={!visible.length} className="rd-study rd-cards" onClick={() => setPractice({ mode: 'cards', words: visible })}>
        <span className="rd-study-symbol" aria-hidden="true" lang="zh">字</span><span><strong>Карточки</strong><small>Вспомнить перевод слова</small></span><Icon name="arrow" size={20} />
      </button>
      <button type="button" disabled={!visible.length} className="rd-study rd-quiz" onClick={() => setPractice({ mode: 'quiz', words: visible })}>
        <span className="rd-study-symbol" aria-hidden="true"><Icon name="edit" size={24} /></span><span><strong>Проверка слов</strong><small>Записать слово по переводу</small></span><Icon name="arrow" size={20} />
      </button>
      <button type="button" disabled={translations.length < 2 || !choiceWords.length} className="rd-study rd-choice"
        onClick={() => setPractice({ mode: 'choice', words: choiceWords, translations })}>
        <span className="rd-study-symbol" aria-hidden="true"><Icon name="review" size={24} /></span><span><strong>Выбрать перевод</strong><small>{choiceHint}</small></span><Icon name="arrow" size={20} />
      </button>
    </div>
    <section className="rd-words panel" aria-label="Сохранённые слова">
      <header className="rd-word-tools"><div><h2>Сохранённые слова</h2><p>Всего {words.length} · Выучено {learned}</p></div>
        <label className="rd-search"><Icon name="search" size={17} /><span className="sr-only">Поиск по словарю</span>
          <input type="search" placeholder="Поиск по словарю" value={query} onChange={(event) => setQuery(event.target.value)} /></label></header>
      <div className="rd-tabs rd-word-tabs" aria-label="Статус слова">{[['all', 'Все слова'], ['learning', 'Учу'], ['learned', 'Выучено']].map(([id, label]) =>
        <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}</div>
      {vocabulary.error || !vocabulary.value ? <LoadState resource={vocabulary} /> : visible.length ? <ul className="rd-list">{visible.map((entry) =>
        <li key={entry.word}><button type="button" className="rd-word-row" onClick={() => { setError(''); setDetail(entry.word); }}>
          <span className="rd-list-word"><strong lang="zh">{entry.word}</strong><small>{entry.pinyin}</small></span>
          <span className="rd-list-translation">{entry.translation}</span><span className={`rd-status ${entry.learned ? 'is-learned' : ''}`}>{entry.learned ? 'Выучено' : 'Учу'}</span>
          <Icon name="chevron" size={15} /></button></li>)}</ul> :
        <InfoBox title={words.length ? 'Слова не найдены' : 'Пока нет сохранённых слов'}>{words.length ?
          <button type="button" className="rd-text-button" onClick={() => { setFilter('all'); setQuery(''); }}>Сбросить фильтры</button> :
          <>Выберите слово в книге и нажмите «Добавить в словарь». <a href="#books">Открыть библиотеку</a></>}</InfoBox>}
    </section>
    <p className="rd-source-footer"><a className="rd-source" href="/dictionary-sources.html" target="_blank" rel="noreferrer">Сведения о словаре</a></p>
    {practice && <Practice {...practice} dismiss={() => setPractice(null)} mark={mark} />}
    {selected && <ReaderDialog wordStyle title="Слово из словаря" description={selected.learned ? 'Выучено' : 'На повторении'} dismiss={() => { setDetail(null); setConfirm(null); }} busy={busy}>
      <WordCard entry={selected} saved />
      {confirm === selected.word ? <div className="rd-delete"><p>Удалить слово «{selected.word}» из словаря?</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions"><Button disabled={busy} onClick={() => setConfirm(null)}>Отмена</Button><Button kind="primary" disabled={busy} onClick={() => change(selected, true)}>Удалить</Button></div></div> :
        <div className="rd-manage"><Button disabled={busy} onClick={() => setConfirm(selected.word)}>Удалить слово</Button>
          <Button kind="primary" disabled={busy} onClick={() => change(selected, false)}>{selected.learned ? 'Вернуть на повторение' : 'Отметить как выученное'}</Button>
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>}
    </ReaderDialog>}
  </div>;
}

export function ReadingArea({ route, data }) {
  const page = route.replace(/^#/, '');
  const userId = data.user.id ?? data.user.role;
  if (page === 'vocabulary') return <Dictionary key={userId} />;
  const match = /^books\/(\d+)(?:\/at\/(\d+))?$/.exec(page);
  return match ? <Reader key={`${userId}:${page}`} id={match[1]} anchor={match[2] === undefined ? null : Number(match[2])} userId={userId} /> : <Catalog key={userId} />;
}
