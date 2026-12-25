// Картки рецептів для списків: велика, компактна (рядок) і маленька (сітка).

import { h, icon, media, toast } from './ui.js';
import { haptic } from './tg.js';
import { state, isFavorite, toggleFavorite, addProductsToShopping, inShoppingOpen } from './state.js';
import { MEAL_BY_ID, lcFirst, productName } from './logic.js';

export function ctx() {
  return { products: state.data.products, profile: state.profile, notEat: state.notEat, home: state.home };
}

export function pname(id) {
  return productName(ctx(), id);
}

// Емодзі для заставки: група першого основного продукту, інакше — прийом їжі.
export function recipeEmoji(recipe) {
  for (const ing of recipe.ingredients) {
    if (ing.optional) continue;
    const p = state.data.products.get(ing.product);
    if (!p || p.always_home) continue;
    const g = state.data.groupsById.get(p.group);
    if (g && g.emoji) return g.emoji;
  }
  const m = MEAL_BY_ID[recipe.meals[0]];
  return m ? m.emoji : '🍽️';
}

export function favButton(id, cls = 'fav-btn') {
  const on = isFavorite(id);
  const btn = h('button', {
    class: cls + (on ? ' is-on' : ''),
    type: 'button',
    'aria-label': on ? 'Прибрати з обраного' : 'Додати в обране',
    'aria-pressed': String(on),
    onclick: (e) => {
      e.stopPropagation();
      const now = toggleFavorite(id);
      btn.classList.toggle('is-on', now);
      btn.setAttribute('aria-pressed', String(now));
      btn.setAttribute('aria-label', now ? 'Прибрати з обраного' : 'Додати в обране');
      haptic('light');
      toast(now ? '⭐ Додано в обране' : 'Прибрано з обраного');
    },
  }, icon('star'));
  return btn;
}

export function metaRow(recipe, { protein = true } = {}) {
  const n = recipe.nutrition;
  return h('div', { class: 'meta' },
    recipe.time != null && h('span', {}, icon('clock'), `${recipe.time} хв`),
    n.kcal != null && h('span', {}, icon('flame'), `${n.kcal} ккал`),
    protein && n.protein != null && h('span', {}, `білки ${n.protein} г`));
}

// Підказки під назвою: заміни й «можна без».
export function hints(ev, { homeMode = false, max = 3 } = {}) {
  // Назви продуктів у файлі — у називному відмінку («Сметана»), тому пишемо «заміна: X → Y»
  // і «можна без: X» (а не «замість сметани»): так граматично правильно для будь-якої назви.
  const items = [];
  for (const s of ev.subs) items.push([`заміна: ${lcFirst(pname(s.from))} → ${lcFirst(pname(s.to))}`, 'swap']);
  for (const id of ev.skips) items.push([`можна без: ${lcFirst(pname(id))}`, 'skip']);
  if (homeMode) {
    for (const s of ev.homeSubs) if (s.main) items.push([`вдома є заміна: ${lcFirst(pname(s.from))} → ${lcFirst(pname(s.to))}`, 'swap']);
  }
  if (!items.length) return null;
  const shown = items.slice(0, max);
  return h('ul', { class: 'hints' },
    shown.map(([text, ic]) => h('li', { class: 'hint' }, icon(ic), h('span', {}, text))),
    items.length > max && h('li', { class: 'hint hint--more' }, `ще ${items.length - max}…`));
}

function onKeyOpen(open) {
  return (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
  };
}

// Велика картка з фото.
export function recipeCard(ev, app, { homeMode = false } = {}) {
  const r = ev.recipe;
  const open = () => app.openRecipe(r.id);
  return h('article', { class: 'rcard', tabindex: '0', role: 'link', 'aria-label': r.title, onclick: open, onkeydown: onKeyOpen(open) },
    h('div', { class: 'rcard__media' },
      media(r, recipeEmoji(r), { width: 800 }),
      r.gentle && h('span', { class: 'photo-tag' }, icon('leaf'), 'щадне'),
      favButton(r.id)),
    h('div', { class: 'rcard__body' },
      h('h3', { class: 'rcard__title' }, r.title),
      metaRow(r),
      hints(ev, { homeMode })));
}

// Кнопка «у покупки» для списку «бракує».
export function buyButton(productIds, recipeId, { small = true } = {}) {
  const allIn = () => productIds.every((id) => inShoppingOpen(id));
  const btn = h('button', { class: (small ? 'btn-sm ' : 'btn ') + 'btn--tint', type: 'button' });
  const draw = () => {
    const done = allIn();
    btn.replaceChildren(icon(done ? 'check' : 'cart'), done ? 'У покупках' : 'У покупки');
    btn.classList.toggle('is-done', done);
  };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (allIn()) { toast('Уже є в списку покупок'); return; }
    const added = addProductsToShopping(productIds, recipeId);
    haptic('success');
    toast(`🛒 Додано в покупки: ${added.map((id) => lcFirst(pname(id))).join(', ')}`);
    draw();
  });
  draw();
  return btn;
}

// Компактний рядок для «бракує 1–2 продуктів».
export function missingRow(ev, app) {
  const r = ev.recipe;
  const open = () => app.openRecipe(r.id);
  return h('article', { class: 'rrow', tabindex: '0', role: 'link', 'aria-label': r.title, onclick: open, onkeydown: onKeyOpen(open) },
    h('div', { class: 'rrow__media' }, media(r, recipeEmoji(r), { width: 300, small: true })),
    h('div', { class: 'rrow__body' },
      h('h3', { class: 'rrow__title' }, r.title),
      metaRow(r, { protein: false }),
      h('p', { class: 'need' }, 'Докупити: ', h('b', {}, ev.missing.map((id) => lcFirst(pname(id))).join(', '))),
      hints(ev, { homeMode: true, max: 2 }),
      h('div', { class: 'rrow__actions' }, buyButton(ev.missing, r.id))));
}

// Маленька картка для сітки (обране, «Від Насті»).
export function gridCard(recipe, app, { note } = {}) {
  const open = () => app.openRecipe(recipe.id);
  return h('article', { class: 'gcard', tabindex: '0', role: 'link', 'aria-label': recipe.title, onclick: open, onkeydown: onKeyOpen(open) },
    h('div', { class: 'gcard__media' },
      media(recipe, recipeEmoji(recipe), { width: 500, small: true }),
      favButton(recipe.id, 'fav-btn fav-btn--sm')),
    h('div', { class: 'gcard__body' },
      h('h3', { class: 'gcard__title' }, recipe.title),
      metaRow(recipe, { protein: false }),
      note && h('p', { class: 'gcard__note' }, icon('info'), note)));
}
