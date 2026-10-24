import { h, icon } from '../dom.js';
import { t, errorText } from '../i18n.js';
import { adminShell } from './admin.js';
import { errorBox } from './common.js';

/**
 * 每一種內容的欄位。type：text、textarea、date（每天／第 N 天）、number、tel、url。
 * fixedOnEdit：建立後不能改（工作名稱，排班總表靠它對應）。
 */
const KINDS = {
  event: {
    title: 'contentEvent', sub: 'contentEventSub', keyField: 'text',
    fields: [
      { name: 'date', label: 'contentDate', type: 'date' },
      { name: 'time', label: 'contentTime', type: 'text', placeholder: 'contentTimePlaceholder' },
      { name: 'text', label: 'contentEventName', type: 'text' },
    ],
    summary: (x, days) => [dateLabel(x.date, days), x.time].filter(Boolean).join(' · '),
  },
  emergency: {
    title: 'contentEmergency', sub: 'contentEmergencySub', keyField: 'text',
    fields: [
      { name: 'text', label: 'contentEmergencyName', type: 'text', placeholder: 'contentEmergencyPlaceholder' },
      { name: 'phone', label: 'contentPhone', type: 'tel' },
      { name: 'date', label: 'contentDate', type: 'date' },
    ],
    summary: (x, days) => [x.phone || t('contentNoPhone'), dateLabel(x.date, days)].join(' · '),
  },
  guide: {
    title: 'contentGuide', sub: 'contentGuideSub', keyField: 'title',
    fields: [
      { name: 'title', label: 'contentGuideTitle', type: 'text' },
      { name: 'text', label: 'contentGuideText', type: 'textarea' },
      { name: 'order', label: 'contentOrder', type: 'number', hint: 'contentOrderHint' },
    ],
    summary: (x) => t('contentOrderN', { n: x.order || '–' }),
  },
  job: {
    title: 'contentJob', sub: 'contentJobSub', keyField: 'name',
    fields: [
      { name: 'name', label: 'contentJobName', type: 'text', fixedOnEdit: true },
      { name: 'location', label: 'contentLocation', type: 'text' },
      { name: 'description', label: 'contentDescription', type: 'textarea' },
      { name: 'caution', label: 'contentCaution', type: 'textarea' },
      { name: 'contactName', label: 'contentContactName', type: 'text' },
      { name: 'contactPhone', label: 'contentContactPhone', type: 'tel' },
      { name: 'needed', label: 'contentNeeded', type: 'number' },
      { name: 'imageUrl', label: 'contentImageUrl', type: 'url' },
    ],
    summary: (x) => x.location || '',
  },
};

// ---- 內容編輯首頁 ----

/** 發布公告、各種內容的入口、目前公告（可下架）、總表連結。 */
export function adminContentView(admin, content, act) {
  const main = h('main', { class: 'content' },
    publishCard(content, act),
    h('section', { class: 'card content-links' },
      ['job', 'event', 'emergency', 'guide'].map((kind) => entryRow(`#/admin/content/${kind}`, t(KINDS[kind].title), t(KINDS[kind].sub))),
      entryRow('#/map', t('contentMap'), t('contentMapSub'))),
    currentNotices(content, act),
    h('a', { class: 'sheet-link', href: content.spreadsheetUrl, target: '_blank', rel: 'noopener' }, t('contentOpenSheet')));
  return adminShell('content', admin, null, main);
}

function entryRow(href, title, sub) {
  return h('a', { class: 'entry-row', href },
    h('div', { class: 'grow' }, h('div', { class: 'contact-name' }, title), h('div', { class: 'hint' }, sub)),
    h('span', { class: 'chevron', 'aria-hidden': 'true' }, '›'));
}

function publishCard(content, act) {
  const text = h('textarea', { id: 'notice-text', rows: '3', maxlength: '2000' });
  const date = dateSelect('notice-date', '', content.days);
  const error = errorBox();
  const submit = h('button', { type: 'submit', class: 'btn btn-primary' }, t('contentPublish'));

  async function onSubmit(e) {
    e.preventDefault();
    error.textContent = '';
    if (!text.value.trim()) { error.textContent = errorText('content_empty'); return; }
    submit.disabled = true;
    submit.textContent = t('sending');
    try {
      await act('adminSaveContent', { kind: 'notice', values: { text: text.value, date: date.value } });
    } catch (err) {
      error.textContent = errorText(err.code);
      submit.disabled = false;
      submit.textContent = t('contentPublish');
    }
  }

  return h('form', { class: 'card form', onsubmit: onSubmit, novalidate: true },
    h('h2', {}, t('contentPublishTitle')),
    h('label', { for: 'notice-text' }, t('contentNoticeText')), text,
    h('label', { for: 'notice-date' }, t('contentShowDate')), date,
    error,
    submit,
    h('p', { class: 'hint' }, t('contentLineHint')));
}

function currentNotices(content, act) {
  return h('section', { class: 'card' },
    h('h2', {}, t('contentCurrentNotices')),
    content.notice.length === 0 ? h('p', { class: 'muted' }, t('contentNoNotices'))
      : content.notice.map((n) => {
        const error = errorBox();
        const down = h('button', { type: 'button', class: 'btn-soft btn-inline' }, t('contentTakeDown'));
        down.addEventListener('click', async () => {
          if (!window.confirm(t('contentTakeDownConfirm'))) return;
          down.disabled = true;
          try {
            await act('adminDeleteContent', { kind: 'notice', id: n.id, expect: n.text });
          } catch (err) {
            error.textContent = errorText(err.code);
            down.disabled = false;
          }
        });
        return h('div', { class: 'notice-item' },
          h('div', { class: 'grow' },
            h('div', { class: 'notice-text' }, n.text),
            h('div', { class: 'hint' }, dateLabel(n.date, content.days)),
            error),
          down);
      }));
}

// ---- 各種內容的清單 ----

export function adminContentListView(admin, content, kind) {
  const k = KINDS[kind];
  const items = content[kind];
  const main = h('main', { class: 'content' },
    h('section', { class: 'card content-list' },
      items.length === 0 ? h('p', { class: 'muted' }, t('contentNone')) : null,
      items.map((x) => h('a', { class: 'entry-row', href: `#/admin/content/${kind}/${x.id}` },
        h('div', { class: 'grow' },
          h('div', { class: 'contact-name' }, x[k.keyField]),
          h('div', { class: 'hint' }, k.summary(x, content.days))),
        h('span', { class: 'schedule-action' }, t('scheduleEdit')))),
      h('a', { class: 'schedule-add', href: `#/admin/content/${kind}/new` }, t('contentAdd'))));
  return [backHeader('#/admin/content', t(k.title)), main];
}

// ---- 新增／修改 ----

export function adminContentEditView(admin, content, kind, id, act) {
  const k = KINDS[kind];
  const isNew = id === 'new';
  const item = isNew ? null : content[kind].find((x) => String(x.id) === String(id));
  const back = `#/admin/content/${kind}`;
  if (!isNew && !item) {
    return [backHeader(back, t(k.title)), h('main', { class: 'content' }, h('section', { class: 'card muted' }, t('contentNotFound')))];
  }

  const inputs = {};
  const fieldNodes = k.fields.map((f) => {
    const value = item ? item[f.name] : '';
    const id2 = `c-${f.name}`;
    let input;
    if (f.type === 'date') input = dateSelect(id2, value, content.days);
    else if (f.type === 'textarea') input = h('textarea', { id: id2, rows: '5', maxlength: '2000' }, value);
    else {
      input = h('input', {
        id: id2,
        class: 'field',
        type: f.type === 'number' ? 'text' : f.type,
        inputmode: f.type === 'number' ? 'numeric' : (f.type === 'tel' ? 'tel' : null),
        value,
        placeholder: f.placeholder ? t(f.placeholder) : null,
        disabled: !isNew && f.fixedOnEdit,
      });
    }
    inputs[f.name] = input;
    return [
      h('label', { for: id2 }, t(f.label)),
      input,
      f.hint ? h('p', { class: 'hint' }, t(f.hint)) : null,
      !isNew && f.fixedOnEdit ? h('p', { class: 'hint' }, t('contentFixedName')) : null,
    ];
  });

  const error = errorBox();
  const save = h('button', { type: 'button', class: 'btn btn-primary grow' }, t('reassignSave'));
  save.addEventListener('click', async () => {
    error.textContent = '';
    const values = {};
    Object.keys(inputs).forEach((name) => { values[name] = inputs[name].value; });
    save.disabled = true;
    save.textContent = t('sending');
    try {
      await act('adminSaveContent', isNew ? { kind, values } : { kind, id: item.id, expect: item[k.keyField], values });
      window.location.hash = back;
    } catch (err) {
      error.textContent = errorText(err.code);
      save.disabled = false;
      save.textContent = t('reassignSave');
    }
  });

  let remove = null;
  if (!isNew) {
    remove = h('button', { type: 'button', class: 'btn btn-danger' }, t('contentDelete'));
    remove.addEventListener('click', async () => {
      if (!window.confirm(t('contentDeleteConfirm', { name: item[k.keyField] }))) return;
      error.textContent = '';
      remove.disabled = true;
      try {
        await act('adminDeleteContent', { kind, id: item.id, expect: item[k.keyField] });
        window.location.hash = back;
      } catch (err) {
        error.textContent = errorText(err.code);
        remove.disabled = false;
      }
    });
  }

  return [
    backHeader(back, t(isNew ? 'contentAddTitle' : 'contentEditTitle', { kind: t(k.title) })),
    h('main', { class: 'content with-footer' },
      h('section', { class: 'card form' }, fieldNodes),
      kind === 'guide' ? h('p', { class: 'hint' }, t('contentGuideNoReconfirm')) : null,
      remove),
    h('div', { class: 'sticky-footer' },
      error,
      h('div', { class: 'button-row' }, h('a', { class: 'btn btn-outline grow', href: back }, t('reassignCancel')), save)),
  ];
}

// ---- 共用 ----

function backHeader(href, title) {
  return h('header', { class: 'bar bar-back' },
    h('a', { href, class: 'icon-btn', 'aria-label': t('reassignCancel') }, icon('back')),
    h('h1', { class: 'bar-title' }, title));
}

/** 顯示日期：每天、第 1 天（12/3（四））… */
function dateSelect(id, value, days) {
  return h('select', { id, class: 'field' },
    h('option', { value: '每天', selected: !value || value === '每天' }, t('contentEveryDay')),
    days.map((d, i) => h('option', { value: d, selected: value === d }, t('contentDayOption', { n: i + 1, date: d }))));
}

function dateLabel(date, days) {
  if (!date || date === '每天') return t('contentEveryDay');
  const i = days.indexOf(date);
  return i === -1 ? date : t('contentDayOption', { n: i + 1, date });
}
