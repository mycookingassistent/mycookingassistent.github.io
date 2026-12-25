// «Профіль»: стиль, щадне, ціль, «що я їм», «що є вдома», дані.

import { h, icon, segmented, switchControl, toast } from '../ui.js';
import { tgUser, confirmDialog, haptic } from '../tg.js';
import { state, updateProfile, resetAll } from '../state.js';
import { backendName } from '../storage.js';
import { STYLES, GOALS, plural } from '../logic.js';
import { pickerLayer, pickerProducts } from './picker.js';

// Правила «щадне» з docs/PLAN.md (загальні, не порада лікаря).
export function gentleRules() {
  return h('details', { class: 'rules' },
    h('summary', {}, 'Що означає «щадне»?'),
    h('ul', {},
      h('li', {}, 'без смаження й обсмажування: варимо, тушкуємо, запікаємо без пригорілої скоринки, готуємо на пару;'),
      h('li', {}, 'без гострого: чилі, гострий перець, хрін, гірчиця, аджика, багато часнику; чорний перець — лише «за бажанням»;'),
      h('li', {}, 'без копченого, маринованого, оцту, майонезу, кетчупу;'),
      h('li', {}, 'без дуже жирного (сало, жирна свинина, шкіра птиці);'),
      h('li', {}, 'без кислого: цитрусові й лимонний сік, кислі ягоди, свіжі помідори, томатна паста й соус;'),
      h('li', {}, 'без бобових, грибів і білої капусти;'),
      h('li', {}, 'без кави, какао й шоколаду, газованих напоїв, алкоголю;'),
      h('li', {}, 'без сирої цибулі й сирого часнику.')),
    h('p', { class: 'rules__note' }, 'Це загальні правила, а не порада лікаря. Якщо лікар дав свій список — орієнтуйтеся на нього.'));
}

export function renderProfile(app) {
  const user = tgUser();
  const name = user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : '';
  const initial = name ? [...name.trim()][0].toUpperCase() : null;   // [...] — щоб не розірвати емодзі
  const allEat = pickerProducts('eat');
  const notEatCount = allEat.filter((p) => state.notEat.has(p.id)).length;
  const homeCount = pickerProducts('home').filter((p) => state.home.has(p.id)).length;
  const where = {
    cloud: 'у вашій хмарі Telegram — на всіх ваших пристроях, бачите лише ви',
    local: 'у цьому браузері (застосунок відкрито не в Telegram)',
    sim: 'у цьому браузері (перевірка хмари)',
    memory: 'лише до перезапуску — сховище недоступне',
  }[backendName()];

  const onProfile = (patch) => {
    updateProfile(patch);
    haptic('light');
  };

  const row = (label, value, onClick, iconName) => h('button', { class: 'list__item', type: 'button', onclick: onClick },
    iconName && h('span', { class: 'list__icon' }, icon(iconName)),
    h('span', { class: 'list__label' }, label),
    h('span', { class: 'list__value' }, value),
    icon('chevron', 'list__chevron'));

  return h('div', { class: 'screen' },
    h('div', { class: 'me' },
      h('div', { class: 'me__avatar', 'aria-hidden': 'true' }, initial || icon('user')),
      h('div', {},
        h('h1', { class: 'me__name' }, name || 'Мій профіль'),
        h('p', { class: 'muted' }, 'Налаштування підбору страв'))),

    h('p', { class: 'section-label' }, 'Харчування'),
    h('div', { class: 'card card--pad' },
      h('div', { class: 'set' },
        h('div', { class: 'set__label' }, 'Які страви показувати'),
        segmented(STYLES.map((s) => ({ value: s.id, label: s.name })), state.profile.style, (v) => onProfile({ style: v }))),
      h('div', { class: 'set set--row' },
        h('div', {},
          h('div', { class: 'set__label set__label--strong' }, 'Щадне харчування'),
          h('div', { class: 'set__desc' }, 'Без смаженого, гострого, копченого')),
        switchControl(state.profile.gentle, (v) => onProfile({ gentle: v }), 'Щадне харчування')),
      gentleRules(),
      h('div', { class: 'set' },
        h('div', { class: 'set__label' }, 'Ціль'),
        segmented(GOALS.map((g) => ({ value: g.id, label: g.name })), state.profile.goal, (v) => onProfile({ goal: v })),
        h('div', { class: 'set__desc' }, 'Набір — спершу ситніші страви з більшою кількістю білка; схуднення — спершу легші.'))),

    h('p', { class: 'section-label' }, 'Продукти'),
    h('div', { class: 'list' },
      row('Що я не їм', notEatCount ? `${notEatCount} ${plural(notEatCount, ['продукт', 'продукти', 'продуктів'])}` : 'їм усе', () => app.push(pickerLayer(app, 'eat')), 'bowl'),
      row('Що є вдома', homeCount ? `${homeCount} ${plural(homeCount, ['продукт', 'продукти', 'продуктів'])}` : 'не позначено', () => app.push(pickerLayer(app, 'home')), 'fridge')),

    h('p', { class: 'section-label' }, 'Дані'),
    h('div', { class: 'card card--pad info' },
      h('p', {}, 'Ваші налаштування, обране, покупки й рецепти зберігаються ', where, '.'),
      h('p', { class: 'muted' }, `Рецептів у базі: ${state.data.recipes.length}${state.data.isTest ? ' (тестові)' : ''}.`),
      h('p', { class: 'muted' }, 'Калорії й БЖВ — орієнтовні, за стандартними таблицями калорійності.')),

    h('div', { class: 'stack' },
      h('button', { class: 'btn btn--card', type: 'button', onclick: () => app.startOnboarding() }, icon('shuffle'), 'Пройти налаштування заново'),
      h('button', {
        class: 'btn btn--danger',
        type: 'button',
        onclick: async () => {
          if (!(await confirmDialog('Видалити всі ваші дані: профіль, обране, покупки й власні рецепти? Це не можна скасувати.'))) return;
          try {
            await resetAll();
            toast('Дані видалено');
            app.startOnboarding();
          } catch (e) {
            console.error(e);
            toast('Не вдалося видалити дані. Спробуйте ще раз.');
          }
        },
      }, icon('trash'), 'Видалити всі мої дані')),

    h('p', { class: 'footer-note' }, `Мої рецепти · версія ${codeVersion()}`));
}

// Номер версії — той самий «?v=…», що в index.html (так видно, чи Telegram показує свіжу версію).
function codeVersion() {
  const s = document.querySelector('script[type="module"][src*="app.js"]');
  const m = s && /[?&]v=([^&]+)/.exec(s.getAttribute('src'));
  return m ? m[1] : '1';
}
