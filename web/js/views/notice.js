import { h, icon } from '../dom.js';
import { t } from '../i18n.js';
import { confirmBlock } from './common.js';

/** 志工須知：依「志工須知」分頁的順序列出；底部打勾＋確認看過，整個活動確認一次。 */
export function noticeView(data, ctx) {
  const { notice, status } = data;
  if (!status.noticeConfirmed) ctx.markOpened('notice');

  const footer = status.noticeConfirmed
    ? h('div', { class: 'sticky-footer done-text' }, t('noticeConfirmed'))
    : confirmBlock(t('noticeCheck'), t('noticeButton'), async () => {
      await ctx.act('confirmNotice');
      location.hash = '#/';
    }, 'sticky-footer');

  return [
    h('header', { class: 'bar bar-back' },
      h('a', { href: '#/', class: 'icon-btn', 'aria-label': t('noticeBack') }, icon('back')),
      h('h1', { class: 'bar-title' }, t('noticeTitle'))),
    h('main', { class: 'content with-footer' },
      notice.length === 0
        ? h('section', { class: 'card muted' }, t('noticeEmpty'))
        : notice.map((item, i) => h('section', { class: 'card' },
          h('h2', { class: 'notice-title' }, `${i + 1}. ${item.title}`),
          h('p', { class: 'body-text' }, item.text)))),
    footer,
  ];
}
