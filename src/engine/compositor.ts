import { placeAt } from "../project/edit";
import { PLAIN } from "../project/defaults";
import type { Part } from "../project/plan";
import type { ChangeKind, Clip, Look } from "../project/types";
import { CHANGE, COPY, PICTURE, PLANES, SCOPE, SCOPE_VERTEX, VERTEX } from "./shaders";
import { wheelToColour } from "./wheels";

/** Something that can be drawn, with its size. */
export type Picture = {
  image: TexImageSource;
  width: number;
  height: number;
  /** Quarter turns from the camera. */
  rotation: number;
  /** The same number means the same picture: nothing is sent to the graphics card again. */
  version: string;
  /** Titles are as large as the frame and have no look. */
  title: boolean;
};

const KINDS: ChangeKind[] = ["dissolve", "black", "scissors", "slide", "wipe", "zoom"];

type Target = { frame: WebGLFramebuffer; texture: WebGLTexture };
type Program = { program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null };

export const SCOPE_POINTS = { width: 240, height: 135 };

/** Puts all layers of a frame together on the graphics card. */
export class Compositor {
  readonly gl: WebGL2RenderingContext;
  private readonly picture: Program;
  private readonly change: Program;
  private readonly copy: Program;
  private readonly scope: Program;
  private planes: { program: Program; target: Target; width: number; height: number } | null = null;
  private readonly textures = new Map<
    string,
    { texture: WebGLTexture; version: string; used: number }
  >();
  private targets: Target[] = [];
  private width = 0;
  private height = 0;
  private count = 0;

  constructor(readonly canvas: OffscreenCanvas) {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance",
    });
    if (!gl) throw new Error("This browser can't draw with WebGL 2.");
    this.gl = gl;
    this.picture = this.build(VERTEX, PICTURE);
    this.change = this.build(VERTEX, CHANGE);
    this.copy = this.build(VERTEX, COPY);
    this.scope = this.build(SCOPE_VERTEX, SCOPE);
    const square = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, square);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  }

  private build(vertex: string, fragment: string): Program {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader) ?? "Broken shader");
      }
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, "corner");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "Broken program");
    }
    const places = new Map<string, WebGLUniformLocation | null>();
    return {
      program,
      at: (name) => {
        if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
        return places.get(name)!;
      },
    };
  }

  resize(width: number, height: number) {
    const { gl } = this;
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    for (const { frame, texture } of this.targets) {
      gl.deleteFramebuffer(frame);
      gl.deleteTexture(texture);
    }
    // The frame so far, the layer before, the layer now, and the change between them.
    this.targets = [0, 1, 2, 3].map(() => this.target(width, height));
  }

  private target(width: number, height: number): Target {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
    this.smooth(false);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { frame, texture };
  }

  private smooth(small: boolean) {
    const { gl } = this;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
  }

  /** Sends a picture to the graphics card, unless it is there already. */
  private textureOf(id: string, picture: Picture, small: boolean) {
    const { gl } = this;
    let known = this.textures.get(id);
    if (!known) {
      known = { texture: gl.createTexture(), version: "", used: 0 };
      this.textures.set(id, known);
    }
    known.used = this.count;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, known.texture);
    if (known.version !== picture.version) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture.image);
      known.version = picture.version;
      if (small) gl.generateMipmap(gl.TEXTURE_2D);
      this.smooth(small);
    }
  }

  /** @param parts from the lowest layer to the highest */
  draw(parts: Part[], pictures: Map<string, Picture>, frame: number, seed: number) {
    const { gl } = this;
    this.count++;
    const [ground, before, now, mixed] = this.targets;
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, this.width, this.height);
    this.clear(ground, 1);

    for (const part of parts) {
      this.clear(now, 0);
      this.layer(part.clip, pictures, frame, seed, now);
      let result = now;
      if (part.change) {
        this.clear(before, 0);
        if (part.before) this.layer(part.before, pictures, frame, seed, before);
        gl.disable(gl.BLEND);
        gl.useProgram(this.change.program);
        this.bind(this.change, "uBefore", before.texture, 0);
        this.bind(this.change, "uNow", now.texture, 1);
        gl.uniform1f(this.change.at("uShare"), part.change.share);
        gl.uniform1f(this.change.at("uAspect"), this.width / this.height);
        gl.uniform1i(this.change.at("uKind"), KINDS.indexOf(part.change.kind));
        this.full(this.change, mixed);
        result = mixed;
      }
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.copy.program);
      this.bind(this.copy, "uPicture", result.texture, 0);
      this.full(this.copy, ground);
      gl.disable(gl.BLEND);
    }

    // Pictures that were not needed for a while make room.
    for (const [id, { texture, used }] of this.textures) {
      if (this.count - used < 90) continue;
      gl.deleteTexture(texture);
      this.textures.delete(id);
    }
  }

  private clear(target: Target, opacity: number) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
    gl.clearColor(0, 0, 0, opacity);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  private bind(program: Program, name: string, texture: WebGLTexture, unit: number) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(program.at(name), unit);
  }

  private full(program: Program, target: Target | null) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame ?? null);
    gl.uniformMatrix3fv(program.at("uPlace"), false, [2, 0, 0, 0, 2, 0, -1, -1, 1]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private layer(
    clip: Clip,
    pictures: Map<string, Picture>,
    frame: number,
    seed: number,
    target: Target,
  ) {
    const picture = pictures.get(clip.id);
    if (!picture) return;
    const { gl } = this;
    const { x, y, size, turn, see } = placeAt(clip, frame);
    if (see <= 0 || size <= 0) return;
    const quarter = (((picture.rotation / 90) % 4) + 4) % 4;
    const wide = quarter % 2 ? picture.height : picture.width;
    const high = quarter % 2 ? picture.width : picture.height;
    // At size 1 the picture covers the whole frame.
    const cover = picture.title ? 1 : Math.max(this.width / wide, this.height / high);
    const w = picture.width * cover * size;
    const h = picture.height * cover * size;

    gl.useProgram(this.picture.program);
    this.textureOf(clip.id, picture, cover * size < 0.55);
    gl.uniform1i(this.picture.at("uPicture"), 0);
    this.look(clip.look, picture, see, seed);

    // Centre the unit square, make it as large as the picture, turn it, move it.
    const angle = -(turn * Math.PI) / 180 - (quarter * Math.PI) / 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const ax = 2 / this.width;
    const ay = 2 / this.height;
    const dx = 2 * x;
    const dy = -2 * y;
    gl.uniformMatrix3fv(this.picture.at("uPlace"), false, [
      w * c * ax,
      w * s * ay,
      0,
      -h * s * ax,
      h * c * ay,
      0,
      (-w * c + h * s) * 0.5 * ax + dx,
      (-w * s - h * c) * 0.5 * ay + dy,
      1,
    ]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private look(look: Look, picture: Picture, see: number, seed: number) {
    const { gl } = this;
    const { at } = this.picture;
    gl.uniform1f(at("uSee"), see);
    gl.uniform1i(at("uPlain"), picture.title || look === PLAIN ? 1 : 0);
    gl.uniform1f(at("uSeed"), seed % 997);
    gl.uniform1f(at("uAspect"), picture.width / picture.height);
    gl.uniform2f(at("uPixel"), 1 / picture.width, 1 / picture.height);
    for (const [name, value] of [
      ["uExposure", look.exposure],
      ["uContrast", look.contrast],
      ["uHighlights", look.highlights],
      ["uShadows", look.shadows],
      ["uWarmth", look.warmth],
      ["uTint", look.tint],
      ["uSaturation", look.saturation],
      ["uVibrance", look.vibrance],
      ["uFade", look.fade],
      ["uSharpen", look.sharpen],
      ["uVignette", look.vignette],
      ["uGrain", look.grain],
    ] as const) {
      gl.uniform1f(at(name), value);
    }
    gl.uniform3fv(at("uLow"), wheelToColour(look.low, 0.3));
    gl.uniform3fv(at("uMid"), wheelToColour(look.mid, 0.55));
    gl.uniform3fv(at("uHigh"), wheelToColour(look.high, 0.35));
  }

  /** Shows the finished frame on the canvas, with the scope below it when asked. */
  show(scope: number) {
    const { gl } = this;
    const [ground] = this.targets;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, scope, this.width, this.height);
    gl.useProgram(this.copy.program);
    this.bind(this.copy, "uPicture", ground.texture, 0);
    this.full(this.copy, null);
    if (!scope) return;
    gl.viewport(0, 0, this.width, scope);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, this.width, scope);
    gl.clearColor(0.07, 0.07, 0.07, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.scope.program);
    this.bind(this.scope, "uPicture", ground.texture, 0);
    const { width, height } = SCOPE_POINTS;
    gl.uniform2i(this.scope.at("uSize"), width, height);
    gl.uniform4f(this.scope.at("uArea"), 0, 0, 1, 1);
    gl.uniform1f(this.scope.at("uPower"), 0.11);
    gl.drawArrays(gl.POINTS, 0, width * height * 3);
    gl.disable(gl.BLEND);
  }

  /** The finished frame as a picture for a video file. The caller closes it. */
  film(timestamp: number, duration: number): VideoFrame {
    const { gl, width, height } = this;
    if (width % 4 || height % 2) throw new Error("The width has to be a multiple of 4.");
    if (this.planes?.width !== width || this.planes.height !== height) {
      this.planes = {
        program: this.planes?.program ?? this.build(VERTEX, PLANES),
        target: this.target(width / 4, (height * 3) / 2),
        width,
        height,
      };
    }
    const { program, target } = this.planes;
    gl.viewport(0, 0, width / 4, (height * 3) / 2);
    gl.disable(gl.BLEND);
    gl.useProgram(program.program);
    this.bind(program, "uPicture", this.targets[0].texture, 0);
    gl.uniform2i(program.at("uSize"), width, height);
    this.full(program, target);
    const data = new Uint8Array(width * height * 1.5);
    gl.readPixels(0, 0, width / 4, (height * 3) / 2, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return new VideoFrame(data, {
      format: "NV12",
      codedWidth: width,
      codedHeight: height,
      timestamp: Math.round(timestamp * 1e6),
      duration: Math.round(duration * 1e6),
      layout: [
        { offset: 0, stride: width },
        { offset: width * height, stride: width },
      ],
      colorSpace: { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false },
    });
  }
}
