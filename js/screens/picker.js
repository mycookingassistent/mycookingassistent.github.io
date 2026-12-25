// Вибір продуктів по групах — для «що я не їм» і для «що є вдома» (холодильник).
// Усі продукти спершу сірі; натиснутий підсвічується: «не їм» — червоним з ✕,
// «є вдома» — зеленим з ✓. Що саме зберігається, не змінилося: список «не їм» і список «вдома».

import { h, icon, layerHeader, toast, fill } from '../ui.js';
import { haptic, confirmDialog } from '../tg.js';
import { state, setEats, setHome, replaceHome } from '../state.js';
import { plural } from '../logic.js';

// products — масив продуктів для показу; marked — Set позначених id (змінюється на місці):
// variant 'eat' — позначено = НЕ їм; variant 'home' — позначено = є вдома.
export function productPicker({ products, marked, variant, onChange }) {
  const root = h('div', { class: 'picker' });
  const groups = [...state.data.groups];
  const known = new Set(groups.map((g) => g.id));
  if (products.some((p) => !known.has(p.group))) groups.push({ id: '', name: 'Інше', emoji: '🧺' });

  const onIcon = variant === 'eat' ? 'x' : 'check';
  const markIcon = (on) => icon(on ? onIcon : 'ring', 'chip__mark');
  const label = (p, on) => `${p.name}: ${on ? (variant === 'eat' ? 'не їм' : 'є вдома') : 'не позначено'}`;

  function setChip(chip, p, on) {
    chip.classList.toggle('is-on', on);
    chip.setAttribute('aria-pressed', String(on));
    chip.setAttribute('aria-label', label(p, on));
    chip.firstChild.replaceWith(markIcon(on));
  }

  const sections = [];
  for (const g of groups) {
    const items = products.filter((p) => (known.has(p.group) ? p.group === g.id : g.id === ''));
    if (!items.length) continue;
    const chips = [];
    const groupBtn = h('button', { class: 'link-btn', type: 'button' });
    const drawGroupBtn = () => {
      groupBtn.textContent = items.every((p) => marked.has(p.id)) ? 'Зняти всі' : 'Позначити всі';
    };
    for (const p of items) {
      const on = marked.has(p.id);
      const chip = h('button', {
        class: `chip chip--${variant}` + (on ? ' is-on' : ''),
        type: 'button',
        'aria-pressed': String(on),
        'aria-label': label(p, on),
        'data-name': p.name.toLowerCase(),
        onclick: () => {
          const now = !marked.has(p.id);
          if (now) marked.add(p.id); else marked.delete(p.id);
          setChip(chip, p, now);
          drawGroupBtn();
          haptic('select');
          onChange(p.id, now);
        },
      }, markIcon(on), h('span', {}, p.name));
      chips.push(chip);
    }
    groupBtn.addEventListener('click', () => {
      const makeOn = !items.every((p) => marked.has(p.id));
      items.forEach((p, i) => {
        if (marked.has(p.id) === makeOn) return;
        if (makeOn) marked.add(p.id); else marked.delete(p.id);
        setChip(chips[i], p, makeOn);
        onChange(p.id, makeOn);
      });
      drawGroupBtn();
      haptic('light');
    });
    drawGroupBtn();
    const section = h('section', { class: 'picker__group' },
      h('div', { class: 'picker__head' },
        h('h3', { class: 'picker__title' }, h('span', { 'aria-hidden': 'true' }, g.emoji || '•'), ' ', g.name),
        groupBtn),
      h('div', { class: 'chips' }, chips));
    sections.push(section);
  }

  const notFound = h('p', { class: 'muted picker__none', hidden: true }, 'Нічого не знайдено');
  const search = h('label', { class: 'search' },
    icon('search'),
    h('input', {
      class: 'search__input',
      type: 'search',
      placeholder: 'Пошук продукту',
      'aria-label': 'Пошук продукту',
      oninput: (e) => {
        const q = e.target.value.trim().toLowerCase();
        root.classList.toggle('is-searching', !!q);   // під час пошуку «Позначити всі» ховаємо
        let any = false;
        for (const s of sections) {
          let visible = 0;
          for (const c of s.querySelectorAll('.chip')) {
            const show = !q || c.dataset.name.includes(q);
            c.hidden = !show;
            if (show) visible++;
          }
          s.hidden = visible === 0;
          if (visible) any = true;
        }
        notFound.hidden = any;
      },
    }));

  root.append(search, ...sections, notFound);
  return root;
}

// Одне речення над списком: що натискати і яким кольором стане продукт.
export function tapHint(variant) {
  return variant === 'eat'
    ? h('p', { class: 'tap-hint' }, 'Натисніть на продукти, яких не їсте, — вони стануть ',
      h('b', { class: 'tap-hint__mark tap-hint__mark--eat' }, 'червоними ✕'), '.')
    : h('p', { class: 'tap-hint' }, 'Натисніть на продукти, які зараз є вдома, — вони стануть ',
      h('b', { class: 'tap-hint__mark tap-hint__mark--home' }, 'зеленими ✓'), '.');
}

// Продукти, які показуємо: без «завжди вдома»; для холодильника — лише ті, що людина їсть.
export function pickerProducts(variant, notEat = state.notEat) {
  return [...state.data.products.values()].filter((p) => !p.always_home && (variant === 'eat' || !notEat.has(p.id)));
}

// Окремий екран (з «Профілю» чи з «Що приготувати»).
export function pickerLayer(app, variant) {
  const el = h('div', { class: 'screen screen--layer' });

  function draw() {
    const products = pickerProducts(variant);
    const source = variant === 'eat' ? state.notEat : state.home;
    const marked = new Set(products.filter((p) => source.has(p.id)).map((p) => p.id));

    const counter = h('p', { class: 'picker__count' });
    const drawCounter = () => {
      const n = marked.size;
      const word = plural(n, ['продукт', 'продукти', 'продуктів']);
      if (variant === 'eat') counter.textContent = n ? `Не їм: ${n} ${word}` : 'Нічого не позначено — значить, їм усе';
      else counter.textContent = n ? `Вдома: ${n} ${word}` : 'Поки нічого не позначено';
    };
    drawCounter();

    const picker = productPicker({
      products,
      marked,
      variant,
      onChange: (id, on) => {
        if (variant === 'eat') setEats(id, !on); else setHome(id, on);
        drawCounter();
      },
    });

    const clearBtn = variant === 'home' && h('button', {
      class: 'link-btn',
      type: 'button',
      onclick: async () => {
        if (!state.home.size) { toast('Холодильник і так порожній'); return; }
        if (!(await confirmDialog('Зняти всі позначки «є вдома»?'))) return;
        replaceHome([]);
        toast('Позначки «є вдома» знято');
        draw();
      },
    }, 'Очистити');

    fill(el,
      layerHeader(variant === 'eat' ? 'Що я не їм' : 'Що є вдома', () => app.back(), clearBtn),
      h('p', { class: 'lead' }, variant === 'eat'
        ? 'Страви з такими продуктами сховаємо або підкажемо заміну.'
        : 'Покажемо, що приготувати саме з цього. Сіль, вода й олія — завжди «є».'),
      tapHint(variant),
      counter,
      picker);
  }

  draw();
  return { el, refresh: draw };
}
