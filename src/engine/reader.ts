import type { VideoSample, VideoSampleSink } from "mediabunny";

/** Farther ahead than this, it is quicker to start again from a key picture. */
const AHEAD = 1.5;

/** Reads the pictures of one clip. Playing on is cheap, jumping starts over. */
export class Reader {
  private run: AsyncGenerator<VideoSample, void, unknown> | null = null;
  private now: VideoSample | null = null;
  private next: VideoSample | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  used = 0;

  constructor(private readonly sink: VideoSampleSink) {}

  /** The picture that is seen at this second of the file. It belongs to the reader. */
  at(second: number): Promise<VideoSample | null> {
    const result = this.queue.then(() => this.go(second));
    this.queue = result.catch(() => null);
    return result;
  }

  private async go(second: number) {
    const on =
      this.now && second >= this.now.timestamp - 1e-3 && second < this.now.timestamp + AHEAD;
    if (!on) {
      await this.stop();
      this.run = this.sink.samples(Math.max(0, second));
      this.now = await this.pull();
      this.next = await this.pull();
    }
    while (this.next && this.next.timestamp <= second + 1e-3) {
      this.now?.close();
      this.now = this.next;
      this.next = await this.pull();
    }
    return this.now;
  }

  private async pull() {
    const step = await this.run?.next();
    return step && !step.done ? step.value : null;
  }

  private async stop() {
    this.now?.close();
    this.next?.close();
    this.now = this.next = null;
    const run = this.run;
    this.run = null;
    await run?.return();
  }

  close() {
    this.queue = this.queue.then(() => this.stop());
  }
}
