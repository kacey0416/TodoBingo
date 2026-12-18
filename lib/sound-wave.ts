import { eraserDuration, eraserStrokes } from './eraser';

export type BoardSound = 'stamp' | 'erase';

/** Short, mono foley sounds. No downloads are needed on the first tap. */
export function soundWave(effect: BoardSound, sampleRate: number) {
  const wave = new Float32Array(Math.ceil(sampleRate * (effect === 'stamp' ? .16 : eraserDuration)));
  let seed = effect === 'stamp' ? 7291 : 58243;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };

  if (effect === 'stamp') {
    let body = 0, rubber = 0, drift = 0;
    const bodyFilter = 1 - Math.exp(-2 * Math.PI * 180 / sampleRate);
    const rubberFilter = 1 - Math.exp(-2 * Math.PI * 110 / sampleRate);
    const driftFilter = 1 - Math.exp(-2 * Math.PI * 22 / sampleRate);
    for (let i = 0; i < wave.length; i++) {
      const t = i / sampleRate;
      const random = noise();
      body += bodyFilter * (random - body);
      rubber += rubberFilter * (body - rubber);
      drift += driftFilter * (rubber - drift);
      // One compact pressure pulse gives a full low impact without a ringing tone.
      const pressure = Math.PI * 57 * (t - .016);
      const pulse = (1 - 2 * pressure ** 2) * Math.exp(-(pressure ** 2));
      const attack = 1 - Math.exp(-((t / .0015) ** 2));
      const contact = (rubber - drift) * Math.exp(-((t / .036) ** 1.6));
      wave[i] = attack * (.82 * pulse + 8 * contact)
        * Math.min(1, (wave.length - i - 1) / (sampleRate * .015));
    }
  } else {
    for (const [index, stroke] of eraserStrokes.entries()) {
      let low = 0, rumble = 0;
      const highPass = 1 - Math.exp(-2 * Math.PI * 430 / sampleRate);
      for (let i = 0; i < Math.ceil(stroke.length * sampleRate); i++) {
        const t = i / sampleRate, progress = t / stroke.length;
        const envelope = Math.sin(Math.PI * progress) ** 1.4;
        const cutoff = 1800 + (index % 2 ? progress : 1 - progress) * 2600;
        low += (1 - Math.exp(-2 * Math.PI * cutoff / sampleRate)) * (noise() - low);
        rumble += highPass * (low - rumble);
        const grain = .8 + .14 * Math.sin(2 * Math.PI * (53 + index * 9) * t);
        const friction = .012 * Math.sin(2 * Math.PI * (360 * t + 95 * t * t));
        wave[Math.round(stroke.start * sampleRate) + i] += stroke.force * envelope * ((low - rumble) * grain + friction);
      }
    }
  }

  let peak = 0;
  for (const value of wave) peak = Math.max(peak, Math.abs(value));
  if (peak) for (let i = 0; i < wave.length; i++) wave[i] *= .72 / peak;
  return wave;
}
