import { h, icon } from '../dom.js';
import { t } from '../i18n.js';
import { navBar } from './common.js';
import { contactRow } from './home.js';
import { timeRange } from '../model.js';

/** 任務說明：特殊事項置頂，地點、說明、注意事項、現場負責人來自「工作說明」。 */
export function taskView(data, dayIndex, taskIndex) {
  const day = data.days[dayIndex];
  const task = day && day.tasks[taskIndex];
  const backHref = day ? `#/tasks/${dayIndex}` : '#/tasks';

  const header = h('header', { class: 'bar bar-back' },
    h('a', { href: backHref, class: 'icon-btn', 'aria-label': t('taskBack') }, icon('back')),
    h('span', {}, t('tasksTitle')));

  if (!task) {
    return [header, h('main', { class: 'content' }, h('section', { class: 'card muted' }, t('taskNotFound'))), navBar('tasks')];
  }

  return [
    header,
    h('main', { class: 'content' },
      h('div', { class: 'task-heading' },
        h('div', { class: 'task-time' }, t('taskHeading', { n: dayIndex + 1, shift: task.shift, time: timeRange(task) })),
        h('h1', {}, task.job)),
      task.note ? h('section', { class: 'card card-alert' },
        h('div', { class: 'card-alert-label' }, t('taskSpecial')),
        h('div', { class: 'card-alert-text' }, task.note)) : null,
      task.location ? h('a', { class: 'card location', href: '#/map' },
        icon('pin', 22),
        h('div', { class: 'grow' },
          h('div', { class: 'contact-name' }, task.location),
          h('div', { class: 'hint' }, t('taskViewMap'))),
        h('span', { class: 'chevron', 'aria-hidden': 'true' }, '›')) : null,
      textCard(t('taskDescription'), task.description),
      textCard(t('taskCaution'), task.caution),
      task.imageUrl ? h('a', { class: 'btn btn-outline', href: task.imageUrl, target: '_blank', rel: 'noopener' }, t('taskImage')) : null,
      task.contactName ? h('section', { class: 'card' },
        contactRow(task.contactName, task.contactPhone, t('taskContact'))) : null),
    navBar('tasks'),
  ];
}

function textCard(title, text) {
  if (!text) return null;
  return h('section', { class: 'card' }, h('h2', {}, title), h('p', { class: 'body-text' }, text));
}
