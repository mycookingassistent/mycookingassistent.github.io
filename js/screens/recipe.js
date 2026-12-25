// Картка рецепта: фото, час, порції з перерахунком, калорії/БЖВ, продукти з підказками,
// добавки «за бажанням», кроки, обране, «у покупки», джерело, «поділитися».

import { h, icon, media, emptyState, layerHeader, extLink, toast, fill } from '../ui.js';
import { photoCredit } from '../data.js';
import { hasNativeBack, shareLink, haptic } from '../tg.js';
import { state, addProductsToShopping, inShoppingOpen } from '../state.js';
import {
  evaluate, scaleAmount, formatAmount, formatNumber, lcFirst, plural, MEAL_BY_ID,
  atHome, visibleAddons, withAddons, addonsKcal, addonsToBuy,
} from '../logic.js';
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
  // Обрані добавки (id продуктів). Не зберігаються: живуть, лише поки відкрита картка.
  const chosen = new Set();
  let justAdded = null;     // щойно обрана добавка — її рядок у продуктах з'являється з анімацією
  let addonChips = [];      // [{ addon, chip }] — кнопки добавок на екрані

  const nutriWrap = h('div');
  const ingWrap = h('div');
  const addonSum = h('p', { class: 'addons__sum', 'aria-live': 'polite' });
  const buyWrap = h('div', { class: 'buy-wrap' });
  const stepperVal = h('span', { class: 'stepper__val', 'aria-live': 'polite' });
  const minus = h('button', { class: 'stepper__btn', type: 'button', 'aria-label': 'Менше порцій', onclick: () => changeServings(-1) }, icon('minus'));
  const plus = h('button', { class: 'stepper__btn', type: 'button', 'aria-label': 'Більше порцій', onclick: () => changeServings(1) }, icon('plus'));

  function changeServings(d) {
    const next = Math.min(SERVINGS_MAX, Math.max(1, servings + d));
    if (next === servings) return;
    servings = next;
    haptic('select');
    update();
  }

  function toggleAddon(a) {
    if (chosen.has(a.product)) {
      chosen.delete(a.product);
    } else {
      chosen.add(a.product);
      justAdded = a.product;
    }
    haptic('select');
    update();
  }

  // Усе, що змінюється від порцій і добавок: ккал/БЖВ, продукти, кнопки добавок, «у покупки».
  function update() {
    const c = ctx();
    // Заміни «бо немає вдома» — лише в режимі «З того, що є вдома» (див. evaluate у logic.js).
    const ev = evaluate(r, c, { homeMode: state.ui.mode === 'home' });
    const shown = visibleAddons(r, c);
    for (const pid of [...chosen]) if (!shown.some((a) => a.product === pid)) chosen.delete(pid);
    const picked = shown.filter((a) => chosen.has(a.product));
    const factor = servings / r.servings;
    const homeKnown = state.home.size > 0;

    stepperVal.textContent = `${servings} ${plural(servings, ['порція', 'порції', 'порцій'])}`;
    minus.disabled = servings <= 1;
    plus.disabled = servings >= SERVINGS_MAX;

    fill(nutriWrap, nutriBlock(r.nutrition, picked));
    fill(ingWrap,
      h('ul', { class: 'ings' },
        ev.lines.map((line) => ingRow(line, factor, homeKnown)),
        picked.map((a) => addonRow(a, servings, homeKnown, c, a.product === justAdded))),
      homeKnown && h('p', { class: 'legend' },
        h('span', { class: 'ing__dot is-home' }), 'є вдома',
        h('span', { class: 'ing__dot is-missing' }), 'немає вдома'));

    for (const { addon, chip } of addonChips) setAddonChip(chip, chosen.has(addon.product));
    addonSum.textContent = addonSumText(r.nutrition, picked);

    const toBuy = [...new Set([...ev.missing, ...addonsToBuy(picked, c)])];
    fill(buyWrap, buyMissingButton(toBuy, homeKnown, r));
    justAdded = null;
  }

  function addonBlock() {
    const shown = visibleAddons(r, ctx());
    addonChips = shown.map((a) => ({ addon: a, chip: addonChip(a, () => toggleAddon(a)) }));
    if (!shown.length) return null;
    return h('section', { class: 'addons', 'aria-label': 'Додати за бажанням' },
      h('h3', { class: 'h3' }, 'Додати за бажанням'),
      h('p', { class: 'addons__lead' }, 'Натисніть, щоб додати до страви. Кількість і калорії — на 1 порцію.'),
      h('div', { class: 'chips' }, addonChips.map((x) => x.chip)),
      addonSum);
  }

  function draw() {
    const ev = evaluate(r, ctx());
    const credit = photoCredit(r.photo);

    const hero = h('div', { class: 'hero' },
      media(r, recipeEmoji(r), { width: 1000 }),
      !hasNativeBack && h('button', { class: 'round-btn hero__back', type: 'button', 'aria-label': 'Назад', onclick: () => app.back() }, icon('back')),
      favButton(r.id, 'round-btn hero__fav'),
      credit && extLink(r.photo.page || r.photo.url, { class: 'hero__credit' }, credit));

    const tags = h('div', { class: 'tags' },
      r.gentle
        ? h('span', { class: 'tag tag--green' }, icon('leaf'), 'щадне')
        : h('span', { class: 'tag tag--orange' }, 'не щадне'),
      r.style.map((s) => h('span', { class: 'tag' }, s === 'pp' ? 'ПП' : s === 'regular' ? 'звичайне' : s)),
      r.meals.map((m) => MEAL_BY_ID[m] && h('span', { class: 'tag tag--plain' }, MEAL_BY_ID[m].name)),
      r.addedBy === 'nastya' && h('span', { class: 'tag tag--plain' }, '💛 від Насті'));

    const addons = addonBlock();
    update();

    fill(el, 
      hero,
      h('div', { class: 'sheet' },
        tags,
        h('h1', { class: 'recipe__title' }, r.title),
        profileWarning(ev),
        h('div', { class: 'meta meta--big' },
          r.time != null && h('span', {}, icon('clock'), `${r.time} хв`),
          h('span', {}, icon('plate'), `${r.servings} ${plural(r.servings, ['порція', 'порції', 'порцій'])} у рецепті`)),

        nutriWrap,

        h('div', { class: 'h2 h2--row' },
          h('span', {}, 'Продукти'),
          h('div', { class: 'stepper' }, minus, stepperVal, plus)),
        ingWrap,
        addons,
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

// Ккал і БЖВ на порцію; з добавками — разом з ними (і цифри підсвічуються).
function nutriBlock(base, picked) {
  if (base.kcal == null) return null;
  const n = picked.length ? withAddons(base, picked) : base;
  return h('section', { class: 'nutri-block' + (picked.length ? ' has-addons' : '') },
    h('div', { class: 'nutri' },
      tile(n.kcal, 'ккал'),
      tile(n.protein, 'білки, г'),
      tile(n.fat, 'жири, г'),
      tile(n.carbs, 'вуглев., г')),
    h('p', { class: 'nutri__note' }, picked.length ? 'На 1 порцію з добавками · орієнтовно' : 'На 1 порцію · орієнтовно'));
}

function tile(value, label) {
  return h('div', { class: 'nutri__tile' },
    h('div', { class: 'nutri__val' }, value != null ? formatNumber(value) : '—'),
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
    // Причина заміни — завжди на виду: людина не їсть продукт або його немає вдома.
    const why = line.status === 'sub' ? 'ви не їсте' : 'немає вдома';
    notes.push(h('span', { class: 'ing__note ing__note--sub' }, icon('swap'), `замість: ${lcFirst(pname(line.original))} (${why})`));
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

// ---------- Добавки «за бажанням» ----------

// Кнопка-чип «+ Шинка · 30 г · +45 ккал»; обрана — залита кольором і з ✓.
function addonChip(a, onToggle) {
  // Нерозривні пробіли: «30 г» і «+45 ккал» не розриваються, а новий рядок не починається з «·».
  const nb = (s) => s.replace(/ /g, ' ');
  const details = [a.amount != null ? nb(formatAmount(a.amount, a.unit)) : '', a.nutrition.kcal != null ? nb(`+${formatNumber(a.nutrition.kcal)} ккал`) : '']
    .filter(Boolean).map((t) => ` · ${t}`).join('');
  return h('button', { class: 'chip chip--addon', type: 'button', 'aria-pressed': 'false', onclick: onToggle },
    icon('plus', 'chip__mark'),
    h('span', { class: 'chip__text' },
      h('span', { class: 'chip__name' }, pname(a.product)),
      details && h('span', { class: 'chip__details' }, details)));
}

function setAddonChip(chip, on) {
  if (chip.classList.contains('is-on') === on) return;
  chip.classList.toggle('is-on', on);
  chip.setAttribute('aria-pressed', String(on));
  chip.firstChild.replaceWith(icon(on ? 'check' : 'plus', 'chip__mark'));
}

// Під кнопками: скільки разом на порцію (ккал угорі сторінки може бути вже не видно).
function addonSumText(base, picked) {
  if (!picked.length) return '';
  const plusKcal = addonsKcal(picked);
  if (base.kcal == null) return `Добавки: +${plusKcal} ккал на порцію`;
  return `З добавками: ${withAddons(base, picked).kcal} ккал на порцію (+${plusKcal})`;
}

// Рядок добавки в списку продуктів: кількість — на всі порції, позначка «добавка».
function addonRow(a, servings, homeKnown, c, isNew) {
  const amount = formatAmount(scaleAmount(a.amount, a.unit, servings), a.unit);
  const dot = homeKnown ? (atHome(c, a.product) ? 'is-home' : 'is-missing') : '';
  return h('li', { class: 'ing ing--addon' + (isNew ? ' is-new' : '') },
    h('span', { class: 'ing__dot ' + dot, 'aria-hidden': 'true' }),
    h('div', { class: 'ing__main' },
      h('div', { class: 'ing__name' }, pname(a.product)),
      h('div', { class: 'ing__notes' }, h('span', { class: 'ing__note ing__note--addon' }, icon('plus'), 'добавка'))),
    h('span', { class: 'ing__amt' }, amount));
}

// «Додати, чого бракує, у покупки»: продукти рецепта (з урахуванням замін) + обрані добавки.
function buyMissingButton(toBuy, homeKnown, r) {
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
      btn.replaceWith(buyMissingButton(toBuy, homeKnown, r));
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
