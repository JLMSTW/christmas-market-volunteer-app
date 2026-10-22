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
        admin ? h('span', { class: 'hint' },
          t('adminUpdatedAt', { time: admin.updatedAt }) + ' · ' + t('adminAutoRefresh')) : null),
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

// ---- 總覽 ----

/** 總覽上方的「全天場景／出勤狀況」切換。 */
function overviewSwitch(active) {
  return h('nav', { class: 'segmented segmented-2 segmented-soft' },
    [['day', '#/admin/overview/day', 'adminOverviewDay'], ['attendance', '#/admin/overview', 'adminOverviewAttendance']]
      .map(([key, href, label]) => h('a', {
        href,
        class: key === active ? 'is-active' : null,
        'aria-current': key === active ? 'page' : null,
      }, t(label))));
}

export function adminDayView(admin) {
  return adminShell('overview', admin, null,
    h('main', { class: 'content' }, overviewSwitch('day'), h('section', { class: 'card muted' }, t('comingSoon'))));
}

/** 出勤狀況：選日期班次，看簽到、須知、任務確認的人數，以及還沒完成的人。 */
export function adminAttendanceView(admin, onSelectSlot) {
  const a = admin.attendance;
  const people = a.people;
  const openReports = admin.reports.filter((r) => r.status === 'open');

  const stats = [
    a.checkinApplies ? [t('adminStatCheckin'), people.filter((p) => p.checkedIn).length] : null,
    [t('adminStatNotice'), people.filter((p) => p.noticeConfirmed).length],
    [t('adminStatTasks'), people.filter((p) => p.taskStatus === 'confirmed').length],
  ].filter(Boolean);

  const unfinished = people
    .map((p) => ({ p, issues: personIssues(p, a.checkinApplies) }))
    .filter((x) => x.issues.length > 0);

  const main = h('main', { class: 'content' },
    overviewSwitch('attendance'),
    slotSelect(admin, onSelectSlot),
    h('section', { class: 'stat-grid stat-grid-' + stats.length },
      stats.map(([label, done]) => statTile(label, done, people.length))),
    openReports.length ? h('a', { class: 'card card-alert reminder', href: '#/admin/reports' },
      h('div', { class: 'grow' },
        h('div', { class: 'reminder-title' }, t('adminOpenReports', { n: openReports.length })),
        h('div', { class: 'hint' }, t('adminLatestReport', { text: latestReportSummary(openReports[0]) }))),
      h('span', { class: 'chevron alert-chevron', 'aria-hidden': 'true' }, '›')) : null,
    h('section', { class: 'card people-card' },
      h('h2', {}, t('adminUnfinished')),
      people.length === 0 ? h('p', { class: 'muted' }, t('adminNobody'))
        : unfinished.length === 0 ? h('p', { class: 'done-text left' }, t('adminAllDone'))
          : unfinished.map(({ p, issues }) => personRow(p, issues))),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' },
        h('h2', {}, t('adminAvailable')),
        a.available.length ? h('a', { href: '#/admin/schedule' }, t('adminGoSchedule')) : null),
      a.available.length
        ? h('div', { class: 'chips' }, a.available.map((name) => h('span', { class: 'chip' }, name)))
        : h('p', { class: 'muted' }, t('adminAvailableNone'))));

  return adminShell('overview', admin, null, main);
}

/** 日期與班次選單（原生 select，手機上會跳出系統選單）。 */
function slotSelect(admin, onSelectSlot) {
  const current = admin.attendance.date + '|' + admin.attendance.shift;
  const select = h('select', { class: 'slot-select', 'aria-label': t('adminSlotLabel') },
    admin.days.flatMap((date, i) => admin.shifts.map((s) => {
      const value = date + '|' + s.name;
      return h('option', { value, selected: value === current }, t('adminSlotOption', { n: i + 1, shift: s.name, date }));
    })));
  select.addEventListener('change', () => {
    const [date, shift] = select.value.split('|');
    select.disabled = true;
    onSelectSlot({ date, shift });
  });
  return select;
}

function statTile(label, done, total) {
  const ratio = total ? done / total : 0;
  return h('div', { class: 'stat' },
    h('div', { class: 'hint' }, label),
    h('div', { class: 'stat-number' }, String(done), h('span', { class: 'stat-total' }, ' / ' + total)),
    h('div', { class: 'stat-bar' },
      h('div', { class: ratio >= 0.8 ? 'stat-fill' : 'stat-fill stat-fill-warn', style: `width: ${Math.round(ratio * 100)}%` })));
}

/** 一個人還沒完成的項目。回傳 [{ text, level: 'alert' | 'warn' }]。 */
function personIssues(p, checkinApplies) {
  const issues = [];
  if (checkinApplies && !p.checkedIn) issues.push({ text: t('adminNotCheckedIn'), level: 'alert' });
  if (!p.noticeConfirmed) issues.push({ text: t('adminNoticeNotConfirmed'), level: 'alert' });
  if (p.taskStatus === 'none') issues.push({ text: t('adminTaskNotConfirmed'), level: 'warn' });
  if (p.taskStatus === 'updated') issues.push({ text: t('adminTaskUpdated'), level: 'warn' });
  return issues;
}

function personRow(p, issues) {
  const href = telHref(p.phone);
  const level = issues.some((x) => x.level === 'alert') ? 'status-alert' : 'warn-text';
  return h('div', { class: 'person-row' },
    h('div', { class: 'grow' },
      h('div', { class: 'contact-name' }, p.name, ' ',
        p.group ? h('span', { class: 'hint' }, t(p.isLeader ? 'adminReportLeader' : 'adminReportGroup', { group: p.group })) : null),
      h('div', { class: 'person-issues ' + level }, issues.map((x) => x.text).join(' · '))),
    href ? h('a', { class: 'btn-call btn-call-sm', href }, t('call')) : null);
}

function latestReportSummary(r) {
  const parts = [];
  if (r.job) parts.push(r.job);
  parts.push(r.category ? t('reportCategory_' + r.category) : r.categoryText);
  parts.push(r.time);
  return parts.join(' · ');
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
