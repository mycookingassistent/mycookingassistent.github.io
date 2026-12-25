// «Покупки»: список з галочками «куплено», свій пункт, «очистити куплене».

import { h, icon, emptyState, toast, fill } from '../ui.js';
import { haptic } from '../tg.js';
import { state, addCustomItem, toggleBought, removeShoppingItem, clearBought } from '../state.js';
import { plural } from '../logic.js';

export function renderShopping(app) {
  const listWrap = h('div');
  const input = h('input', {
    class: 'input',
    type: 'text',
    maxlength: '60',
    autocomplete: 'off',
    enterkeyhint: 'done',
    placeholder: 'Додати продукт…',
    'aria-label': 'Додати продукт',
  });
  const form = h('form', {
    class: 'shop-add',
    onsubmit: (e) => {
      e.preventDefault();
      const res = addCustomItem(input.value);
      if (res === 'empty') return;
      if (res === 'exists') toast('Це вже є в списку');
      input.value = '';
      haptic('light');
      draw();
      app.updateNav();
    },
  }, input, h('button', { class: 'btn btn-icon', type: 'submit', 'aria-label': 'Додати' }, icon('plus')));

  function itemName(item) {
    const p = item.product && state.data.products.get(item.product);
    return p ? p.name : item.name;
  }

  function forRecipes(item) {
    const titles = item.recipes.map((id) => state.data.byId.get(id)).filter(Boolean).map((r) => r.title);
    if (!titles.length) return null;
    return 'для: ' + titles.slice(0, 2).join(', ') + (titles.length > 2 ? ` і ще ${titles.length - 2}` : '');
  }

  function row(item) {
    const sub = forRecipes(item);
    return h('li', { class: 'shop-item' + (item.done ? ' is-done' : '') },
      h('button', {
        class: 'check' + (item.done ? ' is-on' : ''),
        type: 'button',
        role: 'checkbox',
        'aria-checked': String(item.done),
        'aria-label': (item.done ? 'Куплено: ' : 'Позначити купленим: ') + itemName(item),
        onclick: () => {
          toggleBought(item.id);
          haptic(item.done ? 'success' : 'light');
          draw();
          app.updateNav();
        },
      }, icon('check')),
      h('div', { class: 'shop-item__main' },
        h('div', { class: 'shop-item__name' }, itemName(item)),
        sub && h('div', { class: 'shop-item__sub' }, sub)),
      h('button', {
        class: 'icon-btn',
        type: 'button',
        'aria-label': 'Прибрати зі списку: ' + itemName(item),
        onclick: () => { removeShoppingItem(item.id); draw(); app.updateNav(); },
      }, icon('x')));
  }

  function draw() {
    const open = state.shopping.filter((i) => !i.done);
    const done = state.shopping.filter((i) => i.done);
    if (!state.shopping.length) {
      fill(listWrap, emptyState({
        emoji: '🛒',
        title: 'Список порожній',
        text: 'Додайте продукт вище або натисніть «У покупки» на картці рецепта.',
      }));
      return;
    }
    fill(listWrap, 
      open.length
        ? h('div', {},
          h('p', { class: 'section-label' }, `Купити · ${open.length}`),
          h('ul', { class: 'list shop-list' }, open.map(row)))
        : h('div', { class: 'banner banner--ok' }, icon('check'), h('span', {}, 'Усе куплено!')),
      done.length > 0 && h('div', {},
        h('p', { class: 'section-label' }, `Куплено · ${done.length}`),
        h('ul', { class: 'list shop-list' }, done.map(row)),
        h('button', {
          class: 'btn btn--card clear-btn',
          type: 'button',
          onclick: () => {
            const n = clearBought();
            haptic('light');
            toast(`Прибрано ${n} ${plural(n, ['пункт', 'пункти', 'пунктів'])}`);
            draw();
            app.updateNav();
          },
        }, icon('trash'), 'Очистити куплене'),
        h('p', { class: 'section-note center' }, 'Куплені продукти автоматично позначаються як «є вдома».')));
  }

  draw();
  return h('div', { class: 'screen' },
    h('h1', { class: 'title' }, 'Покупки'),
    form,
    listWrap);
}
