import { t } from './i18n.js';
import { AudioPlayer } from './audio-player';
import { RecordingMonitor } from './audio-recorder';
import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';

export const isAudioFile = name => /\.(wav|mp3|m4a|ogg|webm|mp4)$/i.test(name);

export function LocalAudio({ file }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const source = URL.createObjectURL(file);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [file]);
  return url && <AudioPlayer preloadWaveform title={t('Прослушать перед сдачей')} src={url} />;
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
    const session = {};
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
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error();
      const recorder = new MediaRecorder(session.stream, {mimeType, audioBitsPerSecond:96000});
      session.recorder = recorder;
      const chunks = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        if (active.current === session) setError('Запись прервалась. Попробуйте ещё раз или загрузите файл.');
        finish();
      };
      recorder.onstop = () => {
        if (active.current !== session) return;
        const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
        const file = new File(chunks, t('Четыре тона.') + ext, {type:mimeType});
        if (file.size && file.size <= 15 * 1024 * 1024) onFile(file);
        else setError('Не удалось подготовить запись. Повторите или выберите файл.');
        finish();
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
    <button className="button secondary" type="button" disabled={phase === 'waiting'}
      onClick={phase === 'recording' ? stop : start}>
      {phase === 'recording' ? <Square size={15} fill="currentColor"/> : <Mic size={16}/>}
      {phase === 'recording' ? t('Остановить запись') : phase === 'waiting' ? t('Ожидаем микрофон…') : t('Записать с микрофона')}</button>
    {error && <p className="form-error" role="alert">{t(error)}</p>}
  </div>;
}
