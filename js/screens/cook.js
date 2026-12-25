// Головний екран «Що приготувати»: кнопка «Що приготувати саме зараз?», вкладки прийомів їжі,
// два режими підбору, список «бракує 1–2» і кнопка «інші варіанти». Обід — «Перше» і «Друге».

import { h, icon, segmented, emptyState, fill } from '../ui.js';
import { haptic } from '../tg.js';
import { state, setMode } from '../state.js';
import { MEALS, STYLES, GOALS, COURSES, splitsCourses, selectForMeal, currentBatch, nextBatch, plural } from '../logic.js';
import { ctx, recipeCard, missingRow } from '../cards.js';
import { CONFIG } from '../config.js';
import { pickerLayer } from './picker.js';
import { nowLayer } from './now.js';

function greeting() {
  const hr = new Date().getHours();
  if (hr >= 5 && hr < 12) return 'Доброго ранку ☀️';
  if (hr >= 12 && hr < 18) return 'Добрий день 👋';
  if (hr >= 18 && hr < 23) return 'Добрий вечір 🌙';
  return 'Привіт 🌙';
}

export function mealByTime() {
  const hr = new Date().getHours();
  if (hr >= 5 && hr < 11) return 'breakfast';
  if (hr >= 11 && hr < 16) return 'lunch';
  if (hr >= 16 && hr < 22) return 'dinner';
  return 'snack';
}

function profileSummary() {
  const p = state.profile;
  const parts = [STYLES.find((s) => s.id === p.style).short];
  if (p.gentle) parts.push('щадне');
  parts.push(GOALS.find((g) => g.id === p.goal).short);
  return parts.join(' · ');
}

export function renderCook(app) {
  const s = app.session;
  const listWrap = h('div', { class: 'cook-list' });

  const mealTabs = h('div', { class: 'meals', role: 'tablist', 'aria-label': 'Прийом їжі' },
    MEALS.map((m) => h('button', {
      class: 'meal' + (m.id === s.meal ? ' is-active' : ''),
      type: 'button',
      role: 'tab',
      'aria-selected': String(m.id === s.meal),
      onclick: (e) => {
        if (s.meal === m.id) return;
        s.meal = m.id;
        for (const b of mealTabs.children) {
          const on = b === e.currentTarget;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-selected', String(on));
        }
        haptic('select');
        drawList();
      },
    }, h('span', { class: 'meal__emoji', 'aria-hidden': 'true' }, m.emoji), h('span', { class: 'meal__name' }, m.name))));

  const modeSwitch = segmented([
    { value: 'all', label: 'З усього, що я їм' },
    { value: 'home', label: 'З того, що є вдома' },
  ], state.ui.mode, (v) => { setMode(v); drawList(); }, 'seg--mode');

  // Розділ списку: увесь прийом їжі або (на обіді) «Перше» / «Друге».
  function section(meal, mode, course, size) {
    const res = selectForMeal(state.data.recipes, ctx(), meal, mode, course ? course.id : null);
    const key = `${meal}|${mode}|${course ? course.id : 'all'}`;
    const canPool = res.can.map((e) => e.recipe.id);
    const missPool = res.miss.map((e) => e.recipe.id);
    const b = s.batches[key] || (s.batches[key] = {});
    b.can = currentBatch(canPool, b.can, size);
    b.miss = currentBatch(missPool, b.miss, size);
    return { course, res, b, canPool, missPool, evalById: new Map([...res.can, ...res.miss].map((e) => [e.recipe.id, e])) };
  }

  function drawList() {
    const meal = s.meal;
    const mode = state.ui.mode;
    const homeMode = mode === 'home';
    const split = splitsCourses(state.data.recipes, meal);
    const size = split ? CONFIG.batchSizeCourse : CONFIG.batchSize;
    const sections = split ? COURSES.map((c) => section(meal, mode, c, size)) : [section(meal, mode, null, size)];
    const parts = [];

    if (homeMode) {
      const n = state.home.size;
      parts.push(h('button', { class: 'fridge-row', type: 'button', onclick: () => app.push(pickerLayer(app, 'home')) },
        h('span', { class: 'fridge-row__icon' }, icon('fridge')),
        h('span', { class: 'fridge-row__text' },
          h('b', {}, 'Вдома: '),
          n ? `${n} ${plural(n, ['продукт', 'продукти', 'продуктів'])}` : 'нічого не позначено'),
        h('span', { class: 'fridge-row__action' }, 'Змінити', icon('chevron'))));
    }

    const totalShown = sections.reduce((n, x) => n + x.b.can.length + x.b.miss.length, 0);
    if (!totalShown) {
      parts.push(emptyFor(mergeStats(sections), homeMode, app));
    } else {
      if (split) {
        for (const sec of sections) parts.push(...courseSection(sec, homeMode, app));
      } else {
        parts.push(...plainSection(sections[0], homeMode, app));
      }

      // «Інші варіанти» перемішує всі списки на вкладці.
      if (sections.reduce((n, x) => n + x.canPool.length + x.missPool.length, 0) > 1) {
        parts.push(h('button', {
          class: 'btn btn--card shuffle-btn',
          type: 'button',
          onclick: () => {
            for (const x of sections) {
              x.b.can = nextBatch(x.canPool, x.b.can, size);
              x.b.miss = nextBatch(x.missPool, x.b.miss, size);
            }
            haptic('light');
            drawList();
            app.scrollToEl(listWrap);
          },
        }, icon('shuffle'), 'Інші варіанти'));
      }
    }

    if (state.data.isTest) {
      parts.push(h('p', { class: 'test-note' }, icon('info'), 'Поки що це тестові рецепти — справжня база готується.'));
    }
    fill(listWrap, parts);
  }

  drawList();

  return h('div', { class: 'screen' },
    h('p', { class: 'greet' }, greeting()),
    h('h1', { class: 'title' }, 'Що приготувати?'),
    h('button', { class: 'profile-pill', type: 'button', onclick: () => app.showTab('profile') },
      h('span', {}, profileSummary()), icon('edit')),
    h('button', { class: 'now-btn', type: 'button', onclick: () => app.push(nowLayer(app)) },
      h('span', { class: 'now-btn__icon', 'aria-hidden': 'true' }, '🎲'),
      h('span', { class: 'now-btn__text' },
        h('span', { class: 'now-btn__title' }, 'Що приготувати саме зараз?'),
        h('span', { class: 'now-btn__sub' }, 'Випадкова страва з усієї бази під ваш профіль')),
      icon('chevron', 'now-btn__chev')),
    mealTabs,
    modeSwitch,
    listWrap);
}

// Звичайна вкладка: «Пропозиції» / «Можна готувати» і «Бракує 1–2 продуктів».
function plainSection(sec, homeMode, app) {
  const { b, canPool, missPool, evalById } = sec;
  const parts = [];
  if (b.can.length) {
    parts.push(h('h2', { class: 'h2' },
      homeMode ? 'Можна готувати' : 'Пропозиції',
      h('span', { class: 'h2__count' }, countText(b.can.length, canPool.length))));
    for (const id of b.can) parts.push(recipeCard(evalById.get(id), app, { homeMode }));
  } else if (homeMode) {
    parts.push(h('div', { class: 'banner' }, icon('info'),
      h('span', {}, 'Повністю з того, що є вдома, поки нічого не виходить — але дечого бракує зовсім трохи.')));
  }
  if (b.miss.length) {
    parts.push(h('h2', { class: 'h2' }, 'Бракує 1–2 продуктів',
      h('span', { class: 'h2__count' }, countText(b.miss.length, missPool.length))));
    parts.push(h('p', { class: 'section-note' }, 'Докупіть зовсім трохи — і можна готувати.'));
    for (const id of b.miss) parts.push(missingRow(evalById.get(id), app));
  }
  return parts;
}

// Обід: розділ «Перше» або «Друге».
function courseSection(sec, homeMode, app) {
  const { course, res, b, canPool, missPool, evalById } = sec;
  const parts = [h('h2', { class: 'h2' }, course.name,
    b.can.length > 0 && h('span', { class: 'h2__count' }, countText(b.can.length, canPool.length)))];
  if (!b.can.length && !b.miss.length) {
    let text = 'Під ваш профіль тут поки нічого немає.';
    if (!res.stats.forMeal) text = 'Тут поки порожньо — скоро додамо.';
    else if (homeMode && res.stats.visible) text = 'З того, що є вдома, поки нічого не виходить — навіть якщо докупити 1–2 продукти.';
    parts.push(h('p', { class: 'section-note course-empty' }, icon('info'), text));
    return parts;
  }
  for (const id of b.can) parts.push(recipeCard(evalById.get(id), app, { homeMode }));
  if (b.miss.length) {
    parts.push(h('h3', { class: 'h3' }, 'Бракує 1–2 продуктів',
      h('span', { class: 'h2__count' }, countText(b.miss.length, missPool.length))));
    for (const id of b.miss) parts.push(missingRow(evalById.get(id), app));
  }
  return parts;
}

function mergeStats(sections) {
  const st = { forMeal: 0, profileOut: 0, blockedOut: 0, visible: 0 };
  for (const x of sections) for (const k of Object.keys(st)) st[k] += x.res.stats[k] || 0;
  return { stats: st };
}

function countText(shown, total) {
  return shown < total ? `${shown} з ${total}` : String(total);
}

function emptyFor(res, homeMode, app) {
  const st = res.stats;
  if (homeMode) {
    if (!state.home.size) {
      return emptyState({
        emoji: '🧊',
        title: 'Позначте, що є вдома',
        text: 'Відмітьте продукти в холодильнику — і покажемо, що з них приготувати.',
        action: { label: 'Відкрити холодильник', onClick: () => app.push(pickerLayer(app, 'home')) },
      });
    }
    return emptyState({
      emoji: '🛒',
      title: 'З того, що є вдома, поки нічого',
      text: st.visible
        ? 'Для кожної страви бракує більше двох продуктів. Додайте, що ще є вдома, або подивіться «З усього, що я їм».'
        : 'Під ваш профіль на цю вкладку страв немає.',
      action: { label: 'Що є вдома', onClick: () => app.push(pickerLayer(app, 'home')) },
    });
  }
  if (!st.forMeal) {
    return emptyState({ emoji: '🍽️', title: 'Тут поки порожньо', text: 'На цю вкладку рецептів ще немає — скоро додамо.' });
  }
  return emptyState({
    emoji: '🔍',
    title: 'Немає страв під ваш профіль',
    text: st.blockedOut && !st.profileOut
      ? 'Ці страви містять продукти, які ви не їсте, і їм немає заміни.'
      : 'Спробуйте інший стиль або вимкніть «щадне» в профілі — чи загляньте на іншу вкладку.',
    action: { label: 'Змінити профіль', onClick: () => app.showTab('profile') },
  });
}
