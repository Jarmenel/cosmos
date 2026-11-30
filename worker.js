// worker.js — Cloudflare Worker для «Чертог» (API + картинки в D1).
// Привязки (Bindings): DB = D1 (только база, без R2).
// Картинки хранятся в таблице files как base64.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (method === 'OPTIONS') {
      return new Response(null, { headers: CORS });
    }

    try {
      // === Раздача файлов из D1 (base64) ===
      const imgMatch = path.match(/^\/img\/(.+)$/);
      if (imgMatch && method === 'GET') {
        const key = decodeURIComponent(imgMatch[1]);
        const row = await env.DB.prepare('SELECT content_type, data FROM files WHERE name = ?').bind(key).first();
        if (!row) return new Response('Not found', { status: 404 });
        // Декодируем base64 в бинарный ответ
        const binaryStr = atob(row.data);
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);
        return new Response(bytes, {
          headers: {
            'Content-Type': row.content_type || 'image/webp',
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
        });
      }

      // === Публичные маршруты ===

      // Все образы (public)
      if (path === '/api/images' && method === 'GET') {
        const result = await env.DB.prepare(
          'SELECT * FROM images ORDER BY sort_order ASC, id ASC'
        ).all();
        return json(result.results);
      }

      // Настройки (public)
      if (path === '/api/settings' && method === 'GET') {
        const result = await env.DB.prepare('SELECT * FROM settings').all();
        const s = {};
        for (const row of result.results) s[row.key] = row.value;
        return json(s);
      }

      // Статус авторизации (public): есть ли уже админ
      if (path === '/api/auth/status' && method === 'GET') {
        const row = await env.DB.prepare(
          "SELECT value FROM settings WHERE key = 'admin_email'"
        ).first();
        return json({ adminExists: !!(row && row.value) });
      }

      // === Авторизация ===

      // Первичная настройка админа (только если админа ещё нет)
      if (path === '/api/auth/setup' && method === 'POST') {
        const adminRow = await env.DB.prepare(
          "SELECT value FROM settings WHERE key = 'admin_email'"
        ).first();
        if (adminRow && adminRow.value) {
          return jsonErr('Администратор уже настроен', 403);
        }
        const body = await reqJson(request);
        const email = (body.email || '').trim();
        const password = body.password || '';
        if (!email || !password) return jsonErr('Email и пароль обязательны', 400);
        if (password.length < 6) return jsonErr('Пароль не короче 6 символов', 400);
        const hash = await sha256(password);
        await env.DB.batch([
          env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('admin_email', ?)").bind(email),
          env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('admin_password_hash', ?)").bind(hash),
        ]);
        return json({ ok: true });
      }

      // Вход
      if (path === '/api/auth/login' && method === 'POST') {
        const body = await reqJson(request);
        const email = (body.email || '').trim();
        const password = body.password || '';
        if (!email || !password) return jsonErr('Email и пароль обязательны', 400);
        const emailRow = await env.DB.prepare(
          "SELECT value FROM settings WHERE key = 'admin_email'"
        ).first();
        const hashRow = await env.DB.prepare(
          "SELECT value FROM settings WHERE key = 'admin_password_hash'"
        ).first();
        if (!emailRow || !hashRow) return jsonErr('Администратор не настроен. Откройте /api/auth/setup', 403);
        const hash = await sha256(password);
        if (email !== emailRow.value || hash !== hashRow.value) {
          return jsonErr('Неверный email или пароль', 401);
        }
        // Выдаём токен
        const token = crypto.randomUUID();
        const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        await env.DB.prepare(
          'INSERT INTO sessions (token, expires_at) VALUES (?, ?)'
        ).bind(token, expires).run();
        // Чистим старые сессии
        await env.DB.prepare(
          "DELETE FROM sessions WHERE expires_at < datetime('now')"
        ).run();
        return json({ token, expires });
      }

      // Проверка токена
      if (path === '/api/auth/check' && method === 'GET') {
        const token = getToken(request);
        if (!token) return jsonErr('Нет токена', 401);
        const session = await env.DB.prepare(
          "SELECT * FROM sessions WHERE token = ? AND expires_at > datetime('now')"
        ).bind(token).first();
        if (!session) return jsonErr('Сессия истекла', 401);
        return json({ ok: true });
      }

      // Выход
      if (path === '/api/auth/logout' && method === 'POST') {
        const token = getToken(request);
        if (token) {
          await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
        }
        return json({ ok: true });
      }

      // === Админские маршруты (требуют авторизацию) ===
      const authed = await checkAuth(request, env);
      if (!authed) return jsonErr('Не авторизован', 401);

      // Добавить образ
      if (path === '/api/admin/images' && method === 'POST') {
        const body = await reqJson(request);
        if (!body.title) return jsonErr('Укажите название', 400);
        const maxRow = await env.DB.prepare(
          'SELECT MAX(sort_order) as m FROM images'
        ).first();
        const order = (maxRow && maxRow.m ? maxRow.m : 0) + 1;
        const row = await env.DB.prepare(
          'INSERT INTO images (title, description, price, category, status, image_url, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *'
        ).bind(
          body.title,
          body.description || '',
          body.price || '',
          body.category || 'other',
          body.status || 'sale',
          body.image_url || null,
          order
        ).first();
        return json(row);
      }

      // Обновить образ
      const editMatch = path.match(/^\/api\/admin\/images\/(\d+)$/);
      if (editMatch && method === 'PUT') {
        const id = parseInt(editMatch[1]);
        const body = await reqJson(request);
        await env.DB.prepare(
          'UPDATE images SET title = ?, description = ?, price = ?, category = ?, status = ?, image_url = ? WHERE id = ?'
        ).bind(
          body.title,
          body.description || '',
          body.price || '',
          body.category || 'other',
          body.status || 'sale',
          body.image_url || null,
          id
        ).run();
        const row = await env.DB.prepare('SELECT * FROM images WHERE id = ?').bind(id).first();
        return json(row);
      }

      // Удалить образ
      if (editMatch && method === 'DELETE') {
        const id = parseInt(editMatch[1]);
        // Удаляем связанную картинку из files
        const imgRow = await env.DB.prepare('SELECT image_url FROM images WHERE id = ?').bind(id).first();
        if (imgRow && imgRow.image_url) {
          const fName = imgRow.image_url.split('/img/').pop();
          if (fName) {
            await env.DB.prepare('DELETE FROM files WHERE name = ?').bind(decodeURIComponent(fName)).run();
          }
        }
        await env.DB.prepare('DELETE FROM images WHERE id = ?').bind(id).run();
        return json({ ok: true });
      }

      // Поменять порядок (swap sort_order между двумя образами)
      if (path === '/api/admin/images/swap' && method === 'POST') {
        const body = await reqJson(request);
        const r1 = await env.DB.prepare(
          'SELECT sort_order FROM images WHERE id = ?'
        ).bind(body.id1).first();
        const r2 = await env.DB.prepare(
          'SELECT sort_order FROM images WHERE id = ?'
        ).bind(body.id2).first();
        if (!r1 || !r2) return jsonErr('Образ не найден', 404);
        await env.DB.batch([
          env.DB.prepare('UPDATE images SET sort_order = ? WHERE id = ?').bind(r2.sort_order, body.id1),
          env.DB.prepare('UPDATE images SET sort_order = ? WHERE id = ?').bind(r1.sort_order, body.id2),
        ]);
        return json({ ok: true });
      }

      // Загрузить файл в D1 (base64)
      if (path === '/api/admin/upload' && method === 'POST') {
        const formData = await request.formData();
        const file = formData.get('file');
        if (!file) return jsonErr('Нет файла', 400);
        const ext = (file.name || '').split('.').pop() || 'webp';
        const name = 'img_' + Date.now() + '.' + ext;
        // Читаем файл в ArrayBuffer → base64
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        const base64 = btoa(binary);
        const ct = file.type || contentType(name);
        await env.DB.prepare(
          'INSERT INTO files (name, content_type, data, size) VALUES (?, ?, ?, ?)'
        ).bind(name, ct, base64, bytes.length).run();
        const publicUrl = (env.WORKER_URL || '') + '/img/' + name;
        return json({ url: publicUrl, path: name });
      }

      // Удалить файл из D1
      const fileMatch = path.match(/^\/api\/admin\/file\/(.+)$/);
      if (fileMatch && method === 'DELETE') {
        const fileName = decodeURIComponent(fileMatch[1]);
        await env.DB.prepare('DELETE FROM files WHERE name = ?').bind(fileName).run();
        return json({ ok: true });
      }

      // Обновить настройки
      if (path === '/api/admin/settings' && method === 'PUT') {
        const body = await reqJson(request);
        const stmts = [];
        for (const [key, value] of Object.entries(body)) {
          stmts.push(
            env.DB.prepare(
              'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)'
            ).bind(key, String(value))
          );
        }
        if (stmts.length) await env.DB.batch(stmts);
        return json({ ok: true });
      }

      return jsonErr('Маршрут не найден: ' + path, 404);
    } catch (e) {
      return jsonErr('Ошибка сервера: ' + (e.message || String(e)), 500);
    }
  }
};

// --- helpers ---
async function sha256(text) {
  const data = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function getToken(req) {
  const auth = req.headers.get('Authorization');
  if (!auth) return null;
  const m = auth.match(/^Bearer\s+(.+)$/);
  return m ? m[1] : null;
}

async function checkAuth(req, env) {
  const token = getToken(req);
  if (!token) return false;
  const session = await env.DB.prepare(
    "SELECT * FROM sessions WHERE token = ? AND expires_at > datetime('now')"
  ).bind(token).first();
  return !!session;
}

function reqJson(req) {
  return req.json();
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function jsonErr(msg, status) {
  return new Response(JSON.stringify({ error: msg }), {
    status: status || 400,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function contentType(name) {
  const ext = name.split('.').pop().toLowerCase();
  const types = {
    webp: 'image/webp',
    jpg: 'image/jpeg', jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    avif: 'image/avif',
  };
  return types[ext] || 'application/octet-stream';
}
