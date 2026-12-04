import { t, locale } from './i18n.js';
import { memo, useRef } from 'react';

export function stamp(seconds, precise = false) {
  const tenths = Math.floor(Math.max(0, seconds) * 10);
  const minutes = Math.floor(tenths / 600);
  const rest = String(Math.floor(tenths / 10) % 60).padStart(2, '0');
  const decimal = locale() === 'en-GB' ? '.' : ',';
  return minutes + ':' + rest + (precise ? decimal + tenths % 10 : '');
}

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const Bars = memo(function Bars({ bars }) {
  return <div className="eb-wave-bars" aria-hidden="true">{bars.map((peak, index) =>
    <i key={index} style={{height: Math.max(2, peak * 90) + '%'}} />)}</div>;
});

export function Waveform({ bars, duration, position, loop, status, onSelect, onSeek, onPreview, onCancel }) {
  const wave = useRef(null);
  const gesture = useRef(null);
  const minSpan = Math.min(duration, 0.1);
  const percent = value => duration ? clamp(value / duration, 0, 1) * 100 + '%' : '0%';

  function timeAt(clientX) {
    const bounds = wave.current.getBoundingClientRect();
    return clamp((clientX - bounds.left) / bounds.width, 0, 1) * duration;
  }

  function moveBoundary(side, value) {
    return side === 'start'
      ? {start: clamp(value, 0, loop.end - minSpan), end: loop.end}
      : {start: loop.start, end: clamp(value, loop.start + minSpan, duration)};
  }

  function pointerDown(event) {
    if (!duration || !event.isPrimary || event.button !== 0) return;
    const side = event.target.closest('[data-boundary]')?.dataset.boundary;
    const element = side ? event.target.closest('[data-boundary]') : wave.current.querySelector('input');
    event.preventDefault();
    element.focus({preventScroll: true});
    wave.current.setPointerCapture(event.pointerId);
    const origin = timeAt(event.clientX);
    gesture.current = {side, originX: event.clientX, origin, offset: side ? loop[side] - origin : 0, prior: loop};
  }

  function updateGesture(event) {
    const action = gesture.current;
    if (!action || !event.isPrimary) return;
    const value = timeAt(event.clientX);
    if (action.side) action.range = moveBoundary(action.side, value + action.offset);
    else {
      if (!action.range && Math.abs(event.clientX - action.originX) < 5) return;
      const start = Math.min(value, action.origin, duration - minSpan);
      action.range = {start, end: Math.max(start + minSpan, value, action.origin)};
    }
    onPreview(action.range);
  }

  function pointerUp(event) {
    const action = gesture.current;
    if (!action || !event.isPrimary) return;
    updateGesture(event);
    gesture.current = null;
    if (action.range) onSelect(action.range);
    else if (!action.side) onSeek(timeAt(event.clientX));
  }

  function keyBoundary(event, side) {
    const value = loop[side];
    const step = event.shiftKey ? 1 : 0.1;
    const destinations = {ArrowLeft: value - step, ArrowDown: value - step, ArrowRight: value + step,
      ArrowUp: value + step, Home: 0, End: duration, PageUp: value + 1, PageDown: value - 1};
    if (!(event.key in destinations)) return;
    event.preventDefault();
    onSelect(moveBoundary(side, destinations[event.key]));
  }

  return <div ref={wave} className="eb-wave" style={{'--position': percent(position)}}
    title={t('Нажмите для перемотки или протяните, чтобы повторять фрагмент')}
    onPointerDown={pointerDown} onPointerMove={updateGesture} onPointerUp={pointerUp} onPointerCancel={() => {
      if (gesture.current) onCancel(gesture.current.prior);
      gesture.current = null;
    }}>
    <Bars bars={bars} />
    <div className="eb-wave-played"><Bars bars={bars} /></div>
    {loop && <div className="eb-region" style={{left: percent(loop.start), width: percent(loop.end - loop.start)}} />}
    {status && <span className="eb-wave-status">{status}</span>}
    <span className="eb-cursor" />
    <input type="range" aria-label={t('Позиция воспроизведения')} aria-valuetext={stamp(position, true)}
      min="0" max={duration || 1} step="0.01" value={Math.min(position, duration)} disabled={!duration}
      onChange={event => onSeek(Number(event.target.value))} />
    {loop && ['start', 'end'].map(side => <button type="button" role="slider" key={side}
      data-boundary={side} className="eb-boundary" style={{left: percent(loop[side])}}
      aria-label={side === 'start' ? t('Начало фрагмента A') : t('Конец фрагмента B')}
      aria-valuemin={side === 'start' ? 0 : loop.start + minSpan}
      aria-valuemax={side === 'start' ? Math.max(0, loop.end - minSpan) : duration}
      aria-valuenow={loop[side]} aria-valuetext={stamp(loop[side], true)}
      onKeyDown={event => keyBoundary(event, side)}>
      <span>{side === 'start' ? 'A' : 'B'}</span>
    </button>)}
  </div>;
}
