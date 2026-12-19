'use client';

import { soundWave, type BoardSound } from './sound-wave';

const preferenceKey = 'bingo-sound';
let enabled = true;
let storageAvailable = true;
let context: AudioContext | null = null;
let unlocking: Promise<void> | undefined;
const buffers = new Map<BoardSound, AudioBuffer>();
let playing: { source: AudioBufferSourceNode; gain: GainNode } | null = null;

export function soundEnabled() {
  if (storageAvailable) {
    try { enabled = window.localStorage.getItem(preferenceKey) !== 'off'; }
    catch { storageAvailable = false; }
  }
  return enabled;
}

export function setSoundEnabled(value: boolean) {
  enabled = value;
  try { window.localStorage.setItem(preferenceKey, value ? 'on' : 'off'); }
  catch { storageAvailable = false; }
  if (!value) stopSound();
}

function stopSound() {
  if (!playing || !context) return;
  const { source, gain } = playing;
  playing = null;
  gain.gain.cancelScheduledValues(context.currentTime);
  gain.gain.setTargetAtTime(0, context.currentTime, .004);
  try { source.stop(context.currentTime + .02); } catch { /* Already ended. */ }
}

/** Call inside the tap handler to unlock audio before the server round trip. */
export function prepareSound() {
  if (!soundEnabled()) return;
  try {
    if (!context) {
      const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) return;
      context = new Audio({ latencyHint: 'interactive' });
    }
    if (context.state !== 'running') unlocking = context.resume().catch(() => {});
    for (const effect of ['stamp', 'erase'] as const) {
      if (buffers.has(effect)) continue;
      const wave = soundWave(effect, context.sampleRate);
      const buffer = context.createBuffer(1, wave.length, context.sampleRate);
      buffer.copyToChannel(wave, 0);
      buffers.set(effect, buffer);
    }
  } catch { /* Audio support must never prevent checking a square. */ }
}

export async function playSound(effect: BoardSound) {
  try {
    await unlocking;
    if (!soundEnabled() || document.hidden || !context || context.state !== 'running') return;
    const buffer = buffers.get(effect);
    if (!buffer) return;
    stopSound();
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.playbackRate.value = effect === 'erase' ? 1 : .98 + Math.random() * .04;
    // Preserve the selected stamp preview's level and keep rubbing quieter.
    gain.gain.value = effect === 'stamp' ? 1 : .1848;
    source.connect(gain);
    gain.connect(context.destination);
    playing = { source, gain };
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (playing?.source === source) playing = null;
    };
    source.start();
  } catch { /* Silent fallback for browsers that block or interrupt audio. */ }
}
