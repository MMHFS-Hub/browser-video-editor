export const VERTEX = /* glsl */ `#version 300 es
in vec2 corner;
/** From the corners of the picture to the corners of the frame. */
uniform mat3 uPlace;
out vec2 vAt;
void main() {
  vAt = corner;
  vec3 at = uPlace * vec3(corner, 1.);
  gl_Position = vec4(at.xy, 0., 1.);
}`;

const HEAD = /* glsl */ `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 colour;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
`;

/** One picture with its look. The result is multiplied by its own opacity. */
export const PICTURE = /* glsl */ `${HEAD}
uniform sampler2D uPicture;
uniform vec2 uPixel;
uniform float uSee, uSeed, uAspect;
uniform float uExposure, uContrast, uHighlights, uShadows, uWarmth, uTint;
uniform float uSaturation, uVibrance, uFade, uSharpen, uVignette, uGrain;
/** What the three wheels add, already turned into red, green and blue. */
uniform vec3 uLow, uMid, uHigh;
uniform bool uPlain;

const vec3 EYE = vec3(.2126, .7152, .0722);

vec3 toLight(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 toScreen(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }

vec3 look(vec3 c) {
  // Light adds up, so brightness and warmth work on light, not on screen values.
  vec3 l = toLight(c) * exp2(uExposure);
  l *= vec3(1. + .30 * uWarmth + .10 * uTint, 1. + .02 * uWarmth - .14 * uTint, 1. - .34 * uWarmth + .10 * uTint);
  // Film doesn't clip: the brightest part bends.
  l = mix(l, .72 + .28 * (1. - exp(-(l - .72) / .28)), step(.72, l));
  c = toScreen(l);

  float y = dot(c, EYE);
  c *= 1. + uShadows * .9 * pow(1. - clamp(y, 0., 1.), 3.);
  float bright = smoothstep(.35, .95, y);
  c = uHighlights > 0. ? mix(c, 1. - (1. - c) * (1. - c), uHighlights * bright * .6) : c * (1. + uHighlights * .38 * bright);

  c = c * (1. + uHigh) + uLow * (1. - c) * (1. - c);
  c = pow(max(c, 0.), 1. / max(vec3(.2), 1. + uMid));

  // An S through the middle.
  float k = uContrast;
  vec3 s = c * c * (3. - 2. * c);
  c = k > 0. ? mix(c, s, k) : mix(c, vec3(.45) + (c - .45) * .45, -k);

  y = dot(c, EYE);
  float most = max(c.r, max(c.g, c.b)), least = min(c.r, min(c.g, c.b));
  float dull = 1. - clamp((most - least) / max(most, 1e-3), 0., 1.);
  c = mix(vec3(y), c, max(0., 1. + uSaturation + uVibrance * dull * .9));

  c = c * (1. - uFade * .22) + uFade * vec3(.085, .088, .10);
  return c;
}

void main() {
  vec4 p = texture(uPicture, vAt);
  if (uPlain) { colour = p * uSee; return; }
  vec3 c = p.a > 0. ? p.rgb / p.a : p.rgb;
  if (uSharpen > 0.) {
    vec3 round4 = texture(uPicture, vAt + vec2(uPixel.x, 0.)).rgb + texture(uPicture, vAt - vec2(uPixel.x, 0.)).rgb
      + texture(uPicture, vAt + vec2(0., uPixel.y)).rgb + texture(uPicture, vAt - vec2(0., uPixel.y)).rgb;
    c = max(c + (c - round4 / 4.) * uSharpen * 1.6, 0.);
  }
  c = look(c);
  vec2 from = (vAt - .5) * vec2(uAspect, 1.) / max(1., uAspect) * 2.;
  c *= 1. - uVignette * .85 * smoothstep(.45, 1.5, length(from));
  float grain = hash(floor(gl_FragCoord.xy) + uSeed * 91.7) + hash(floor(gl_FragCoord.xy) + uSeed * 47.3 + 11.) - 1.;
  c += grain * uGrain * .13 * (1. - .6 * dot(c, EYE));
  // A trace of noise keeps soft skies free from bands.
  c += (hash(gl_FragCoord.xy + uSeed) - .5) / 255.;
  colour = vec4(clamp(c, 0., 1.) * p.a, p.a) * uSee;
}`;

/** Lays one finished layer over the rest, or replaces one layer with another. */
export const CHANGE = /* glsl */ `${HEAD}
uniform sampler2D uBefore, uNow;
uniform float uShare, uAspect;
uniform int uKind;

float ease(float t) { t = clamp(t, 0., 1.); return t * t * (3. - 2. * t); }
vec4 before(vec2 p) { return texture(uBefore, p); }
vec4 now(vec2 p) { return texture(uNow, p); }
bool within(vec2 p) { return all(greaterThanEqual(p, vec2(0.))) && all(lessThanEqual(p, vec2(1.))); }

/** The edge that pinking shears leave: small teeth. */
float teeth(float y) { return (abs(fract(y * 22.) - .5) - .25) * .034 / uAspect; }

void main() {
  vec2 p = vAt;
  float t = uShare;
  if (uKind == 0) colour = mix(before(p), now(p), ease(t));
  else if (uKind == 1) colour = t < .5 ? before(p) * vec4(vec3(1. - ease(t * 2.)), 1.) : now(p) * vec4(vec3(ease(t * 2. - 1.)), 1.);
  else if (uKind == 2) {
    // First the cut runs down the picture, then both halves fall to the sides.
    float cut = ease(t / .34), open = pow(max(0., (t - .26) / .74), 1.7) * .62;
    float y = 1. - p.y, line = .5 + teeth(p.y);
    float gap = open * step(y, cut);
    vec4 under = now(p);
    colour = under;
    float left = p.x + gap, right = p.x - gap;
    float shade = 0.;
    if (y > cut) { colour = before(p); }
    else if (left < line) { colour = before(vec2(left, p.y)); shade = smoothstep(.007, 0., line - left); }
    else if (right > line) { colour = before(vec2(right, p.y)); shade = smoothstep(.007, 0., right - line); }
    else {
      float near = min(left - line, line - right);
      colour.rgb *= 1. - .45 * exp(-near * 26.) * (1. - open);
    }
    // White paper shows along the fresh edge.
    colour.rgb = mix(colour.rgb, vec3(.95) * colour.a, shade * .55 * step(y, cut));
    float blade = abs(p.x - .5) * uAspect;
    if (cut < 1.) colour.rgb = mix(colour.rgb, vec3(0.), .35 * exp(-abs(y - cut) * 40.) * exp(-blade * 40.));
  } else if (uKind == 3) {
    float by = ease(t);
    vec2 a = p + vec2(by, 0.), b = p + vec2(by - 1., 0.);
    colour = within(b) ? now(b) : before(a);
  } else if (uKind == 4) {
    float edge = (p.x + (1. - p.y) * .35) / 1.35, line = t * 1.16 - .08;
    colour = mix(now(p), before(p), smoothstep(line - .08, line + .08, edge));
  } else {
    float into = ease(t), fast = sin(t * 3.14159);
    vec4 sum = vec4(0.);
    for (int i = 0; i < 12; i++) {
      float k = (float(i) + hash(gl_FragCoord.xy)) / 12.;
      float zoom = 1. / (1. + 1.4 * into + .22 * fast * k);
      vec2 a = (p - .5) * zoom + .5;
      float back = mix(1.5, 1., into) - .22 * fast * k;
      vec2 b = clamp((p - .5) * back + .5, 0., 1.);
      sum += mix(before(a), now(b), smoothstep(.35, .65, t));
    }
    colour = sum / 12.;
  }
}`;

export const COPY = /* glsl */ `${HEAD}
uniform sampler2D uPicture;
void main() { colour = texture(uPicture, vAt); }`;

/** Every point of a small copy of the picture lands at the height of its brightness. */
export const SCOPE_VERTEX = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uPicture;
uniform ivec2 uSize;
uniform vec4 uArea;
flat out int vChannel;
void main() {
  int all = uSize.x * uSize.y;
  int channel = gl_VertexID / all, i = gl_VertexID % all;
  ivec2 at = ivec2(i % uSize.x, i / uSize.x);
  vec3 c = texture(uPicture, (vec2(at) + .5) / vec2(uSize)).rgb;
  float value = channel == 0 ? c.r : channel == 1 ? c.g : c.b;
  float x = (float(channel) + .04 + .92 * (float(at.x) + .5) / float(uSize.x)) / 3.;
  vec2 place = uArea.xy + uArea.zw * vec2(x, .05 + .9 * value);
  gl_Position = vec4(place * 2. - 1., 0., 1.);
  gl_PointSize = 1.;
  vChannel = channel;
}`;

export const SCOPE = /* glsl */ `#version 300 es
precision highp float;
flat in int vChannel;
uniform float uPower;
out vec4 colour;
void main() {
  vec3 c = vChannel == 0 ? vec3(1., .30, .24) : vChannel == 1 ? vec3(.34, .95, .42) : vec3(.34, .52, 1.);
  colour = vec4(c * uPower, uPower);
}`;

/**
 * Turns the finished frame into the format of video files: one brightness for
 * every pixel, one colour for four of them. Four bytes go into each pixel of the
 * target: first all rows of brightness, then blue and red in turns.
 * Video keeps black at 16 and white at 235, as televisions and phones expect it.
 */
export const PLANES = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPicture;
uniform ivec2 uSize;
out vec4 colour;

vec3 at(vec2 pixel) { return texture(uPicture, vec2(pixel.x, float(uSize.y) - pixel.y) / vec2(uSize)).rgb; }
float bright(int x, int y) { return (16. + 219. * dot(at(vec2(x, y) + .5), vec3(.2126, .7152, .0722))) / 255.; }
vec2 shade(int x, int y) {
  // The colour of four pixels sits on the left edge of its square.
  vec3 c = .5 * (at(vec2(2 * x, 2 * y + 1)) + at(vec2(2 * x + 1, 2 * y + 1)));
  return (128. + 224. * vec2(dot(c, vec3(-.1146, -.3854, .5)), dot(c, vec3(.5, -.4542, -.0458)))) / 255.;
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int x = p.x * 4, y = p.y;
  if (y < uSize.y) colour = vec4(bright(x, y), bright(x + 1, y), bright(x + 2, y), bright(x + 3, y));
  else colour = vec4(shade(x / 2, y - uSize.y), shade(x / 2 + 1, y - uSize.y));
}`;
