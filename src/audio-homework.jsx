import { useEffect, useRef, useState } from 'react';

export const isAudioFile = name => /\.(wav|mp3|m4a|ogg|webm|mp4)$/i.test(name);

export function LocalAudio({ file }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const source = URL.createObjectURL(file);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [file]);
  return url && <audio controls className="submission-audio" aria-label="Прослушать перед сдачей" src={url} />;
}

export function VoiceRecorder({ onFile, onActive }) {
  const [phase, setPhase] = useState('idle');
  const [error, setError] = useState('');
  const active = useRef(null);
  useEffect(() => () => {
    const session = active.current;
    active.current = null;
    clearTimeout(session?.timer);
    session?.stream?.getTracks().forEach(track => track.stop());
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
      clearTimeout(session.timer);
      session.stream?.getTracks().forEach(track => track.stop());
      if (active.current !== session) return;
      active.current = null;
      setPhase('idle');
      onActive(false);
    }
    try {
      session.stream = await navigator.mediaDevices.getUserMedia({audio:true});
      if (active.current !== session) { finish(); return; }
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
        const file = new File(chunks, 'Четыре тона.' + ext, {type:mimeType});
        if (file.size && file.size <= 15 * 1024 * 1024) onFile(file);
        else setError('Не удалось подготовить запись. Повторите или выберите файл.');
        finish();
      };
      recorder.start();
      setPhase('recording');
      session.timer = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 180000);
    } catch {
      if (active.current === session) setError('Микрофон недоступен. Разрешите запись или прикрепите готовый файл.');
      finish();
    }
  }
  return <div><button className="button secondary" type="button" disabled={phase === 'waiting'}
    onClick={() => phase === 'recording' ? active.current.recorder.stop() : start()}>
    {phase === 'recording' ? 'Остановить запись' : phase === 'waiting' ? 'Ожидаем микрофон…' : 'Записать с микрофона'}</button>
    {phase === 'recording' && <p role="status">Идёт запись · до 3 минут</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
