import { h, icon } from '../dom.js';
import { t } from '../i18n.js';

const TABS = [
  { key: 'home', href: '#/', label: 'navHome' },
  { key: 'tasks', href: '#/tasks', label: 'navTasks' },
  { key: 'map', href: '#/map', label: 'navMap' },
  { key: 'report', href: '#/report', label: 'navReport' },
];

/** 底部導覽列。active 是目前分頁的 key。 */
export function navBar(active) {
  return h('nav', { class: 'nav' },
    TABS.map((tab) => h('a', {
      href: tab.href,
      class: tab.key === active ? 'is-active' : null,
      'aria-current': tab.key === active ? 'page' : null,
    }, icon(tab.key), t(tab.label))));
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

/** 還沒做的畫面。 */
export function comingSoonView(tabKey) {
  return [
    simpleHeader(t(TABS.find((x) => x.key === tabKey).label)),
    h('main', { class: 'content' }, h('section', { class: 'card muted' }, t('comingSoon'))),
    navBar(tabKey),
  ];
}
