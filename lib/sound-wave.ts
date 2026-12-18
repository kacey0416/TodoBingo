import { eraserDuration, eraserStrokes } from './eraser';
import { stampSample, stampSampleRate } from './stamp-sample';

export type BoardSound = 'stamp' | 'erase';

/** Short, mono foley sounds. No downloads are needed on the first tap. */
export function soundWave(effect: BoardSound, sampleRate: number) {
  if (effect === 'stamp') {
    const sample = stampSample();
    if (sampleRate === stampSampleRate) return sample.slice();
    const ratio = stampSampleRate / sampleRate;
    const wave = new Float32Array(Math.ceil(sample.length / ratio));
    for (let i = 0; i < wave.length; i++) {
      const position = i * ratio;
      const left = Math.floor(position), fraction = position - left;
      wave[i] = sample[left] + ((sample[left + 1] ?? 0) - sample[left]) * fraction;
    }
    return wave;
  }

  const wave = new Float32Array(Math.ceil(sampleRate * eraserDuration));
  let seed = 58243;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };

  for (const [index, stroke] of eraserStrokes.entries()) {
    let low = 0, softened = 0, rumble = 0;
    const highPass = 1 - Math.exp(-2 * Math.PI * 170 / sampleRate);
    for (let i = 0; i < Math.ceil(stroke.length * sampleRate); i++) {
      const t = i / sampleRate, progress = t / stroke.length;
      const envelope = Math.sin(Math.PI * progress) ** 1.4;
      const cutoff = 650 + (index % 2 ? progress : 1 - progress) * 650;
      const lowPass = 1 - Math.exp(-2 * Math.PI * cutoff / sampleRate);
      low += lowPass * (noise() - low);
      // Two gentle low-pass stages take the sharp hiss out of each rub.
      softened += lowPass * (low - softened);
      rumble += highPass * (softened - rumble);
      const grain = .8 + .14 * Math.sin(2 * Math.PI * (53 + index * 9) * t);
      const friction = .007 * Math.sin(2 * Math.PI * (360 * t + 95 * t * t));
      wave[Math.round(stroke.start * sampleRate) + i] += stroke.force * envelope * ((softened - rumble) * grain + friction);
    }
  }

  let peak = 0;
  for (const value of wave) peak = Math.max(peak, Math.abs(value));
  if (peak) for (let i = 0; i < wave.length; i++) wave[i] *= .72 / peak;
  return wave;
}
