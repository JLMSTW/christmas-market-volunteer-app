import { h, icon } from '../dom.js';
import { t, errorText } from '../i18n.js';
import { adminShell } from './admin.js';
import { errorBox } from './common.js';
import { GROUP_COLORS, NO_GROUP } from './adminDay.js';

// 組別 A–F（SDD 4.2）
const GROUPS = ['A', 'B', 'C', 'D', 'E', 'F'];

// ---- 排班畫面 ----

/**
 * 排班：選日期、班次；依工作或依組別檢視；沒空的人置頂提示；每項工作「＋ 加人」；
 * 有空未排班的人可以直接加入。
 */
export function adminScheduleView(admin, view, onSelectSlot, onSelectView) {
  const s = admin.schedule;
  const header = h('div', { class: 'schedule-controls' },
    dayButtons(admin, (date) => onSelectSlot({ date, shift: s.shift })),
    h('div', { class: 'schedule-toggles' },
      segmented(admin.shifts.map((x) => [x.name, x.name]), s.shift, (shift) => onSelectSlot({ date: s.date, shift })),
      segmented([['job', t('scheduleByJob')], ['group', t('scheduleByGroup')]], view, onSelectView)));

  const main = h('main', { class: 'content' });
  const unavailable = s.rows.filter((r) => !r.available);
  if (unavailable.length) {
    main.append(h('div', { class: 'banner-warn', role: 'status' },
      t('scheduleIssues', {
        n: unavailable.length,
        list: unavailable.map((r) => t('scheduleIssueUnavailable', { name: r.name })).join('、'),
      })));
  }

  if (view === 'group') main.append(...groupCards(s));
  else main.append(...jobCards(s));

  const free = s.volunteers.filter((v) => v.available && !v.tasks.some((x) => x.shift === s.shift));
  if (free.length) {
    main.append(h('section', { class: 'card' },
      h('h2', {}, t('adminAvailable')),
      h('div', { class: 'chips' }, free.map((v) => h('a', {
        class: 'chip chip-link',
        href: addHref({ name: v.name }),
      }, t('scheduleAddName', { name: v.name }))))));
  }

  return adminShell('schedule', admin, header, main);
}

function dayButtons(admin, onSelect) {
  const box = h('div', { class: 'day-tabs day-tabs-sm', role: 'tablist' },
    admin.days.map((date, i) => {
      const selected = date === admin.schedule.date;
      return h('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': selected ? 'true' : 'false',
        class: 'day-tab day-tab-flat' + (selected ? ' is-selected' : ''),
        onclick: () => {
          if (selected) return;
          box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
          onSelect(date);
        },
      }, h('span', { class: 'day-tab-label' }, t('dayN', { n: i + 1 })));
    }));
  return box;
}

function segmented(options, active, onSelect) {
  const box = h('div', { class: 'segmented segmented-2' },
    options.map(([key, label]) => h('button', {
      type: 'button',
      class: key === active ? 'is-active' : null,
      'aria-pressed': key === active ? 'true' : 'false',
      onclick: () => {
        if (key === active) return;
        box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        onSelect(key);
      },
    }, label)));
  return box;
}

function jobCards(s) {
  return s.jobs.map((job) => {
    const rows = s.rows.filter((r) => r.job === job.name).sort(byGroupThenName);
    const short = job.needed > 0 && rows.length < job.needed;
    return h('section', { class: 'card schedule-card' },
      h('div', { class: 'section-head' },
        h('h2', {}, job.name, job.location ? h('span', { class: 'schedule-loc' }, ' ' + job.location) : null),
        h('span', { class: short ? 'hint status-alert' : 'hint' },
          job.needed > 0 ? t('schedulePeopleNeeded', { n: rows.length, needed: job.needed }) : t('schedulePeople', { n: rows.length }))),
      rows.map((r) => personRow(r, `${r.start}–${r.end}`)),
      h('a', { class: 'schedule-add', href: addHref({ job: job.name }) }, t('scheduleAdd')));
  });
}

function groupCards(s) {
  if (s.rows.length === 0) return [h('section', { class: 'card muted' }, t('scheduleEmptyShift'))];
  const groups = [...new Set(s.rows.map((r) => r.group))].sort((a, b) => (a || '~').localeCompare(b || '~'));
  return groups.map((g) => {
    const rows = s.rows.filter((r) => r.group === g).sort(byGroupThenName);
    return h('section', { class: 'card schedule-card' },
      h('div', { class: 'section-head' },
        h('h2', {}, g ? t('scheduleGroupTitle', { group: g }) : t('scheduleNoGroup')),
        h('span', { class: 'hint' }, t('schedulePeople', { n: rows.length }))),
      rows.map((r) => personRow(r, `${r.job} · ${r.start}–${r.end}`)));
  });
}

/** 組長排前面，再依姓名。 */
function byGroupThenName(a, b) {
  return (a.group || '~').localeCompare(b.group || '~') || (b.isLeader - a.isLeader) || a.name.localeCompare(b.name);
}

function personRow(r, sub) {
  return h('a', { class: 'schedule-row', href: `#/admin/schedule/edit/${r.id}` },
    groupBadge(r.group, r.isLeader),
    h('div', { class: 'grow' },
      h('div', { class: r.available ? 'contact-name' : 'contact-name status-alert' },
        r.name, r.available ? null : ' ' + t('scheduleUnavailableMark')),
      h('div', { class: 'hint' }, sub)),
    h('span', { class: 'schedule-action' }, r.available ? t('scheduleEdit') : t('scheduleSwap')));
}

function groupBadge(group, isLeader) {
  const [color, bg] = GROUP_COLORS[group] || NO_GROUP;
  return h('span', { class: 'group-badge', style: `color: ${color}; background: ${bg}` },
    group ? group + (isLeader ? '★' : '') : '–');
}

function addHref(params) {
  return '#/admin/schedule/add?' + new URLSearchParams(params).toString();
}

// ---- 重新指派／加人 ----

/**
 * 重新指派（row 有值）或加人（row 為 null，preset 可帶預設的 job、name）。
 * 換人時有空的人排前面；已排班的人標出時間是否重疊。
 */
export function adminReassignView(admin, row, preset, act) {
  const s = admin.schedule;
  const isEdit = Boolean(row);
  const back = '#/admin/schedule';
  const header = h('header', { class: 'bar bar-back' },
    h('a', { href: back, class: 'icon-btn', 'aria-label': t('reassignCancel') }, icon('back')),
    h('h1', { class: 'bar-title' }, t(isEdit ? 'reassignTitle' : 'addTitle')),
    h('span', { class: 'hint bar-sub' }, `${s.date} · ${s.shift}`));

  if (preset.missing) {
    return [header, h('main', { class: 'content' }, h('section', { class: 'card muted' }, t('reassignNotFound')))];
  }

  // 表單狀態
  const form = {
    name: isEdit ? row.name : (preset.name || ''),
    job: isEdit ? row.job : (preset.job || (s.jobs[0] && s.jobs[0].name) || ''),
    start: isEdit ? row.start : s.shiftStart,
    end: isEdit ? row.end : s.shiftEnd,
    group: isEdit ? row.group + (row.isLeader ? '★' : '') : '',
    note: isEdit ? row.note : '',
    applyToGroup: false,
    showAll: false,
  };

  const error = errorBox();
  const peopleBox = h('div', { class: 'people-pick' });
  const impact = h('p', { class: 'banner-warn impact' });
  const locationText = h('p', { class: 'hint' });

  function overlaps(v) {
    return v.tasks.filter((x) => !(isEdit && x.id === row.id))
      .filter((x) => x.start < form.end && form.start < x.end);
  }

  function renderPeople() {
    const others = s.volunteers.filter((v) => !(isEdit && v.name === row.name));
    const inShift = (v) => v.tasks.some((x) => x.shift === s.shift && !(isEdit && x.id === row.id));
    const ranked = [
      ...others.filter((v) => v.available && !inShift(v)),
      ...others.filter((v) => v.available && inShift(v)),
      ...(form.showAll ? others.filter((v) => !v.available) : []),
    ];
    const options = [];
    if (isEdit) options.push(personOption(row.name, t('reassignKeep'), false, row.available ? '' : t('reassignCurrentUnavailable')));
    ranked.forEach((v) => {
      const busy = v.tasks.filter((x) => !(isEdit && x.id === row.id));
      const clash = overlaps(v).length > 0;
      const sub = !v.available ? t('reassignUnavailable')
        : busy.length ? t('reassignBusy', { tasks: busy.map((x) => `${x.job} ${x.start}–${x.end}`).join('、') }) + (clash ? t('reassignOverlap') : '')
          : t('reassignFree');
      options.push(personOption(v.name, '', clash || !v.available, sub));
    });
    peopleBox.replaceChildren(
      h('h2', {}, t(isEdit ? 'reassignSwapTo' : 'reassignChoose')),
      ...options,
      form.showAll ? null : h('button', {
        type: 'button', class: 'link',
        onclick: () => { form.showAll = true; renderPeople(); },
      }, t('reassignShowAll')));
  }

  function personOption(name, extra, warn, sub) {
    const input = h('input', { type: 'radio', name: 'person', value: name, class: 'check', checked: form.name === name });
    input.addEventListener('change', () => { form.name = name; renderImpact(); });
    return h('label', { class: 'pick-row' },
      input,
      h('div', { class: 'grow' },
        h('div', { class: 'contact-name' }, name, extra ? h('span', { class: 'hint' }, ' ' + extra) : null),
        sub ? h('div', { class: warn ? 'hint status-alert' : 'hint' }, sub) : null));
  }

  function groupMates() {
    const g = form.group.replace('★', '');
    return g ? s.rows.filter((r) => r.group === g && !(isEdit && r.id === row.id)) : [];
  }

  function renderImpact() {
    const names = [form.name, ...(form.applyToGroup ? groupMates().map((r) => r.name) : [])].filter(Boolean);
    const parts = [];
    if (names.length) parts.push(t('reassignImpact', { names: [...new Set(names)].join('、') }));
    if (isEdit && form.name !== row.name) parts.push(t('reassignImpactRemoved', { name: row.name }));
    impact.textContent = parts.join('');
    impact.hidden = parts.length === 0;
  }

  function renderLocation() {
    const job = s.jobs.find((j) => j.name === form.job);
    locationText.textContent = job && job.location ? t('reassignLocation', { location: job.location }) : '';
  }

  // 任務內容欄位
  const jobSelect = h('select', { id: 'r-job', class: 'field' },
    s.jobs.map((j) => h('option', { value: j.name, selected: j.name === form.job }, j.name)));
  jobSelect.addEventListener('change', () => { form.job = jobSelect.value; renderLocation(); });

  const startInput = h('input', { id: 'r-start', type: 'time', class: 'field', value: form.start, step: '300' });
  const endInput = h('input', { id: 'r-end', type: 'time', class: 'field', value: form.end, step: '300' });
  [startInput, endInput].forEach((el) => el.addEventListener('change', () => {
    form.start = startInput.value;
    form.end = endInput.value;
    renderPeople();
  }));

  const groupSelect = h('select', { id: 'r-group', class: 'field' },
    h('option', { value: '', selected: form.group === '' }, t('reassignGroupNone')),
    GROUPS.flatMap((g) => [
      h('option', { value: g, selected: form.group === g }, g),
      h('option', { value: g + '★', selected: form.group === g + '★' }, t('reassignGroupLeader', { group: g })),
    ]));
  const applyBox = h('div', {});
  groupSelect.addEventListener('change', () => { form.group = groupSelect.value; renderApply(); renderImpact(); });

  function renderApply() {
    const g = form.group.replace('★', '');
    if (!isEdit || !g) { applyBox.replaceChildren(); form.applyToGroup = false; return; }
    const cb = h('input', { type: 'checkbox', class: 'check', checked: form.applyToGroup });
    cb.addEventListener('change', () => { form.applyToGroup = cb.checked; renderImpact(); });
    applyBox.replaceChildren(h('label', { class: 'check-label apply-group' },
      cb,
      h('div', {},
        h('div', {}, t('reassignApplyGroup')),
        h('div', { class: 'hint' }, t('reassignApplyGroupHint', { group: g })))));
  }

  const noteInput = h('input', { id: 'r-note', type: 'text', class: 'field', value: form.note, maxlength: '500' });
  noteInput.addEventListener('input', () => { form.note = noteInput.value; });

  // 動作
  const save = h('button', { type: 'button', class: 'btn btn-primary grow' }, t('reassignSave'));
  save.addEventListener('click', () => submit(save, isEdit ? 'scheduleUpdate' : 'scheduleAdd'));

  async function submit(button, action) {
    error.textContent = '';
    if (!form.name) { error.textContent = t('reassignPickPerson'); return; }
    const label = button.textContent;
    button.disabled = true;
    button.textContent = t('sending');
    const task = {
      date: s.date, shift: s.shift, name: form.name, job: form.job,
      start: form.start, end: form.end, group: form.group, note: form.note,
    };
    const params = action === 'scheduleAdd' ? { task } : {
      id: row.id, expect: { name: row.name, date: s.date, shift: s.shift, job: row.job },
      task, applyToGroup: form.applyToGroup,
    };
    try {
      await act(action, params);
      window.location.hash = back;
    } catch (err) {
      error.textContent = errorText(err.code);
      button.disabled = false;
      button.textContent = label;
    }
  }

  async function remove(button) {
    if (!window.confirm(t('reassignRemoveConfirm', { name: row.name, job: row.job }))) return;
    error.textContent = '';
    button.disabled = true;
    try {
      await act('scheduleRemove', { id: row.id, expect: { name: row.name, date: s.date, shift: s.shift, job: row.job } });
      window.location.hash = back;
    } catch (err) {
      error.textContent = errorText(err.code);
      button.disabled = false;
    }
  }

  renderPeople();
  renderLocation();
  renderApply();
  renderImpact();

  const main = h('main', { class: 'content with-footer' },
    isEdit ? h('section', { class: 'card' },
      h('div', { class: 'hint' }, t('reassignCurrent')),
      h('div', { class: 'contact-name' }, row.name,
        row.available ? null : h('span', { class: 'status-alert' }, ' ' + t('reassignCurrentUnavailable')))) : null,
    h('section', { class: 'card' }, peopleBox),
    h('section', { class: 'card form' },
      h('h2', {}, t('reassignTask')),
      h('label', { for: 'r-job' }, t('reassignJob')), jobSelect, locationText,
      h('div', { class: 'two-col' },
        h('div', {}, h('label', { for: 'r-start' }, t('reassignStart')), startInput),
        h('div', {}, h('label', { for: 'r-end' }, t('reassignEnd')), endInput)),
      h('label', { for: 'r-group' }, t('reassignGroup')), groupSelect,
      h('label', { for: 'r-note' }, t('reassignNote')), noteInput,
      applyBox),
    impact,
    isEdit ? h('button', { type: 'button', class: 'btn btn-danger', onclick: (e) => remove(e.currentTarget) }, t('reassignRemove')) : null);

  const footer = h('div', { class: 'sticky-footer' },
    error,
    h('div', { class: 'button-row' },
      h('a', { class: 'btn btn-outline grow', href: back }, t('reassignCancel')),
      save));

  return [header, main, footer];
}
