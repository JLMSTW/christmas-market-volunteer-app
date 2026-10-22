import { API_URL } from './config.js';

const TOKEN_KEY = 'xmas.token';
const ADMIN_TOKEN_KEY = 'xmas.adminToken';

export class ApiError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function read(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}

function write(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch (e) { /* 無痕模式等情況存不了，只是下次要重新登入 */ }
}

export function getToken() { return read(TOKEN_KEY); }

/** 登出時連管理者憑證一起清掉。 */
export function setToken(token) {
  write(TOKEN_KEY, token);
  if (!token) write(ADMIN_TOKEN_KEY, null);
}

export function getAdminToken() { return read(ADMIN_TOKEN_KEY); }
export function setAdminToken(token) { write(ADMIN_TOKEN_KEY, token); }

/**
 * 呼叫後端。用 text/plain 送 JSON，避開 CORS 預檢（Apps Script 不支援）。
 * 失敗時丟出 ApiError，code 是後端的錯誤代碼或 'network'。
 */
export async function call(action, params) {
  const body = JSON.stringify(Object.assign({ action, token: getToken(), adminToken: getAdminToken() }, params));
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
    });
  } catch (e) {
    throw new ApiError('network');
  }
  let json;
  try { json = await res.json(); } catch (e) { throw new ApiError('server_error'); }
  if (!json.ok) {
    if (json.error === 'auth_required') setToken(null);
    if (json.error === 'admin_required' || json.error === 'forbidden') setAdminToken(null);
    throw new ApiError(json.error);
  }
  return json.data;
}
