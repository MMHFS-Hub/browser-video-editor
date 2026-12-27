import {
  AudioSample,
  AudioSampleSource,
  BufferTarget,
  canEncodeAudio,
  Mp4OutputFormat,
  Output,
  VideoSample,
  VideoSampleSource,
} from "mediabunny";
import { lengthOf } from "../project/edit";
import type { Id } from "../project/types";
import { mix, voicesOf, type Sound } from "../sound/mix";
import { RATE } from "../sound/resample";
import type { Engine } from "./engine";
import type { ExportSettings } from "./messages";

/** Draws every frame, mixes the sound and packs both into an MP4. */
export async function exportFilm(
  engine: Engine,
  sounds: Map<Id, Sound>,
  { width, height, bitrate }: ExportSettings,
  tell: (done: number, all: number) => void,
  stopped: () => boolean,
): Promise<Blob | null> {
  const project = engine.project!;
  const all = lengthOf(project);
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const pictures = new VideoSampleSource({ codec: "avc", bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(pictures, { frameRate: project.fps });

  const voices = voicesOf(project, sounds);
  let audio: AudioSampleSource | null = null;
  if (voices.length) {
    if (!(await canEncodeAudio("aac", { numberOfChannels: 2, sampleRate: RATE }))) {
      // Some browsers can play AAC but not write it.
      const { registerAacEncoder } = await import("@mediabunny/aac-encoder");
      registerAacEncoder();
    }
    audio = new AudioSampleSource({ codec: "aac", bitrate: 192_000 });
    output.addAudioTrack(audio);
  }
  await output.start();

  const { fps } = project;
  const perFrame = RATE / fps;
  // One second of sound at a time, a little ahead of the pictures.
  const block = fps;
  for (let frame = 0; frame < all; frame++) {
    if (stopped()) {
      await output.cancel();
      return null;
    }
    if (audio && frame % block === 0) {
      const from = Math.round(frame * perFrame);
      const count = Math.round(Math.min(all, frame + block) * perFrame) - from;
      const [left, right] = mix(voices, from, count);
      const data = new Float32Array(count * 2);
      data.set(left);
      data.set(right, count);
      const sample = new AudioSample({
        data,
        format: "f32-planar",
        numberOfChannels: 2,
        sampleRate: RATE,
        timestamp: from / RATE,
      });
      await audio.add(sample);
      sample.close();
    }
    const picture = new VideoSample(await engine.film(frame, width, height));
    await pictures.add(picture);
    picture.close();
    if (frame % 5 === 0) tell(frame + 1, all);
  }
  await output.finalize();
  tell(all, all);
  return new Blob([target.buffer!], { type: "video/mp4" });
}
