import { t } from './i18n.js';
import { useEffect, useRef, useState } from 'react';
import { stamp } from './audio-player-wave';
import './audio-recorder.css';

export function RecordingMonitor({ session }) {
  const canvasRef = useRef(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    const graphic = canvas.getContext('2d');
    const { analyser, startedAt } = session;
    const samples = analyser && new Uint8Array(analyser.fftSize);
    const history = [];
    let frame;
    let lastSample = startedAt;
    function draw(now) {
      frame = requestAnimationFrame(draw);
      if (now - lastSample < 40) return;
      lastSample = now;
      setElapsed(Math.floor((now - startedAt) / 100) / 10);
      if (!analyser) return;

      analyser.getByteTimeDomainData(samples);
      let peak = 0;
      for (const sample of samples) peak = Math.max(peak, Math.abs((sample - 128) / 128));
      session.peaks.push(peak);
      if (!graphic) return;
      const {width, height} = canvas.getBoundingClientRect();
      const scale = Math.min(window.devicePixelRatio || 1, 3);
      if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
      }
      graphic.setTransform(scale, 0, 0, scale, 0, 0);
      graphic.clearRect(0, 0, width, height);
      const cursor = width * 0.9;
      history.push(peak);
      while (history.length > Math.ceil(cursor / 4) + 1) history.shift();
      graphic.fillStyle = getComputedStyle(canvas).color;
      for (let index = 0; index < history.length; index++) {
        const x = cursor - (history.length - index) * 4;
        const bar = Math.max(2, Math.sqrt(history[index]) * (height - 8));
        graphic.fillRect(x, (height - bar) / 2, 2, bar);
      }
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [session]);

  return <div className="eb-rec-monitor">
    <div className="eb-rec-heading"><span role="status"><i/>{t('Идёт запись')}</span>
      <time aria-label={t('Длительность записи')}>{stamp(elapsed, true)}</time></div>
    <div className="eb-rec-wave" aria-hidden="true"><canvas ref={canvasRef}/></div>
    <small>{t('До 3 минут')}</small>
  </div>;
}
