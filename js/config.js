// Прості налаштування застосунку — їх можна міняти, не розбираючись у решті коду.

export const CONFIG = {
  // Посилання на Mini App у Telegram (з'явиться після створення бота),
  // наприклад 'https://t.me/my_recipes_bot/app'. Поки порожнє — кнопка
  // «Поділитися» надсилає посилання на джерело рецепта.
  appLink: 'https://t.me/my_cooking_assistent_67_bot',

  // Скільки страв показувати в добірці на вкладці «Що приготувати».
  batchSize: 5,
  // На вкладці «Обід» — скільки страв у кожному розділі («Перше» і «Друге»).
  batchSizeCourse: 3,

  // Файли з рецептами. Якщо справжньої бази ще немає — беремо тестову.
  // photos — фото страв (необов'язковий файл; якщо його немає, беремо фото з рецептів).
  data: {
    recipes: 'data/recipes.json',
    products: 'data/products.json',
    photos: 'data/photos.json',
    testRecipes: 'data/test-recipes.json',
    testProducts: 'data/test-products.json',
  },

  // Префікс ключів у localStorage (коли застосунок відкрито не в Telegram).
  storagePrefix: 'moi-recepty:',
};
