const barCount = 120;
const previews = new WeakMap();

function peaksFor(length, sampleAt) {
  if (!length) return [];
  const peaks = Array.from({length: barCount}, (_, index) => {
    const start = Math.floor(index * length / barCount);
    const end = Math.max(start + 1, Math.floor((index + 1) * length / barCount));
    let peak = 0;
    for (let i = start; i < end; i += end - start > 500 ? 4 : 1) peak = Math.max(peak, sampleAt(i));
    return peak;
  });
  const max = Math.max(...peaks, 0.001);
  return peaks.map(peak => Math.sqrt(peak / max));
}

function bufferWave(buffer) {
  const channels = Array.from({length: buffer.numberOfChannels}, (_, i) => buffer.getChannelData(i));
  const bars = peaksFor(buffer.length, index => {
    let amplitude = 0;
    for (const channel of channels) amplitude = Math.max(amplitude, Math.abs(channel[index]));
    return amplitude;
  });
  return {duration: buffer.duration, bars};
}

async function decode(bytes) {
  const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineContext) throw new Error('Offline decoding unavailable');
  return new OfflineContext(1, 1, 24000).decodeAudioData(bytes);
}

function readPCM(bytes) {
  const data = new DataView(bytes);
  const tag = offset => data.getUint32(offset);
  if (data.byteLength < 44 || tag(0) !== 0x52494646 || tag(8) !== 0x57415645) return null; // RIFF/WAVE
  let channels, sampleRate, frameSize;
  for (let offset = 12; offset + 8 <= data.byteLength;) {
    const type = tag(offset);
    const size = data.getUint32(offset + 4, true);
    const start = offset + 8;
    if (size > data.byteLength - start) return null;
    if (type === 0x666d7420 && size >= 16) { // fmt
      if (data.getUint16(start, true) !== 1 || data.getUint16(start + 14, true) !== 16) return null;
      channels = data.getUint16(start + 2, true);
      sampleRate = data.getUint32(start + 4, true);
      frameSize = data.getUint16(start + 12, true);
      if (!channels || !sampleRate || frameSize !== channels * 2) return null;
    }
    if (type === 0x64617461 && frameSize) { // data
      const frames = Math.floor(size / frameSize);
      if (!frames) return null;
      const bars = peaksFor(frames, frame => {
        let amplitude = 0;
        for (let channel = 0; channel < channels; channel++) {
          amplitude = Math.max(amplitude, Math.abs(data.getInt16(start + frame * frameSize + channel * 2, true)) / 32768);
        }
        return amplitude;
      });
      return {duration: frames / sampleRate, bars};
    }
    offset = start + size + (size % 2);
  }
  return null;
}

export async function readWaveform(bytes) {
  return readPCM(bytes) ?? bufferWave(await decode(bytes));
}

function wavFile(buffer, name) {
  const pcmBytes = buffer.length * 2;
  const bytes = new ArrayBuffer(44 + pcmBytes);
  const view = new DataView(bytes);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, pcmBytes + 36, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461); // data
  view.setUint32(40, pcmBytes, true);
  const channels = Array.from({length: buffer.numberOfChannels}, (_, i) => buffer.getChannelData(i));
  for (let index = 0; index < buffer.length; index++) {
    let sum = 0;
    for (const channel of channels) sum += channel[index];
    const sample = Math.max(-1, Math.min(1, sum / channels.length));
    view.setInt16(44 + index * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
  }
  return new File([bytes], name + 'wav', {type: 'audio/wav'});
}

export const capturedPreview = file => previews.get(file);

export async function prepareRecording(blob, name, measured, duration) {
  // Retain measured microphone peaks even if this browser cannot decode its recording container.
  const type = blob.type.toLowerCase();
  const extension = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
  let file = new File([blob], name + extension, {type: blob.type});
  let preview = {bars: peaksFor(measured.length, i => measured[i]), duration};
  let timeout;
  try {
    const buffer = await Promise.race([
      blob.arrayBuffer().then(decode),
      new Promise(resolve => { timeout = setTimeout(() => resolve(null), 2500); }),
    ]);
    if (buffer?.length && 44 + buffer.length * 2 <= 15 * 1024 * 1024) {
      file = wavFile(buffer, name);
      preview = bufferWave(buffer);
    }
  } catch { /* The native recording and its measured preview remain usable. */ }
  finally { clearTimeout(timeout); }
  previews.set(file, preview);
  return file;
}
