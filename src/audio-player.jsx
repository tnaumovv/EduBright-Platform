import { t } from './i18n.js';
import { useEffect, useRef, useState } from 'react';
import { Headphones, Pause, Play, Repeat, RotateCcw } from 'lucide-react';
import { SelectField } from './components/ui/language-selector-dropdown';
import { Waveform, stamp } from './audio-player-wave';
import './audio-player.css';

export function AudioPlayer(props) {
  return <Track key={props.src} {...props} />;
}

function Track({ src, title, preloadWaveform = false }) {
  const media = useRef(null);
  const container = useRef(null);
  const repeat = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [loadWaveform, setLoadWaveform] = useState(preloadWaveform);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState(null);
  const [bars, setBars] = useState([]);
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
    if (!loadWaveform) return;
    const controller = new AbortController();
    async function waveform() {
      const response = await fetch(src, {signal: controller.signal});
      if (!response.ok) return;
      const bytes = await response.arrayBuffer();
      const context = new OfflineAudioContext(1, 1, 16000);
      const buffer = await context.decodeAudioData(bytes);
      if (controller.signal.aborted) return;
      const channels = Array.from({length: buffer.numberOfChannels}, (_, i) => buffer.getChannelData(i));
      const barCount = 120;
      const peaks = Array.from({length: barCount}, (_, index) => {
        const end = Math.floor((index + 1) * buffer.length / barCount);
        let peak = 0;
        for (let i = Math.floor(index * buffer.length / barCount); i < end; i += 4) {
          for (const channel of channels) peak = Math.max(peak, Math.abs(channel[i]));
        }
        return peak;
      });
      const max = Math.max(...peaks, 0.001);
      setBars(peaks.map(peak => Math.sqrt(peak / max)));
      if (!Number.isFinite(media.current.duration)) setDuration(buffer.duration);
    }
    // Some browser-supported playback formats cannot be decoded by Web Audio.
    waveform().catch(() => {});
    return () => controller.abort();
  }, [src, loadWaveform]);

  function seek(value) {
    media.current.currentTime = value;
    setPosition(value);
  }
  function play() {
    setError('');
    media.current.play().catch(issue => {
      if (issue.name !== 'AbortError') setError('Не удалось воспроизвести запись.');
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
    <audio ref={media} src={src} preload={preloadWaveform ? 'metadata' : 'none'} onDurationChange={e => {
      if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration);
    }} onPlay={() => {
      document.querySelectorAll('.eb-player audio').forEach(other => { if (other !== media.current) other.pause(); });
      setLoadWaveform(true); setPlaying(true);
    }} onPause={() => setPlaying(false)} onTimeUpdate={updatePosition} onEnded={() => {
      if (repeat.current) { seek(repeat.current.start); play(); }
    }} onError={() => setError('Не удалось загрузить аудио.')} />
    <div className="eb-player-title"><Headphones size={16}/><strong>{title}</strong></div>
    <Waveform bars={bars} duration={duration} position={position} loop={loop} onSelect={selectRange}
      onSeek={seekOnWave} onPreview={preview} onCancel={preview} />
    <div className="eb-transport">
      <button className="eb-play" type="button" aria-label={playing ? t('Пауза') : t('Воспроизвести')} onClick={() => playing ? media.current.pause() : play()}>
        {playing ? <Pause size={17}/> : <Play size={17}/>}</button>
      <span className="eb-time">{stamp(position, precise)} / {duration ? stamp(duration, precise) : '–:––'}</span>
      <button className="eb-back" type="button" title={t('Назад на 3 секунды')} aria-label={t('Назад на 3 секунды')} disabled={!duration} onClick={() => seekOnWave(Math.max(0, position - 3))}><RotateCcw size={16}/></button>
      <button className="eb-repeat" type="button" aria-pressed={!!loop} title={t('Повторять выбранный фрагмент A–B')} aria-label={t('Повтор фрагмента A–B')} disabled={!duration} onClick={toggleLoop}><Repeat size={15}/> A–B</button>
      <SelectField aria-label={t('Скорость воспроизведения')} value={rate} onChange={e => {
        const speed = Number(e.target.value); media.current.playbackRate = speed; setRate(speed);
      }}>{[0.5, 0.75, 1, 1.25, 1.5, 2].map(speed => <option key={speed} value={speed}>{speed}×</option>)}</SelectField>
    </div>
    {loop && <div className="eb-loop-info"><span>A {stamp(loop.start, true)} · B {stamp(loop.end, true)}</span>{t('Перетащите границы фрагмента')}</div>}
    {error && <p role="alert">{t(error)}</p>}
  </div>;
}
