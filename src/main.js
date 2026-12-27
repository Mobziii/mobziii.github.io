import { CONFIG as cfg } from '../config.js';
import { CONTENT as txt } from '../content.js';
import { W, H, REST, flight, glide, wallAt } from './camera.js';
import { drawArt } from './art.js';
import { pageBody, workBody, makeViewer } from './panel.js';

const $ = id => document.getElementById(id);
const scroller = $('scroller'),
  stage = $('stage'),
  canvas = $('room'),
  hits = $('spots'),
  header = $('top');
const panel = $('panel'),
  back = $('back'),
  status = $('status'),
  menuBtn = $('menu'),
  nav = $('nav'),
  workBtn = $('work'),
  workList = $('works');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const ease = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const wait = ms => new Promise(r => setTimeout(r, ms));
const view = makeViewer($('viewer'));

const spots = cfg.spots
  .map(s => {
    const work = s.page ? null : txt.works.find(w => w.place === s.id);
    const title = s.title || (s.page ? txt[s.page].title : work && work.title);
    return {
      ...s,
      work,
      title,
      key: s.key || s.page || (work && work.id),
      kind: s.page || (work && work.kind) || 'print',
    };
  })
  .filter(s => s.key);
const byKey = key => spots.find(s => s.key === key);
const span = c => {
  const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  return [(len(c[0], c[1]) + len(c[3], c[2])) / 2, (len(c[0], c[3]) + len(c[1], c[2])) / 2];
};

let room = null,
  renderer = null;
let phone = false,
  stageW = 0,
  stageH = 0,
  viewH = 0;
let clock = 0,
  last = 0,
  tick = -1,
  dirty = true;
let dustAt = 0,
  dustDue = 0,
  dustOn = true;
let open = null,
  from = null,
  e = 0,
  move = null,
  busy = false,
  scrollFrom = 0;
const lifts = spots.map(() => ({ now: 0, over: false, hint: 0 }));

$('name').setAttribute('aria-label', `${txt.name}, short for ${txt.fullName}`);
$('heading').textContent = `${txt.fullName} (${txt.name}), ${txt.role.toLowerCase()}`;
for (const s of txt.works
  .filter(w => w.menu !== false)
  .map(w => byKey(w.id))
  .filter(Boolean)) {
  const a = document.createElement('a');
  a.href = s.work.page;
  a.dataset.key = s.key;
  a.textContent = s.title;
  const li = document.createElement('li');
  li.append(a);
  workList.append(li);
}
const works = on => {
  workBtn.setAttribute('aria-expanded', on);
  workList.hidden = !on;
};
const menu = on => {
  menuBtn.setAttribute('aria-expanded', on);
  header.classList.toggle('menu', on);
  if (!on) works(false);
};
workBtn.onclick = () => works(workList.hidden);
menuBtn.onclick = () => menu(menuBtn.getAttribute('aria-expanded') !== 'true');
nav.addEventListener('click', ev => {
  const a = ev.target.closest('a');
  if (!a || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
  ev.preventDefault();
  menu(false);
  location.hash = a.dataset.key;
});
document.addEventListener('pointerdown', ev => {
  if (!header.contains(ev.target)) menu(false);
});

function shot(s) {
  const C = cfg.camera,
    share = viewH / stageH;
  const [w, h] = span(s.corners),
    o = { yaw: C.yaw, fill: s.fill * share, centreY: 0.5 * share };
  if (phone) {
    o.fill = Math.min(C.phone.fill, (0.72 * innerWidth) / ((w / h) * viewH));
    o.centreY = s.low ? 1 - C.phone.centreY : C.phone.centreY;
    if (s.quiet) o.centreY = 0.5;
    if (s.page === 'about') {
      o.fill *= 0.8;
      o.centreY = 0.29;
    }
    o.vis = Math.min(1, innerWidth / stageW);
  } else o.centreX = s.side === 'centre' ? 0.5 : s.side === 'left' ? 1 - C.aside : C.aside;
  o.zoom = Math.max(1.2, ((o.fill * H) / h) * 0.86);
  return o;
}

function resize() {
  const vw = innerWidth,
    was = phone;
  viewH = innerHeight - header.offsetHeight;
  phone = vw / viewH < 1.2;
  stageH = phone ? viewH : Math.min(viewH / (1 - cfg.cropFloor), (vw * H) / W);
  stageW = (stageH * W) / H;
  stage.style.width = stageW + 'px';
  stage.style.height = stageH + 'px';
  document.body.classList.toggle('phone', phone);
  document.body.classList.toggle('margins', !phone && stageW < vw - 2);
  if (renderer) {
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2, (W * 1.2) / stageW));
    renderer.setSize(stageW, stageH, false);
  }
  if (phone && !was) scroller.scrollLeft = (stageW - vw) * cfg.phoneStart;
  if (open && phone) scroller.scrollLeft = scrollMid();
  dirty = true;
}
const scrollMid = () => (stageW - innerWidth) / 2;

const links = spots.map((s, i) => {
  const xs = s.corners.map(p => p[0]),
    ys = s.corners.map(p => p[1]),
    pad = s.id.startsWith('frame') ? 26 : 12;
  const x = Math.min(...xs) - pad,
    y = Math.min(...ys) - pad;
  const w = Math.max(...xs) + pad - x,
    h = Math.max(...ys) + pad - y;
  const a = document.createElement('a');
  a.className = 'spot';
  a.href = '#' + s.key;
  a.draggable = false;
  a.setAttribute('aria-label', s.title);
  a.style.left = (x / W) * 100 + '%';
  a.style.top = (y / H) * 100 + '%';
  a.style.width = (w / W) * 100 + '%';
  a.style.height = (h / H) * 100 + '%';
  const tip = document.createElement('span');
  if (!s.quiet) {
    tip.textContent = s.title;
    a.append(tip);
  }
  const lift = on => {
    lifts[i].over = on;
  };
  a.addEventListener('pointerenter', ev => ev.pointerType !== 'touch' && lift(true));
  a.addEventListener('pointerleave', () => lift(false));
  a.addEventListener('focus', () => a.matches(':focus-visible') && lift(true));
  a.addEventListener('blur', () => lift(false));
  hits.append(a);
  if (s.area) {
    const b = document.createElement('div'),
      pts = s.area.map(([px, py]) => [(px / W) * 100 + '%', (py / H) * 100 + '%'].join(' '));
    b.className = 'outline';
    b.style.clipPath = `polygon(${pts.join(', ')})`;
    b.onclick = () => {
      location.hash = s.key;
    };
    b.onpointerenter = ev => a.classList.toggle('near', ev.pointerType !== 'touch');
    b.onpointerleave = () => a.classList.remove('near');
    a.classList.add('through');
    hits.prepend(b);
  }
  return a;
});

const reach = cfg.lights.party.reach;
const light = {
  id: 'light',
  name: 'Change the colour of this light',
  quiet: true,
  boxes: cfg.lights.bulbs.map(([x, y]) => [x - reach, y - reach, x + reach, y + reach]),
};
for (const t of [...cfg.toys, light])
  (t.boxes || [t.box]).forEach(([x0, y0, x1, y1], n) => {
    const b = document.createElement('button'),
      tip = document.createElement('span');
    b.type = 'button';
    b.className = 'spot toy' + (t.id === 'camera' ? ' below' : '');
    b.setAttribute('aria-label', t.name);
    if (n) {
      b.tabIndex = -1;
      b.setAttribute('aria-hidden', 'true');
    }
    b.style.left = (x0 / W) * 100 + '%';
    b.style.top = (y0 / H) * 100 + '%';
    b.style.width = ((x1 - x0) / W) * 100 + '%';
    b.style.height = ((y1 - y0) / H) * 100 + '%';
    if (t.id === 'lamp') b.setAttribute('aria-pressed', 'false');
    if (!t.quiet) {
      tip.textContent = t.name;
      b.append(tip);
    }
    b.onclick = () => {
      if (!room) return;
      const on = room.poke(t.id, n);
      if (t.id === 'lamp') b.setAttribute('aria-pressed', on);
    };
    hits.prepend(b);
  });

const fly = (to, seconds) =>
  new Promise(done => {
    move = { from: e, to, seconds, at: 0, done };
  });

async function go(to, seconds = cfg.camera.seconds) {
  if (!room) {
    e = to;
    return;
  }
  if (!calm.matches) return fly(to, seconds);
  stage.classList.add('fade');
  await wait(180);
  e = to;
  if (phone) scroller.scrollLeft = to ? scrollMid() : scrollFrom;
  dirty = true;
  await wait(60);
  stage.classList.remove('fade');
  await wait(180);
}

async function slide(a, b) {
  if (!room || calm.matches) {
    stage.classList.add('fade');
    await wait(180);
    open = b;
    dirty = true;
    await wait(60);
    stage.classList.remove('fade');
    await wait(180);
    return;
  }
  const far = Math.hypot(a.corners[0][0] - b.corners[0][0], a.corners[0][1] - b.corners[0][1]) / W;
  from = a;
  open = b;
  e = 0;
  await fly(1, cfg.camera.glide[0] + cfg.camera.glide[1] * far);
  from = null;
}

function fill(s) {
  $('title').textContent = s.title;
  $('text').replaceChildren(...(s.page ? pageBody(s.page, txt) : workBody(s.work, view)).filter(Boolean));
  panel.className = `${s.side} ${s.kind}${s.low ? ' high' : ''}`;
}

const wanted = () => {
  try {
    const s = byKey(decodeURIComponent(location.hash.slice(1)));
    return !s || (s.quiet && !room) ? null : s;
  } catch {
    return null;
  }
};
let firstLoad = true;

async function sync() {
  if (busy) return;
  busy = true;
  while (wanted() !== (open && byKey(open.key))) {
    const next = wanted(),
      was = open;
    panel.hidden = true;
    if (was && next) await slide(was, next);
    else if (next) {
      open = next;
      scrollFrom = scroller.scrollLeft;
      document.body.classList.add('open');
      hits.inert = true;
      await go(1, firstLoad ? 1.2 : undefined);
    } else {
      await go(0);
      open = null;
      document.body.classList.remove('open');
      hits.inert = false;
      links[spots.indexOf(was)].focus({ preventScroll: true });
    }
    if (next && next.quiet) room.poke('party');
    else if (next && wanted() === next) {
      fill(next);
      panel.hidden = false;
      $('text').scrollTop = 0;
      $('title').focus({ preventScroll: true });
    }
  }
  const on = open && open.key;
  document.title = on ? `${open.title} | ${txt.name}` : `${txt.name} | ${txt.fullName}, ${txt.role.toLowerCase()}`;
  nav
    .querySelectorAll('a')
    .forEach(a => (a.dataset.key === on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  firstLoad = false;
  busy = false;
}
const close = () => {
  if (open) {
    history.pushState(null, '', location.pathname + location.search);
    sync();
  }
};
addEventListener('hashchange', sync);
addEventListener('popstate', sync);

$('name').addEventListener('click', ev => {
  ev.preventDefault();
  menu(false);
  $('name').setAttribute('aria-expanded', $('name').classList.toggle('open'));
  breathe();
  close();
});

let breath = 0;
function breathe() {
  clearTimeout(breath);
  breath = setTimeout(
    () => {
      if (!document.hidden && !calm.matches) $('name').classList.toggle('open');
      breathe();
    },
    $('name').classList.contains('open') ? 4000 : 5500,
  );
}
breathe();
back.addEventListener('click', close);
addEventListener('keydown', ev => {
  if (ev.key !== 'Escape' || $('viewer').open) return;
  if (header.classList.contains('menu') || !workList.hidden) {
    menu(false);
    return;
  }
  close();
});

function neighbour(ev) {
  if (!room || !open || busy) return null;
  const r = stage.getBoundingClientRect();
  const [x, y] = wallAt(matrix(), ((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2);
  return (
    spots.find(s => s !== open && s.id !== 'mobina' && inside(s.corners, x, y, s.id.startsWith('frame') ? 24 : 10)) ||
    null
  );
}
const onPhoto = ev => {
  if (!room) return false;
  const r = stage.getBoundingClientRect();
  return inside(
    open.corners,
    ...wallAt(matrix(), ((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2),
    4,
  );
};
function inside(c, x, y, pad) {
  return c.every(([x0, y0], i) => {
    const [x1, y1] = c[(i + 1) % 4],
      dx = x1 - x0,
      dy = y1 - y0;
    return ((y - y0) * dx - (x - x0) * dy) / Math.hypot(dx, dy) > -pad;
  });
}
const point = s => {
  if (open)
    lifts.forEach((l, i) => {
      l.over = spots[i] === s;
    });
  scroller.classList.toggle('over', !!s);
};
scroller.addEventListener('pointermove', ev => {
  if (open && ev.pointerType !== 'touch') point(neighbour(ev));
});

scroller.addEventListener('click', ev => {
  if (!open || busy) return;
  const s = neighbour(ev);
  point(null);
  if (s) location.hash = s.key;
  else if (open.quiet && onPhoto(ev)) room.poke('party');
  else close();
});
header.addEventListener('click', ev => {
  if (open && !busy && !ev.target.closest('a, button, ul')) close();
});

const seenAs = s => ({ corners: s.corners, shot: shot(s) });
const matrix = () => (!open ? REST : from ? glide(e, seenAs(from), seenAs(open)) : flight(e, open.corners, shot(open)));

function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden) {
    last = now;
    return;
  }
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!calm.matches) clock += dt;

  const step = calm.matches ? 0 : Math.floor(clock * cfg.fps);
  if (step !== tick) {
    tick = step;
    room.idle(step / cfg.fps, calm.matches);
    dirty = true;
  }

  if (room.react(dt, calm.matches)) dirty = true;

  if (!calm.matches && e < 0.3) {
    dustAt += dt;
    dustDue += dt;
    if (dustDue > 1 / 32) {
      dustDue = 0;
      dirty = true;
      const star = room.magic(dustAt, Math.max(0, 1 - e * 5));
      if (star && !open)
        spots.forEach((s, i) => {
          const [cx, cy] = [0, 1].map(a => s.corners.reduce((t, p) => t + p[a], 0) / 4),
            [w, h] = span(s.corners);
          if (!s.bare && Math.abs(star[0] - cx) < w / 2 + 45 && Math.abs(star[1] - cy) < h / 2 + 45)
            lifts[i].hint = 0.55;
        });
    }
  } else if (!calm.matches && open && open.key === 'about') {
    if (dustOn) {
      room.magic(0, 0);
      dustAt = cfg.dust.seconds + 2;
    }
    dustAt += dt;
    dustDue += dt;
    if (dustDue > 1 / 32) {
      dustDue = 0;
      dirty = true;
      room.perch(dustAt - cfg.dust.seconds);
    }
    if (dustAt > cfg.dust.seconds + 5) dustAt -= 2.7318;
  } else if (dustOn) {
    room.magic(0, 0);
    dirty = true;
  }
  dustOn = !calm.matches && e < 0.3;

  lifts.forEach((l, i) => {
    l.hint = Math.max(0, l.hint - dt);
    const to = spots[i] === open ? 0 : l.hint > 0 ? cfg.hoverLift.butterfly : l.over ? 1 : 0;
    if (l.now === to) return;
    l.now = calm.matches ? to : l.now + (to - l.now) * (1 - Math.exp(-dt * 14));
    if (Math.abs(l.now - to) < 0.004) l.now = to;
    room.spots[spots[i].id].lift(l.now);
    dirty = true;
  });

  if (move) {
    move.at += dt;
    const p = Math.min(1, move.at / move.seconds);
    e = move.from + (move.to - move.from) * ease(p);
    if (phone && !from) scroller.scrollLeft = scrollFrom + (scrollMid() - scrollFrom) * e;
    dirty = true;
    if (p === 1) {
      const { done } = move;
      move = null;
      done();
    }
  }

  if (dirty) {
    dirty = false;
    room.render(matrix(), from ? 1 : Math.max(0, Math.min(1, e * 1.6 - 0.6)));
  }
}

resize();
addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => {
  last = performance.now();
});
calm.addEventListener('change', () => {
  tick = -1;
});

try {
  const [THREE, { buildRoom }, data] = await Promise.all([
    import('../vendor/three.module.min.js'),
    import('./scene.js'),
    fetch('layers/layers.json').then(r => {
      if (!r.ok) throw new Error('layers.json');
      return r.json();
    }),
  ]);
  const hung = await Promise.all(
    spots.map(async s => {
      const [w, h] = span(s.corners);
      return {
        ...s,
        art: s.bare
          ? null
          : await drawArt(
              s.id === 'strip' ? 'strip' : s.kind,
              s.work ||
                (s.quiet
                  ? { wall: txt.print, fill: true }
                  : s.page === 'contact'
                    ? { wall: txt.contact.photo, fill: true }
                    : null),
              w / h,
              txt.logo,
            ),
      };
    }),
  );
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  room = await buildRoom(renderer, data, { ...cfg, spots: hung });
  canvas.addEventListener('webglcontextlost', () => {
    document.body.classList.add('flat');
  });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  resize();
  requestAnimationFrame(now => {
    last = now;
    frame(now);
  });
} catch (err) {
  console.warn('The 3D room could not start, showing the still picture instead.', err);
  room = null;
  document.body.classList.add('flat');
}
status.remove();
document.body.classList.add('ready');
sync();
