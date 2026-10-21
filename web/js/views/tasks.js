import { h } from '../dom.js';
import { t } from '../i18n.js';
import { navBar, simpleHeader, confirmBlock } from './common.js';
import { shiftsOfDay, timeRange } from '../model.js';

/** 我的任務：上方 4 天切換，下方依班次列出當天任務，最下面確認。 */
export function tasksView(data, dayIndex, onSelectDay, ctx) {
  const { event, days, status } = data;
  const day = days[dayIndex];
  const confirmStatus = day ? status.tasks[day.date] : null;

  const tabs = h('div', { class: 'day-tabs', role: 'tablist' },
    days.map((d, i) => {
      const shifts = shiftsOfDay(d, event.shifts);
      const sub = d.isToday ? t('today') : shifts.length ? shifts.join('、') : t('noShift');
      return h('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': i === dayIndex ? 'true' : 'false',
        class: ['day-tab', i === dayIndex ? 'is-selected' : '', shifts.length ? '' : 'is-empty'].join(' '),
        onclick: () => onSelectDay(i),
      }, h('span', { class: 'day-tab-label' }, t('dayN', { n: i + 1 })), h('span', { class: 'day-tab-sub' }, sub));
    }));

  const main = h('main', { class: 'content' });
  if (!day || day.tasks.length === 0) {
    main.append(h('section', { class: 'card muted' }, t('tasksNone')));
  } else {
    if (confirmStatus !== 'confirmed') ctx.markOpened('tasks', day.date);
    if (confirmStatus === 'updated') {
      main.append(h('div', { class: 'banner-warn', role: 'status' }, t('tasksUpdated')));
    }
    shiftsOfDay(day, event.shifts).forEach((shift, si) => {
      const items = day.tasks
        .map((task, index) => ({ task, index }))
        .filter((x) => x.task.shift === shift);
      main.append(h('div', { class: 'section-head' },
        h('h2', {}, t('tasksShiftCount', { shift, n: items.length })),
        si === 0 ? h('span', { class: 'hint' }, day.date) : null));
      items.forEach(({ task, index }) => main.append(taskCard(task, dayIndex, index)));
    });
    main.append(confirmStatus === 'confirmed'
      ? h('section', { class: 'card done-text' }, t('tasksConfirmed'))
      : confirmBlock(
        t(day.isToday ? 'tasksConfirmCheckToday' : 'tasksConfirmCheckDay'),
        t('tasksConfirmButton'),
        () => ctx.act('confirmTasks', { date: day.date })));
  }

  return [simpleHeader(t('tasksTitle'), tabs), main, navBar('tasks')];
}

function taskCard(task, dayIndex, taskIndex) {
  return h('a', { class: 'card task-card', href: `#/tasks/${dayIndex}/${taskIndex}` },
    h('div', { class: 'card-head' },
      h('div', { class: 'task-time' }, timeRange(task)),
      h('span', { class: 'chevron', 'aria-hidden': 'true' }, '›')),
    h('div', { class: 'task-title big' }, task.job),
    task.location ? h('div', { class: 'task-sub' }, task.location) : null,
    task.note ? h('div', { class: 'alert' }, t('specialNote', { note: task.note })) : null);
}
