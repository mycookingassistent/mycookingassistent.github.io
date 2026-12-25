// Головний файл: запуск, нижнє меню, вкладені екрани (шари) і кнопка «Назад».

import { initTelegram, inTelegram, hasNativeBack, setBackVisible, startParam, openExternal, confirmDialog, haptic } from './tg.js';
import { initStorage } from './storage.js';
import { loadData } from './data.js';
import { state, loadUser, subscribe } from './state.js';
import { h, icon, toast } from './ui.js';
import { renderCook } from './screens/cook.js';
import { renderMine } from './screens/mine.js';
import { renderFavorites } from './screens/favorites.js';
import { renderShopping } from './screens/shopping.js';
import { renderProfile } from './screens/profile.js';
import { renderOnboarding } from './screens/onboarding.js';
import { recipeLayer } from './screens/recipe.js';

const view = document.getElementById('view');
const navEl = document.getElementById('nav');
const layersEl = document.getElementById('layers');

const TABS = [
  { id: 'cook', label: 'Що приготувати', icon: 'bowl', render: renderCook },
  { id: 'mine', label: 'Мої рецепти', icon: 'notes', render: renderMine },
  { id: 'favorites', label: 'Обране', icon: 'star', render: renderFavorites },
  { id: 'shopping', label: 'Покупки', icon: 'cart', render: renderShopping },
  { id: 'profile', label: 'Профіль', icon: 'user', render: renderProfile },
];

// У браузері кнопка «Назад» браузера теж закриває вкладений екран (через history).
// У Telegram — лише кнопка «Назад» у шапці Telegram.
const useHistory = !inTelegram;
const scrolls = {};

const app = {
  tab: 'cook',
  mode: 'loading',            // 'loading' | 'onboarding' | 'tabs'
  // Застосунок завжди відкривається на «Сніданку»; далі людина сама обирає вкладку (пам'ятаємо до закриття).
  session: { meal: 'breakfast', batches: {} },
  layers: [],
  hasNativeBack,

  showTab(id) {
    if (this.mode !== 'tabs') return;
    if (this.tab !== id) {
      scrolls[this.tab] = view.scrollTop;
      this.tab = id;
    }
    renderRoot();
    view.scrollTop = scrolls[id] || 0;
    this.updateNav();
  },

  // Перемалювати поточний екран, не гублячи прокрутки.
  refresh() {
    const top = this.layers[this.layers.length - 1];
    if (top) {
      if (top.refresh) keepScroll(top.wrap, top.refresh);
    } else if (this.mode === 'tabs') {
      keepScroll(view, renderRoot);
    }
    this.updateNav();
  },

  // layer.sheet — нижня панель поверх екрана (закривається й тапом по затемненню).
  push(layer) {
    const wrap = h('section', { class: 'layer' + (layer.sheet ? ' layer--sheet' : ''), role: 'dialog', 'aria-modal': 'true' }, layer.el);
    if (layer.sheet) wrap.addEventListener('click', (e) => { if (e.target === wrap) this.back(); });
    layer.wrap = wrap;
    layersEl.append(wrap);
    this.layers.push(layer);
    document.body.classList.add('has-layer');
    setBackVisible(true);
    if (useHistory) history.pushState({ layer: this.layers.length }, '');
  },

  async back() {
    const top = this.layers[this.layers.length - 1];
    if (!top) return;
    if (!(await confirmLeave(top))) return;
    if (useHistory) history.back();
    else popLayer();
  },

  openRecipe(id) {
    haptic('light');
    this.push(recipeLayer(this, id));
  },

  startOnboarding() {
    closeAllLayers();
    this.mode = 'onboarding';
    document.body.classList.add('onboarding');
    view.replaceChildren(renderOnboarding(this, {
      onDone: () => {
        this.mode = 'tabs';
        this.session.batches = {};
        document.body.classList.remove('onboarding');
        this.tab = 'cook';
        scrolls.cook = 0;
        this.showTab('cook');
        openPendingRecipe();
      },
    }));
    view.scrollTop = 0;
  },

  scrollTop(y) {
    view.scrollTop = y;
  },

  // Плавно прокрутити до елемента на головному екрані (з невеликим відступом).
  scrollToEl(el) {
    const top = el.getBoundingClientRect().top - view.getBoundingClientRect().top + view.scrollTop - 12;
    if (top < view.scrollTop) view.scrollTo({ top, behavior: 'smooth' });
  },

  updateNav() {
    for (const b of navEl.querySelectorAll('.nav__btn')) {
      const on = b.dataset.tab === this.tab;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }
    const badge = navEl.querySelector('.nav__badge');
    if (badge) {
      const n = state.shopping.filter((i) => !i.done).length;
      badge.hidden = n === 0;
      badge.textContent = n > 99 ? '99+' : String(n);
    }
  },
};

function keepScroll(scroller, fn) {
  const y = scroller.scrollTop;
  fn();
  scroller.scrollTop = y;
}

function renderRoot() {
  const tab = TABS.find((t) => t.id === app.tab) || TABS[0];
  try {
    view.replaceChildren(tab.render(app));
  } catch (e) {
    console.error(e);
    view.replaceChildren(errorBox('Щось пішло не так на цьому екрані.', () => app.refresh()));
  }
}

async function confirmLeave(layer) {
  if (!layer.isDirty || !layer.isDirty()) return true;
  const ok = await confirmDialog('Вийти без збереження? Зміни буде втрачено.');
  if (ok) layer.isDirty = () => false;
  return ok;
}

function popLayer() {
  const top = app.layers.pop();
  if (!top) return;
  if (top.onClose) top.onClose();
  top.wrap.classList.add('is-leaving');
  setTimeout(() => top.wrap.remove(), 220);
  if (!app.layers.length) {
    document.body.classList.remove('has-layer');
    setBackVisible(false);
  }
  // Оновити те, що під ним (наприклад, зірочку чи холодильник).
  const below = app.layers[app.layers.length - 1];
  if (below) {
    if (below.refresh) keepScroll(below.wrap, below.refresh);
  } else if (app.mode === 'tabs') {
    keepScroll(view, renderRoot);
  }
  app.updateNav();
}

function closeAllLayers() {
  while (app.layers.length) {
    const l = app.layers.pop();
    if (l.onClose) l.onClose();
    l.wrap.remove();
  }
  document.body.classList.remove('has-layer');
  setBackVisible(false);
}

window.addEventListener('popstate', async () => {
  const top = app.layers[app.layers.length - 1];
  if (!top) return;
  if (top.isDirty && top.isDirty()) {
    // Браузер уже «пішов назад» — повертаємо крок і питаємо.
    history.pushState({ layer: app.layers.length }, '');
    if (await confirmLeave(top)) history.back();
    return;
  }
  popLayer();
});

// ---------- Нижнє меню ----------

function buildNav() {
  navEl.replaceChildren(...TABS.map((t) => h('button', {
    class: 'nav__btn',
    type: 'button',
    'data-tab': t.id,
    onclick: () => {
      if (app.mode !== 'tabs') return;
      haptic('select');
      if (app.tab === t.id) view.scrollTo({ top: 0, behavior: 'smooth' });
      else app.showTab(t.id);
    },
  },
  h('span', { class: 'nav__icon' }, icon(t.icon), t.id === 'shopping' && h('span', { class: 'nav__badge', hidden: true })),
  h('span', { class: 'nav__label' }, t.label))));
}

// ---------- Зовнішні посилання в Telegram ----------
// Звичайні <a target="_blank"> у Telegram відкриваємо через openLink / openTelegramLink.
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[data-ext]');
  if (!a || !inTelegram) return;
  e.preventDefault();
  openExternal(a.href);
});

// На полі введення ховаємо нижнє меню, щоб воно не стрибало над клавіатурою.
document.addEventListener('focusin', (e) => {
  if (e.target.matches && e.target.matches('input, textarea')) document.body.classList.add('kb');
});
document.addEventListener('focusout', () => {
  setTimeout(() => {
    const a = document.activeElement;
    if (!a || !a.matches || !a.matches('input, textarea')) document.body.classList.remove('kb');
  }, 50);
});

// ---------- Екрани завантаження й помилки ----------

function skeleton() {
  return h('div', { class: 'screen', 'aria-busy': 'true', 'aria-label': 'Завантаження' },
    h('div', { class: 'skel skel--line' }),
    h('div', { class: 'skel skel--title' }),
    h('div', { class: 'skel skel--tabs' }),
    h('div', { class: 'skel skel--card' }),
    h('div', { class: 'skel skel--card' }));
}

function errorBox(text, retry) {
  return h('div', { class: 'screen' },
    h('div', { class: 'empty' },
      h('div', { class: 'empty__emoji', 'aria-hidden': 'true' }, '😕'),
      h('h3', { class: 'empty__title' }, text),
      h('p', { class: 'empty__text' }, 'Перевірте інтернет і спробуйте ще раз.'),
      h('button', { class: 'btn', type: 'button', onclick: retry }, 'Спробувати ще раз')));
}

// ---------- Відкрити рецепт за посиланням (startapp) ----------
let pendingRecipe = startParam();

function openPendingRecipe() {
  const id = pendingRecipe;
  pendingRecipe = '';
  if (!id) return;
  if (state.data.byId.has(id)) app.openRecipe(id);
  else toast('Цього рецепта вже немає в базі — ось що можна приготувати');
}

// ---------- Запуск ----------

async function start() {
  app.mode = 'loading';
  view.replaceChildren(skeleton());
  try {
    const [data] = await Promise.all([loadData(), loadUser()]);
    state.data = data;
  } catch (e) {
    console.error('Не вдалося запустити застосунок:', e);
    view.replaceChildren(errorBox('Не вдалося завантажити дані.', () => start()));
    return;
  }

  if (!state.profile.onboarded) {
    app.startOnboarding();
    return;
  }
  app.mode = 'tabs';
  app.showTab('cook');
  openPendingRecipe();
}

initTelegram({ onBack: () => app.back() });
initStorage({ onWriteError: () => toast('Не вдалося зберегти зміни. Перевірте інтернет.') });
buildNav();

subscribe((what) => {
  if (what === 'profile' || what === 'notEat' || what === 'reset') app.session.batches = {};
  if (what === 'shopping' || what === 'reset') app.updateNav();
});

start();

// Для перевірки з консолі браузера.
window.__app = { app, state };
