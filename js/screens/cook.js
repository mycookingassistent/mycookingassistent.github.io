// Головний екран «Що приготувати»: кнопка «Що приготувати саме зараз?», вкладки прийомів їжі,
// два режими підбору, «Сортувати». Усі страви, що підходять, — сіткою у 2 колонки («Показати всі», 🔀).
// Сніданок — перемикач «Солодкі | Солоні», обід — «Перше | Друге» (видно лише обрану групу).
// У режимі «вдома» — ще «бракує 1–2» для обраної групи.

import { h, icon, segmented, emptyState, fill } from '../ui.js';
import { haptic } from '../tg.js';
import { state, setMode, setSort } from '../state.js';
import { MEALS, STYLES, GOALS, SORTS, SORT_BY_ID, mealParts, selectForMeal, currentBatch, nextBatch, plural } from '../logic.js';
import { ctx, gridCard, missingRow } from '../cards.js';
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

  // «Сортувати: …» — відкриває нижню панель; вибране сортування діє на всі розділи вкладки.
  const sortChip = h('button', {
    class: 'sort-chip',
    type: 'button',
    'aria-haspopup': 'dialog',
    onclick: () => { haptic('light'); app.push(sortSheet(app)); },
  }, icon('sort'), h('span', { class: 'sort-chip__text' }, 'Сортувати: ', h('b', {}, SORT_BY_ID[state.ui.sort].name)), icon('chevron', 'sort-chip__chev'));

  // Стан списків (які страви першими, чи розгорнуто) — на час сесії; скидається при зміні профілю.
  function listState(key) {
    return s.batches[key] || (s.batches[key] = { top: null, open: false });
  }

  // Блок карток: заголовок з кількістю і 🔀, перші картки і «Показати всі (N)».
  // 🔀 показує першими інші страви; усередині порядок за ціллю, як і раніше.
  function cardBlock({ title, tag = 'h2', note = null, evals, key, first, wrapClass, render }) {
    const st = listState(key);
    const byId = new Map(evals.map((e) => [e.recipe.id, e]));
    const pool = evals.map((e) => e.recipe.id);    // у порядку цілі (набір, схуднення)
    const many = pool.length > first + 2;           // ховати лише 1–2 картки немає сенсу
    const made = new Map();                          // уже створені картки (щоб фото не перезавантажувались)
    const card = (id) => made.get(id) || made.set(id, render(byId.get(id))).get(id);
    const el = h('section', { class: 'cook-block' });
    const items = h('div', { class: wrapClass });
    const foot = h('div', { class: 'cook-block__foot' });

    function draw() {
      let ids = pool;
      let hidden = 0;
      if (many) {
        st.top = currentBatch(pool, st.top, first);
        const rest = pool.filter((id) => !st.top.includes(id));
        ids = st.open ? [...st.top, ...rest] : st.top;
        hidden = st.open ? 0 : rest.length;
      }
      fill(items, ids.map(card));
      fill(foot,
        hidden > 0 && h('button', {
          class: 'btn btn--card more-btn',
          type: 'button',
          onclick: () => { st.open = true; haptic('light'); draw(); },
        }, `Показати всі (${pool.length})`),
        many && st.open && h('button', {
          class: 'link-btn less-btn',
          type: 'button',
          onclick: () => { st.open = false; draw(); app.scrollToEl(el); },
        }, 'Згорнути'));
    }

    const mixBtn = many && h('button', {
      class: 'mix-btn',
      type: 'button',
      'aria-label': 'Перемішати: першими показати інші страви',
      onclick: () => {
        st.top = nextBatch(pool, st.top, first);
        haptic('light');
        draw();
        app.scrollToEl(el);
      },
    }, icon('mix'));

    fill(el,   // fill (а не append) пропускає порожні частини — без «null» на екрані
      h(tag, { class: tag === 'h2' ? 'h2 h2--row' : 'h3 h3--row' },
        h('span', { class: 'block-title' }, title, h('span', { class: 'h2__count' }, String(pool.length))),
        mixBtn),
      note && h('p', { class: 'section-note' }, note),
      items,
      foot);
    draw();
    return el;
  }

  // Розділ вкладки: «Солодкі» / «Солоні», «Перше» / «Друге» або вся вкладка.
  function sectionParts({ part, res, key }, split, homeMode) {
    const out = [];
    const first = CONFIG.gridFirst;
    if (res.can.length) {
      out.push(cardBlock({
        title: split ? part.name : homeMode ? 'Можна готувати' : 'Усі страви',
        evals: res.can,
        key: key + '|can',
        first,
        wrapClass: 'grid2 cook-grid',
        render: (e) => gridCard(e.recipe, app, { ev: e, homeMode, sort: state.ui.sort }),
      }));
    } else if (split) {
      out.push(h('h2', { class: 'h2' }, part.name));
      if (!res.miss.length) {
        let text = 'Під ваш профіль тут поки нічого немає.';
        if (!res.stats.forMeal) text = 'Тут поки порожньо — скоро додамо.';
        else if (homeMode && res.stats.visible) text = 'З того, що є вдома, поки нічого не виходить — навіть якщо докупити 1–2 продукти.';
        out.push(h('p', { class: 'section-note course-empty' }, icon('info'), text));
        return out;
      }
    } else if (homeMode) {
      out.push(h('div', { class: 'banner' }, icon('info'),
        h('span', {}, 'Повністю з того, що є вдома, поки нічого не виходить — але дечого бракує зовсім трохи.')));
    }
    if (res.miss.length) {
      out.push(cardBlock({
        title: 'Бракує 1–2 продуктів',
        tag: split ? 'h3' : 'h2',
        note: split ? null : 'Докупіть зовсім трохи — і можна готувати.',
        evals: res.miss,
        key: key + '|miss',
        first: CONFIG.missFirst,
        wrapClass: 'miss-list',
        render: (e) => missingRow(e, app, { sort: state.ui.sort }),
      }));
    }
    return out;
  }

  function drawList() {
    const meal = s.meal;
    const mode = state.ui.mode;
    const homeMode = mode === 'home';
    const parts = mealParts(state.data.recipes, meal);
    const split = parts[0] !== null;
    const sections = parts.map((part) => ({
      part,
      res: selectForMeal(state.data.recipes, ctx(), meal, mode, part, state.ui.sort),
      key: `${meal}|${mode}|${part ? part.field + ':' + part.id : 'all'}`,
    }));
    const out = [];

    if (homeMode) {
      const n = state.home.size;
      out.push(h('button', { class: 'fridge-row', type: 'button', onclick: () => app.push(pickerLayer(app, 'home')) },
        h('span', { class: 'fridge-row__icon' }, icon('fridge')),
        h('span', { class: 'fridge-row__text' },
          h('b', {}, 'Вдома: '),
          n ? `${n} ${plural(n, ['продукт', 'продукти', 'продуктів'])}` : 'нічого не позначено'),
        h('span', { class: 'fridge-row__action' }, 'Змінити', icon('chevron'))));
    }

    const total = sections.reduce((n, x) => n + x.res.can.length + x.res.miss.length, 0);
    let shown = sections;
    if (split && total) {
      // Перемикач груп одразу під «Сортувати»; без вибору — перша (Солодкі, Перше).
      // Вибір пам'ятаємо, поки застосунок відкритий (у хмару не зберігаємо).
      const groups = s.groups || (s.groups = {});
      const cur = sections.some((x) => x.part.id === groups[meal]) ? groups[meal] : sections[0].part.id;
      out.unshift(segmented(sections.map((x) => ({
        value: x.part.id,
        label: [
          h('span', { class: 'seg__emoji', 'aria-hidden': 'true' }, x.part.emoji),
          x.part.name,
          h('span', { class: 'seg__count' }, `(${x.res.can.length + x.res.miss.length})`),
        ],
      })), cur, (v) => { groups[meal] = v; drawList(); }, 'seg--group'));
      shown = sections.filter((x) => x.part.id === cur);
    }
    if (!total) {
      out.push(emptyFor(mergeStats(sections), homeMode, app));
    } else {
      for (const sec of shown) out.push(...sectionParts(sec, split, homeMode));
    }

    if (state.data.isTest) {
      out.push(h('p', { class: 'test-note' }, icon('info'), 'Поки що це тестові рецепти — справжня база готується.'));
    }
    fill(listWrap, out);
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
    sortChip,
    listWrap);
}

// Нижня панель «Сортувати». Вибір зберігаємо (хмара Telegram) і показуємо кожен розділ з початку.
function sortSheet(app) {
  const cur = state.ui.sort;
  const goal = GOALS.find((g) => g.id === state.profile.goal);
  const pick = (id) => {
    if (id !== state.ui.sort) {
      setSort(id);
      app.session.batches = {};
      haptic('select');
    }
    app.back();
  };
  const el = h('div', { class: 'bsheet' },
    h('div', { class: 'bsheet__grip', 'aria-hidden': 'true' }),
    h('h2', { class: 'bsheet__title', id: 'sort-title' }, 'Сортувати'),
    h('div', { class: 'bsheet__list', role: 'radiogroup', 'aria-labelledby': 'sort-title' },
      SORTS.map((o) => h('button', {
        class: 'sort-opt' + (o.id === cur ? ' is-on' : ''),
        type: 'button',
        role: 'radio',
        'aria-checked': String(o.id === cur),
        onclick: () => pick(o.id),
      },
        h('span', { class: 'sort-opt__text' },
          h('span', { class: 'sort-opt__name' }, o.name),
          h('span', { class: 'sort-opt__hint' }, o.id === 'rec' ? `за вашою ціллю: ${goal.short}` : o.hint)),
        icon(o.id === cur ? 'check' : 'ring', 'sort-opt__mark')))));
  return { el, sheet: true };
}

function mergeStats(sections) {
  const st = { forMeal: 0, profileOut: 0, blockedOut: 0, visible: 0 };
  for (const x of sections) for (const k of Object.keys(st)) st[k] += x.res.stats[k] || 0;
  return { stats: st };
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
