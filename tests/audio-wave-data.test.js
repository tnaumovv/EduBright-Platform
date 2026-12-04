import assert from 'node:assert/strict';
import test from 'node:test';
import { capturedPreview, prepareRecording, readWaveform } from '../src/audio-wave-data.js';

test('read a saved PCM recording with silence followed by a tone without a browser decoder', async () => {
  const samples = 24000;
  const bytes = Buffer.alloc(44 + samples * 2);
  bytes.write('RIFF');
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(samples, 24);
  bytes.writeUInt32LE(samples * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(samples * 2, 40);
  for (let i = samples / 2; i < samples; i++) {
    bytes.writeInt16LE(Math.round(16000 * Math.sin(2 * Math.PI * 440 * i / samples)), 44 + i * 2);
  }
  const { bars, duration } = await readWaveform(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  assert.equal(duration, 1);
  assert.ok(bars.length > 1);
  assert.ok(bars.slice(0, bars.length / 2).every(peak => peak === 0));
  assert.ok(bars.slice(bars.length / 2).every(peak => peak > 0.9));
});

test('retain the original recording and measured peaks when offline decoding is unavailable', async () => {
  const original = new Blob(['test recording'], { type: 'audio/webm;codecs=opus' });
  const file = await prepareRecording(original, 'practice.', [0, 0.2, 0.8], 1.5);
  const preview = capturedPreview(file);
  assert.equal(file.name, 'practice.webm');
  assert.equal(await file.text(), await original.text());
  assert.equal(preview.duration, 1.5);
  assert.equal(preview.bars[0], 0);
  assert.equal(preview.bars.at(-1), 1);
});
