import type { Id, Project } from "../project/types";
import { mix, voicesOf, type Sound } from "../sound/mix";
import { RATE } from "../sound/resample";

const BLOCK = RATE / 10;
const AHEAD = 0.45;

/** Plays the mix. It is also the clock: pictures follow the sound, never the other way. */
export class Speaker {
  private context: AudioContext | null = null;
  private nodes: AudioBufferSourceNode[] = [];
  private timer = 0;
  private began = 0;
  private from = 0;
  private next = 0;

  start(from: number, project: () => Project, sounds: () => Map<Id, Sound>) {
    this.stop();
    this.context ??= new AudioContext({ sampleRate: RATE, latencyHint: "interactive" });
    const { context } = this;
    void context.resume();
    this.from = from;
    this.began = context.currentTime + 0.06;
    this.next = Math.round((from / project().fps) * RATE);
    const first = this.next;
    let known: Project | null = null;
    let voices: ReturnType<typeof voicesOf> = [];
    let count = -1;
    const fill = () => {
      const now = project();
      const all = sounds();
      if (now !== known || all.size !== count) {
        voices = voicesOf(now, all);
        known = now;
        count = all.size;
      }
      while (this.began + (this.next - first) / RATE < context.currentTime + AHEAD) {
        const at = this.began + (this.next - first) / RATE;
        const [left, right] = mix(voices, this.next, BLOCK);
        this.next += BLOCK;
        // After a long break in the page, old blocks are skipped.
        if (at + BLOCK / RATE < context.currentTime) continue;
        const buffer = context.createBuffer(2, BLOCK, RATE);
        buffer.copyToChannel(left as Float32Array<ArrayBuffer>, 0);
        buffer.copyToChannel(right as Float32Array<ArrayBuffer>, 1);
        const node = context.createBufferSource();
        node.buffer = buffer;
        node.connect(context.destination);
        node.start(at);
        node.onended = () => {
          this.nodes = this.nodes.filter((one) => one !== node);
        };
        this.nodes.push(node);
      }
    };
    fill();
    this.timer = window.setInterval(fill, 120);
  }

  /** The frame that is heard right now. */
  frame(fps: number) {
    const { context } = this;
    if (!context) return this.from;
    const late = context.outputLatency || context.baseLatency || 0;
    return this.from + Math.max(0, context.currentTime - this.began - late) * fps;
  }

  stop() {
    window.clearInterval(this.timer);
    for (const node of this.nodes) {
      node.onended = null;
      node.stop();
    }
    this.nodes = [];
  }
}
