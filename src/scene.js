import * as THREE from '../vendor/three.module.min.js';
import { W, H, squareTo, inv3 } from './camera.js';

const TAU = Math.PI * 2;

const PLACE = `
uniform mat4 uView;
vec4 place(vec2 p, float near) {
  float d = 1.0 / near;
  return uView * vec4((p.x * 0.5 - 672.0) / 1500.0 * d, (p.y * 0.5 - 378.0) / 1500.0 * d, d, 1.0);
}`;

const LAYER_VERT =
  PLACE +
  `
uniform vec2 uNear, uPivot, uShift;
uniform vec4 uCrop;
uniform float uFlat, uRot, uBend, uBendLen, uStretch, uBreath;
uniform vec4 uBackX; uniform vec2 uBackY;
varying vec2 vMap, vCanvas;
void main() {
  vec2 p = position.xy;
  vCanvas = p / vec2(2688.0, 1512.0);
  vMap = (p - uCrop.xy) / (uCrop.zw - uCrop.xy);
  float near = mix(mix(uNear.x, uNear.y, vCanvas.y), 1.0, uFlat);
  float up = clamp((uPivot.y - p.y) / uBendLen, 0.0, 1.0);
  float back = smoothstep(uBackX.x, uBackX.y, p.x) * (1.0 - smoothstep(uBackX.z, uBackX.w, p.x))
             * (1.0 - smoothstep(uBackY.x, uBackY.y, p.y));
  p.y = uPivot.y + (p.y - uPivot.y) * uStretch;
  p.x += uBend * up * up;
  p.y -= uBreath * back;
  vec2 q = p - uPivot;
  float c = cos(uRot), s = sin(uRot);
  p = uPivot + vec2(c * q.x - s * q.y, s * q.x + c * q.y) + uShift;
  gl_Position = place(p, near);
}`;

const LAYER_FRAG = `
uniform sampler2D uMap, sunMap;
uniform float k, uSun, uOpacity, uLamp;
uniform vec2 uMouth, uAim;
varying vec2 vMap, vCanvas;
void main() {
  vec4 t = texture2D(uMap, vMap, -0.5);
  if (t.a < 0.002) discard;
  vec3 c = min(t.rgb / t.a, 1.0);
  c *= vec3(1.015, 0.975, 0.915);
  if (uSun > 0.5) {
    vec3 m = texture2D(sunMap, vCanvas).rgb;
    vec3 o = c * (1.0 - m.g * vec3(0.10, 0.17, 0.20));
    float y = clamp(((o.r + o.g + o.b) / 3.0) / 0.431, 0.0, 1.0);
    vec3 lit = min(c * vec3(1.24, 1.00, 0.80) + (1.0 - c) * vec3(0.24, 0.10, 0.02) * y, vec3(1.0, 0.878, 0.698));
    o += (lit - o) * k * m.r;
    c = mix(o, vec3(1.0, 0.804, 0.549), 0.20 * k * m.b);
  }
  if (uLamp > 0.001) {
    vec2 q = vCanvas * vec2(2688.0, 1512.0), n = normalize(uAim), v = q - (uMouth - n * 95.0);
    float far = length(v);
    float L = smoothstep(0.80, 0.93, dot(v / far, n)) * smoothstep(-6.0, 14.0, dot(q - uMouth, n)) * (1.0 - smoothstep(260.0, 900.0, far));
    vec3 lit = min(c * vec3(1.26, 1.04, 0.72) + vec3(0.13, 0.065, 0.0), vec3(1.0, 0.905, 0.64));
    c = mix(c, mix(c * vec3(0.84, 0.80, 0.80), lit, L), uLamp);
  }
  float a = t.a * uOpacity;
  gl_FragColor = vec4(min(c, 1.0) * a, a);
}`;

const LEAF_VERT =
  PLACE +
  `
attribute vec4 seed;
uniform float uTime, uSize, uFall, uSway, uNearL;
uniform vec4 uArea;
varying vec2 vUv; varying float vTone;
void main() {
  float life = fract(seed.x + uTime / (uFall * (0.8 + 0.5 * seed.y)));
  float a = 6.2832 * (seed.z + life * (2.0 + seed.y));
  vec2 at = vec2(mix(uArea.x, uArea.z, seed.w), mix(uArea.y, uArea.w, life));
  at.x += sin(a) * uSway + life * 40.0;
  float r = sin(a + 1.0) * 0.9 + seed.z * 6.2832;
  vec2 q = position.xy * uSize * vec2(1.0, 0.62 + 0.3 * sin(a * 1.7)) * (0.8 + 0.5 * seed.y);
  vUv = position.xy; vTone = seed.y;
  gl_Position = place(at + vec2(cos(r) * q.x - sin(r) * q.y, sin(r) * q.x + cos(r) * q.y), uNearL);
}`;
const LEAF_FRAG = `
varying vec2 vUv; varying float vTone;
void main() {
  float w = 0.62 * (1.0 - vUv.x * vUv.x) * (1.0 - 0.25 * vUv.x);
  float d = w - abs(vUv.y);
  float a = smoothstep(0.0, 0.12, d);
  vec3 c = mix(vec3(0.76, 0.34, 0.13), vec3(0.90, 0.60, 0.24), vTone);
  float ink = max(1.0 - smoothstep(0.08, 0.2, d), (1.0 - smoothstep(0.03, 0.09, abs(vUv.y))) * 0.6);
  c = mix(c, vec3(0.42, 0.20, 0.10), ink * 0.8) * vec3(1.015, 0.975, 0.915);
  gl_FragColor = vec4(c * a, a);
}`;

const BULB_VERT =
  PLACE +
  `
attribute vec3 bulb; attribute vec2 lit;
uniform float uTime, uRadius, uPower;
varying vec2 vUv; varying float vOn, uParty; varying vec3 vC;
void main() {
  float f = 0.5 + 0.28 * sin(uTime * (0.9 + bulb.z) + bulb.z * 40.0) + 0.22 * sin(uTime * (3.1 + 2.0 * bulb.z) + bulb.z * 91.0);
  vOn = f * uPower;
  float n = lit.y; uParty = lit.x;
  vC = n < 1.0 ? vec3(0.93, 0.27, 0.33) : n < 2.0 ? vec3(0.13, 0.62, 0.58) : n < 3.0 ? vec3(0.95, 0.45, 0.64) : n < 4.0 ? vec3(0.27, 0.42, 0.85) : vec3(0.56, 0.30, 0.78);
  vUv = position.xy;
  gl_Position = place(bulb.xy + position.xy * uRadius, 1.0);
}`;
const BULB_FRAG = `
varying vec2 vUv; varying float vOn, uParty; varying vec3 vC;
void main() {
  float r = length(vUv);
  float g = pow(max(0.0, 1.0 - r), 2.0) + 0.5 * (1.0 - smoothstep(0.2, 0.42, r));
  float a = ((1.0 - smoothstep(0.26, 0.36, r)) * 0.80 + 0.42 * pow(max(0.0, 1.0 - r), 1.5)) * uParty; a = min(a, 0.85);
  gl_FragColor = vec4(mix(vec3(1.0, 0.66, 0.26) * g * vOn, mix(vC, vec3(1.0), 0.35 * (1.0 - smoothstep(0.0, 0.16, r))) * a, uParty), a);
}`;

const STEAM_VERT =
  PLACE +
  `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = place(position.xy, 1.0); }`;
const STEAM_FRAG = `
uniform float uTime, uStrength, uPeriod;
varying vec2 vUv;
float wisp(float x, float h, float seed, float t) {
  float sway = (0.03 + 0.13 * h) * sin(h * 7.5 - t * 1.7 + seed) + 0.05 * h * sin(h * 13.0 - t * 2.6 + seed * 2.0);
  float line = abs(x - sway);
  float broken = 0.55 + 0.45 * sin(h * 5.0 - t * 1.2 + seed * 3.0);
  return (1.0 - smoothstep(0.012, 0.04, line)) * broken + 0.25 * (1.0 - smoothstep(0.0, 0.14, line)) * broken;
}
void main() {
  float h = 1.0 - vUv.y, x = vUv.x - 0.5, t = uTime * 6.2832 / uPeriod;
  float a = wisp(x + 0.12, h, 0.0, t) + wisp(x - 0.10, h * 1.12, 2.4, t);
  a *= smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.45, 1.0, h)) * uStrength;
  a = clamp(a, 0.0, 1.0);
  gl_FragColor = vec4(vec3(0.60, 0.53, 0.46) * a, a);
}`;

const ART_VERT =
  PLACE +
  `
attribute vec3 uvq;
uniform vec2 uMid, uLift;
varying vec3 vUvq;
void main() {
  vUvq = uvq;
  gl_Position = place(uMid + (position.xy - uMid) * (1.0 + uLift.x) - vec2(0.0, uLift.y), 1.0);
}`;
const ART_FRAG = `
uniform sampler2D uMap;
varying vec3 vUvq;
void main() { gl_FragColor = vec4(texture2D(uMap, vUvq.xy / vUvq.z, -0.5).rgb, 1.0); }`;
const SHADOW_FRAG = `
uniform float uOn;
varying vec3 vUvq;
void main() {
  vec2 p = vUvq.xy / vUvq.z, d = min(p, 1.0 - p);
  float a = smoothstep(0.0, 0.07, d.x) * smoothstep(0.0, 0.045, d.y) * 0.4 * uOn;
  gl_FragColor = vec4(vec3(0.20, 0.11, 0.06) * a, a);
}`;

const GLOW_VERT =
  PLACE +
  `
uniform vec2 uAt; uniform float uRadius;
varying vec2 vUv;
void main() { vUv = position.xy; gl_Position = place(uAt + position.xy * uRadius, 1.0); }`;
const GLOW_FRAG = `
uniform vec3 uTint; uniform float uPower, uRays;
varying vec2 vUv;
void main() {
  float r = length(vUv), soft = max(0.0, 1.0 - r);
  float g = 0.55 * soft * soft + 0.9 * pow(soft, 7.0);
  vec2 a = abs(vUv);
  g += uRays * soft * (0.012 / (a.y + 0.012) * (1.0 - a.x) + 0.012 / (a.x + 0.012) * (1.0 - a.y));
  gl_FragColor = vec4(uTint * g * uPower, 0.0);
}`;

const DUST_VERT =
  PLACE +
  `
attribute vec4 dust;
uniform float uHead, uSize, uLife, uFade, uGold;
varying vec2 vUv; varying float vOn, vGold;
float r(float n) { return fract(sin(n * 91.7) * 4375.5); }
void main() {
  vGold = step(1.0 - uGold, r(dust.w + 11.0));
  float age = uHead - dust.z, life = uLife * (0.45 + 0.75 * r(dust.w));
  float u = clamp(age / life, 0.0, 1.0);
  vOn = step(0.0, age) * (1.0 - u * u) * (0.65 + 0.35 * sin(uHead * 17.0 + dust.w * 40.0)) * uFade;
  float size = uSize * (0.4 + 1.2 * pow(r(dust.w + 3.0), 1.6)) * smoothstep(0.0, 0.08, u) * (1.0 - 0.45 * u);
  vec2 drift = vec2((r(dust.w + 7.0) - 0.5) * 60.0 * u, 46.0 * u * u);
  float t = dust.w * 6.0 + age * 0.8, c = cos(t * 0.3), s = sin(t * 0.3);
  vUv = position.xy;
  gl_Position = place(dust.xy + drift + vec2(c * position.x - s * position.y, s * position.x + c * position.y) * size, 1.0);
}`;

const FLY_VERT =
  PLACE +
  `
uniform vec2 uAt, uDir; uniform float uSize;
varying vec2 vUv;
void main() { vUv = position.xy; gl_Position = place(uAt + (uDir * position.y + vec2(-uDir.y, uDir.x) * position.x) * uSize, 1.0); }`;
const FLY_FRAG = `
uniform float uFade, uFlap;
varying vec2 vUv;
float wing(vec2 p, vec2 c, vec2 r, float t) { p -= c; p = vec2(cos(t) * p.x - sin(t) * p.y, sin(t) * p.x + cos(t) * p.y) / r; return length(p) - 1.0; }
void main() {
  float x = abs(vUv.x), y = vUv.y;
  vec2 q = vec2(x / uFlap, y - 0.10 * x / uFlap * (1.0 - uFlap));
  float fore = wing(q, vec2(0.45, 0.30), vec2(0.50, 0.38), -0.62), hind = wing(q, vec2(0.33, -0.36), vec2(0.37, 0.33), 0.75);
  float d = min(fore, hind), soft = 0.10;
  float a = 1.0 - smoothstep(-soft * 0.5, soft * 0.5, d);
  vec3 c = mix(vec3(0.16, 0.30, 0.66), vec3(0.06, 0.12, 0.36), smoothstep(-0.95, -0.35, d));
  c = mix(c, vec3(0.03, 0.05, 0.16), smoothstep(-0.30, -0.16, d));
  c = mix(c, vec3(0.03, 0.05, 0.16), (1.0 - smoothstep(0.0, 0.09, abs(fore - hind))) * 0.7);
  float dots = min(length((q - vec2(0.70, 0.50)) * vec2(1.0, 1.2)), min(length(q - vec2(0.80, 0.33)), length(q - vec2(0.46, -0.50))));
  c = mix(c, vec3(0.80, 0.88, 1.0), 1.0 - smoothstep(0.04, 0.075, dots));
  c *= 0.78 + 0.32 * uFlap;
  float body = 1.0 - smoothstep(0.85, 1.15, length(vec2(vUv.x / 0.055, (y + 0.02) / 0.42)));
  float feel = (1.0 - smoothstep(0.012, 0.035, abs(x - 0.03 - 0.9 * (y - 0.36) * (y - 0.30)))) * step(0.36, y) * step(y, 0.78);
  c = mix(c, vec3(0.05, 0.05, 0.10), max(body, feel)); a = max(a, max(body, feel * 0.9)) * uFade;
  gl_FragColor = vec4(c * a, a);
}`;

const BITS_VERT =
  PLACE +
  `
attribute vec4 bit;
uniform float uT, uLong, uSpeed, uFall, uSize; uniform vec2 uAt;
varying vec2 vUv; varying vec3 vC; varying float vKind, vOn;
void main() {
  float a = -1.5708 + (bit.x - 0.5) * 2.7, v = uSpeed * (0.25 + 0.75 * bit.y), drag = (1.0 - exp(-2.6 * uT)) / 2.6;
  vec2 p = uAt + vec2(cos(a), sin(a)) * v * drag + vec2(sin(uT * 5.0 + bit.z * 40.0) * 7.0 * uT, 0.5 * uFall * uT * uT * (0.5 + 0.5 * bit.w));
  float r = bit.z * 6.28 + uT * (bit.w - 0.5) * 9.0;
  vKind = floor(bit.w * 2.999);
  vec2 q = position.xy * uSize * (0.7 + 0.6 * bit.y) * (vKind < 0.5 ? vec2(1.0, 0.55 * max(0.25, abs(cos(uT * 7.0 + bit.x * 30.0)))) : vec2(vKind > 1.5 ? 1.15 : 0.6));
  if (vKind > 1.5) r *= 0.12;
  vUv = position.xy;
  float n = floor(bit.z * 5.999);
  vC = n < 1.0 ? vec3(0.91, 0.30, 0.36) : n < 2.0 ? vec3(0.98, 0.74, 0.22) : n < 3.0 ? vec3(0.25, 0.62, 0.60) : n < 4.0 ? vec3(0.96, 0.55, 0.66) : n < 5.0 ? vec3(0.35, 0.45, 0.80) : vec3(0.93, 0.47, 0.18);
  vOn = smoothstep(0.0, 0.05, uT) * (1.0 - smoothstep(uLong * 0.65, uLong, uT));
  gl_Position = place(p + vec2(cos(r) * q.x - sin(r) * q.y, sin(r) * q.x + cos(r) * q.y), 1.0);
}`;
const BITS_FRAG = `
varying vec2 vUv; varying vec3 vC; varying float vKind, vOn;
void main() {
  float a = 1.0;
  if (vKind > 1.5) { float x = abs(vUv.x), y = 0.22 - vUv.y - 0.62 * sqrt(x); a = 1.0 - smoothstep(0.66, 0.76, length(vec2(x, y))); }
  else if (vKind > 0.5) a = 1.0 - smoothstep(0.82, 1.0, length(vUv));
  a *= vOn;
  gl_FragColor = vec4(vC * a, a);
}`;
const STAR_FRAG = `
varying vec2 vUv; varying float vOn, vGold;
void main() {
  if (vOn < 0.004) discard;
  float d = sqrt(abs(vUv.x)) + sqrt(abs(vUv.y));
  float star = 1.0 - smoothstep(0.82, 1.0, d);
  float shade = 0.5 * pow(max(0.0, 1.0 - length(vUv)), 1.3);
  float a = max(star, shade) * vOn;
  gl_FragColor = vec4(mix(vec3(0.42, 0.27, 0.17), mix(vec3(1.0), vec3(0.98, 0.72, 0.22), vGold), star) * a, a);
}`;

const SHINE_VERT =
  PLACE +
  `
uniform vec2 uAt; uniform float uSize, uFade;
varying vec2 vUv; varying float vOn;
void main() { vUv = position.xy; vOn = uFade; gl_Position = place(uAt + position.xy * uSize, 1.0); }`;
const SHINE_FRAG = `
uniform float uGlow;
varying vec2 vUv; varying float vOn;
void main() {
  float r = length(vUv), soft = max(0.0, 1.0 - r);
  float a = 0.95 * pow(soft, 1.05) * (0.88 + 0.12 * sin(uGlow * 3.0));
  vec3 c = mix(vec3(0.97, 0.62, 0.07), vec3(1.0, 0.90, 0.48), smoothstep(0.22, 0.80, soft));
  for (int i = 0; i < 6; i++) {
    float f = float(i), t = f * 1.047 + uGlow * 0.5, tw = max(0.0, sin(uGlow * 2.6 + f * 2.1));
    vec2 p = vUv - vec2(cos(t), sin(t)) * (0.56 + 0.16 * sin(f * 4.0));
    float star = 1.0 - smoothstep(0.16, 0.36 * tw + 0.17, sqrt(abs(p.x)) + sqrt(abs(p.y)));
    c = mix(c, vec3(1.0, 0.97, 0.80), star * tw); a = max(a, star * tw);
  }
  a *= vOn;
  gl_FragColor = vec4(c * a, a);
}`;

const v2 = (x, y) => new THREE.Vector2(x, y);
const v4 = a => new THREE.Vector4(...a);

function grid([x0, y0, x1, y1], nx = 1, ny = 1) {
  const pos = [],
    uv = [],
    idx = [];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      pos.push(x0 + ((x1 - x0) * i) / nx, y0 + ((y1 - y0) * j) / ny, 0);
      uv.push(i / nx, j / ny);
    }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i,
        b = a + nx + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  return geometry({ position: [pos, 3], uv: [uv, 2] }, idx);
}

function squares(name, items) {
  const pos = [],
    extra = [],
    idx = [];
  items.forEach((it, n) => {
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      pos.push(x, y, 0);
      extra.push(...it);
    }
    idx.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3);
  });
  return geometry({ position: [pos, 3], [name]: [extra, items[0].length] }, idx);
}

function geometry(attrs, idx) {
  const g = new THREE.BufferGeometry();
  for (const k in attrs) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(attrs[k][0]), attrs[k][1]));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
  return g;
}

function texture(image, aniso, mip = true) {
  const t = new THREE.Texture(image);
  t.flipY = false;
  t.generateMipmaps = mip;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = mip ? aniso : 1;
  t.needsUpdate = true;
  return t;
}

async function bitmap(url, crop, premultiplyAlpha) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not load ' + url);
  const blob = await res.blob(),
    opt = { premultiplyAlpha, colorSpaceConversion: 'none' };
  return crop
    ? createImageBitmap(blob, crop[0], crop[1], crop[2] - crop[0], crop[3] - crop[1], opt)
    : createImageBitmap(blob, opt);
}

export async function buildRoom(renderer, data, cfg) {
  const scene = new THREE.Scene();
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const view = { value: new THREE.Matrix4() },
    k = { value: 0.9 },
    time = { value: 0 },
    lamp = { value: 0 },
    flat = { value: 0 };
  let order = 0;

  const add = (geo, vertexShader, fragmentShader, uniforms) => {
    const mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { uView: view, ...uniforms },
        transparent: true,
        premultipliedAlpha: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = order++;
    scene.add(mesh);
    return mesh;
  };

  const full = [0, 0, W, H];
  const [sunImg, ...images] = await Promise.all([
    bitmap('layers/' + data.sunlight, null, 'none'),
    ...data.layers.map(l => bitmap('layers/' + l.file, cfg.crop[l.file], 'premultiply')),
  ]);
  const sunMap = { value: texture(sunImg, 1, false) };

  const layers = {},
    spots = {};
  let leaves, steam, lit;

  data.layers.forEach((l, i) => {
    const m = cfg.motion[l.file] || {},
      crop = cfg.crop[l.file] || full;
    const bends = ['bend', 'flame', 'breathe'].includes(m.type);
    const u = {
      uMap: { value: texture(images[i], aniso) },
      sunMap,
      k,
      uSun: { value: l.file === '01-window.webp' ? 0 : 1 },
      uOpacity: { value: 1 },
      uCrop: { value: v4(crop) },
      uNear: { value: v2(...l.near) },
      uPivot: { value: v2(...(l.pivot || [0, 0])) },
      uShift: { value: v2(0, 0) },
      uFlat: flat,
      uRot: { value: 0 },
      uBend: { value: 0 },
      uBendLen: { value: m.height || 1 },
      uStretch: { value: 1 },
      uBreath: { value: 0 },
      uLamp: lamp,
      uMouth: { value: v2(...cfg.lamp.mouth) },
      uAim: { value: v2(...cfg.lamp.aim) },
      uBackX: { value: v4([...(m.left || [0, 1]), ...(m.right || [2, 3])]) },
      uBackY: { value: v2(...(m.down || [0, 1])) },
    };

    const area = l.file === '01-window.webp' ? [crop[0] - 90, -120, crop[2] + 90, crop[3] + 90] : crop;
    add(bends ? grid(area, 24, 32) : grid(area), LAYER_VERT, LAYER_FRAG, u);
    layers[l.file] = { u, m, phase: i * 1.7 };

    if (l.file === '01-window.webp') {
      const L = cfg.leaves,
        r = n => {
          const x = Math.sin(n * 127.1 + 3.7) * 43758.5453;
          return x - Math.floor(x);
        };
      const seeds = Array.from({ length: L.count }, (_, n) => [n / L.count, r(n), r(n + 50), (n * 0.618 + 0.2) % 1]);
      leaves = add(squares('seed', seeds), LEAF_VERT, LEAF_FRAG, {
        uTime: time,
        uSize: { value: L.size },
        uFall: { value: L.fallTime },
        uSway: { value: L.sway },
        uNearL: { value: L.near },
        uArea: { value: v4(L.area) },
      });
    }

    if (l.file === '02-room.webp') {
      const B = cfg.lights;
      add(
        squares(
          'bulb',
          B.bulbs.map(([x, y], n) => [x, y, (n * 0.618) % 1]),
        ),
        BULB_VERT,
        BULB_FRAG,
        { uTime: time, uRadius: { value: B.radius }, uPower: { value: B.strength } },
      );
      const geo = scene.children.at(-1).geometry;
      lit = new THREE.BufferAttribute(new Float32Array(B.bulbs.length * 8), 2);
      lit.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('lit', lit);
      for (const s of cfg.spots) spots[s.id] = s.art ? addArt(s) : { lift() {} };
    }
  });

  const S = cfg.steam,
    sx = S.from[0];
  steam = add(grid([sx - S.width / 2, S.topY, sx + S.width / 2, S.from[1]]), STEAM_VERT, STEAM_FRAG, {
    uTime: time,
    uStrength: { value: S.strength },
    uPeriod: { value: S.period },
  });

  const glow = (at, radius, tint, rays = 0) => {
    const power = { value: 0 };
    const mesh = add(grid([-1, -1, 1, 1]), GLOW_VERT, GLOW_FRAG, {
      uAt: { value: v2(...at) },
      uRadius: { value: radius },
      uTint: { value: new THREE.Vector3(...tint) },
      uRays: { value: rays },
      uPower: power,
    });
    return v => {
      power.value = v;
      mesh.visible = v > 0.002;
    };
  };
  const bulb = glow(cfg.lamp.bulb, 140, [1, 0.7, 0.3]),
    candle = glow(cfg.candle.at, cfg.candle.radius, [1, 0.62, 0.2]),
    burst = glow(cfg.flash.at, cfg.flash.radius, [1, 0.98, 0.92], 1);
  bulb(0);
  burst(0);

  const D = cfg.dust,
    curve = new THREE.CatmullRomCurve3(
      D.path.map(([x, y]) => new THREE.Vector3(x, y, 0)),
      false,
      'centripetal',
    );

  const along = x => {
    const s = x * x * (3 - 2 * x),
      w = TAU * D.swells;
    return s - (D.swell * Math.sin(w * s)) / w;
  };
  const when = u => {
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 22; i++) {
      const m = (lo + hi) / 2;
      along(m) < u ? (lo = m) : (hi = m);
    }
    return (lo + hi) / 2;
  };
  const jit = n => {
    const x = Math.sin(n * 78.2 + 1.3) * 9341.7;
    return x - Math.floor(x) - 0.5;
  };
  const dust = Array.from({ length: D.count }, (_, n) => {
    const u = n / (D.count - 1),
      p = curve.getPointAt(u);
    return [p.x + jit(n) * 26, p.y + jit(n + 500) * 26, when(u) * D.seconds, (jit(n + 900) + 0.5) * 10];
  });
  const uHead = { value: -1 },
    uFade = { value: 1 },
    uAt = { value: v2(0, 0) },
    uLead = { value: 0 };
  const trail = add(squares('dust', dust), DUST_VERT, STAR_FRAG, {
    uHead,
    uFade,
    uGold: { value: D.gold },
    uSize: { value: D.size },
    uLife: { value: D.life },
  });
  const uDir = { value: v2(0, -1) },
    uFlap = { value: 1 };
  const uGlow = { value: 0 },
    shine = add(grid([-1, -1, 1, 1]), SHINE_VERT, SHINE_FRAG, {
      uAt,
      uSize: { value: D.butterfly * 2.7 },
      uFade: uLead,
      uGlow,
    });
  const lead = add(grid([-1, -1, 1, 1]), FLY_VERT, FLY_FRAG, {
    uAt,
    uDir,
    uFlap,
    uSize: { value: D.butterfly },
    uFade: uLead,
  });

  const first = curve.getTangentAt(0),
    last = curve.getTangentAt(1),
    turn = [Math.atan2(last.y, last.x), Math.atan2(first.y, first.x)];
  while (turn[1] - turn[0] > Math.PI) turn[1] -= TAU;
  while (turn[1] - turn[0] < -Math.PI) turn[1] += TAU;

  function perch(s, fade = 1) {
    const p = curve.getPointAt(1),
      a = turn[0] + (turn[1] - turn[0]) * THREE.MathUtils.smoothstep(s, 0.3, 1.5);
    uAt.value.set(p.x, p.y);
    uDir.value.set(Math.cos(a), Math.sin(a));
    uFlap.value = 0.76 + 0.24 * Math.cos(s * 2.3);
    uLead.value = fade;
    lead.visible = shine.visible = fade > 0.01;
    uGlow.value = s;
  }

  function magic(t, fade) {
    const at = t % (D.seconds + D.rest);
    trail.visible = lead.visible = shine.visible = fade > 0.01;
    uGlow.value = at;
    uHead.value = at;
    uFade.value = fade;
    if (fade <= 0.01) {
      uLead.value = 0;
      return null;
    }
    if (at > D.seconds) {
      perch(at - D.seconds, fade);
      return null;
    }
    const here = along(at / D.seconds),
      p = curve.getPointAt(here),
      go = curve.getTangentAt(here),
      calm = Math.min(1, at, D.seconds - at),
      sway = 5 * calm * Math.sin(at * 5.3);
    uDir.value.set(go.x, go.y);
    uAt.value.set(p.x - go.y * sway, p.y + go.x * sway);
    uFlap.value = 0.42 + 0.58 * Math.abs(Math.cos(at * Math.PI * D.flaps));
    uLead.value = fade;
    return [p.x, p.y];
  }

  const Y = cfg.party,
    uT = { value: 0 };
  const bits = add(
    squares(
      'bit',
      Array.from({ length: Y.count }, (_, n) => [1, 2, 3, 4].map(i => jit(n * 7.1 + i * 131) + 0.5)),
    ),
    BITS_VERT,
    BITS_FRAG,
    {
      uT,
      uLong: { value: Y.seconds },
      uSpeed: { value: Y.speed },
      uFall: { value: Y.fall },
      uSize: { value: Y.size },
      uAt: { value: v2(...Y.from) },
    },
  );
  bits.visible = false;

  const plants = { monstera: layers['13-plant-monstera.webp'], tall: layers['12-plant-tall.webp'] };
  const shakes = {};
  let lampTo = 0,
    flashAt = 0,
    swing = 0,
    partyAt = -1;
  const bulbs = {};
  const poke = (id, n) => {
    if (id === 'lamp') {
      lampTo = 1 - lampTo;
      return !!lampTo;
    }
    if (id === 'camera') flashAt = 1;
    if (id === 'party') partyAt = 0;
    if (id === 'light') {
      const b = bulbs[n] || (bulbs[n] = { amp: 0, colour: Math.floor(Math.random() * 5) });
      b.left = cfg.lights.party.seconds;
      b.colour = (b.colour + 1 + Math.floor(Math.random() * 4)) % 5;
    }
    if (id === 'bag' && swing < cfg.swing.seconds * 0.6) swing = cfg.swing.seconds;
    if (plants[id]) {
      shakes[id] = shakes[id] || { amp: 0, t: 0 };
      shakes[id].left = cfg.shake.seconds;
    }
  };
  function react(dt, still) {
    let busy = false;
    if (lamp.value !== lampTo) {
      lamp.value = still ? lampTo : lampTo + (lamp.value - lampTo) * Math.exp(-dt * 13);
      if (Math.abs(lamp.value - lampTo) < 0.01) lamp.value = lampTo;
      bulb(lamp.value);
      busy = true;
    }
    if (flashAt > 0) {
      flashAt = still ? 0 : Math.max(0, flashAt - dt / cfg.flash.seconds);
      burst(cfg.flash.power * Math.min(1, (1 - flashAt) * 8) * flashAt * flashAt);
      busy = true;
    }
    for (const n in bulbs) {
      const b = bulbs[n];
      b.left = Math.max(0, b.left - dt);
      b.amp += ((b.left > 0 ? 1 : 0) - b.amp) * (still ? 1 : 1 - Math.exp(-dt * (b.left > 0 ? 14 : 4)));
      if (!b.left && b.amp < 0.01) {
        b.amp = 0;
        delete bulbs[n];
      }
      for (let i = 0; i < 4; i++) lit.setXY(n * 4 + i, b.amp, b.colour);
      lit.needsUpdate = true;
      busy = true;
    }
    if (partyAt >= 0) {
      partyAt += dt;
      const on = !still && partyAt < Y.seconds;
      bits.visible = on;
      uT.value = partyAt;
      spots.party.lift(on ? 1.2 * Math.max(0, Math.sin(Math.min(1, partyAt / 0.7) * Math.PI)) : 0);
      if (!on) partyAt = -1;
      busy = true;
    }
    if (swing > 0) {
      swing = still ? 0 : Math.max(0, swing - dt);
      const S = cfg.swing,
        left = swing / S.seconds;
      layers['03-bag.webp'].u.uRot.value =
        ((-S.deg * Math.PI) / 180) * left * left * Math.sin((TAU * (S.seconds - swing)) / S.period);
      busy = true;
    }
    for (const id in shakes) {
      const s = shakes[id],
        u = plants[id];
      s.left = still ? 0 : Math.max(0, s.left - dt);
      s.t += dt;
      s.amp += (Math.pow(s.left / cfg.shake.seconds, 1.5) - s.amp) * (1 - Math.exp(-dt * 9));
      if (!s.left && s.amp < 0.01) {
        s.amp = 0;
        delete shakes[id];
      }
      u.nudge = cfg.shake.px * s.amp * Math.sin((TAU * s.t) / cfg.shake.period);
      u.u.uBend.value = (u.rest || 0) + u.nudge;
      busy = true;
    }
    return busy;
  }

  function addArt(s) {
    const c = s.corners,
      sq = squareTo(c),
      back = inv3(sq);
    const quad = pts => {
      const pos = [],
        uvq = [];
      for (const [x, y] of pts) {
        pos.push(x, y, 0);
        uvq.push(...back.map(r => r[0] * x + r[1] * y + r[2]));
      }
      return geometry({ position: [pos, 3], uvq: [uvq, 3] }, [0, 1, 2, 0, 2, 3]);
    };
    const mid = [0, 1].map(i => c.reduce((t, p) => t + p[i], 0) / 4);

    const big = c.map(([x, y]) => [mid[0] + (x - mid[0]) * 1.09 + 3, mid[1] + (y - mid[1]) * 1.055 + 7]);
    const sb = inv3(squareTo(big)),
      sp = [],
      sq3 = [];
    for (const [x, y] of big) {
      sp.push(x, y, 0);
      sq3.push(...sb.map(r => r[0] * x + r[1] * y + r[2]));
    }
    const none = { value: v2(0, 0) },
      on = { value: 0 },
      lift = { value: v2(0, 0) },
      uMid = { value: v2(...mid) };
    add(geometry({ position: [sp, 3], uvq: [sq3, 3] }, [0, 1, 2, 0, 2, 3]), ART_VERT, SHADOW_FRAG, {
      uOn: on,
      uMid,
      uLift: none,
    });
    add(quad(c), ART_VERT, ART_FRAG, { uMap: { value: texture(s.art, aniso) }, uMid, uLift: lift });
    const small = Math.max(1, Math.min(2.2, 210 / Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1])));
    return {
      lift: a => {
        on.value = Math.min(1.5, a);
        lift.value.set((cfg.hoverLift.scale - 1) * a * (a > 1 ? small : 1), cfg.hoverLift.up * a);
      },
    };
  }

  function idle(t, still) {
    leaves.visible = !still;
    time.value = still ? 1 : t;
    const s = (period, phase = 0) => (still ? 0 : Math.sin((TAU * t) / period + phase));
    const sun = cfg.sunlight,
      mid = (sun.min + sun.max) / 2,
      half = (sun.max - sun.min) / 2;
    k.value = mid + half * (0.7 * s(sun.period) + 0.3 * s(sun.period * 0.37, 1));

    candle(cfg.candle.min + (cfg.candle.max - cfg.candle.min) * (0.5 + 0.3 * s(0.9) + 0.2 * s(0.37, 2)));

    for (const f in layers) {
      const { u, m, phase } = layers[f];
      if (m.type === 'shift') u.uShift.value.set(m.x * s(m.period), m.y * s(m.period));
      if (m.type === 'tilt')
        u.uRot.value = ((m.deg * Math.PI) / 180) * (0.8 * s(m.period) + 0.2 * s(m.period * 0.43, 2));
      if (m.type === 'bend') {
        layers[f].rest = m.px * (0.75 * s(m.period, phase) + 0.25 * s(m.period * 0.31, phase));
        u.uBend.value = layers[f].rest + (layers[f].nudge || 0);
      }
      if (m.type === 'breathe') u.uBreath.value = still ? 0 : m.px * (0.5 - 0.5 * Math.cos((TAU * t) / m.period));
      if (m.type === 'sketch') {
        const at = t % (m.burst + m.rest),
          edge = Math.min(at, m.burst - at) / 0.4;
        const env = still ? 0 : Math.max(0, Math.min(1, edge));
        u.uRot.value =
          ((m.deg * Math.PI) / 180) * env * (0.6 * Math.sin(TAU * 1.7 * t) + 0.4 * Math.sin(TAU * 2.9 * t + 1));
      }
      if (m.type === 'glow') {
        const x = 0.5 + 0.3 * s(0.9) + 0.2 * s(0.37, 2);
        u.uOpacity.value = still ? 1 : m.min + (m.max - m.min) * x;
      }
      if (m.type === 'flame') {
        u.uBend.value = m.px * (0.6 * s(1.3) + 0.4 * s(0.53, 1));
        u.uStretch.value = 1 + m.stretch * (0.6 * s(0.8, 2) + 0.4 * s(0.41));
      }
    }
  }

  const camera = new THREE.Camera();
  return {
    spots,
    idle,
    magic,
    perch,
    poke,
    react,
    render(m, close = 0) {
      flat.value = close;
      const [a, b, c] = m;
      view.value.set(...a, ...b, 0, 0, 0, 0, ...c);
      renderer.render(scene, camera);
    },
  };
}
