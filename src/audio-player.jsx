import { t } from './i18n.js';
import { useEffect, useRef, useState } from 'react';
import { Headphones, Pause, Play, Repeat, RotateCcw } from 'lucide-react';
import { SelectField } from './components/ui/language-selector-dropdown';
import { readWaveform } from './audio-wave-data';
import { Waveform, stamp } from './audio-player-wave';
import './audio-player.css';

let requestedAudio = null;

export function AudioPlayer(props) {
  return <Track key={props.src} {...props} />;
}

function Track({ src, title, file, preview: captured, preloadWaveform = false }) {
  const media = useRef(null);
  const container = useRef(null);
  const repeat = useRef(null);
  const request = useRef(0);
  const [starting, setStarting] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [loadWaveform, setLoadWaveform] = useState(preloadWaveform);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(captured?.duration || 0);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState(null);
  const [bars, setBars] = useState(captured?.bars || []);
  const [waveUnavailable, setWaveUnavailable] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (loadWaveform || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setLoadWaveform(true);
    });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [loadWaveform]);

  useEffect(() => {
    if (!loadWaveform || captured?.bars.length) return;
    const controller = new AbortController();
    async function waveform() {
      let bytes;
      if (file) bytes = await file.arrayBuffer();
      else {
        const response = await fetch(src, {signal: controller.signal});
        if (!response.ok) throw new Error('Audio unavailable');
        bytes = await response.arrayBuffer();
      }
      const wave = await readWaveform(bytes);
      if (controller.signal.aborted) return;
      setBars(wave.bars);
      if (!Number.isFinite(media.current.duration) || !media.current.duration) setDuration(wave.duration);
    }
    waveform().catch(() => { if (!controller.signal.aborted) setWaveUnavailable(true); });
    return () => controller.abort();
  }, [src, file, captured, loadWaveform]);

  useEffect(() => {
    const audio = media.current;
    return () => {
      request.current++;
      if (requestedAudio === audio) requestedAudio = null;
    };
  }, []);

  function seek(value) {
    media.current.currentTime = value;
    setPosition(value);
  }
  function play() {
    const audio = media.current;
    const attempt = ++request.current;
    if (requestedAudio && requestedAudio !== audio) requestedAudio.pause();
    requestedAudio = audio;
    setError('');
    setStarting(true);
    setLoadWaveform(true);
    if (audio.error) audio.load();
    if (audio.ended) seek(repeat.current?.start ?? 0);
    async function start() {
      try {
        await audio.play();
      } catch (issue) {
        if (request.current !== attempt || requestedAudio !== audio || !audio.isConnected) return;
        if (issue.name !== 'AbortError') throw issue;
        // A seek or a resource reload may interrupt the initial play request.
        await audio.play();
      }
    }
    start().catch(() => {
      if (request.current !== attempt || requestedAudio !== audio) return;
      setStarting(false);
      setPlaying(false);
      setError('Не удалось воспроизвести запись.');
    });
  }

  function preview(range) {
    repeat.current = range;
    setLoop(range);
  }
  function selectRange(range) {
    preview(range);
    seek(range.start);
  }
  function seekOnWave(value) {
    if (loop && (value < loop.start || value >= loop.end)) preview(null);
    seek(value);
  }
  function updatePosition() {
    const audio = media.current;
    const range = repeat.current;
    if (range && !audio.paused && audio.currentTime >= range.end) seek(range.start);
    else setPosition(audio.currentTime);
  }
  useEffect(() => {
    if (!playing) return;
    let frame;
    let lastUpdate = 0;
    function tick(now) {
      if (now - lastUpdate >= 32) {
        updatePosition();
        lastUpdate = now;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  function toggleLoop() {
    if (loop) { preview(null); return; }
    const end = position > 0.1 ? position : Math.min(3, duration);
    selectRange({start: Math.max(0, end - 3), end});
    play();
  }
  const precise = duration > 0 && duration < 10;
  return <div ref={container} className="eb-player" role="group" aria-label={title}>
    <audio ref={media} src={src} preload={loadWaveform ? 'auto' : 'metadata'} playsInline
      controls={!!error} aria-label={title} onDurationChange={e => {
        if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) setDuration(e.currentTarget.duration);
      }} onPlay={() => {
        document.querySelectorAll('.eb-player audio').forEach(other => { if (other !== media.current && !other.paused) other.pause(); });
      }} onPlaying={() => { setStarting(false); setPlaying(true); setError(''); }}
      onPause={() => { setPlaying(false); setStarting(false); }} onTimeUpdate={updatePosition} onEnded={() => {
        if (repeat.current) { seek(repeat.current.start); play(); }
      }} onError={() => { setStarting(false); setError('Не удалось загрузить аудио.'); }} />
    <div className="eb-player-title"><Headphones size={16}/><strong>{title}</strong></div>
    <Waveform bars={bars} duration={duration} position={position} loop={loop} onSelect={selectRange}
      onSeek={seekOnWave} onPreview={preview} onCancel={preview}
      status={!bars.length ? t(waveUnavailable ? 'Для этого файла доступно только прослушивание' : 'Загружаем звуковую волну…') : ''} />
    <div className="eb-transport">
      <button className="eb-play" type="button" aria-label={t(playing ? 'Пауза' : starting ? 'Запуск воспроизведения…' : 'Воспроизвести')}
        aria-busy={starting} onClick={() => {
          if (playing) { request.current++; media.current.pause(); }
          else if (!starting) play();
        }}>{playing ? <Pause size={17}/> : starting ? <span className="eb-play-wait"/> : <Play size={17}/>}</button>
      <span className="eb-time">{stamp(position, precise)} / {duration ? stamp(duration, precise) : '–:––'}</span>
      <button className="eb-back" type="button" title={t('Назад на 3 секунды')} aria-label={t('Назад на 3 секунды')} disabled={!duration} onClick={() => seekOnWave(Math.max(0, position - 3))}><RotateCcw size={16}/></button>
      <button className="eb-repeat" type="button" aria-pressed={!!loop} title={t('Повторять выбранный фрагмент A–B')} aria-label={t('Повтор фрагмента A–B')} disabled={!duration} onClick={toggleLoop}><Repeat size={15}/> A–B</button>
      <SelectField aria-label={t('Скорость воспроизведения')} value={rate} onChange={e => {
        const speed = Number(e.target.value); media.current.playbackRate = speed; setRate(speed);
      }}>{[0.5, 0.75, 1, 1.25, 1.5, 2].map(speed => <option key={speed} value={speed}>{speed}×</option>)}</SelectField>
    </div>
    {loop && <div className="eb-loop-info"><span>A {stamp(loop.start, true)} · B {stamp(loop.end, true)}</span>{t('Перетащите границы фрагмента')}</div>}
    {error && <p role="alert">{t(error)} <a href={src} download={file?.name || title}>{t('Скачать запись')}</a></p>}
  </div>;
}
