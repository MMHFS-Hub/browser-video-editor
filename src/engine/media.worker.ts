/** Looks into a file: what it is, small pictures for the timeline, and its sound. */

import {
  ALL_FORMATS,
  AudioSampleSink,
  BlobSource,
  CanvasSink,
  Input,
  type InputAudioTrack,
  type InputVideoTrack,
} from "mediabunny";
import { barsOf } from "../sound/listen";
import type { Sound } from "../sound/mix";
import { RATE, Resampler } from "../sound/resample";
import type { MediaNews, MediaTask } from "./messages";

const tell = (news: MediaNews, give: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(news, give);

const HIGH = 72;
const MOST = 48;

async function open({ id, blob, name }: MediaTask) {
  if (blob.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif)$/i.test(name)) {
    const image = await createImageBitmap(blob);
    const { width, height } = image;
    tell({ kind: "known", id, type: "picture", length: 0, width, height, sound: false });
    const wide = Math.max(1, Math.round((width / height) * HIGH));
    const small = await createImageBitmap(image, {
      resizeWidth: wide,
      resizeHeight: HIGH,
      resizeQuality: "high",
    });
    image.close();
    tell({ kind: "strip", id, strip: { every: 1, pictures: [small], width: wide, height: HIGH } }, [
      small,
    ]);
    return;
  }

  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  if (!(await input.canRead())) throw new Error("This kind of file can't be read.");
  const film = await input.getPrimaryVideoTrack();
  const sound = await input.getPrimaryAudioTrack();
  const seen = film && (await film.canDecode()) ? film : null;
  const heard = sound && (await sound.canDecode()) ? sound : null;
  if (!seen && !heard) throw new Error("This browser can't open the video or sound in this file.");
  const length = await input.computeDuration([...(seen ? [seen] : []), ...(heard ? [heard] : [])]);
  tell({
    kind: "known",
    id,
    type: seen ? "video" : "sound",
    length,
    width: seen ? await seen.getDisplayWidth() : 0,
    height: seen ? await seen.getDisplayHeight() : 0,
    sound: heard !== null,
  });
  if (seen) await strip(id, seen, length);
  if (heard) await listen(id, heard, length);
}

async function strip(id: string, track: InputVideoTrack, length: number) {
  const wide = Math.round(
    ((await track.getDisplayWidth()) / (await track.getDisplayHeight())) * HIGH,
  );
  const every = Math.max(0.5, length / MOST);
  const times = Array.from(
    { length: Math.max(1, Math.floor(length / every)) },
    (_, i) => i * every,
  );
  const sink = new CanvasSink(track, { width: wide, height: HIGH, fit: "cover" });
  const pictures: ImageBitmap[] = [];
  for await (const step of sink.canvasesAtTimestamps(times)) {
    if (step) pictures.push(await createImageBitmap(step.canvas));
    else if (pictures.length) pictures.push(await createImageBitmap(pictures[pictures.length - 1]));
  }
  tell({ kind: "strip", id, strip: { every, pictures, width: wide, height: HIGH } }, pictures);
}

async function listen(id: string, track: InputAudioTrack, length: number) {
  const size = Math.ceil(length * RATE) + RATE;
  const sound: Sound = { left: new Int16Array(size), right: new Int16Array(size) };
  const sides = [sound.left, sound.right];
  let tools: Resampler[] | null = null;
  let at = 0;
  const write = (channel: number, data: Float32Array, from: number) => {
    const side = sides[channel];
    const end = Math.min(data.length, side.length - from);
    for (let i = 0; i < end; i++) side[from + i] = Math.max(-1, Math.min(1, data[i])) * 32767;
  };
  for await (const sample of new AudioSampleSink(track).samples()) {
    const { numberOfChannels, numberOfFrames, sampleRate, timestamp } = sample;
    if (!tools) {
      tools = sides.map(() => new Resampler(sampleRate));
      at = Math.max(0, Math.round(timestamp * RATE));
    }
    const planes = sides.map((_, i) => {
      const plane = new Float32Array(numberOfFrames);
      sample.copyTo(plane, { planeIndex: Math.min(i, numberOfChannels - 1), format: "f32-planar" });
      return plane;
    });
    sample.close();
    const parts = planes.map((plane, i) => tools![i].push(plane));
    parts.forEach((part, i) => write(i, part, at));
    at += parts[0].length;
  }
  if (tools) {
    const rest = tools.map((tool) => tool.end());
    rest.forEach((part, i) => write(i, part, at));
    at = Math.min(size, at + rest[0].length);
  }
  const ready: Sound = { left: sound.left.slice(0, at), right: sound.right.slice(0, at) };
  const bars = barsOf(ready);
  tell({ kind: "sound", id, sound: ready, bars }, [
    ready.left.buffer,
    ready.right.buffer,
    bars.buffer,
  ]);
}

let queue: Promise<void> = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<MediaTask>) => {
  queue = queue
    .then(() => open(data))
    .catch((error: unknown) =>
      tell({
        kind: "refused",
        id: data.id,
        message: error instanceof Error ? error.message : "This file can't be opened.",
      }),
    );
};
