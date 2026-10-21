import { h } from '../dom.js';
import { t, errorText } from '../i18n.js';
import { call, setToken } from '../api.js';

/** 登入：姓名＋手機末 4 碼。onSuccess 在登入成功後呼叫。 */
export function loginView(onSuccess) {
  const eventName = h('div', { class: 'hero-label' }, t('appName'));
  const name = h('input', {
    id: 'login-name', type: 'text', autocomplete: 'name', required: true, enterkeyhint: 'next',
  });
  const pin = h('input', {
    id: 'login-pin', type: 'password', inputmode: 'numeric', pattern: '[0-9]{4}', maxlength: '4',
    autocomplete: 'off', required: true, enterkeyhint: 'go',
  });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const submit = h('button', { type: 'submit', class: 'btn btn-primary' }, t('loginSubmit'));

  async function onSubmit(e) {
    e.preventDefault();
    error.textContent = '';
    submit.disabled = true;
    submit.textContent = t('loginSubmitting');
    try {
      const res = await call('login', { name: name.value.trim(), pin: pin.value.trim() });
      setToken(res.token);
      onSuccess();
    } catch (err) {
      error.textContent = errorText(err.code);
      submit.disabled = false;
      submit.textContent = t('loginSubmit');
    }
  }

  // 活動名稱不需要登入就能讀，讀到就換掉預設文字
  call('event').then((ev) => { if (ev.name) eventName.textContent = ev.name; }).catch(() => {});

  return [
    h('header', { class: 'hero' }, eventName, h('h1', {}, t('loginTitle'))),
    h('main', { class: 'content overlap' },
      h('form', { class: 'card form', onsubmit: onSubmit, novalidate: true },
        h('label', { for: 'login-name' }, t('loginName')),
        name,
        h('p', { class: 'hint' }, t('loginNameHint')),
        h('label', { for: 'login-pin' }, t('loginPin')),
        pin,
        error,
        submit),
      h('p', { class: 'hint center' }, t('loginHelp'))),
  ];
}
