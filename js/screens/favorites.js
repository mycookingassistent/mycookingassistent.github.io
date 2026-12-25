// «Обране»: рецепти, позначені зірочкою.

import { h, emptyState } from '../ui.js';
import { state } from '../state.js';
import { gridCard } from '../cards.js';

export function renderFavorites(app) {
  const recipes = state.favorites.map((id) => state.data.byId.get(id)).filter(Boolean);
  return h('div', { class: 'screen' },
    h('h1', { class: 'title' }, 'Обране'),
    recipes.length
      ? h('div', { class: 'grid2' }, recipes.map((r) => gridCard(r, app)))
      : emptyState({
        emoji: '⭐',
        title: 'Тут буде обране',
        text: 'Натисніть зірочку на картці рецепта — і він збережеться тут.',
        action: { label: 'До рецептів', onClick: () => app.showTab('cook') },
      }));
}
