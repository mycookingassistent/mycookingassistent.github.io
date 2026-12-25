// «Що приготувати саме зараз?»: людина обирає сніданок / обід / вечерю / перекус —
// показуємо випадкову страву з усієї бази (що є вдома, не враховуємо; профіль і «не їм» — так).
// Для обіду — перше й друге разом. «Інша страва» не повторює ту саму двічі поспіль.

import { h, icon, toast, layerHeader, emptyState, fill } from '../ui.js';
import { haptic } from '../tg.js';
import { state, addProductsToShopping, inShoppingOpen } from '../state.js';
import { MEALS, COURSES, splitsCourses, poolForRandom, pickRandom, lcFirst } from '../logic.js';
import { ctx, recipeCard, pname } from '../cards.js';

export function nowLayer(app) {
  // Історія показаних страв живе всю сесію — щоб і після повторного відкриття не повторюватись.
  const seen = app.session.nowSeen || (app.session.nowSeen = {});
  const picks = {};          // слот → id показаної страви
  let meal = null;
  const el = h('div', { class: 'screen screen--layer now' });
  const result = h('div', { class: 'now__result' });

  const tiles = h('div', { class: 'meals now__meals', role: 'radiogroup', 'aria-label': 'Прийом їжі' },
    MEALS.map((m) => h('button', {
      class: 'meal',
      type: 'button',
      role: 'radio',
      'aria-checked': 'false',
      'data-meal': m.id,
      onclick: () => choose(m.id),
    }, h('span', { class: 'meal__emoji', 'aria-hidden': 'true' }, m.emoji), h('span', { class: 'meal__name' }, m.name))));

  // Слоти: один (страва) або два для обіду (перше й друге).
  function slotsFor(m) {
    return splitsCourses(state.data.recipes, m)
      ? COURSES.map((c) => ({ key: `${m}|${c.id}`, course: c }))
      : [{ key: m, course: null }];
  }

  function poolFor(slot) {
    return poolForRandom(state.data.recipes, ctx(), meal, slot.course ? slot.course.id : null);
  }

  function roll(slot, pool) {
    const r = pickRandom(pool.map((e) => e.recipe.id), seen[slot.key] || []);
    seen[slot.key] = r.seen;
    picks[slot.key] = r.id;
  }

  function choose(m) {
    if (m === meal) return;
    meal = m;
    for (const b of tiles.children) {
      const on = b.dataset.meal === m;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', String(on));
    }
    for (const slot of slotsFor(m)) {
      const pool = poolFor(slot);
      if (pool.length) roll(slot, pool);
    }
    haptic('select');
    drawResult('all');
  }

  function another(slot) {
    const pool = poolFor(slot);
    if (pool.length < 2) {
      toast('Інших страв під ваш профіль тут поки немає');
      return;
    }
    roll(slot, pool);
    haptic('light');
    drawResult(slot.key);
  }

  // Усі продукти показаних страв (з урахуванням замін для «не їм»), крім «за бажанням»
  // і того, що завжди є вдома (сіль, вода, олія).
  function productsOf(evals) {
    const ids = [];
    for (const ev of evals) {
      for (const l of ev.lines) {
        if (!l.main || (l.status !== 'ok' && l.status !== 'sub')) continue;
        const pid = l.status === 'ok' ? l.original : l.cands[0];
        if (pid && !ids.includes(pid)) ids.push(pid);
      }
    }
    return ids;
  }

  function buyAllButton(evals) {
    const ids = productsOf(evals);
    if (!ids.length) return null;
    const allIn = ids.every((id) => inShoppingOpen(id));
    const btn = h('button', {
      class: 'btn btn--tint now__buy' + (allIn ? ' is-done' : ''),
      type: 'button',
      onclick: () => {
        if (ids.every((id) => inShoppingOpen(id))) { toast('Усе вже є в списку покупок'); return; }
        // кожну страву додаємо окремо — у списку покупок видно, для чого продукт
        const added = [];
        for (const ev of evals) {
          for (const id of addProductsToShopping(productsOf([ev]), ev.recipe.id)) if (!added.includes(id)) added.push(id);
        }
        haptic('success');
        toast(`🛒 Додано в покупки: ${added.map((id) => lcFirst(pname(id))).join(', ')}`);
        btn.replaceWith(buyAllButton(evals));
        app.updateNav();
      },
    }, icon(allIn ? 'check' : 'cart'), allIn ? 'Усі продукти вже в покупках' : 'Усі продукти в покупки');
    return btn;
  }

  function drawResult(animate) {
    if (!meal) {
      fill(result, h('div', { class: 'now__prompt' },
        h('div', { class: 'now__dice', 'aria-hidden': 'true' }, '🎲'),
        h('p', {}, 'Оберіть, на що готуємо, — і ми запропонуємо страву.')));
      return;
    }
    const slots = slotsFor(meal);
    const blocks = [];
    const shown = [];
    for (const slot of slots) {
      const pool = poolFor(slot);
      const title = slot.course && h('h2', { class: 'h2' }, slot.course.name);
      if (!pool.length) {
        if (slot.course) blocks.push(h('section', { class: 'now__pick' }, title,
          h('p', { class: 'section-note course-empty' }, icon('info'), `Під ваш профіль ${slot.course.id === 'first' ? 'перших' : 'других'} страв поки немає.`)));
        continue;
      }
      if (!pool.some((e) => e.recipe.id === picks[slot.key])) roll(slot, pool);
      const ev = pool.find((e) => e.recipe.id === picks[slot.key]);
      shown.push(ev);
      blocks.push(h('section', { class: 'now__pick' + (animate === 'all' || animate === slot.key ? ' is-new' : '') },
        title,
        recipeCard(ev, app),
        h('div', { class: 'btn-row now__actions' },
          h('button', { class: 'btn', type: 'button', onclick: () => app.openRecipe(ev.recipe.id) }, 'Відкрити рецепт'),
          h('button', { class: 'btn btn--card', type: 'button', onclick: () => another(slot) }, icon('shuffle'), 'Інша страва'))));
    }
    if (!shown.length) {
      fill(result, emptyState({
        emoji: '🔍',
        title: 'Немає страв під ваш профіль',
        text: 'Оберіть інший прийом їжі або змініть стиль, «щадне» чи «не їм» у «Профілі».',
      }));
      return;
    }
    fill(result, blocks, buyAllButton(shown));
  }

  fill(el,
    layerHeader('Що приготувати саме зараз?', () => app.back()),
    h('p', { class: 'lead' }, 'Випадкова страва з усієї бази — під ваш стиль, «щадне» й «не їм». Що є вдома, не враховуємо.'),
    tiles,
    result);
  drawResult(null);

  // Після повернення з картки рецепта — перемалювати (зірочка, «у покупках»).
  return { el, refresh: () => drawResult(null) };
}
