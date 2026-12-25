// Логіка підбору страв — суворо за розділом «Як застосунок вирішує, що показати»
// у docs/DATA_FORMAT.md. Тут немає роботи з екраном, тому файл легко перевіряти окремо.
//
// ctx (контекст людини) = { products: Map, profile: {style, gentle, goal}, notEat: Set, home: Set }

export const MEALS = [
  { id: 'breakfast', name: 'Сніданок', emoji: '🥣' },
  { id: 'lunch', name: 'Обід', emoji: '🍲' },
  { id: 'dinner', name: 'Вечеря', emoji: '🍽️' },
  { id: 'snack', name: 'Перекус', emoji: '🍎' },
];
export const MEAL_BY_ID = Object.fromEntries(MEALS.map((m) => [m.id, m]));

// Обід ділимо на перше (супи) і друге. Поле course у рецепті; немає — «друге».
export const COURSES = [
  { id: 'first', name: 'Перше', emoji: '🍲' },
  { id: 'second', name: 'Друге', emoji: '🍛' },
];

// Ділити вкладку на «Перше» і «Друге» — лише для обіду і лише якщо в базі вже є перші страви
// (поки сесія з рецептами не додала поле course, показуємо обід одним списком, як раніше).
export function splitsCourses(recipes, meal) {
  return meal === 'lunch' && recipes.some((r) => r.meals.includes('lunch') && r.course === 'first');
}

// Сніданок ділимо на «Солодкі» і «Солоні» (поле taste; немає — солодкий).
export const TASTES = [
  { id: 'sweet', name: 'Солодкі', emoji: '🥞' },
  { id: 'savory', name: 'Солоні', emoji: '🍳' },
];

// Розділи вкладки: обід — «Перше» / «Друге», сніданок — «Солодкі» / «Солоні», решта — один список ([null]).
// Ділимо, лише коли в базі вже є страви другого виду (інакше один список, як раніше).
export function mealParts(recipes, meal) {
  if (splitsCourses(recipes, meal)) return COURSES.map((c) => ({ ...c, field: 'course' }));
  if (meal === 'breakfast' && recipes.some((r) => r.meals.includes('breakfast') && r.taste === 'savory')) {
    return TASTES.map((t) => ({ ...t, field: 'taste' }));
  }
  return [null];
}

// Чи страва в розділі. part — розділ з mealParts або (як раніше) id «перше»/«друге».
export function inPart(recipe, part) {
  if (!part) return true;
  if (typeof part === 'string') return recipe.course === part;
  return recipe[part.field] === part.id;
}

export const STYLES = [
  { id: 'pp', name: 'ПП', short: 'ПП' },
  { id: 'regular', name: 'Звичайні', short: 'звичайні страви' },
  { id: 'all', name: 'Усі', short: 'усі страви' },
];

export const GOALS = [
  { id: 'gain', name: 'Набір', short: 'набір маси' },
  { id: 'maintain', name: 'Підтримка', short: 'підтримка ваги' },
  { id: 'lose', name: 'Схуднення', short: 'схуднення' },
];

// Сортування на головній (кнопка «Сортувати»). key — що показати на картці поруч із часом і ккал.
export const SORTS = [
  { id: 'rec', name: 'Рекомендовані', key: null },
  { id: 'fast', name: 'Найшвидші', key: 'time', hint: 'спершу ті, що готуються найменше' },
  { id: 'kcal-asc', name: 'Менше калорій', key: 'kcal', hint: 'на 1 порцію' },
  { id: 'kcal-desc', name: 'Більше калорій', key: 'kcal', hint: 'на 1 порцію' },
  { id: 'protein', name: 'Більше білка', key: 'protein', hint: 'на 1 порцію' },
  { id: 'products', name: 'Менше продуктів', key: 'products', hint: 'сіль, вода, олія й «за бажанням» не рахуються' },
];
export const SORT_BY_ID = Object.fromEntries(SORTS.map((x) => [x.id, x]));

// ---------- Продукти ----------

export function isAlwaysHome(ctx, id) {
  const p = ctx.products.get(id);
  return !!(p && p.always_home);
}

// Людина їсть продукт, якщо не зняла з нього позначку. Сіль, вода, олія — завжди «їм».
export function eats(ctx, id) {
  return isAlwaysHome(ctx, id) || !ctx.notEat.has(id);
}

export function atHome(ctx, id) {
  return isAlwaysHome(ctx, id) || ctx.home.has(id);
}

// Заміни для інгредієнта: свої в рецепті, а якщо їх немає — з каталогу продуктів.
export function substitutesFor(ctx, ing) {
  const own = Array.isArray(ing.substitutes) ? ing.substitutes : null;
  const list = own || (ctx.products.get(ing.product) || {}).substitutes || [];
  return list.filter((id) => id !== ing.product && ctx.products.has(id));
}

// ---------- Крок 1: профіль ----------

export function matchesProfile(recipe, profile) {
  const styleOk = profile.style === 'all' || recipe.style.includes(profile.style);
  const gentleOk = !profile.gentle || recipe.gentle === true;
  return { styleOk, gentleOk, ok: styleOk && gentleOk };
}

// ---------- Кроки 2–3: «не їм», заміни, що є вдома ----------
//
// Для кожного інгредієнта повертаємо рядок (line):
//   status: 'ok' | 'sub' (замінено, бо не їсть) | 'skip' (можна без) | 'blocked' (не їсть, заміни немає)
//   use: який продукт реально брати (з урахуванням заміни й того, що є вдома)
//   atHome: true/false (null — для пропущених)
//   main: основний інгредієнт (не optional і не always_home) — лише такі рахуються як нестача
//   homeVia: продукт з дому, яким замінили відсутній (лише в режимі «З того, що є вдома»)
//
// homeMode — режим «З того, що є вдома». Лише в ньому (і коли холодильник не порожній)
// продукт, якого немає вдома, можна замінити тим, що є (молоко → вода). В інших випадках
// показуємо продукти як у рецепті: заміни — тільки для того, чого людина не їсть.
export function evaluate(recipe, ctx, { homeMode = false } = {}) {
  const prof = matchesProfile(recipe, ctx.profile);
  const lines = [];
  const subs = [];       // { from, to } — «замість X — Y» (людина не їсть X)
  const skips = [];      // X — «можна без X» (не їсть, заміни немає, але за бажанням)
  const blocked = [];    // X — не їсть, заміни немає, основний → рецепт ховаємо
  const missing = [];    // що докупити (з урахуванням замін)
  const homeSubs = [];   // { from, to } — X немає вдома, але є заміна Y

  // Крок 2: «не їм» і заміни.
  for (const ing of recipe.ingredients) {
    const id = ing.product;
    const always = isAlwaysHome(ctx, id);
    const main = !ing.optional && !always;
    const eatenSubs = substitutesFor(ctx, ing).filter((s) => eats(ctx, s));
    const line = { ing, original: id, use: id, status: 'ok', main, always, atHome: null };

    if (!eats(ctx, id)) {
      if (eatenSubs.length) {
        line.status = 'sub';
        line.use = eatenSubs[0];
        line.sub = { from: id, to: eatenSubs[0] };
        subs.push(line.sub);
      } else if (ing.optional) {
        line.status = 'skip';
        skips.push(id);
      } else {
        line.status = 'blocked';
        blocked.push(id);
      }
    }
    // Що підійде: сам продукт (якщо людина його їсть) або будь-яка заміна, яку вона їсть.
    line.cands = line.status === 'ok' ? [id, ...eatenSubs] : line.status === 'sub' ? eatenSubs : [];
    if (always && line.status === 'ok') line.atHome = true;
    lines.push(line);
  }

  // Крок 3: що є вдома.
  const need = lines.filter((l) => (l.status === 'ok' || l.status === 'sub') && !l.always);
  if (homeMode && ctx.home.size > 0) {
    matchHome(need, ctx, missing, homeSubs);
  } else {
    // Без замін «бо немає вдома»: чого немає — те й докупити.
    for (const l of need) {
      l.atHome = atHome(ctx, l.use);
      if (!l.atHome && l.main) missing.push(l.use);
    }
  }

  return {
    recipe,
    profileOk: prof.ok,
    styleOk: prof.styleOk,
    gentleOk: prof.gentleOk,
    visible: prof.ok && blocked.length === 0,
    lines,
    subs,
    skips,
    blocked,
    missing: [...new Set(missing)],
    homeSubs,
  };
}

// Режим «З того, що є вдома»: продукт з холодильника, який рецепт уже бере «як є», не може
// ще й замінити інший інгредієнт (кефір не рахується одночасно кефіром і заміною йогурту),
// і одна заміна з холодильника закриває лише один продукт рецепта.
function matchHome(need, ctx, missing, homeSubs) {
  const direct = new Set();
  const groups = new Map();   // продукт, якого немає вдома → { lines, main, cands }
  for (const l of need) {
    if (atHome(ctx, l.use)) {
      l.atHome = true;
      if (!isAlwaysHome(ctx, l.use)) direct.add(l.use);   // сіль, вода, олія — без обмежень
      continue;
    }
    let g = groups.get(l.use);
    if (!g) groups.set(l.use, (g = { lines: [], main: false, cands: [], alt: null }));
    g.lines.push(l);
    if (l.main) g.main = true;
    for (const c of l.cands) if (c !== l.use && !g.cands.includes(c)) g.cands.push(c);
  }
  // Розподіл замін (паросполучення): основні продукти — першими, «за бажанням» — після них.
  const owner = new Map();
  const assign = (g, seen) => {
    for (const c of g.cands) {
      if (direct.has(c) || seen.has(c) || !atHome(ctx, c)) continue;
      if (isAlwaysHome(ctx, c)) {   // «завжди є» вистачає на всіх
        g.alt = c;
        return true;
      }
      seen.add(c);
      const cur = owner.get(c);
      if (!cur || assign(cur, seen)) {
        owner.set(c, g);
        g.alt = c;
        return true;
      }
    }
    return false;
  };
  const ordered = [...groups.values()];
  for (const g of ordered.filter((x) => x.main)) assign(g, new Set());
  for (const g of ordered.filter((x) => !x.main)) assign(g, new Set());

  for (const g of ordered) {
    let hinted = false;
    for (const l of g.lines) {
      if (g.alt && l.cands.includes(g.alt)) {
        l.atHome = true;
        l.homeVia = g.alt;
        if (l.status === 'ok') {
          if (!hinted) homeSubs.push({ from: l.original, to: g.alt, main: g.main });
          hinted = true;
        } else {
          l.sub.to = g.alt;   // не їсть X, а вдома є інша заміна — беремо її
        }
        l.use = g.alt;
      } else {
        l.atHome = false;
        if (l.main) missing.push(l.use);
      }
    }
  }
}

// ---------- Крок 5: порядок за ціллю ----------
//
// Набір — спершу ситніше й більше білка: рахуємо «бал» = ккал + 4 × білок
// (білок важить удвічі більше, бо його калорії вже є в ккал).
// Схуднення — спершу менше ккал (за рівних — більше білка). Підтримка — як у файлі.
export function gainScore(n) {
  if (!n || n.kcal == null) return -Infinity;
  return n.kcal + 4 * (n.protein || 0);
}

export function sortByGoal(evals, goal) {
  const arr = evals.slice();
  if (goal === 'gain') {
    arr.sort((a, b) => gainScore(b.recipe.nutrition) - gainScore(a.recipe.nutrition) || 0);
  } else if (goal === 'lose') {
    const kcal = (e) => (e.recipe.nutrition && e.recipe.nutrition.kcal != null ? e.recipe.nutrition.kcal : 1e9);
    const prot = (e) => (e.recipe.nutrition && e.recipe.nutrition.protein) || 0;
    arr.sort((a, b) => kcal(a) - kcal(b) || prot(b) - prot(a));
  }
  return arr;
}

// Скільки основних продуктів треба для страви: не «за бажанням», без солі, води й олії,
// з урахуванням замін (беремо те, що реально піде в страву); той самий продукт двічі — один.
export function productCount(ev, ctx) {
  const ids = new Set();
  for (const l of ev.lines) {
    if (!l.main || (l.status !== 'ok' && l.status !== 'sub')) continue;
    if (isAlwaysHome(ctx, l.use)) continue;
    ids.add(l.use);
  }
  return ids.size;
}

// Значення, за яким сортуємо (менше — вище). null — страви без цього значення йдуть у кінець.
function sortValue(e, sort, ctx) {
  const n = e.recipe.nutrition || {};
  if (sort === 'fast') return e.recipe.time;
  if (sort === 'kcal-asc') return n.kcal;
  if (sort === 'kcal-desc') return n.kcal == null ? null : -n.kcal;
  if (sort === 'protein') return n.protein == null ? null : -n.protein;
  if (sort === 'products') return productCount(e, ctx);
  return null;
}

// Відсортувати вже впорядкований список за вибраним сортуванням. Рівні лишаються в тому
// порядку, що був (тобто за ціллю). «Рекомендовані» — без змін.
export function sortByKey(evals, sort, ctx) {
  if (!sort || sort === 'rec' || !SORT_BY_ID[sort]) return evals.slice();
  const val = new Map(evals.map((e) => [e, sortValue(e, sort, ctx)]));
  return evals.slice().sort((a, b) => {
    const x = val.get(a);
    const y = val.get(b);
    if (x == null || y == null) return (x == null) - (y == null);
    return x - y;
  });
}

// ---------- Підбір для вкладки ----------
//
// mode: 'all' — «з усього, що я їм»; 'home' — «з того, що є вдома».
// part — розділ вкладки (див. mealParts) або null — уся вкладка.
// sort — id з SORTS ('rec' — за ціллю, як і раніше).
// Повертає can (можна готувати), miss (бракує 1–2) і статистику для порожніх станів.
export function selectForMeal(recipes, ctx, meal, mode, part = null, sort = 'rec') {
  const forMeal = recipes.filter((r) => r.meals.includes(meal) && inPart(r, part));
  const evals = forMeal.map((r) => evaluate(r, ctx, { homeMode: mode === 'home' }));
  const visible = evals.filter((e) => e.visible);
  const stats = {
    forMeal: forMeal.length,
    profileOut: evals.filter((e) => !e.profileOk).length,
    blockedOut: evals.filter((e) => e.profileOk && e.blocked.length).length,
    visible: visible.length,
  };
  if (mode === 'home') {
    const can = sortByKey(sortByGoal(visible.filter((e) => e.missing.length === 0), ctx.profile.goal), sort, ctx);
    const miss = sortByKey(sortByGoal(visible.filter((e) => e.missing.length >= 1 && e.missing.length <= 2), ctx.profile.goal)
      .sort((a, b) => a.missing.length - b.missing.length), sort, ctx);   // «Рекомендовані»: спершу ті, де бракує одного
    stats.tooMuch = visible.length - can.length - miss.length;
    return { can, miss, stats };
  }
  return { can: sortByKey(sortByGoal(visible, ctx.profile.goal), sort, ctx), miss: [], stats };
}

// ---------- Добірка й «інші варіанти» ----------

export function shuffle(list, rand = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Поточна добірка: те, що вже показували (якщо ще підходить), доповнене зі списку.
export function currentBatch(pool, shown, n) {
  if (!shown) return pool.slice(0, n);
  const inPool = new Set(pool);
  const kept = shown.filter((id) => inPool.has(id));
  const target = Math.min(n, pool.length);
  for (const id of pool) {
    if (kept.length >= target) break;
    if (!kept.includes(id)) kept.push(id);
  }
  return kept.slice(0, n);
}

// «Інші варіанти»: якщо страв більше, ніж влазить у добірку, — показуємо ті, яких
// ще не було (у порядку цілі); якщо всі й так видно — перемішуємо порядок.
export function nextBatch(pool, shown, n, rand = Math.random) {
  if (pool.length <= 1) return pool.slice();
  if (pool.length <= n) {
    let next = shuffle(pool, rand);
    for (let i = 0; i < 8 && sameOrder(next, shown); i++) next = shuffle(pool, rand);
    return next;
  }
  const shownSet = new Set(shown);
  const unseen = pool.filter((id) => !shownSet.has(id));
  let next = shuffle(unseen, rand).slice(0, n);
  if (next.length < n) {
    const rest = shuffle(pool.filter((id) => shownSet.has(id)), rand);
    next = next.concat(rest.slice(0, n - next.length));
  }
  const order = new Map(pool.map((id, i) => [id, i]));
  return next.sort((a, b) => order.get(a) - order.get(b));
}

function sameOrder(a, b) {
  return !!b && a.length === b.length && a.every((x, i) => x === b[i]);
}

// ---------- «Що приготувати саме зараз?» ----------
//
// Страви для випадкового вибору: уся база для цього прийому їжі (і, для обіду, перше чи друге),
// без урахування того, що є вдома. Враховуємо лише профіль і «не їм» із замінами.
export function poolForRandom(recipes, ctx, meal, course = null) {
  return recipes
    .filter((r) => r.meals.includes(meal) && (!course || r.course === course))
    .map((r) => evaluate(r, ctx))
    .filter((e) => e.visible);
}

// Випадкова страва без повторів: спершу ті, яких ще не показували; коли показали всі —
// починаємо коло знову, але не з тієї самої, що щойно. seen — уже показані id (остання — поточна).
export function pickRandom(ids, seen = [], rand = Math.random) {
  if (!ids.length) return { id: null, seen: [] };
  const inPool = new Set(ids);
  let hist = seen.filter((id) => inPool.has(id));
  const last = hist[hist.length - 1];
  let cand = ids.filter((id) => !hist.includes(id));
  if (!cand.length) {
    hist = last ? [last] : [];
    cand = ids.filter((id) => id !== last);
    if (!cand.length) cand = ids.slice();
  }
  const id = cand[Math.floor(rand() * cand.length)];
  return { id, seen: [...hist, id] };
}

// ---------- Добавки «за бажанням» (картка рецепта) ----------
//
// Добавка — на 1 порцію: { product, amount, unit, nutrition, gentle }.
// Показуємо лише ті, які людина їсть; коли в профілі «щадне» — лише щадні.
export function visibleAddons(recipe, ctx) {
  return (recipe.addons || []).filter((a) => eats(ctx, a.product) && (!ctx.profile.gentle || a.gentle === true));
}

const NUTRI_KEYS = ['kcal', 'protein', 'fat', 'carbs'];

// Ккал і БЖВ порції разом з обраними добавками. Невідоме в рецепті так і лишається невідомим.
export function withAddons(nutrition, addons) {
  const out = {};
  for (const k of NUTRI_KEYS) {
    const base = nutrition ? nutrition[k] : null;
    if (base == null) {
      out[k] = null;
      continue;
    }
    const sum = addons.reduce((s, a) => s + ((a.nutrition && a.nutrition[k]) || 0), base);
    out[k] = k === 'kcal' ? Math.round(sum) : Math.round(sum * 10) / 10;
  }
  return out;
}

// Скільки ккал додають обрані добавки (на 1 порцію).
export function addonsKcal(addons) {
  return Math.round(addons.reduce((s, a) => s + ((a.nutrition && a.nutrition.kcal) || 0), 0));
}

// Що з обраних добавок купити: усе, чого немає вдома.
export function addonsToBuy(addons, ctx) {
  return addons.filter((a) => !atHome(ctx, a.product)).map((a) => a.product);
}

// ---------- Кількості й порції ----------

const FRACTIONS = { 25: '¼', 50: '½', 75: '¾' };

export function scaleAmount(amount, unit, factor) {
  if (amount == null || !isFinite(amount)) return null;
  if (factor === 1 || unit === 'дрібка' || unit === 'за смаком') return amount;
  const x = amount * factor;
  if (unit === 'г' || unit === 'мл') {
    if (x >= 100) return Math.round(x / 10) * 10;
    if (x >= 20) return Math.round(x / 5) * 5;
    return Math.max(1, Math.round(x));
  }
  if (unit === 'шт') return Math.max(0.5, Math.round(x * 2) / 2);
  if (unit === 'ст. л.' || unit === 'ч. л.') return Math.max(0.25, Math.round(x * 4) / 4);
  return Math.round(x * 10) / 10;
}

// Дроби (½, ¼) — для штук і ложок; для грамів і мілілітрів — десяткові (2,5 г).
export function formatNumber(x, fractions = false) {
  const whole = Math.floor(x);
  const frac = Math.round((x - whole) * 100);
  if (frac === 0) return String(whole);
  if (fractions && FRACTIONS[frac]) return (whole ? String(whole) : '') + FRACTIONS[frac];
  return String(Math.round(x * 10) / 10).replace('.', ',');
}

const FRACTION_UNITS = new Set(['шт', 'ст. л.', 'ч. л.', 'дрібка']);

export function formatAmount(amount, unit) {
  if (unit === 'за смаком') return 'за смаком';
  if (amount == null) return unit === 'дрібка' ? 'дрібка' : 'за смаком';
  const num = formatNumber(amount, FRACTION_UNITS.has(unit));
  if (unit === 'дрібка') return amount === 1 ? 'дрібка' : `${num} ${plural(amount, ['дрібка', 'дрібки', 'дрібок'])}`;
  return `${num} ${unit}`.trim();
}

// ---------- Слова ----------

// Українські форми множини: 1 порція, 2 порції, 5 порцій.
export function plural(n, forms) {
  const a = Math.abs(Math.round(n)) % 100;
  const b = a % 10;
  if (!Number.isInteger(n)) return forms[1];
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

// «Грецький йогурт» → «грецький йогурт» (але «ПП-хліб» лишаємо як є).
export function lcFirst(s) {
  if (!s) return s;
  const second = s[1];
  if (second && second === second.toUpperCase() && second !== second.toLowerCase()) return s;
  return s[0].toLowerCase() + s.slice(1);
}

export function productName(ctx, id) {
  const p = ctx.products.get(id);
  return p ? p.name : id;
}
