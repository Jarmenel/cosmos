// admin.js — панель администратора: логин, первичная настройка, CRUD, сортировка, настройки.
(function (global) {
  'use strict';

  var CFG = global.CONFIG || {};
  var API = global.API;
  var toast = global.toast || function () {};

  var editing = {
    id: null,
    imageUrl: null,
    avatarUrl: null
  };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // Сжатие изображения: canvas → WebP blob
  function compressImage(file, max, quality) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight;
        var scale = Math.min(1, max / Math.max(w, h));
        var cw = Math.round(w * scale), ch = Math.round(h * scale);
        var c = document.createElement('canvas');
        c.width = cw; c.height = ch;
        var ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, cw, ch);
        c.toBlob(function (blob) {
          URL.revokeObjectURL(url);
          if (blob) resolve(blob);
          else reject(new Error('Сжатие не удалось'));
        }, 'image/webp', quality);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Не удалось открыть изображение')); };
      img.src = url;
    });
  }

  // ---- Логин ----
  async function openLogin() {
    if (API && API.isAuthenticated()) {
      if (await API.checkAuth()) { showAdminPanel(); return; }
    }
    // Проверить, есть ли уже админ
    var loginForm = $('loginForm');
    var setupForm = $('setupForm');
    try {
      var status = await API.getAuthStatus();
      if (status && status.adminExists) {
        loginForm.hidden = false;
        setupForm.hidden = true;
      } else {
        loginForm.hidden = true;
        setupForm.hidden = false;
      }
    } catch (e) {
      // Если не удалось проверить — показываем логин
      loginForm.hidden = false;
      setupForm.hidden = true;
    }
    $('loginModal').hidden = false;
    $('loginModal').setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }
  global.openLogin = openLogin;

  function closeLogin() {
    $('loginModal').hidden = true;
    $('loginModal').setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    $('loginForm').reset();
    $('setupForm').reset();
    $('loginError').hidden = true;
    $('setupError').hidden = true;
  }
  $('loginClose').addEventListener('click', closeLogin);
  $('loginBackdrop').addEventListener('click', closeLogin);

  // Логин
  $('loginForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var em = $('loginEmail').value.trim();
    var pw = $('loginPassword').value;
    if (!em || !pw) return;
    $('loginError').hidden = true;
    try {
      await API.login(em, pw);
      closeLogin();
      showAdminPanel();
      toast('Вход выполнен', 'ok');
    } catch (ex) {
      $('loginError').textContent = 'Ошибка: ' + (ex.message || ex);
      $('loginError').hidden = false;
    }
  });

  // Первичная настройка
  $('setupForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var em = $('setupEmail').value.trim();
    var pw = $('setupPassword').value;
    var pw2 = $('setupPassword2').value;
    $('setupError').hidden = true;
    if (!em || !pw) { $('setupError').textContent = 'Email и пароль обязательны'; $('setupError').hidden = false; return; }
    if (pw.length < 6) { $('setupError').textContent = 'Пароль не короче 6 символов'; $('setupError').hidden = false; return; }
    if (pw !== pw2) { $('setupError').textContent = 'Пароли не совпадают'; $('setupError').hidden = false; return; }
    try {
      await API.setupAdmin(em, pw);
      await API.login(em, pw);
      closeLogin();
      showAdminPanel();
      toast('Администратор создан, вход выполнен', 'ok');
    } catch (ex) {
      $('setupError').textContent = 'Ошибка: ' + (ex.message || ex);
      $('setupError').hidden = false;
    }
  });

  // ---- Панель ----
  function showAdminPanel() {
    $('adminPanel').hidden = false;
    $('adminBtnTop').hidden = false;
    loadAdminList();
  }
  global.showAdminPanel = showAdminPanel;
  function hideAdminPanel() {
    $('adminPanel').hidden = true;
    $('adminBtnTop').hidden = true;
  }
  $('adminBtnTop').addEventListener('click', showAdminPanel);
  $('adminExit').addEventListener('click', async function () {
    await API.logout();
    hideAdminPanel();
    toast('Вы вышли', 'ok');
  });

  // ---- Список образов ----
  async function loadAdminList() {
    var list = $('adminList');
    list.innerHTML = '<p class="admin-loading">Загрузка…</p>';
    try {
      var rows = await API.getImages();
      global.setImages(rows || []);
      renderAdminList(rows || []);
    } catch (e) {
      list.innerHTML = '<p class="error-msg">Ошибка: ' + esc(e.message || e) + '</p>';
    }
  }
  global.loadAdminList = loadAdminList;

  function renderAdminList(rows) {
    var list = $('adminList');
    list.innerHTML = '';
    if (!rows.length) {
      list.innerHTML = '<p class="admin-loading">Пока нет образов. Нажмите «+ Добавить образ».</p>';
      return;
    }
    rows.forEach(function (im, idx) {
      var row = el('div', 'admin-row');
      if (im.image_url) {
        var i = document.createElement('img');
        i.className = 'admin-row-img'; i.src = im.image_url; i.alt = '';
        row.appendChild(i);
      } else {
        row.appendChild(el('div', 'admin-row-img-ph'));
      }
      row.appendChild(el('div', 'admin-row-title',
        esc(im.title) +
        '<div class="admin-row-meta">' + esc(im.price || '') + ' · ' + esc(catLabel(im.category)) + '</div>'
      ));
      var btns = el('div', 'admin-row-btns');
      btns.appendChild(mkBtn('↑', 'Поднять', function () { swapImage(im, idx, -1); }, idx > 0));
      btns.appendChild(mkBtn('↓', 'Опустить', function () { swapImage(im, idx, +1); }, idx < rows.length - 1));
      btns.appendChild(mkBtn('✎', 'Редактировать', function () { openEdit(im); }, true));
      btns.appendChild(mkBtn('×', 'Удалить', function () { removeImage(im); }, true, true));
      row.appendChild(btns);
      list.appendChild(row);
    });
  }

  function mkBtn(sym, title, fn, enabled, danger) {
    var b = el('button', 'admin-row-btn' + (danger ? ' danger' : ''), sym);
    b.title = title;
    b.disabled = !enabled;
    if (!enabled) b.style.opacity = '0.35';
    b.addEventListener('click', fn);
    return b;
  }

  function catLabel(id) {
    var cats = CFG.categories || [];
    for (var i = 0; i < cats.length; i++) if (cats[i].id === id) return cats[i].label;
    return id;
  }

  // ---- Сортировка ----
  async function swapImage(im, idx, dir) {
    var rows = global.getImages();
    var nidx = idx + dir;
    if (nidx < 0 || nidx >= rows.length) return;
    var other = rows[nidx];
    try {
      await API.swapImages(im.id, other.id);
      await loadAdminList();
      global.loadImages();
    } catch (e) {
      toast('Ошибка сортировки: ' + (e.message || e), 'error');
    }
  }

  // ---- Удаление ----
  async function removeImage(im) {
    if (!confirm('Удалить образ «' + im.title + '»?')) return;
    try {
      if (im.image_url) {
        var m = String(im.image_url).match(/\/img\/(.+)$/);
        if (m) { try { await API.removeFile(m[1]); } catch (e) {} }
      }
      await API.deleteImage(im.id);
      await loadAdminList();
      global.loadImages();
      toast('Образ удалён', 'ok');
    } catch (e) {
      toast('Ошибка: ' + (e.message || e), 'error');
    }
  }

  // ---- Форма редактирования ----
  function fillSelect(sel, items, valueKey, labelKey) {
    sel.innerHTML = '';
    items.forEach(function (it) {
      var o = document.createElement('option');
      o.value = it[valueKey]; o.textContent = it[labelKey];
      sel.appendChild(o);
    });
  }

  function openEdit(im) {
    editing.id = im ? im.id : null;
    editing.imageUrl = im ? (im.image_url || null) : null;
    fillSelect($('editCategory'), CFG.categories || [], 'id', 'label');
    fillSelect($('editStatus'), CFG.statuses || [], 'id', 'label');
    $('editTitle').value = im ? (im.title || '') : '';
    $('editDesc').value = im ? (im.description || '') : '';
    $('editPrice').value = im ? (im.price || '') : '';
    $('editCategory').value = im ? (im.category || 'other') : 'other';
    $('editStatus').value = im ? (im.status || 'sale') : 'sale';
    $('editModalTitle').textContent = im ? 'Редактировать образ' : 'Новый образ';
    updateImgPreview();
    $('editModal').hidden = false;
    $('editModal').setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeEdit() {
    $('editModal').hidden = true;
    $('editModal').setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    $('editError').hidden = true;
  }

  function updateImgPreview() {
    var prev = $('editImgPreview');
    prev.innerHTML = '';
    if (editing.imageUrl) {
      var i = document.createElement('img');
      i.src = editing.imageUrl; prev.appendChild(i);
    } else {
      prev.appendChild(el('span', 'image-preview-ph', 'Не выбрано'));
    }
  }

  $('adminAdd').addEventListener('click', function () { openEdit(null); });
  $('editClose').addEventListener('click', closeEdit);
  $('editBackdrop').addEventListener('click', closeEdit);

  var editFileInput = $('editFile');
  editFileInput.addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    // Превью до загрузки на сервер (локальный objectURL)
    editing.imageUrl = URL.createObjectURL(f);
    editing._file = f; // сохраняем файл для загрузки при сохранении
    updateImgPreview();
  });
  $('editClearImg').addEventListener('click', function () {
    editing.imageUrl = null;
    editing._file = null;
    editFileInput.value = '';
    updateImgPreview();
  });

  $('editForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var err = $('editError'); err.hidden = true;
    var title = $('editTitle').value.trim();
    if (!title) { err.textContent = 'Укажите название'; err.hidden = false; return; }
    try {
      var data = {
        title: title,
        description: $('editDesc').value.trim(),
        price: $('editPrice').value.trim(),
        category: $('editCategory').value,
        status: $('editStatus').value
      };

      // Если выбран новый файл — загрузить
      if (editing._file) {
        var isGif = editing._file.type === 'image/gif' || /\.gif$/i.test(editing._file.name);
        if (isGif) {
          // GIF загружаем как есть — без конвертации (canvas убивает анимацию)
          var fobj = new File([editing._file], 'img_' + Date.now() + '.gif', { type: 'image/gif' });
          if (fobj.size > (CFG.imageMaxBytes || 50 * 1024 * 1024)) {
            err.textContent = 'Файл слишком большой (лимит 50 МБ)';
            err.hidden = false; return;
          }
          var r = await API.uploadFile(fobj);
          data.image_url = r.url;
        } else {
          var blob = await compressImage(editing._file, CFG.imageMaxSize || 1200, CFG.imageQuality || 0.85);
          if (blob.size > (CFG.imageMaxBytes || 50 * 1024 * 1024)) {
            err.textContent = 'Файл слишком большой даже после сжатия';
            err.hidden = false; return;
          }
          var fobj = new File([blob], 'img.webp', { type: 'image/webp' });
          var r = await API.uploadFile(fobj);
          data.image_url = r.url;
        }
        // Удалить старый файл
        if (editing.id && editing.imageUrl && String(editing.imageUrl).match(/\/img\/(.+)$/)) {
          try { await API.removeFile(RegExp.$1); } catch (e) {}
        }
      } else if (!editing.imageUrl) {
        data.image_url = null;
      } else {
        data.image_url = editing.imageUrl;
      }

      if (editing.id) {
        await API.updateImage(editing.id, data);
        toast('Изменения сохранены', 'ok');
      } else {
        await API.addImage(data);
        toast('Образ добавлен', 'ok');
      }
      editing._file = null;
      closeEdit();
      await loadAdminList();
      global.loadImages();
    } catch (ex) {
      err.textContent = 'Ошибка: ' + (ex.message || ex);
      err.hidden = false;
    }
  });

  // ---- Настройки сайта ----
  $('adminSettings').addEventListener('click', openSettings);

  function openSettings() {
    var s = global.getSettings() || {};
    $('setAbout').value = s.about_text || '';
    $('setTelegram').value = s.telegram_link || CFG.telegram || '';
    editing.avatarUrl = s.avatar_url || '';
    editing._avatarFile = null;
    updateAvatarPreview();
    $('settingsModal').hidden = false;
    $('settingsModal').setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }
  function closeSettings() {
    $('settingsModal').hidden = true;
    $('settingsModal').setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    $('setError').hidden = true;
  }
  $('settingsClose').addEventListener('click', closeSettings);
  $('settingsBackdrop').addEventListener('click', closeSettings);

  function updateAvatarPreview() {
    var prev = $('setAvatarPreview');
    prev.innerHTML = '';
    if (editing.avatarUrl) {
      var i = document.createElement('img');
      i.src = editing.avatarUrl; prev.appendChild(i);
    } else {
      prev.appendChild(el('span', 'image-preview-ph', 'Не выбран'));
    }
  }
  $('setAvatarFile').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    editing._avatarFile = f;
    editing.avatarUrl = URL.createObjectURL(f);
    updateAvatarPreview();
  });
  $('setAvatarClear').addEventListener('click', function () {
    editing._avatarFile = null;
    editing.avatarUrl = '';
    $('setAvatarFile').value = '';
    updateAvatarPreview();
  });

  $('settingsForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var err = $('setError'); err.hidden = true;
    try {
      var data = {
        about_text: $('setAbout').value,
        telegram_link: $('setTelegram').value.trim().replace(/^@/, '')
      };
      if (editing._avatarFile) {
        var blob = await compressImage(editing._avatarFile, 256, 0.85);
        var fobj = new File([blob], 'avatar.webp', { type: 'image/webp' });
        var r = await API.uploadFile(fobj);
        data.avatar_url = r.url;
      } else if (!editing.avatarUrl) {
        data.avatar_url = '';
      }
      await API.updateSettings(data);
      await global.loadSettings();
      closeSettings();
      toast('Настройки сохранены', 'ok');
    } catch (ex) {
      err.textContent = 'Ошибка: ' + (ex.message || ex);
      err.hidden = false;
    }
  });

  // ---- Проверка сессии при загрузке ----
  document.addEventListener('DOMContentLoaded', async function () {
    if (API && API.isAuthenticated()) {
      if (await API.checkAuth()) {
        showAdminPanel();
      }
    }
  });
})(typeof window !== 'undefined' ? window : this);