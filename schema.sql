-- schema.sql — схема БД для Cloudflare D1 (SQLite).
-- Выполни в Cloudflare Dashboard → D1 → твоя БД → Console.

-- Образы каталога
CREATE TABLE IF NOT EXISTS images (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL,
  description TEXT    NOT NULL DEFAULT '',
  price       TEXT    NOT NULL DEFAULT '',
  category    TEXT    NOT NULL DEFAULT 'other',
  status      TEXT    NOT NULL DEFAULT 'sale',
  image_url   TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_images_sort ON images (sort_order);

-- Настройки сайта (key → value)
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

-- Сессии администратора
CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Файлы картинок (хранятся как base64 в D1, без R2)
CREATE TABLE IF NOT EXISTS files (
  name         TEXT PRIMARY KEY,
  content_type TEXT NOT NULL DEFAULT 'image/webp',
  data         TEXT NOT NULL,
  size         INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Значения по умолчанию
INSERT OR IGNORE INTO settings (key, value) VALUES
  ('about_text',    'Художник, создающий авторские образы для персонажей Neverlands. Каждый образ — это индивидуальная работа, продуманная до мелочей.'),
  ('telegram_link', 'Shipa_i'),
  ('avatar_url',    ''),
  ('site_title',    'Чертог');

-- Примечание: admin_email и admin_password_hash устанавливаются
-- через первичную настройку на сайте (кнопка «Создать пароль» в форме входа).
-- Это произойдёт при первом входе в админ-панель.