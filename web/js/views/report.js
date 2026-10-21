import { h, icon, telHref } from '../dom.js';
import { t, errorText } from '../i18n.js';
import { navBar, simpleHeader, errorBox } from './common.js';
import { todayIndex, currentOrNextTask, infoForDay } from '../model.js';

const CATEGORIES = ['equipment', 'visitor', 'staffing', 'other'];

// 送出成功後畫面會重畫，用這個旗標顯示一次「已送出」
let justSent = false;

/** 回報問題：最上方緊急撥打；一般回報選類別＋說明；下方列出自己的回報與處理狀態。 */
export function reportView(data, ctx) {
  const { user, days, info, reports } = data;
  const ti = todayIndex(days);
  const today = ti !== -1 ? days[ti] : null;
  const emergency = infoForDay(info, 'emergency', today ? today.date : null).find((c) => telHref(c.phone));

  const sent = justSent;
  justSent = false;

  return [
    simpleHeader(t('reportTitle')),
    h('main', { class: 'content' },
      emergency ? h('a', { class: 'card emergency', href: telHref(emergency.phone) },
        icon('phone', 26),
        h('div', {},
          h('div', { class: 'emergency-title' }, t('reportEmergency')),
          h('div', { class: 'emergency-sub' }, t('reportEmergencySub') + ' · ' + emergency.text))) : null,
      sent ? h('div', { class: 'banner-ok', role: 'status' }, t('reportSent')) : null,
      reportForm(user, today, ti, ctx),
      reports.length ? myReports(reports) : null),
    navBar('report'),
  ];
}

function reportForm(user, today, dayIndex, ctx) {
  let category = null;
  const error = errorBox();

  const buttons = CATEGORIES.map((key) => {
    const b = h('button', { type: 'button', class: 'choice', 'aria-pressed': 'false' }, t('reportCategory_' + key));
    b.addEventListener('click', () => {
      category = key;
      buttons.forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    });
    return b;
  });

  const text = h('textarea', { id: 'report-text', rows: '5', maxlength: '1000', placeholder: t('reportTextPlaceholder') });
  const submit = h('button', { type: 'submit', class: 'btn btn-primary' }, t('reportSubmit'));

  async function onSubmit(e) {
    e.preventDefault();
    error.textContent = '';
    if (!category) { error.textContent = t('reportChooseCategory'); return; }
    if (!text.value.trim()) { error.textContent = errorText('report_empty'); return; }
    submit.disabled = true;
    submit.textContent = t('reportSubmitting');
    try {
      justSent = true;
      await ctx.act('submitReport', { category, text: text.value });
    } catch (err) {
      justSent = false;
      error.textContent = errorText(err.code);
      submit.disabled = false;
      submit.textContent = t('reportSubmit');
    }
  }

  return h('form', { class: 'card form report-form', onsubmit: onSubmit, novalidate: true },
    h('div', {},
      h('h2', {}, t('reportFormTitle')),
      h('p', { class: 'hint' }, t('reportFormHint'))),
    h('fieldset', { class: 'choices' },
      h('legend', {}, t('reportCategory')),
      h('div', { class: 'choice-grid' }, buttons)),
    h('label', { for: 'report-text' }, t('reportText')),
    text,
    h('div', { class: 'context' }, contextLine(user, today, dayIndex)),
    error,
    submit);
}

/** 「小明 · 第 1 天早班 · 開幕式協助（主舞台）」：送出時會自動附上的資訊。 */
function contextLine(user, today, dayIndex) {
  if (!today || today.tasks.length === 0) return t('reportContextNoTask', { name: user.name });
  const next = currentOrNextTask(today.tasks);
  const task = next ? next.task : today.tasks[today.tasks.length - 1];
  const job = task.location ? `${task.job}（${task.location}）` : task.job;
  return t('reportContextTask', { name: user.name, n: dayIndex + 1, shift: task.shift, job });
}

function myReports(reports) {
  return h('section', { class: 'card' },
    h('h2', {}, t('reportMine')),
    reports.map((r) => h('div', { class: 'report-row' },
      h('div', { class: 'grow' },
        h('div', { class: 'report-text' }, r.text),
        h('div', { class: 'hint' }, r.time + ' · ' + (r.category ? t('reportCategory_' + r.category) : r.categoryText))),
      h('span', { class: 'badge badge-' + r.status }, t('reportStatus_' + r.status)))));
}
