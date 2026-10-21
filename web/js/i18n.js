import zhHant from '../i18n/zh-Hant.js';

const strings = zhHant;

/** 取介面文字，把 {name} 換成 params.name。 */
export function t(key, params) {
  let text = strings[key];
  if (text === undefined) return key;
  if (params) {
    Object.keys(params).forEach((k) => {
      text = text.split('{' + k + '}').join(params[k]);
    });
  }
  return text;
}

/** 後端錯誤代碼轉成介面文字。 */
export function errorText(code) {
  return strings['error_' + code] || strings.error_unknown;
}
