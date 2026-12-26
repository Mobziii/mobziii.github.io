const INK = '#46302a';
const RUST = '#b8602f';
const PAPER = '#f6eedf';
const MAT = '#f7f4ee';
const HEIGHT = 2048;

async function load(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

function draw(g, img, x, y, w, h, cover) {
  const scale = Math[cover ? 'max' : 'min'](w / img.width, h / img.height);
  const iw = img.width * scale;
  const ih = img.height * scale;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  g.restore();
}

async function drawStrip(g, w, h, files) {
  const margin = w * 0.13;
  const size = w - 2 * margin;
  const gap = (h - 4 * size) / 5.6;
  const images = await Promise.all(files.map(f => load(f.src)));
  images.forEach((img, i) => draw(g, img, margin, gap * 0.8 + i * (size + gap), size, size, true));
}

async function drawCV(g, w, logoSrc) {
  const logo = await load(logoSrc);
  const lw = w * 0.76;
  const lh = (lw * logo.height) / logo.width;
  g.drawImage(logo, w * 0.12, 500 - lh, lw, lh);
  g.textAlign = 'center';
  g.fillStyle = INK;
  g.font = 'italic 76px Georgia, "Times New Roman", serif';
  g.fillText('Curriculum vitae', w / 2, 300);
  g.fillRect(w * 0.12, 540, w * 0.76, 6);
  [700, 1130, 1560].forEach((y, i) => {
    g.fillStyle = RUST;
    g.fillRect(w * 0.12, y, w * [0.3, 0.26, 0.18][i], 34);
    g.fillStyle = 'rgba(70, 48, 42, 0.32)';
    [0.74, 0.62, 0.7].forEach((l, j) => g.fillRect(w * 0.12, y + 90 + j * 74, w * l, 20));
  });
}

export async function drawArt(kind, item, aspect, logo) {
  const h = HEIGHT;
  const w = Math.round(h * aspect);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);

  if (kind === 'cv') {
    await drawCV(g, w, logo);
  } else if (kind === 'strip') {
    await drawStrip(g, w, h, item.strip);
  } else {
    const margin = !item.fill && kind === 'photos' ? w * 0.075 : 0;
    if (margin) {
      g.fillStyle = MAT;
      g.fillRect(0, 0, w, h);
    }
    const img = await load(item.wall || item.images[0].src);
    draw(g, img, margin, margin, w - 2 * margin, h - 2 * margin, item.fill);
  }
  return canvas;
}
