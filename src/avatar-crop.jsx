import { t } from './i18n.js';
import { useEffect, useRef, useState } from 'react';

function clamp(value, low, high) {
  return Math.min(Math.max(value, low), high);
}

function cropRect(bitmap, view) {
  const side = Math.min(bitmap.width, bitmap.height) / view.zoom;
  const x = clamp(view.cx - side / 2, 0, bitmap.width - side);
  const y = clamp(view.cy - side / 2, 0, bitmap.height - side);
  return { x, y, side };
}

function paint(canvas, bitmap, { x, y, side }) {
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, x, y, side, side, 0, 0, canvas.width, canvas.height);
}

export function AvatarCrop({ file, onApply, onCancel }) {
  const canvas = useRef(null);
  const drag = useRef(null);
  const [bitmap, setBitmap] = useState(null);
  const [error, setError] = useState('');
  const [view, setView] = useState({ cx: 0, cy: 0, zoom: 1 });
  useEffect(() => {
    let active = true;
    let decoded;
    createImageBitmap(file).then(image => {
      if (!active) { image.close(); return; }
      decoded = image;
      setView({ cx: image.width / 2, cy: image.height / 2, zoom: 1 });
      setBitmap(image);
    }).catch(() => { if (active) setError(t("Не удалось открыть фото. Выберите другой файл.")); });
    return () => { active = false; decoded?.close(); };
  }, [file]);
  useEffect(() => {
    if (bitmap) paint(canvas.current, bitmap, cropRect(bitmap, view));
  }, [bitmap, view]);

  function move(dx, dy) {
    setView(previous => {
      const { x, y, side } = cropRect(bitmap, previous);
      return { ...previous,
        cx: clamp(x + dx * side, 0, bitmap.width - side) + side / 2,
        cy: clamp(y + dy * side, 0, bitmap.height - side) + side / 2,
      };
    });
  }

  function apply() {
    const output = document.createElement('canvas');
    output.width = output.height = 192;
    paint(output, bitmap, cropRect(bitmap, view));
    for (const quality of [0.82, 0.60, 0.40]) {
      const photo = output.toDataURL('image/jpeg', quality);
      if (photo.length < 30000) { onApply(photo); return; }
    }
    setError(t("Не удалось подготовить фото. Попробуйте другое изображение."));
  }

  return <section className="avatar-crop" aria-label={t("Обрезка фото")}>
    <h3>{t("Обрезка фото")}</h3>
    {bitmap ? <>
      <p id="crop-help">{t("Перемещайте фото пальцем, мышью или стрелками на клавиатуре.")}</p>
      <canvas ref={canvas} tabIndex={0} width={384} height={384} aria-label={t("Круглая область аватарки")} aria-describedby="crop-help"
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onPointerMove={e => {
          if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const width = e.currentTarget.getBoundingClientRect().width;
          move((drag.current.x - e.clientX) / width, (drag.current.y - e.clientY) / width);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onKeyDown={e => {
          const delta = { ArrowLeft: [0.04, 0], ArrowRight: [-0.04, 0], ArrowUp: [0, 0.04], ArrowDown: [0, -0.04] }[e.key];
          if (delta) { e.preventDefault(); move(...delta); }
        }} />
      <label className="crop-zoom">{t("Масштаб")} <output>{Math.round(view.zoom * 100)}%</output>
        <input type="range" min="1" max="4" step="0.05" value={view.zoom}
          onChange={e => {
            const { x, y, side } = cropRect(bitmap, view);
            setView({ zoom: Number(e.target.value), cx: x + side / 2, cy: y + side / 2 });
          }} />
      </label>
    </> : !error && <p role="status">{t("Открываем фото…")}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="profile-photo-actions">
      <button type="button" className="button primary" disabled={!bitmap} onClick={apply}>{t("Применить")}</button>
      <button type="button" className="button secondary" onClick={onCancel}>{t("Отмена")}</button>
    </div>
  </section>;
}
