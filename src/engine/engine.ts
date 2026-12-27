import { ALL_FORMATS, BlobSource, Input, VideoSampleSink, type VideoSample } from "mediabunny";
import { assetOf, endOf, secondOf } from "../project/edit";
import { planOf } from "../project/plan";
import type { Clip, Id, Project } from "../project/types";
import { Compositor, type Picture } from "./compositor";
import { loadFont } from "./fonts";
import { Reader } from "./reader";
import { drawTitle, rightToLeft, titleStep } from "./titles";

/** Readers of clips that start this soon are made ready in advance. */
const SOON = 1.2;

type OpenFile = { sink: Promise<VideoSampleSink | null> };

/** Draws any frame of a project. Runs in a worker, for the preview and for the export. */
export class Engine {
  readonly canvas = new OffscreenCanvas(16, 16);
  private readonly compositor = new Compositor(this.canvas);
  private readonly blobs = new Map<Id, Blob>();
  private readonly files = new Map<Id, OpenFile>();
  private readonly images = new Map<Id, Promise<ImageBitmap | null>>();
  private readonly readers = new Map<Id, { reader: Reader; asset: Id }>();
  private readonly titles = new Map<Id, { canvas: OffscreenCanvas; key: string }>();
  private count = 0;
  project: Project | null = null;

  addFile(id: Id, blob: Blob) {
    this.blobs.set(id, blob);
    this.files.delete(id);
    this.images.delete(id);
  }

  private sinkOf(asset: Id) {
    let file = this.files.get(asset);
    if (!file) {
      const blob = this.blobs.get(asset);
      if (!blob) return null;
      const open = async () => {
        const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
        const track = await input.getPrimaryVideoTrack();
        return track && (await track.canDecode()) ? new VideoSampleSink(track) : null;
      };
      file = { sink: open() };
      this.files.set(asset, file);
    }
    return file.sink;
  }

  private async readerOf(clip: Clip, asset: Id) {
    let known = this.readers.get(clip.id);
    if (known && known.asset !== asset) {
      known.reader.close();
      known = undefined;
    }
    if (!known) {
      const sink = await this.sinkOf(asset);
      if (!sink) return null;
      // Somebody else may have opened it while this one waited.
      known = this.readers.get(clip.id) ?? { reader: new Reader(sink), asset };
      this.readers.set(clip.id, known);
    }
    known.reader.used = this.count;
    return known.reader;
  }

  private imageOf(asset: Id) {
    let image = this.images.get(asset);
    const blob = this.blobs.get(asset);
    if (!image && blob) {
      image = createImageBitmap(blob, { imageOrientation: "flipY" }).catch(() => null);
      this.images.set(asset, image);
    }
    return image;
  }

  private async pictureOf(
    project: Project,
    clip: Clip,
    frame: number,
    width: number,
    height: number,
    frames: VideoFrame[],
  ): Promise<Picture | null> {
    if (clip.what.kind === "title") return this.titleOf(clip, frame, width, height);
    const asset = assetOf(project, clip);
    if (!asset) return null;
    if (asset.kind === "picture") {
      const image = await this.imageOf(asset.id);
      return image ? this.still(image, asset.id) : null;
    }
    const reader = await this.readerOf(clip, asset.id);
    // The last picture stays when a change needs more than the file has.
    const second = Math.min(secondOf(clip, frame, project.fps), Math.max(0, asset.length - 0.001));
    const sample = await reader?.at(second);
    if (!sample) return null;
    return this.moving(sample, frames);
  }

  private still(image: ImageBitmap, id: Id): Picture {
    return {
      image,
      width: image.width,
      height: image.height,
      rotation: 0,
      version: id,
      title: false,
    };
  }

  private moving(sample: VideoSample, frames: VideoFrame[]): Picture {
    const image = sample.toVideoFrame();
    frames.push(image);
    return {
      image,
      width: image.displayWidth,
      height: image.displayHeight,
      rotation: sample.rotation,
      version: `${sample.timestamp}`,
      title: false,
    };
  }

  private async titleOf(
    clip: Clip,
    frame: number,
    width: number,
    height: number,
  ): Promise<Picture> {
    const { title } = clip.what as { title: Parameters<typeof drawTitle>[1] };
    await Promise.all([
      loadFont(title.font),
      rightToLeft(title.text) ? loadFont("Noto Nastaliq Urdu") : null,
    ]);
    const at = frame - clip.start;
    const step = titleStep(title, at, clip.length);
    const key = JSON.stringify([title, width, height, step, step < 0 ? 0 : clip.length]);
    let known = this.titles.get(clip.id);
    if (!known) {
      known = { canvas: new OffscreenCanvas(width, height), key: "" };
      this.titles.set(clip.id, known);
    }
    if (known.key !== key) {
      if (known.canvas.width !== width) known.canvas.width = width;
      if (known.canvas.height !== height) known.canvas.height = height;
      const settled = step < 0 ? Math.min(clip.length - 12, 200) : at;
      drawTitle(known.canvas.getContext("2d")!, title, width, height, settled, clip.length);
      known.key = key;
    }
    return { image: known.canvas, width, height, rotation: 0, version: key, title: true };
  }

  /** Draws a frame and shows it on the canvas, with the scope below when asked. */
  async show(frame: number, width: number, height: number, scope: number) {
    const { canvas } = this;
    await this.draw(frame, width, height);
    if (canvas.width !== width || canvas.height !== height + scope) {
      canvas.width = width;
      canvas.height = height + scope;
    }
    this.compositor.show(scope);
  }

  /** Draws a frame for a video file. */
  async film(frame: number, width: number, height: number) {
    await this.draw(frame, width, height);
    const { fps } = this.project!;
    return this.compositor.film(frame / fps, 1 / fps);
  }

  private async draw(frame: number, width: number, height: number) {
    const { project } = this;
    if (!project) return;
    this.count++;
    this.compositor.resize(width, height);
    const parts = planOf(project, frame);
    const needed = parts.flatMap(({ clip, before }) => (before ? [before, clip] : [clip]));
    const frames: VideoFrame[] = [];
    const pictures = new Map<Id, Picture>();
    await Promise.all(
      needed.map(async (clip) => {
        const picture = await this.pictureOf(project, clip, frame, width, height, frames);
        if (picture) pictures.set(clip.id, picture);
      }),
    );
    this.compositor.draw(parts, pictures, frame, frame);
    for (const image of frames) image.close();
    this.tidy(project, frame);
  }

  /** Opens the clips that come next and closes those that are far away. */
  private tidy(project: Project, frame: number) {
    for (const clip of project.clips) {
      if (clip.what.kind !== "media" || this.readers.has(clip.id)) continue;
      const wait = (clip.start - frame) / project.fps;
      const asset = assetOf(project, clip);
      if (wait <= 0 || wait > SOON || asset?.kind !== "video") continue;
      void this.readerOf(clip, asset.id).then((reader) =>
        reader?.at((clip.what as { in: number }).in),
      );
    }
    for (const [id, { reader }] of this.readers) {
      const clip = project.clips.find((one) => one.id === id);
      const near =
        clip &&
        frame > clip.start - SOON * project.fps * 1.5 &&
        frame < endOf(clip) + SOON * project.fps * 1.5;
      if (near || this.count - reader.used < 30) continue;
      reader.close();
      this.readers.delete(id);
    }
    for (const id of this.titles.keys()) {
      if (!project.clips.some((clip) => clip.id === id)) this.titles.delete(id);
    }
  }

  close() {
    for (const { reader } of this.readers.values()) reader.close();
    this.readers.clear();
  }
}
