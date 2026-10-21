import { API_URL } from './config.js';

const TOKEN_KEY = 'xmas.token';

export class ApiError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch (e) { /* 無痕模式等情況存不了，只是下次要重新登入 */ }
}

/**
 * 呼叫後端。用 text/plain 送 JSON，避開 CORS 預檢（Apps Script 不支援）。
 * 失敗時丟出 ApiError，code 是後端的錯誤代碼或 'network'。
 */
export async function call(action, params) {
  const body = JSON.stringify(Object.assign({ action, token: getToken() }, params));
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
    throw new ApiError(json.error);
  }
  return json.data;
}
