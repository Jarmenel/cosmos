// Конфигурация «Чертог» — сайт-каталог авторских образов для Neverlands.
// Заполни apiUrl перед публикацией (URL Cloudflare Worker).
window.CONFIG = {
  // URL Cloudflare Worker (API). Получишь после создания Worker в Dashboard.
  // Например: 'https://chertog.<твой-subdomain>.workers.dev'
  apiUrl: 'https://chertog-api.jarmenel.workers.dev',

  // Telegram username без @. Кнопка «Купить» откроет t.me/<username>?message=...
  telegram: 'Shipa_i',

  // Тексты сайта
  siteName: 'Чертог',
  tagline: 'Образы для легенд Neverlands',
  subtitle: 'Авторские образы для твоего персонажа',

  // Категории каталога
  categories: [
    { id: 'male',    label: 'Мужские' },
    { id: 'female',  label: 'Женские' },
    { id: 'magic',   label: 'Магические' },
    { id: 'warrior', label: 'Воинские' },
    { id: 'rare',    label: 'Редкие' },
    { id: 'other',   label: 'Прочее' }
  ],

  // Статусы продажи
  statuses: [
    { id: 'sale',  label: 'В продаже', cls: 'st-sale'  },
    { id: 'sold',  label: 'Продан',     cls: 'st-sold'  },
    { id: 'order', label: 'Под заказ',  cls: 'st-order' }
  ],

  // Сжатие изображений на клиенте
  imageMaxSize: 1200,     // максимальная ширина/высота
  imageQuality: 0.85,    // качество WebP (0..1)
  imageMaxBytes: 50 * 1024 * 1024 // 50 МБ — макс. размер исходного файла
};