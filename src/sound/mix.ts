import { clipsOn, endOf } from "../project/edit";
import type { Clip, Id, Project } from "../project/types";
import { RATE } from "./resample";

/** The whole sound of a file at 48 kHz. Whole numbers take half the memory. */
export type Sound = { left: Int16Array; right: Int16Array };

/** Loud parts bend instead of breaking off. */
export function soft(x: number) {
  const loud = Math.abs(x);
  return loud < 0.8 ? x : Math.sign(x) * (0.8 + 0.2 * Math.tanh((loud - 0.8) / 0.2));
}

/** One piece of sound on the timeline, in samples. */
type Voice = {
  sound: Sound;
  start: number;
  end: number;
  /** The place in the file at `start`, in samples. */
  in: number;
  speed: number;
  volume: number;
  up: number;
  down: number;
};

/** Everything that can be heard. Where a picture dissolves, the sound does too. */
export function voicesOf(project: Project, sounds: Map<Id, Sound>): Voice[] {
  const perFrame = RATE / project.fps;
  const voices: Voice[] = [];
  for (const track of project.tracks) {
    if (track.off) continue;
    const list = clipsOn(project, track.id);
    list.forEach((clip, i) => {
      if (clip.what.kind !== "media" || clip.volume <= 0) return;
      const sound = sounds.get(clip.what.asset);
      if (!sound) return;
      const next: Clip | undefined = list[i + 1];
      const tail = next?.enter && next.start === endOf(clip) ? next.enter.length : 0;
      voices.push({
        sound,
        start: clip.start * perFrame,
        end: (endOf(clip) + tail) * perFrame,
        in: clip.what.in * RATE,
        speed: clip.what.speed,
        volume: clip.volume,
        up: Math.max(clip.fadeIn, clip.enter?.length ?? 0) * perFrame,
        down: Math.max(clip.fadeOut, tail) * perFrame,
      });
    });
  }
  return voices;
}

const rise = (share: number) => Math.sin((Math.min(1, Math.max(0, share)) * Math.PI) / 2);

/** Mixes `count` samples, starting at sample `from` of the timeline. */
export function mix(voices: Voice[], from: number, count: number): [Float32Array, Float32Array] {
  const left = new Float32Array(count);
  const right = new Float32Array(count);
  for (const voice of voices) {
    const a = Math.max(0, Math.ceil(voice.start - from));
    const b = Math.min(count, Math.ceil(voice.end - from));
    const { sound, speed } = voice;
    const size = sound.left.length;
    for (let i = a; i < b; i++) {
      const at = from + i;
      const place = voice.in + (at - voice.start) * speed;
      const whole = Math.floor(place);
      if (whole < 0 || whole + 1 >= size) continue;
      let gain = voice.volume / 32768;
      if (voice.up && at < voice.start + voice.up) gain *= rise((at - voice.start) / voice.up);
      if (voice.down && at > voice.end - voice.down) gain *= rise((voice.end - at) / voice.down);
      const part = place - whole;
      left[i] += gain * (sound.left[whole] * (1 - part) + sound.left[whole + 1] * part);
      right[i] += gain * (sound.right[whole] * (1 - part) + sound.right[whole + 1] * part);
    }
  }
  for (let i = 0; i < count; i++) {
    left[i] = soft(left[i]);
    right[i] = soft(right[i]);
  }
  return [left, right];
}
