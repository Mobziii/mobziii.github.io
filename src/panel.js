const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
};

const heading = text => el('h3', { textContent: text });
const paragraph = text => el('p', { textContent: text });
const external = (text, href) => el('a', { href, target: '_blank', rel: 'noopener noreferrer', textContent: text });

async function download(event) {
  const link = event.currentTarget;
  event.preventDefault();
  try {
    const response = await fetch(link.href);
    if (!response.ok) throw new Error(response.status);
    const url = URL.createObjectURL(await response.blob());
    el('a', { href: url, download: link.download }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch {
    window.open(link.href, '_blank', 'noopener');
  }
}

function selfie(src) {
  const button = el(
    'button',
    { type: 'button', className: 'selfie', ariaLabel: 'Mobina taking a photo with her phone' },
    el('img', { src, alt: '' }),
    el('i'),
  );
  const flash = () => {
    button.classList.remove('flash');
    void button.offsetWidth;
    button.classList.add('flash');
  };
  button.onclick = flash;
  setTimeout(flash, 650);
  return button;
}

function aboutPage({ about }) {
  return [selfie(about.photo), ...about.text.map(paragraph)];
}

function contactPage({ contact }) {
  const instagram = contact.instagram.split('/').filter(Boolean).pop();
  return [
    paragraph(contact.text),
    el(
      'ul',
      { className: 'links' },
      el('li', {}, el('a', { href: 'mailto:' + contact.email, textContent: contact.email })),
      el('li', {}, external('Instagram @' + instagram, contact.instagram)),
      el('li', {}, external('LinkedIn', contact.linkedin)),
    ),
  ];
}

function cvPage(content) {
  const { cv } = content;
  const entry = item =>
    el(
      'li',
      {},
      el('strong', { textContent: item.what }),
      item.where && el('span', { textContent: item.where }),
      item.when && el('span', { textContent: item.when }),
    );
  return [
    el(
      'p',
      { className: 'pdf' },
      el('img', { src: cv.photo, alt: 'Mobina Shahbazi' }),
      el('a', {
        className: 'button',
        href: cv.pdf,
        download: cv.pdf.split('/').pop(),
        textContent: 'Download CV (PDF)',
        onclick: download,
      }),
      external('Open it', cv.pdf),
    ),
    ...cv.sections.map(s =>
      el('section', {}, heading(s.title), el('ul', { className: 'entries' }, ...s.items.map(entry))),
    ),
    el('section', {}, heading('Say hello'), ...contactPage(content)),
  ];
}

const pages = { about: aboutPage, cv: cvPage, contact: contactPage };
export const pageBody = (page, content) => pages[page](content);

function thumbnail(sheet, index, count) {
  const rows = Math.ceil(count / 6);
  const row = Math.floor(index / 6);
  const tile = el('span', { className: 'tile' });
  tile.style.backgroundImage = `url("${sheet}")`;
  tile.style.backgroundSize = `600% ${rows * 100}%`;
  tile.style.backgroundPosition = `${(index % 6) * 20}% ${rows > 1 ? (row / (rows - 1)) * 100 : 0}%`;
  return tile;
}

export function workBody(work, openViewer) {
  const groups = work.groups || [{ title: '', images: work.images }];
  const pictures = groups.flatMap(g => g.images.map(p => ({ ...p, group: g.title })));
  pictures.forEach((p, i) => {
    p.thumbnail = () => thumbnail(work.sheet, i, pictures.length);
  });

  const show = picture => {
    const same = pictures.filter(p => p.group === picture.group);
    const others = pictures.filter(p => p.group !== picture.group);
    openViewer([...same, ...others], same.indexOf(picture));
  };
  const items = pictures.map(p =>
    el(
      'li',
      {},
      el('button', { type: 'button', ariaLabel: 'View picture: ' + p.alt, onclick: () => show(p) }, p.thumbnail()),
    ),
  );

  const filter = name => {
    items.forEach((item, i) => (item.hidden = name !== 'All' && pictures[i].group !== name));
    tabs.forEach(tab => tab.setAttribute('aria-pressed', tab.textContent === name));
  };
  const tabs = ['All', ...groups.map(g => g.title)].map(name =>
    el('button', { type: 'button', textContent: name, onclick: () => filter(name) }),
  );
  filter('All');

  return [
    groups.length > 1 && el('div', { className: 'tabs', role: 'group', ariaLabel: 'Choose a category' }, ...tabs),
    paragraph(work.text),
    el('ul', { className: 'thumbs' }, ...items),
  ];
}

export function makeViewer(box) {
  const image = box.querySelector('.light img');
  const caption = box.querySelector('figcaption');
  const rail = box.querySelector('.rail');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let pictures = [];
  let current = 0;
  let turn = 0;
  let startX = null;

  const wrap = i => (i + pictures.length) % pictures.length;
  const preload = i => {
    const img = new Image();
    img.src = pictures[wrap(i)].src;
    return img;
  };

  function scrollRail(button, jump) {
    const vertical = rail.scrollHeight > rail.clientHeight + 1;
    rail.scrollTo({
      top: vertical ? button.offsetTop - (rail.clientHeight - button.offsetHeight) / 2 : 0,
      left: vertical ? 0 : button.offsetLeft - (rail.clientWidth - button.offsetWidth) / 2,
      behavior: jump || calm.matches ? 'auto' : 'smooth',
    });
  }

  async function show(index, jump) {
    current = wrap(index);
    const picture = pictures[current];
    const mine = ++turn;
    rail.querySelectorAll('button').forEach((button, i) => {
      if (i === current) {
        button.setAttribute('aria-current', 'true');
        scrollRail(button, jump);
      } else {
        button.removeAttribute('aria-current');
      }
    });
    const group = pictures.filter(p => p.group === picture.group);
    const position = `${group.indexOf(picture) + 1} of ${group.length}`;
    caption.textContent = `${picture.alt}  |  ${picture.group} ${position}`;
    await preload(current)
      .decode()
      .catch(() => {});
    if (mine !== turn) return;
    image.src = picture.src;
    image.alt = picture.alt;
    preload(current + 1);
    preload(current - 1);
  }

  box.querySelector('.prev').onclick = () => show(current - 1);
  box.querySelector('.next').onclick = () => show(current + 1);
  box.onclick = event => {
    if (event.target.closest('.shut') || !event.target.closest('button, .light img, .rail')) box.close();
  };
  box.onkeydown = event => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    show(current + step);
  };
  image.draggable = false;
  image.onpointerdown = event => (startX = event.clientX);
  image.onpointerup = event => {
    const distance = startX === null ? 0 : event.clientX - startX;
    if (Math.abs(distance) > 50) show(current + (distance < 0 ? 1 : -1));
    startX = null;
  };

  return (list, index) => {
    pictures = list;
    image.removeAttribute('src');
    let group = '';
    rail.replaceChildren();
    list.forEach((p, i) => {
      if (p.group && p.group !== group) rail.append(el('span', { className: 'label', textContent: p.group }));
      group = p.group;
      rail.append(el('button', { type: 'button', ariaLabel: p.alt, onclick: () => show(i) }, p.thumbnail()));
    });
    box.showModal();
    show(index, true);
  };
}
