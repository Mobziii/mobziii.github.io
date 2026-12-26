export const W = 2688,
  H = 1512;
const F = 1500,
  HW = W / 4,
  HH = H / 4;

export const mul = (a, b) => a.map(r => b[0].map((_, j) => r.reduce((s, v, k) => s + v * b[k][j], 0)));

export function inv3(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h,
    B = f * g - d * i,
    C = d * h - e * g,
    D = a * A + b * B + c * C;
  return [
    [A / D, (c * h - b * i) / D, (b * f - c * e) / D],
    [B / D, (a * i - c * g) / D, (c * d - a * f) / D],
    [C / D, (b * g - a * h) / D, (a * e - b * d) / D],
  ];
}

export function apply(m, x, y) {
  const [p, q, w] = m.map(r => r[0] * x + r[1] * y + r[2]);
  return [p / w, q / w];
}

export function squareTo([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const sx = x0 - x1 + x2 - x3,
    sy = y0 - y1 + y2 - y3;
  const dx1 = x1 - x2,
    dx2 = x3 - x2,
    dy1 = y1 - y2,
    dy2 = y3 - y2;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det,
    h = (dx1 * sy - sx * dy1) / det;
  return [
    [x1 - x0 + g * x1, x3 - x0 + h * x3, x0],
    [y1 - y0 + g * y1, y3 - y0 + h * y3, y0],
    [g, h, 1],
  ];
}

const K = [
  [F / HW, 0, 0],
  [0, -F / HH, 0],
  [0, 0, 1],
];
const toWorld = (px, py) => [(px / 2 - HW) / F, (py / 2 - HH) / F];
const WALL = [
  [1 / (2 * F), 0, -HW / F],
  [0, 1 / (2 * F), -HH / F],
  [0, 0, 1],
  [0, 0, 1],
];
const wallMap = m => mul(m, WALL);
const smooth = x => {
  x = Math.min(1, Math.max(0, x));
  return x * x * (3 - 2 * x);
};

function poseMatrix(pos, yaw) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const R = [
    [c, 0, -s],
    [0, 1, 0],
    [s, 0, c],
  ];
  const T = [
    [1, 0, 0, -pos[0]],
    [0, 1, 0, -pos[1]],
    [0, 0, 1, -pos[2]],
  ];
  return mul(mul(K, R), T);
}

export const seen = (m, vis = 1) => bounds(inv3(wallMap(m)), vis);

export const wallAt = (m, x, y) => apply(inv3(wallMap(m)), x, y);

function bounds(back, vis) {
  const p = [
    [-vis, 1],
    [vis, 1],
    [vis, -1],
    [-vis, -1],
  ].map(([x, y]) => apply(back, x, y));
  const xs = p.map(q => q[0]),
    ys = p.map(q => q[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export const REST = poseMatrix([0, 0, 0], 0);

const quadCentre = c => apply(squareTo(c), 0.5, 0.5);

function pose(e, corners, zoomTo, yawDeg) {
  const f = quadCentre(corners);
  const z = Math.pow(zoomTo, e);
  const cx = f[0] - ((f[0] - W / 2) * (1 - e)) / z;
  const cy = f[1] - ((f[1] - H / 2) * (1 - e)) / z;
  const fw = [...toWorld(...f), 1],
    base = [...toWorld(cx, cy), 1 - 1 / z];

  const at = yaw => {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const dx = base[0] - fw[0],
      dz = base[2] - fw[2];
    const pos = [fw[0] + c * dx + s * dz, base[1], fw[2] - s * dx + c * dz];
    return { pos, box: seen(poseMatrix(pos, yaw)) };
  };
  const fits = b => b[2] - b[0] <= W + 1e-6 && b[3] - b[1] <= H + 1e-6;

  let yaw = ((-yawDeg * Math.PI) / 180) * 4 * e * (1 - e);
  if (!fits(at(yaw).box)) {
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      fits(at(yaw * mid).box) ? (lo = mid) : (hi = mid);
    }
    yaw *= lo;
  }

  const { pos, box } = at(yaw);
  const dx = box[0] < 0 ? -box[0] : box[2] > W ? W - box[2] : 0;
  const dy = box[1] < 0 ? -box[1] : box[3] > H ? H - box[3] : 0;
  return [[pos[0] + dx / (2 * F), pos[1] + dy / (2 * F), pos[2]], yaw];
}
const dolly = (...a) => poseMatrix(...pose(...a));

function arrive(corners, { fill, centreX = 0.5, centreY = 0.5, vis = 1 }) {
  const [a, b, c, d] = corners,
    len = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const aspect = (len(a, b) + len(d, c)) / (len(a, d) + len(b, c));
  const hh = fill,
    hw = (fill * aspect * H) / W,
    from = squareTo(corners);
  let x = 2 * centreX - 1,
    y = 1 - 2 * centreY,
    target;

  for (let i = 0; i < 200; i++) {
    target = mul(
      squareTo([
        [x - hw, y + hh],
        [x + hw, y + hh],
        [x + hw, y - hh],
        [x - hw, y - hh],
      ]),
      inv3(from),
    );
    const s = bounds(inv3(target), vis);
    if (s[1] < 1) y += 0.005;
    else if (s[2] > W - 1) x += 0.005;
    else if (s[0] < 1) x -= 0.005;
    else if (s[3] > H - 1) y -= 0.005;
    else break;
  }
  return target;
}

const scaled = m => m.map(r => r.map(v => v / m[2][2]));

export function flight(e, corners, shot) {
  if (e <= 0) return REST;
  const m = dolly(e, corners, shot.zoom, shot.yaw);
  const fix = scaled(mul(arrive(corners, shot), inv3(wallMap(dolly(1, corners, shot.zoom, shot.yaw)))));
  const s = smooth((e - 0.35) / 0.65);
  return mul(
    fix.map((r, i) => r.map((v, j) => (i === j ? 1 : 0) * (1 - s) + v * s)),
    m,
  );
}

const SCREEN = [
  [-1, 1],
  [1, 1],
  [1, -1],
  [-1, -1],
];
export function glide(e, a, b) {
  const view = p => {
    const back = inv3(arrive(p.corners, p.shot));
    return SCREEN.map(([x, y]) => apply(back, x, y));
  };
  const mix = (p, q) => p.map((v, i) => v + (q[i] - v) * e);
  const A = view(a),
    B = view(b),
    seenNow = A.map((p, i) => mix(p, B[i]));
  const onScreen = mul(squareTo(SCREEN), inv3(squareTo(seenNow)));
  const at = p => pose(1, p.corners, p.shot.zoom, 0)[0];
  const m = poseMatrix(mix(at(a), at(b)), 0);
  return mul(scaled(mul(onScreen, inv3(wallMap(m)))), m);
}
