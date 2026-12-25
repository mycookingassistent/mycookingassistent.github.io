// Прості налаштування застосунку — їх можна міняти, не розбираючись у решті коду.

export const CONFIG = {
  // Посилання на Mini App у Telegram (з'явиться після створення бота),
  // наприклад 'https://t.me/my_recipes_bot/app'. Поки порожнє — кнопка
  // «Поділитися» надсилає посилання на джерело рецепта.
  appLink: 'https://t.me/my_cooking_assistent_67_bot',

  // Скільки страв показувати в добірці на вкладці «Що приготувати».
  batchSize: 5,

  // Файли з рецептами. Якщо справжньої бази ще немає — беремо тестову.
  data: {
    recipes: 'data/recipes.json',
    products: 'data/products.json',
    testRecipes: 'data/test-recipes.json',
    testProducts: 'data/test-products.json',
  },

  // Префікс ключів у localStorage (коли застосунок відкрито не в Telegram).
  storagePrefix: 'moi-recepty:',
};
