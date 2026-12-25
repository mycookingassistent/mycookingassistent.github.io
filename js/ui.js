// Будівельні блоки інтерфейсу: створення елементів, іконки, кнопки, заставки.

import { hasNativeBack, isWebUrl, haptic } from './tg.js';

// h('div', { class: 'card', onclick: fn }, 'текст', іншийЕлемент)
// Текст завжди вставляється як текст (не як HTML) — так безпечно для будь-якого вводу.
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'disabled') el[k] = !!v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  add(el, children);
  return el;
}

// Замінити вміст елемента (порожні значення — false, null — пропускаються).
export function fill(el, ...children) {
  el.replaceChildren();
  add(el, children);
  return el;
}

function add(el, children) {
  for (const c of children) {
    if (c == null || c === false || c === true) continue;
    if (Array.isArray(c)) add(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

// ---------- Іконки (власні прості малюнки 24×24) ----------
const ICONS = {
  bowl: '<path d="M3 12h18a9 9 0 0 1-18 0z"/><path d="M8 8.5c0-1.6 1.2-1.6 1.2-3.2M12 8.5c0-1.6 1.2-1.6 1.2-3.2M16 8.5c0-1.6 1.2-1.6 1.2-3.2"/>',
  notes: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M9 8h6M9 12h6M9 16h3.5"/>',
  star: '<path d="M12 3.3l2.68 5.43 5.99.87-4.33 4.23 1.02 5.97L12 17l-5.36 2.8 1.02-5.97L3.33 9.6l5.99-.87z"/>',
  cart: '<path d="M3 4h2.2l2.3 10.3a1.5 1.5 0 0 0 1.5 1.2h8.3a1.5 1.5 0 0 0 1.46-1.14L20.5 8H6.3"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  chevron: '<path d="M9.5 5.5l6.5 6.5-6.5 6.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
  flame: '<path d="M12 21.5c-3.3 0-6-2.5-6-5.9 0-2.7 1.6-4.6 3.1-6.2.2 1.6 1 2.7 2.1 3.3.2-3.7 1.7-6.6 3.6-9.2.4 3.3 5.2 5.8 5.2 11.3 0 3.9-3 6.7-8 6.7z"/><path d="M12 21.5c-1.5 0-2.6-1.2-2.6-2.7 0-1.6 1.3-2.7 2.6-4 1.3 1.3 2.6 2.4 2.6 4 0 1.5-1.1 2.7-2.6 2.7z"/>',
  plate: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/>',
  share: '<path d="M21 3L10.5 13.5"/><path d="M21 3l-6.5 18-4-7.5-7.5-4z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5h6V7"/>',
  edit: '<path d="M4 20h4L19 9a2.83 2.83 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  shuffle: '<path d="M4 12a8 8 0 0 1 13.66-5.66L20 8.5"/><path d="M20 4v4.5h-4.5"/><path d="M20 12a8 8 0 0 1-13.66 5.66L4 15.5"/><path d="M4 20v-4.5h4.5"/>',
  sort: '<path d="M7.5 4.5v15M4 16l3.5 3.5L11 16"/><path d="M16.5 19.5v-15M13 8l3.5-3.5L20 8"/>',
  mix: '<path d="M3.5 7h3c4 0 6 10 10 10h4"/><path d="M3.5 17h3c1.6 0 2.8-1.6 3.8-3.6"/><path d="M13.7 10.6C14.7 8.6 15.9 7 17.5 7h3"/><path d="M18 4.5L20.5 7 18 9.5"/><path d="M18 14.5l2.5 2.5-2.5 2.5"/>',
  fridge: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M6 10h12M9.5 6v1.5M9.5 13v2.5"/>',
  link: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5H10"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  leaf: '<path d="M5 19C5 10.5 10 5 20 4c-.5 9.5-5.5 15-14 15"/><path d="M5 19l7.5-7.5"/>',
  swap: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>',
  skip: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  ring: '<circle cx="12" cy="12" r="7.5"/>',
  dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor"/>',
};

export function icon(name, cls = '') {
  const span = document.createElement('span');
  span.className = 'ico' + (cls ? ' ' + cls : '');
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false">${ICONS[name] || ''}</svg>`;
  return span;
}

// ---------- Повідомлення внизу екрана ----------
let toastTimer = null;
export function toast(text) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('is-shown');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-shown'), 2600);
}

// ---------- Перемикач з кількох варіантів ----------
export function segmented(options, value, onChange, cls = '') {
  const wrap = h('div', { class: 'seg' + (cls ? ' ' + cls : ''), role: 'radiogroup' });
  for (const o of options) {
    const btn = h('button', {
      class: 'seg__btn' + (o.value === value ? ' is-active' : ''),
      type: 'button',
      role: 'radio',
      'aria-checked': String(o.value === value),
      onclick: () => {
        if (btn.classList.contains('is-active')) return;
        for (const b of wrap.children) { b.classList.remove('is-active'); b.setAttribute('aria-checked', 'false'); }
        btn.classList.add('is-active');
        btn.setAttribute('aria-checked', 'true');
        haptic('select');
        onChange(o.value);
      },
    }, o.label);
    wrap.append(btn);
  }
  return wrap;
}

// Великі картки-варіанти (для налаштувань при першому запуску).
export function optionCards(options, value, onChange, cls = '') {
  const wrap = h('div', { class: 'opts' + (cls ? ' ' + cls : ''), role: 'radiogroup' });
  for (const o of options) {
    const btn = h('button', {
      class: 'opt' + (o.value === value ? ' is-on' : ''),
      type: 'button',
      role: 'radio',
      'aria-checked': String(o.value === value),
      onclick: () => {
        for (const b of wrap.children) { b.classList.remove('is-on'); b.setAttribute('aria-checked', 'false'); }
        btn.classList.add('is-on');
        btn.setAttribute('aria-checked', 'true');
        haptic('select');
        onChange(o.value);
      },
    },
    o.emoji && h('span', { class: 'opt__emoji', 'aria-hidden': 'true' }, o.emoji),
    h('span', { class: 'opt__text' },
      h('span', { class: 'opt__title' }, o.label),
      o.desc && h('span', { class: 'opt__desc' }, o.desc)));
    wrap.append(btn);
  }
  return wrap;
}

// Вимикач так/ні.
export function switchControl(on, onChange, label) {
  const btn = h('button', {
    class: 'switch' + (on ? ' is-on' : ''),
    type: 'button',
    role: 'switch',
    'aria-checked': String(on),
    'aria-label': label,
    onclick: () => {
      const now = !btn.classList.contains('is-on');
      btn.classList.toggle('is-on', now);
      btn.setAttribute('aria-checked', String(now));
      haptic('select');
      onChange(now);
    },
  });
  return btn;
}

// ---------- Порожній стан ----------
export function emptyState({ emoji, title, text, action }) {
  return h('div', { class: 'empty' },
    h('div', { class: 'empty__emoji', 'aria-hidden': 'true' }, emoji),
    h('h3', { class: 'empty__title' }, title),
    text && h('p', { class: 'empty__text' }, text),
    action && h('button', { class: 'btn', type: 'button', onclick: action.onClick }, action.icon && icon(action.icon), action.label));
}

// ---------- Заголовок шару (вкладеного екрана) ----------
// У Telegram кнопка «Назад» — у шапці Telegram, тому свою показуємо лише в браузері.
export function layerHeader(title, onBack, right) {
  return h('header', { class: 'lhead' },
    !hasNativeBack && h('button', { class: 'lhead__back', type: 'button', 'aria-label': 'Назад', onclick: onBack }, icon('back')),
    h('h1', { class: 'lhead__title' }, title),
    right || null);
}

// ---------- Фото й заставки ----------

export function hashStr(s) {
  let x = 5381;
  for (let i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) | 0;
  return Math.abs(x);
}

export function placeholder(seed, emoji, small = false) {
  return h('div', { class: 'ph' + (small ? ' ph--sm' : ''), 'data-p': String(hashStr(seed) % 6) },
    h('span', { class: 'ph__emoji', 'aria-hidden': 'true' }, emoji));
}

// Просимо у фотобанку картинку потрібної ширини (а не оригінал на кілька мегабайт).
export function sizedPhoto(url, width) {
  try {
    const u = new URL(url, location.href);
    if (u.hostname === 'images.unsplash.com') {
      u.searchParams.set('w', String(width));
      if (!u.searchParams.has('q')) u.searchParams.set('q', '75');
      if (!u.searchParams.has('auto')) u.searchParams.set('auto', 'format');
      if (!u.searchParams.has('fit')) u.searchParams.set('fit', 'crop');
      return u.toString();
    }
    if (u.hostname === 'images.pexels.com') {
      u.searchParams.set('w', String(width));
      if (!u.searchParams.has('auto')) u.searchParams.set('auto', 'compress');
      if (!u.searchParams.has('cs')) u.searchParams.set('cs', 'tinysrgb');
      return u.toString();
    }
    if (u.hostname === 'upload.wikimedia.org') return wikimediaThumb(u, width) || url;
  } catch (e) { /* лишаємо як є */ }
  return url;
}

// Wikimedia Commons: замість оригіналу (буває кілька мегабайт) — зменшена копія стандартної ширини.
// …/wikipedia/commons/a/ab/Назва.jpg → …/wikipedia/commons/thumb/a/ab/Назва.jpg/960px-Назва.jpg
// Якщо в даних уже зменшена копія — для маленьких карток беремо ще меншу (більшу — ні).
const WIKI_WIDTHS = [250, 330, 500, 960, 1280, 1920];
function wikimediaThumb(u, width) {
  const w = WIKI_WIDTHS.find((x) => x >= width * 0.9) || WIKI_WIDTHS[WIKI_WIDTHS.length - 1];
  const t = u.pathname.match(/^(\/wikipedia\/[^/]+\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/[^/]+)\/(\d+)px-([^/]+)$/i);
  if (t) return w < Number(t[2]) ? `${u.origin}${t[1]}/${w}px-${t[3]}` : null;
  const m = u.pathname.match(/^\/wikipedia\/([^/]+)\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+\.(?:jpe?g|png))$/i);
  if (!m) return null;
  return `${u.origin}/wikipedia/${m[1]}/thumb/${m[2]}/${m[3]}/${m[4]}/${w}px-${m[4]}`;
}

// Фото рецепта; якщо його немає або воно не завантажилось — гарна заставка.
export function media(recipe, emoji, { width = 800, small = false } = {}) {
  const ph = () => placeholder(recipe.id, emoji, small);
  if (!recipe.photo || !isWebUrl(recipe.photo.url)) return ph();
  const original = recipe.photo.url;
  const src = sizedPhoto(original, width);
  const img = h('img', {
    src,
    alt: '',
    loading: 'lazy',
    decoding: 'async',
    referrerpolicy: 'no-referrer',
  });
  // Яку частину фото лишити в кадрі при обрізці (поле focus у photos.json); немає — центр.
  // Через style.objectPosition: браузер прийме лише правильне значення.
  if (recipe.photo.focus) img.style.objectPosition = recipe.photo.focus;
  // Зменшена копія Wikimedia не вийшла (буває, якщо оригінал менший) — пробуємо посилання з даних.
  let triedOriginal = !/upload\.wikimedia\.org/i.test(original) || src === original;
  img.addEventListener('error', function onError() {
    if (!triedOriginal) {
      triedOriginal = true;
      img.src = original;
      return;
    }
    img.removeEventListener('error', onError);
    img.replaceWith(ph());
  });
  return img;
}

// Зовнішнє посилання. У Telegram кліки по таких посиланнях перехоплює app.js
// і відкриває їх через Telegram (openLink / openTelegramLink).
export function extLink(href, props, ...children) {
  if (!isWebUrl(href)) return h('span', { class: props && props.class }, ...children);
  return h('a', { ...props, href, target: '_blank', rel: 'noopener noreferrer', 'data-ext': '' }, ...children);
}
