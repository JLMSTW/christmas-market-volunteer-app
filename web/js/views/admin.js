import { h, telHref } from '../dom.js';
import { t, errorText } from '../i18n.js';
import { call, setAdminToken } from '../api.js';
import { navBar, errorBox, actionButton } from './common.js';

const ADMIN_TABS = [
  { key: 'overview', label: 'adminTabOverview' },
  { key: 'schedule', label: 'adminTabSchedule' },
  { key: 'reports', label: 'adminTabReports' },
  { key: 'content', label: 'adminTabContent' },
];

/** 管理者密碼：第一次進入管理頁面時輸入。 */
export function adminPasswordView(onSuccess) {
  const input = h('input', { id: 'admin-password', type: 'password', autocomplete: 'current-password', required: true });
  const error = errorBox();
  const submit = h('button', { type: 'submit', class: 'btn btn-primary' }, t('adminPasswordSubmit'));

  async function onSubmit(e) {
    e.preventDefault();
    error.textContent = '';
    submit.disabled = true;
    submit.textContent = t('sending');
    try {
      const res = await call('adminLogin', { password: input.value });
      setAdminToken(res.adminToken);
      onSuccess();
    } catch (err) {
      error.textContent = errorText(err.code);
      submit.disabled = false;
      submit.textContent = t('adminPasswordSubmit');
    }
  }

  return [
    h('header', { class: 'bar' }, h('h1', {}, t('adminTitle'))),
    h('main', { class: 'content' },
      h('form', { class: 'card form', onsubmit: onSubmit, novalidate: true },
        h('h2', {}, t('adminPasswordTitle')),
        h('p', { class: 'hint' }, t('adminPasswordHint')),
        h('label', { for: 'admin-password' }, t('adminPasswordLabel')),
        input,
        error,
        submit)),
    navBar('admin'),
  ];
}

/** 管理頁面的共同外框：標題、更新時間、4 個分頁。 */
function adminShell(active, admin, extraHeader, body) {
  const open = admin ? admin.reports.filter((r) => r.status === 'open').length : 0;
  return [
    h('header', { class: 'bar' },
      h('div', { class: 'card-head' },
        h('h1', {}, t('adminTitle')),
        admin ? h('span', { class: 'hint' }, t('adminUpdatedAt', { time: admin.updatedAt })) : null),
      h('nav', { class: 'segmented segmented-4', 'aria-label': t('adminTitle') },
        ADMIN_TABS.map((tab) => h('a', {
          href: '#/admin/' + tab.key,
          class: tab.key === active ? 'is-active' : null,
          'aria-current': tab.key === active ? 'page' : null,
        }, t(tab.label), tab.key === 'reports' && open > 0 ? h('span', { class: 'count-badge' }, open) : null))),
      extraHeader),
    body,
    navBar('admin'),
  ];
}

export function adminComingSoonView(tabKey, admin) {
  return adminShell(tabKey, admin, null,
    h('main', { class: 'content' }, h('section', { class: 'card muted' }, t('comingSoon'))));
}

// ---- 回報清單 ----

const CATEGORY_CLASS = { staffing: 'tag-red', equipment: 'tag-blue', visitor: 'tag-yellow', other: 'tag-grey' };

/** 回報清單：未處理／已處理兩區。 */
export function adminReportsView(admin, filter, onFilter, act) {
  const open = admin.reports.filter((r) => r.status === 'open');
  const done = admin.reports.filter((r) => r.status === 'done');
  const list = filter === 'done' ? done : open;

  const switcher = h('div', { class: 'segmented segmented-2', role: 'tablist' },
    [['open', t('adminReportsOpen', { n: open.length })], ['done', t('adminReportsDone', { n: done.length })]]
      .map(([key, label]) => h('button', {
        type: 'button',
        role: 'tab',
        class: key === filter ? 'is-active' : null,
        'aria-selected': key === filter ? 'true' : 'false',
        onclick: () => onFilter(key),
      }, label)));

  const main = h('main', { class: 'content' });
  if (list.length === 0) {
    main.append(h('section', { class: 'card muted' }, t(filter === 'done' ? 'adminReportsNoneDone' : 'adminReportsNoneOpen')));
  }
  list.forEach((r) => main.append(reportCard(r, act)));

  return adminShell('reports', admin, switcher, main);
}

function reportCard(r, act) {
  const error = errorBox();
  const href = telHref(r.phone);
  const key = { id: r.id, time: r.time, volunteer: r.volunteer };
  const note = h('input', { type: 'text', value: r.note, placeholder: t('adminReportNotePlaceholder'), maxlength: '1000' });

  const actions = r.status === 'open'
    ? [
      href ? h('a', { class: 'btn-soft', href }, t('call')) : null,
      r.category === 'staffing' ? h('a', { class: 'btn-soft', href: '#/admin/schedule' }, t('adminReportGoSchedule')) : null,
      actionButton(t('adminReportDone'), 'btn-solid', () => act('adminUpdateReport', { ...key, status: 'done', note: note.value }), error),
    ]
    : [
      href ? h('a', { class: 'btn-soft', href }, t('call')) : null,
      actionButton(t('adminReportSaveNote'), 'btn-soft', () => act('adminUpdateReport', { ...key, status: 'done', note: note.value }), error),
      actionButton(t('adminReportReopen'), 'btn-soft', () => act('adminUpdateReport', { ...key, status: 'open', note: note.value }), error),
    ];

  return h('article', { class: 'card report-card' },
    h('div', { class: 'card-head' },
      h('span', { class: 'tag ' + (CATEGORY_CLASS[r.category] || 'tag-grey') },
        r.category ? t('reportCategory_' + r.category) : r.categoryText),
      h('span', { class: 'hint' }, r.time)),
    h('p', { class: 'report-text' }, r.text),
    h('p', { class: 'hint' }, reportMeta(r)),
    h('label', { class: 'note-field' }, t('adminReportNote'), note),
    error,
    h('div', { class: 'button-row' }, actions));
}

/** 「美玲 · B 組組長 · 服務台 · 第 1 天早班」 */
function reportMeta(r) {
  const parts = [r.volunteer];
  if (r.group) parts.push(t(r.isLeader ? 'adminReportLeader' : 'adminReportGroup', { group: r.group }));
  if (r.job) parts.push(r.job);
  if (r.dayIndex >= 0) parts.push(t('adminReportShift', { n: r.dayIndex + 1, shift: r.shift }));
  return parts.join(' · ');
}
