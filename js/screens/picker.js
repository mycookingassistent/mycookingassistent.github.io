// Вибір продуктів по групах — для «їм / не їм» і для «є вдома» (холодильник).

import { h, icon, layerHeader, toast, fill } from '../ui.js';
import { haptic, confirmDialog } from '../tg.js';
import { state, setEats, setHome, replaceHome } from '../state.js';
import { plural } from '../logic.js';

// products — масив продуктів для показу; selected — Set вибраних id (змінюється на місці).
// variant: 'eat' (позначено = їм) або 'home' (позначено = є вдома).
export function productPicker({ products, selected, variant, onChange }) {
  const root = h('div', { class: 'picker' });
  const groups = [...state.data.groups];
  const known = new Set(groups.map((g) => g.id));
  if (products.some((p) => !known.has(p.group))) groups.push({ id: '', name: 'Інше', emoji: '🧺' });

  const markIcon = (on) => icon(on ? 'check' : variant === 'eat' ? 'x' : 'plus', 'chip__mark');

  function setChip(chip, on) {
    chip.classList.toggle('is-on', on);
    chip.setAttribute('aria-pressed', String(on));
    chip.firstChild.replaceWith(markIcon(on));
  }

  const sections = [];
  for (const g of groups) {
    const items = products.filter((p) => (known.has(p.group) ? p.group === g.id : g.id === ''));
    if (!items.length) continue;
    const chips = [];
    const groupBtn = h('button', { class: 'link-btn', type: 'button' });
    const drawGroupBtn = () => {
      const all = items.every((p) => selected.has(p.id));
      groupBtn.textContent = all ? 'Зняти всі' : 'Позначити всі';
    };
    for (const p of items) {
      const on = selected.has(p.id);
      const chip = h('button', {
        class: `chip chip--${variant}` + (on ? ' is-on' : ''),
        type: 'button',
        'aria-pressed': String(on),
        'data-name': p.name.toLowerCase(),
        onclick: () => {
          const now = !selected.has(p.id);
          if (now) selected.add(p.id); else selected.delete(p.id);
          setChip(chip, now);
          drawGroupBtn();
          haptic('select');
          onChange(p.id, now);
        },
      }, markIcon(on), h('span', {}, p.name));
      chips.push(chip);
    }
    groupBtn.addEventListener('click', () => {
      const makeOn = !items.every((p) => selected.has(p.id));
      items.forEach((p, i) => {
        if (selected.has(p.id) === makeOn) return;
        if (makeOn) selected.add(p.id); else selected.delete(p.id);
        setChip(chips[i], makeOn);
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

// Продукти, які показуємо: без «завжди вдома»; для холодильника — лише ті, що людина їсть.
export function pickerProducts(variant, notEat = state.notEat) {
  return [...state.data.products.values()].filter((p) => !p.always_home && (variant === 'eat' || !notEat.has(p.id)));
}

// Окремий екран (з «Профілю» чи з «Що приготувати»).
export function pickerLayer(app, variant) {
  const el = h('div', { class: 'screen screen--layer' });

  function draw() {
    const products = pickerProducts(variant);
    const selected = variant === 'eat'
      ? new Set(products.filter((p) => !state.notEat.has(p.id)).map((p) => p.id))
      : new Set(products.filter((p) => state.home.has(p.id)).map((p) => p.id));

    const counter = h('p', { class: 'picker__count' });
    const drawCounter = () => {
      const n = variant === 'eat' ? products.length - selected.size : selected.size;
      const word = plural(n, ['продукт', 'продукти', 'продуктів']);
      if (variant === 'eat') counter.textContent = n ? `Не їм: ${n} ${word}` : 'Їм усе';
      else counter.textContent = n ? `Вдома: ${n} ${word}` : 'Поки нічого не позначено';
    };
    drawCounter();

    const picker = productPicker({
      products,
      selected,
      variant,
      onChange: (id, on) => {
        if (variant === 'eat') setEats(id, on); else setHome(id, on);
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
      layerHeader(variant === 'eat' ? 'Що я їм' : 'Що є вдома', () => app.back(), clearBtn),
      h('p', { class: 'lead' }, variant === 'eat'
        ? 'Позначене — «їм». Зніміть позначку з того, що не їсте: такі страви сховаємо або підкажемо заміну.'
        : 'Позначте, що зараз є в холодильнику й на полиці. Сіль, вода й олія — завжди «є».'),
      counter,
      picker);
  }

  draw();
  return { el, refresh: draw };
}
