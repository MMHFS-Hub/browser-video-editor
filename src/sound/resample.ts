/** All sound in the editor runs at this rate. */
export const RATE = 48000;

const HALF = 16;
const FINE = 256;

/** A sinc with a Kaiser window, sampled 256 times between two zeros. */
const kernels = new Map<number, Float32Array>();

function bessel(x: number) {
  let sum = 1;
  let term = 1;
  for (let k = 1; k < 24; k++) {
    term *= (x / (2 * k)) ** 2;
    sum += term;
  }
  return sum;
}

function kernelFor(cutoff: number) {
  let kernel = kernels.get(cutoff);
  if (kernel) return kernel;
  kernel = new Float32Array(HALF * FINE + 2);
  for (let i = 0; i < HALF * FINE; i++) {
    const x = i / FINE;
    const sinc = i ? Math.sin(Math.PI * x * cutoff) / (Math.PI * x) : cutoff;
    kernel[i] = (sinc * bessel(8 * Math.sqrt(1 - (x / HALF) ** 2))) / bessel(8);
  }
  kernels.set(cutoff, kernel);
  return kernel;
}

/** Changes the rate of one channel, piece by piece, without clicks between the pieces. */
export class Resampler {
  private readonly step: number;
  private readonly kernel: Float32Array;
  /** Input that is still needed. Starts with silence. */
  private kept = new Float32Array(HALF);
  /** Where the next output sample lies in `kept`. */
  private at = HALF;

  constructor(
    private readonly from: number,
    to = RATE,
  ) {
    this.step = from / to;
    this.kernel = kernelFor(Math.min(1, to / from) * 0.96);
  }

  push(input: Float32Array): Float32Array {
    if (this.step === 1) return input;
    const all = new Float32Array(this.kept.length + input.length);
    all.set(this.kept);
    all.set(input, this.kept.length);
    const last = all.length - HALF;
    // A trace less, so that rounding never asks for a sample that isn't there yet.
    const count = Math.max(0, Math.ceil((last - this.at) / this.step - 1e-9));
    const out = new Float32Array(count);
    const { kernel } = this;
    for (let i = 0; i < count; i++) {
      const at = this.at + i * this.step;
      const whole = Math.floor(at);
      let sum = 0;
      for (let k = whole - HALF + 1; k <= whole + HALF; k++) {
        const x = Math.abs(at - k) * FINE;
        const j = x | 0;
        sum += all[k] * (kernel[j] + (kernel[j + 1] - kernel[j]) * (x - j));
      }
      out[i] = sum;
    }
    const next = this.at + count * this.step;
    const drop = Math.max(0, Math.floor(next) - HALF);
    this.kept = all.slice(drop);
    this.at = next - drop;
    return out;
  }

  /** The last few samples. */
  end(): Float32Array {
    return this.step === 1 ? new Float32Array(0) : this.push(new Float32Array(HALF));
  }

  get rate() {
    return this.from;
  }
}
