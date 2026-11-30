// api-client.js — тонкая обёртка над Cloudflare Worker API.
// Зависит только от window.CONFIG.apiUrl.
(function (global) {
  'use strict';

  var BASE = (global.CONFIG && global.CONFIG.apiUrl || '').replace(/\/$/, '');
  var TOKEN_KEY = 'chertog_token';

  // --- Токен ---
  function getToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || null; }
    catch (e) { return null; }
  }
  function setToken(t) {
    if (t) sessionStorage.setItem(TOKEN_KEY, t);
    else sessionStorage.removeItem(TOKEN_KEY);
  }

  // --- Запросы ---
  async function request(method, path, body, isForm) {
    var url = BASE + path;
    var headers = {};
    if (!isForm) headers['Content-Type'] = 'application/json';
    var tok = getToken();
    if (tok) headers['Authorization'] = 'Bearer ' + tok;
    var opts = { method: method, headers: headers };
    if (body !== undefined) {
      opts.body = isForm ? body : JSON.stringify(body);
    }
    var r = await fetch(url, opts);
    var data;
    var text = await r.text();
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!r.ok) {
      var msg = (data && data.error) || ('HTTP ' + r.status);
      throw new Error(msg);
    }
    return data;
  }

  // --- Публичные ---
  async function getImages() {
    return await request('GET', '/api/images');
  }
  async function getSettings() {
    return await request('GET', '/api/settings');
  }
  async function getAuthStatus() {
    return await request('GET', '/api/auth/status');
  }

  // --- Авторизация ---
  async function setupAdmin(email, password) {
    var r = await request('POST', '/api/auth/setup', { email: email, password: password });
    return r;
  }
  async function login(email, password) {
    var r = await request('POST', '/api/auth/login', { email: email, password: password });
    if (r && r.token) setToken(r.token);
    return r;
  }
  async function checkAuth() {
    try {
      await request('GET', '/api/auth/check');
      return true;
    } catch (e) { return false; }
  }
  async function logout() {
    try { await request('POST', '/api/auth/logout'); } catch (e) {}
    setToken(null);
  }
  function isAuthenticated() { return !!getToken(); }

  // --- Админ: образы ---
  async function addImage(data) {
    return await request('POST', '/api/admin/images', data);
  }
  async function updateImage(id, data) {
    return await request('PUT', '/api/admin/images/' + id, data);
  }
  async function deleteImage(id) {
    return await request('DELETE', '/api/admin/images/' + id);
  }
  async function swapImages(id1, id2) {
    return await request('POST', '/api/admin/images/swap', { id1: id1, id2: id2 });
  }

  // --- Админ: загрузка файла ---
  async function uploadFile(fileObj) {
    var fd = new FormData();
    fd.append('file', fileObj);
    return await request('POST', '/api/admin/upload', fd, true);
  }
  async function removeFile(path) {
    return await request('DELETE', '/api/admin/file/' + encodeURIComponent(path));
  }

  // --- Админ: настройки ---
  async function updateSettings(data) {
    return await request('PUT', '/api/admin/settings', data);
  }

  // --- Экспорт ---
  global.API = {
    getImages: getImages,
    getSettings: getSettings,
    getAuthStatus: getAuthStatus,
    setupAdmin: setupAdmin,
    login: login,
    checkAuth: checkAuth,
    logout: logout,
    isAuthenticated: isAuthenticated,
    addImage: addImage,
    updateImage: updateImage,
    deleteImage: deleteImage,
    swapImages: swapImages,
    uploadFile: uploadFile,
    removeFile: removeFile,
    updateSettings: updateSettings
  };
})(typeof window !== 'undefined' ? window : this);