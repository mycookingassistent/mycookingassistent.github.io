// Картка рецепта: фото, час, порції з перерахунком, калорії/БЖВ, продукти з підказками,
// кроки, обране, «у покупки», джерело, «поділитися».

import { h, icon, media, emptyState, layerHeader, extLink, photoService, toast, fill } from '../ui.js';
import { hasNativeBack, shareLink, haptic } from '../tg.js';
import { state, addProductsToShopping, inShoppingOpen } from '../state.js';
import { evaluate, scaleAmount, formatAmount, lcFirst, plural, MEAL_BY_ID } from '../logic.js';
import { ctx, pname, recipeEmoji, favButton } from '../cards.js';
import { CONFIG } from '../config.js';

const SERVINGS_MAX = 12;

export function recipeLayer(app, id) {
  const r = state.data.byId.get(id);
  const el = h('div', { class: 'recipe' });
  if (!r) {
    el.append(h('div', { class: 'screen screen--layer' },
      layerHeader('Рецепт', () => app.back()),
      emptyState({ emoji: '🤷', title: 'Рецепт не знайдено', text: 'Можливо, його прибрали з бази.' })));
    return { el };
  }

  let servings = r.servings;
  const ingWrap = h('div');
  const buyWrap = h('div', { class: 'buy-wrap' });
  const stepperVal = h('span', { class: 'stepper__val', 'aria-live': 'polite' });
  const minus = h('button', { class: 'stepper__btn', type: 'button', 'aria-label': 'Менше порцій', onclick: () => changeServings(-1) }, icon('minus'));
  const plus = h('button', { class: 'stepper__btn', type: 'button', 'aria-label': 'Більше порцій', onclick: () => changeServings(1) }, icon('plus'));

  function changeServings(d) {
    const next = Math.min(SERVINGS_MAX, Math.max(1, servings + d));
    if (next === servings) return;
    servings = next;
    haptic('select');
    drawIngredients();
  }

  function drawIngredients() {
    const ev = evaluate(r, ctx());
    const factor = servings / r.servings;
    const homeKnown = state.home.size > 0;
    stepperVal.textContent = `${servings} ${plural(servings, ['порція', 'порції', 'порцій'])}`;
    minus.disabled = servings <= 1;
    plus.disabled = servings >= SERVINGS_MAX;
    fill(ingWrap, 
      h('ul', { class: 'ings' }, ev.lines.map((line) => ingRow(line, factor, homeKnown))),
      homeKnown && h('p', { class: 'legend' },
        h('span', { class: 'ing__dot is-home' }), 'є вдома',
        h('span', { class: 'ing__dot is-missing' }), 'немає вдома'));
    fill(buyWrap, buyMissingButton(ev, homeKnown, r));
  }

  function draw() {
    const ev = evaluate(r, ctx());
    const n = r.nutrition;
    const service = r.photo ? photoService(r.photo.url) : '';

    const hero = h('div', { class: 'hero' },
      media(r, recipeEmoji(r), { width: 1000 }),
      !hasNativeBack && h('button', { class: 'round-btn hero__back', type: 'button', 'aria-label': 'Назад', onclick: () => app.back() }, icon('back')),
      favButton(r.id, 'round-btn hero__fav'),
      r.photo && r.photo.author && extLink(r.photo.page || r.photo.url, { class: 'hero__credit' },
        `Фото: ${r.photo.author}${service ? ' / ' + service : ''}`));

    const tags = h('div', { class: 'tags' },
      r.gentle
        ? h('span', { class: 'tag tag--green' }, icon('leaf'), 'щадне')
        : h('span', { class: 'tag tag--orange' }, 'не щадне'),
      r.style.map((s) => h('span', { class: 'tag' }, s === 'pp' ? 'ПП' : s === 'regular' ? 'звичайне' : s)),
      r.meals.map((m) => MEAL_BY_ID[m] && h('span', { class: 'tag tag--plain' }, MEAL_BY_ID[m].name)),
      r.addedBy === 'nastya' && h('span', { class: 'tag tag--plain' }, '💛 від Насті'));

    drawIngredients();

    fill(el, 
      hero,
      h('div', { class: 'sheet' },
        tags,
        h('h1', { class: 'recipe__title' }, r.title),
        profileWarning(ev),
        h('div', { class: 'meta meta--big' },
          r.time != null && h('span', {}, icon('clock'), `${r.time} хв`),
          h('span', {}, icon('plate'), `${r.servings} ${plural(r.servings, ['порція', 'порції', 'порцій'])} у рецепті`)),

        n.kcal != null && h('section', { class: 'nutri-block' },
          h('div', { class: 'nutri' },
            tile(n.kcal, 'ккал'),
            tile(n.protein, 'білки, г'),
            tile(n.fat, 'жири, г'),
            tile(n.carbs, 'вуглев., г')),
          h('p', { class: 'nutri__note' }, 'На 1 порцію · орієнтовно')),

        h('div', { class: 'h2 h2--row' },
          h('span', {}, 'Продукти'),
          h('div', { class: 'stepper' }, minus, stepperVal, plus)),
        ingWrap,
        buyWrap,

        r.steps.length > 0 && h('h2', { class: 'h2' }, 'Як готувати'),
        r.steps.length > 0 && h('ol', { class: 'steps' }, r.steps.map((s) => h('li', {}, s))),

        h('div', { class: 'recipe__footer' },
          r.source && h('p', { class: 'source' }, 'Джерело: ',
            extLink(r.source.url, { class: 'source__link' }, r.source.name, icon('link'))),
          extLink(shareLink(shareUrl(r), shareText(r)), { class: 'btn btn--card' }, icon('share'), 'Поділитися'))));
  }

  draw();
  return { el, refresh: draw };
}

function tile(value, label) {
  return h('div', { class: 'nutri__tile' },
    h('div', { class: 'nutri__val' }, value != null ? String(value) : '—'),
    h('div', { class: 'nutri__lbl' }, label));
}

function profileWarning(ev) {
  if (ev.visible) return null;
  const reasons = [];
  if (!ev.styleOk) reasons.push('інший стиль страв, ніж у вашому профілі');
  if (!ev.gentleOk) reasons.push('страва не позначена як щадна');
  if (ev.blocked.length) reasons.push(`є продукти, які ви не їсте, і їм немає заміни: ${ev.blocked.map((id) => lcFirst(pname(id))).join(', ')}`);
  return h('div', { class: 'banner banner--warn' }, icon('alert'),
    h('div', {}, h('b', {}, 'Не пасує до вашого профілю'), h('ul', { class: 'banner__list' }, reasons.map((t) => h('li', {}, t)))));
}

function ingRow(line, factor, homeKnown) {
  const ing = line.ing;
  const amount = formatAmount(scaleAmount(ing.amount, ing.unit, factor), ing.unit);
  const notes = [];
  if (line.use !== line.original) {
    notes.push(h('span', { class: 'ing__note ing__note--sub' }, icon('swap'), `замість: ${lcFirst(pname(line.original))}`));
  }
  if (line.status === 'skip') notes.push(h('span', { class: 'ing__note' }, 'ви цього не їсте — можна без цього'));
  if (line.status === 'blocked') notes.push(h('span', { class: 'ing__note ing__note--warn' }, 'ви цього не їсте, заміни немає'));
  if (ing.optional && line.status !== 'skip') notes.push(h('span', { class: 'ing__note' }, 'за бажанням'));
  if (ing.note) notes.push(h('span', { class: 'ing__note' }, ing.note));

  let dot = '';
  if (homeKnown && !line.always && line.atHome != null) {
    dot = line.atHome ? 'is-home' : 'is-missing' + (line.main ? '' : ' is-opt');   // «за бажанням» — порожнє коло
  }

  return h('li', { class: 'ing' + (line.status === 'skip' ? ' is-skip' : '') + (line.status === 'blocked' ? ' is-blocked' : '') },
    h('span', { class: 'ing__dot ' + dot, 'aria-hidden': 'true' }),
    h('div', { class: 'ing__main' },
      h('div', { class: 'ing__name' }, pname(line.use)),
      notes.length > 0 && h('div', { class: 'ing__notes' }, notes)),
    h('span', { class: 'ing__amt' }, amount));
}

function buyMissingButton(ev, homeKnown, r) {
  const toBuy = ev.missing;
  if (!toBuy.length) {
    return h('button', { class: 'btn btn--card', type: 'button', disabled: true }, icon('check'), 'Усе є вдома');
  }
  const allIn = toBuy.every((id) => inShoppingOpen(id));
  const label = allIn ? 'Усе вже в покупках' : homeKnown ? `Додати, чого бракує, у покупки (${toBuy.length})` : 'Додати продукти в покупки';
  const btn = h('button', {
    class: 'btn' + (allIn ? ' btn--card' : ''),
    type: 'button',
    onclick: () => {
      if (toBuy.every((id) => inShoppingOpen(id))) { toast('Уже є в списку покупок'); return; }
      const added = addProductsToShopping(toBuy, r.id);
      haptic('success');
      toast(`🛒 Додано в покупки: ${added.map((id) => lcFirst(pname(id))).join(', ')}`);
      btn.replaceWith(buyMissingButton(ev, homeKnown, r));
    },
  }, icon(allIn ? 'check' : 'cart'), label);
  return btn;
}

// ---------- Поділитися ----------

function shareUrl(r) {
  if (CONFIG.appLink) return `${CONFIG.appLink}?startapp=${encodeURIComponent(r.id)}`;
  if (r.source && r.source.url) return r.source.url;
  return location.origin + location.pathname + '?startapp=' + encodeURIComponent(r.id);
}

function shareText(r) {
  const lines = [`🍽 ${r.title}`];
  const meta = [];
  if (r.time != null) meta.push(`${r.time} хв`);
  meta.push(`${r.servings} ${plural(r.servings, ['порція', 'порції', 'порцій'])}`);
  if (r.nutrition.kcal != null) meta.push(`≈${r.nutrition.kcal} ккал на порцію`);
  lines.push(meta.join(' · '), '', 'Продукти:');
  for (const ing of r.ingredients.slice(0, 14)) {
    const amount = formatAmount(ing.amount, ing.unit);
    lines.push(`• ${pname(ing.product)} — ${amount}${ing.optional ? ' (за бажанням)' : ''}`);
  }
  lines.push('', 'Рецепт з «Моїх рецептів» 💛');
  return lines.join('\n');
}
