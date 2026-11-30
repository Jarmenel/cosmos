// app.js — публичный UI: каталог, карточки, модалка, фильтры.
// Зависит от window.API (api-client.js) и window.CONFIG (config.js).
(function (global) {
  'use strict';

  var CFG = global.CONFIG || {};
  var API = global.API;

  var state = {
    images: [],
    settings: {},
    currentFilter: 'all'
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

  function toast(msg, kind) {
    var t = el('div', 'toast' + (kind ? ' ' + kind : ''), esc(msg));
    $('toasts').appendChild(t);
    setTimeout(function () {
      t.style.opacity = '0';
      t.style.transition = 'opacity 0.4s';
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 400);
    }, 3200);
  }
  global.toast = toast;

  function catLabel(id) {
    var cats = CFG.categories || [];
    for (var i = 0; i < cats.length; i++) if (cats[i].id === id) return cats[i].label;
    return id;
  }
  function statusInfo(id) {
    var sts = CFG.statuses || [];
    for (var i = 0; i < sts.length; i++) if (sts[i].id === id) return sts[i];
    return { label: id, cls: '' };
  }

  // ---- Фильтры (удалены — показываем все образы) ----
  function buildFilters() { /* без категорий */ }

  function applyFilter(cat) {
    state.currentFilter = cat;
    var btns = document.querySelectorAll('.filter-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('is-active', btns[i].getAttribute('data-filter') === cat);
    }
    renderGrid();
  }
  global.applyFilter = applyFilter;

  function filteredImages() {
    if (state.currentFilter === 'all') return state.images;
    return state.images.filter(function (im) { return im.category === state.currentFilter; });
  }

  function renderGrid() {
    var grid = $('grid');
    var empty = $('emptyState');
    grid.innerHTML = '';
    var list = filteredImages();
    if (!list.length) {
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    list.forEach(function (im, idx) { grid.appendChild(renderCard(im, idx)); });
  }

  function renderCard(im, idx) {
    var card = el('div', 'card');
    card.style.animationDelay = (idx * 0.04) + 's';

    var imgWrap = el('div', 'card-image');
    if (im.image_url) {
      var img = document.createElement('img');
      img.loading = 'lazy';
      img.alt = esc(im.title);
      img.src = im.image_url;
      imgWrap.appendChild(img);
    } else {
      imgWrap.appendChild(el('div', 'card-image-ph', '✦'));
    }

    var body = el('div', 'card-body');
    body.appendChild(el('div', 'card-title', esc(im.title)));

    // Кнопка "Купить" — ссылка на Telegram
    var tg = CFG.telegram || (state.settings && state.settings.telegram_link) || '';
    var btn = document.createElement('a');
    btn.className = 'btn btn-primary btn-buy';
    btn.textContent = 'Купить';
    if (tg) {
      var msg = 'Здравствуйте! Хочу приобрести образ «' + (im.title || '') + '»';
      btn.href = 'https://t.me/' + tg + '?message=' + encodeURIComponent(msg);
      btn.target = '_blank';
      btn.rel = 'noopener';
    } else {
      btn.classList.add('disabled');
      btn.textContent = 'Контакт не задан';
    }
    body.appendChild(btn);

    card.appendChild(imgWrap);
    card.appendChild(body);
    card.addEventListener('click', function (e) {
      // Не открывать модалку при клике на кнопку
      if (e.target.closest('.btn-buy')) return;
      openModal(im);
    });
    return card;
  }

  function openModal(im) {
    $('modalImg').src = im.image_url || '';
    $('modalImg').alt = im.title || '';
    $('modalTitle').textContent = im.title || '';
    $('modalDesc').textContent = im.description || '';
    $('modalPrice').textContent = im.price || '';
    var si = statusInfo(im.status);
    var sb = $('modalStatus');
    sb.className = 'status-badge ' + si.cls;
    sb.textContent = si.label;
    var tg = CFG.telegram || '';
    var msg = 'Здравствуйте! Хочу приобрести образ «' + (im.title || '') + '»';
    var buy = $('modalBuy');
    if (tg) {
      buy.href = 'https://t.me/' + tg + '?message=' + encodeURIComponent(msg);
      buy.textContent = (im.status === 'sold') ? 'Связаться с автором' : 'Купить';
    } else {
      buy.removeAttribute('href');
      buy.textContent = 'Контакт не задан';
    }
    $('modal').hidden = false;
    $('modal').setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }
  global.openModal = openModal;

  function closeModal() {
    $('modal').hidden = true;
    $('modal').setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  $('modalClose').addEventListener('click', closeModal);
  $('modalBackdrop').addEventListener('click', closeModal);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('modal').hidden) closeModal();
  });

  // ---- Настройки → public ----
  function applySettings(s) {
    state.settings = s || {};
    if (s.about_text) $('aboutText').textContent = s.about_text;
    if (s.telegram_link) {
      var ft = $('footerTelegram');
      ft.href = 'https://t.me/' + s.telegram_link;
      ft.textContent = '@' + s.telegram_link;
    }
    if (s.avatar_url) {
      var av = $('aboutAvatar');
      av.src = s.avatar_url;
      av.hidden = false;
      var ph = $('aboutAvatarWrap').querySelector('.about-avatar-placeholder');
      if (ph) ph.style.display = 'none';
    }
    if (s.site_title) document.title = s.site_title + ' — авторские образы для Neverlands';
  }
  global.applySettings = applySettings;
  global.getSettings = function () { return state.settings; };

  // ---- Загрузка данных ----
  function updateSaleCounter() {
    var counter = document.querySelector('[data-ticker]');
    if (!counter) return;
    var onSale = state.images.filter(function (im) { return im.status === 'sale'; }).length;
    counter.textContent = onSale;
    counter.dataset.ticker = onSale;
  }

  async function loadImages() {
    if (!API) return;
    try {
      var rows = await API.getImages();
      state.images = rows || [];
      renderGrid();
      updateSaleCounter();
      numberTicker();
      magicCards();
    } catch (e) {
      toast('Не удалось загрузить каталог: ' + (e.message || e), 'error');
    }
  }
  global.loadImages = loadImages;
  global.getImages = function () { return state.images; };
  global.setImages = function (arr) { state.images = arr; renderGrid(); };

  async function loadSettings() {
    if (!API) return;
    try {
      var s = await API.getSettings();
      applySettings(s || {});
    } catch (e) { /* тихо */ }
  }
  global.loadSettings = loadSettings;

  // ---- Тексты из CONFIG ----
  function applyConfigTexts() {
    ['siteName', 'tagline', 'subtitle'].forEach(function (k) {
      var els = document.querySelectorAll('[data-site="' + k + '"]');
      for (var i = 0; i < els.length; i++) if (CFG[k]) els[i].textContent = CFG[k];
    });
    if (CFG.telegram) {
      var ft = $('footerTelegram');
      ft.href = 'https://t.me/' + CFG.telegram;
      ft.textContent = '@' + CFG.telegram;
    }
  }

  // ---- Триггер админ-логина: 3 клика по копирайту ----
  var clickCount = 0;
  var clickTimer = null;
  function setupAdminTrigger() {
    var copy = $('footerCopy');
    if (!copy) return;
    copy.addEventListener('click', function () {
      clickCount++;
      if (clickTimer) clearTimeout(clickTimer);
      clickTimer = setTimeout(function () { clickCount = 0; }, 1200);
      if (clickCount >= 3) {
        clickCount = 0;
        if (global.openLogin) global.openLogin();
      }
    });
  }

  // ---- MagicUI: Meteors ----
  function makeMeteors() {
    var c = $('meteorsContainer');
    if (!c) return;
    var count = 16;
    for (var i = 0; i < count; i++) {
      var m = document.createElement('div');
      m.className = 'meteor';
      m.style.left = (Math.random() * 100) + '%';
      m.style.setProperty('--delay', (Math.random() * 3) + 's');
      m.style.setProperty('--duration', (2 + Math.random() * 6) + 's');
      m.style.setProperty('--rot', '-215deg');
      c.appendChild(m);
    }
  }

  // ---- MagicUI: Vector Lines (вместо sparkles) ----
  function makeVectorLines() {
    var wrap = $('vectorLinesWrap');
    if (!wrap) return;
    var count = 12;
    for (var i = 0; i < count; i++) {
      var line = document.createElement('div');
      line.className = 'vector-line';
      var angle = Math.random() * 360;
      var len = 40 + Math.random() * 80;
      var dist = 60 + Math.random() * 120;
      var life = 2 + Math.random() * 3;
      var delay = Math.random() * 4;
      line.style.setProperty('--angle', angle + 'deg');
      line.style.setProperty('--len', len + 'px');
      line.style.setProperty('--dist', dist + 'px');
      line.style.setProperty('--life', life + 's');
      line.style.setProperty('--delay', delay + 's');
      line.style.width = len + 'px';
      wrap.appendChild(line);
    }
  }

  // ---- MagicUI: Number Ticker ----
  function numberTicker() {
    var tickers = document.querySelectorAll('[data-ticker]');
    if (!tickers.length || !('IntersectionObserver' in window)) {
      // Fallback: just set the value
      tickers.forEach(function (el) {
        el.textContent = el.dataset.ticker + (el.dataset.suffix || '');
      });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting || entry.target._ticked) return;
        entry.target._ticked = true;
        var el = entry.target;
        var target = parseInt(el.dataset.ticker, 10);
        var suffix = el.dataset.suffix || '';
        var start = performance.now();
        var dur = 2000;
        function frame(now) {
          var t = Math.min(1, (now - start) / dur);
          var ease = 1 - Math.pow(1 - t, 3);
          el.textContent = Math.round(target * ease) + suffix;
          if (t < 1) requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });
    }, { threshold: 0.5 });
    tickers.forEach(function (t) { t._ticked = false; io.observe(t); });
  }

  // ---- MagicUI: Magic Card pointer tracking ----
  function magicCards() {
    var cards = document.querySelectorAll('.card');
    cards.forEach(function (card) {
      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect();
        card.style.setProperty('--x', (e.clientX - r.left) + 'px');
        card.style.setProperty('--y', (e.clientY - r.top) + 'px');
      });
      card.addEventListener('pointerleave', function () {
        card.style.setProperty('--x', '50%');
        card.style.setProperty('--y', '50%');
      });
    });
  }

  // ---- MagicUI: Marquee (duplicate content for seamless loop) ----
  function marquee() {
    var m = $('marquee');
    if (m) m.innerHTML += m.innerHTML;
  }

  // ---- Init ----
  document.addEventListener('DOMContentLoaded', function () {
    makeMeteors();
    makeVectorLines();
    numberTicker();
    marquee();
    applyConfigTexts();
    buildFilters();
    setupAdminTrigger();
    if (API) {
      loadSettings();
      loadImages();
    } else {
      toast('api-client.js не загружен — каталог недоступен.', 'error');
    }
  });
})(typeof window !== 'undefined' ? window : this);