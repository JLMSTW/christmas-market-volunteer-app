import { h, icon } from '../dom.js';
import { t, errorText } from '../i18n.js';

const TABS = [
  { key: 'home', href: '#/', label: 'navHome' },
  { key: 'tasks', href: '#/tasks', label: 'navTasks' },
  { key: 'map', href: '#/map', label: 'navMap' },
  { key: 'report', href: '#/report', label: 'navReport' },
];

const ADMIN_TAB = { key: 'admin', href: '#/admin', label: 'navAdmin' };

// 管理者才顯示「管理」分頁；有未處理回報時加紅點。由 app.js 依登入者設定。
const navState = { isAdmin: false, openReports: 0 };
export function setNavState(isAdmin, openReports) {
  navState.isAdmin = Boolean(isAdmin);
  navState.openReports = openReports || 0;
}

/** 底部導覽列。active 是目前分頁的 key。 */
export function navBar(active) {
  const tabs = navState.isAdmin ? TABS.concat(ADMIN_TAB) : TABS;
  return h('nav', { class: 'nav' },
    tabs.map((tab) => h('a', {
      href: tab.href,
      class: tab.key === active ? 'is-active' : null,
      'aria-current': tab.key === active ? 'page' : null,
    },
    icon(tab.key),
    t(tab.label),
    tab === ADMIN_TAB && navState.openReports > 0
      ? h('span', { class: 'nav-dot', 'aria-label': t('navAdminDot', { n: navState.openReports }) })
      : null)));
}

/** 白底標題列 + 內容，例如「我的任務」。 */
export function simpleHeader(title, extra) {
  return h('header', { class: 'bar' }, h('h1', {}, title), extra);
}

/** 讀取中、錯誤等狀態訊息。 */
export function messageScreen(text, action) {
  return h('main', { class: 'message' },
    h('p', {}, text),
    action ? h('button', { type: 'button', class: 'btn btn-outline', onclick: action.run }, action.label) : null);
}

/**
 * 送出動作的按鈕：按下後顯示「處理中…」並停用，失敗時在 errorEl 顯示錯誤。
 * 成功時整個畫面會重畫，所以不用自己恢復按鈕。
 */
export function actionButton(label, className, run, errorEl) {
  const button = h('button', { type: 'button', class: className }, label);
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = t('sending');
    if (errorEl) errorEl.textContent = '';
    try {
      await run();
    } catch (err) {
      if (errorEl) errorEl.textContent = errorText(err.code);
      button.disabled = false;
      button.textContent = label;
    }
  });
  return button;
}

/** 錯誤訊息的位置（沒有內容時不佔空間）。 */
export function errorBox() {
  return h('p', { class: 'form-error', role: 'alert' });
}

/** 打勾才能按的確認區塊（志工須知、任務確認）。 */
export function confirmBlock(checkLabel, buttonLabel, run, className) {
  const error = errorBox();
  const button = actionButton(buttonLabel, 'btn btn-primary', run, error);
  button.disabled = true;
  const checkbox = h('input', { type: 'checkbox', class: 'check' });
  checkbox.addEventListener('change', () => { button.disabled = !checkbox.checked; });
  return h('section', { class: className || 'card' },
    h('label', { class: 'check-label' }, checkbox, checkLabel),
    error,
    button);
}

/** 還沒做的畫面。 */
export function comingSoonView(tabKey) {
  return [
    simpleHeader(t(TABS.find((x) => x.key === tabKey).label)),
    h('main', { class: 'content' }, h('section', { class: 'card muted' }, t('comingSoon'))),
    navBar(tabKey),
  ];
}
