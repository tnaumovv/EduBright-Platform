import { t } from './i18n.js';
import { AudioPlayer } from './audio-player';
import { capturedPreview, prepareRecording } from './audio-wave-data';
import { RecordingMonitor } from './audio-recorder';
import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';

export const isAudioFile = name => /\.(wav|mp3|m4a|ogg|webm|mp4)$/i.test(name);

export function LocalAudio({ file }) {
  const [source, setSource] = useState(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSource({file, url});
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return source?.file === file && <AudioPlayer preloadWaveform file={file} preview={capturedPreview(file)}
    title={t('Прослушать перед сдачей')} src={source.url} />;
}

function release(session) {
  if (!session) return;
  clearTimeout(session.timer);
  session.stream?.getTracks().forEach(track => track.stop());
  if (session.context && session.context.state !== 'closed') session.context.close().catch(() => {});
}

export function VoiceRecorder({ onFile, onActive }) {
  const [phase, setPhase] = useState('idle');
  const [error, setError] = useState('');
  const active = useRef(null);
  useEffect(() => () => {
    const session = active.current;
    active.current = null;
    if (session?.recorder?.state === 'recording') session.recorder.stop();
    release(session);
  }, []);

  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return null;
  async function start() {
    if (active.current) return;
    const session = {peaks: []};
    active.current = session;
    setPhase('waiting');
    setError('');
    onActive(true);
    function finish() {
      release(session);
      if (active.current !== session) return;
      active.current = null;
      setPhase('idle');
      onActive(false);
    }
    try {
      // Unlock Web Audio in the initiating click, including on mobile Safari.
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        try {
          session.context = new AudioContext();
          session.context.resume().catch(() => {});
        } catch { /* MediaRecorder can still capture the microphone. */ }
      }
      session.stream = await navigator.mediaDevices.getUserMedia({audio:true});
      if (active.current !== session) { release(session); return; }
      if (session.context) {
        session.analyser = session.context.createAnalyser();
        session.analyser.fftSize = 1024;
        session.source = session.context.createMediaStreamSource(session.stream);
        session.source.connect(session.analyser);
      }
      const playable = document.createElement('audio');
      const mimeType = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus']
        .find(type => MediaRecorder.isTypeSupported(type) && playable.canPlayType(type));
      if (!mimeType) throw new Error();
      const recorder = new MediaRecorder(session.stream, {mimeType, audioBitsPerSecond:96000});
      session.recorder = recorder;
      const chunks = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        if (active.current === session) setError('Запись прервалась. Попробуйте ещё раз или загрузите файл.');
        finish();
      };
      recorder.onstop = async () => {
        if (active.current !== session) return;
        const duration = (performance.now() - session.startedAt) / 1000;
        setPhase('preparing');
        release(session);
        try {
          const blob = new Blob(chunks, {type: recorder.mimeType || mimeType});
          if (!blob.size) throw new Error();
          const file = await prepareRecording(blob, t('Голосовой ответ.'), session.peaks, duration);
          if (active.current !== session) return;
          if (file.size > 15 * 1024 * 1024) throw new Error();
          onFile(file);
        } catch {
          if (active.current === session) setError('Не удалось подготовить запись. Повторите или выберите файл.');
        } finally { finish(); }
      };
      recorder.start();
      session.startedAt = performance.now();
      setPhase('recording');
      session.timer = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 180000);
    } catch {
      if (active.current === session) setError('Микрофон недоступен. Разрешите запись или прикрепите готовый файл.');
      finish();
    }
  }
  function stop() {
    const recorder = active.current?.recorder;
    if (recorder?.state === 'recording') recorder.stop();
  }
  return <div className="eb-recorder">
    {phase === 'recording' && <RecordingMonitor session={active.current}/>}
    <button className="button secondary" type="button" disabled={phase === 'waiting' || phase === 'preparing'}
      onClick={phase === 'recording' ? stop : start}>
      {phase === 'recording' ? <Square size={15} fill="currentColor"/> : <Mic size={16}/>}
      {phase === 'recording' ? t('Остановить запись') : phase === 'preparing' ? t('Готовим запись…') : phase === 'waiting' ? t('Ожидаем микрофон…') : t('Записать с микрофона')}</button>
    {error && <p className="form-error" role="alert">{t(error)}</p>}
  </div>;
}
