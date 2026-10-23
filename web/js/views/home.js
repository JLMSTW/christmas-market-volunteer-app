import { h, telHref } from '../dom.js';
import { t } from '../i18n.js';
import { navBar, actionButton, errorBox } from './common.js';
import { todayIndex, currentOrNextTask, infoForDay, timeRange } from '../model.js';

export function homeView(data, ctx) {
  const { user, event, days, info, status } = data;
  const ti = todayIndex(days);
  const today = ti !== -1 ? days[ti] : null;
  const date = today ? today.date : null;

  return [
    h('header', { class: 'hero' },
      h('div', { class: 'hero-label' }, event.name || t('appName')),
      h('h1', {}, greeting(user.name)),
      h('div', {}, today
        ? t('dayAndDate', { n: ti + 1, date })
        : t('eventDates', { first: event.days[0] || '', last: event.days[event.days.length - 1] || '' }))),
    h('main', { class: 'content overlap' },
      today && (today.tasks.length > 0 || status.checkIn) ? checkinCard(status, ctx) : null,
      status.noticeConfirmed ? null : noticeReminder(),
      today ? todayTasksCard(today, ti, status.tasks[today.date]) : upcomingTaskCard(days),
      date ? eventsCard(infoForDay(info, 'event', date)) : null,
      noticesCard(infoForDay(info, 'notice', date)),
      emergencyCard(infoForDay(info, 'emergency', date)),
      h('p', { class: 'hint center' },
        user.name + ' · ',
        h('button', { type: 'button', class: 'link', onclick: ctx.logout }, t('logout')))),
    navBar('home'),
  ];
}

/** 今日簽到：未簽到 → 簽到按鈕；已簽到 → 簽退按鈕；已簽退 → 只顯示時間。 */
function checkinCard(status, ctx) {
  const error = errorBox();
  let label;
  let button = null;
  if (!status.checkIn) {
    label = h('div', { class: 'status status-alert' }, t('checkinNotYet'));
    button = actionButton(t('checkinButton'), 'btn btn-primary', () => ctx.act('checkIn'), error);
  } else if (!status.checkOut) {
    label = h('div', { class: 'status status-ok' }, t('checkinDone', { time: status.checkIn }));
    button = actionButton(t('checkoutButton'), 'btn btn-outline', () => ctx.act('checkOut'), error);
  } else {
    label = h('div', { class: 'status' }, t('checkoutDone', { time: status.checkOut }));
  }
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, t('checkinTitle')), label),
    error,
    button);
}

function noticeReminder() {
  return h('a', { class: 'card card-alert reminder', href: '#/notice' },
    h('div', { class: 'grow' },
      h('div', { class: 'reminder-title' }, t('homeNoticeReminder')),
      h('div', { class: 'hint' }, t('homeNoticeReminderSub'))),
    h('span', { class: 'chevron alert-chevron', 'aria-hidden': 'true' }, '›'));
}

function greeting(name) {
  const hour = new Date().getHours();
  const key = hour < 12 ? 'greetingMorning' : hour < 18 ? 'greetingAfternoon' : 'greetingEvening';
  return t(key, { name });
}

function cardHeader(title, linkText, href) {
  return h('div', { class: 'card-head' },
    h('h2', {}, title),
    linkText ? h('a', { href }, linkText) : null);
}

function taskLink(dayIndex, taskIndex, label, task) {
  return h('a', { class: 'task-link', href: `#/tasks/${dayIndex}/${taskIndex}` },
    h('div', { class: 'task-time' }, label),
    h('div', { class: 'task-title' }, task.job),
    task.location ? h('div', { class: 'task-sub' }, task.location) : null);
}

const COUNT_KEYS = {
  confirmed: 'homeTaskCountConfirmed',
  updated: 'homeTaskCountUpdated',
  none: 'homeTaskCountNotConfirmed',
};

function todayTasksCard(day, dayIndex, confirmStatus) {
  const card = h('section', { class: 'card' }, cardHeader(t('homeMyTasks'), t('homeAllTasks'), `#/tasks/${dayIndex}`));
  if (day.tasks.length === 0) {
    card.append(h('p', { class: 'muted' }, t('homeNoTaskToday')));
    return card;
  }
  const next = currentOrNextTask(day.tasks);
  if (next) {
    const label = t(next.isNow ? 'homeNow' : 'homeNext', { time: timeRange(next.task) });
    card.append(taskLink(dayIndex, next.index, label, next.task));
  } else {
    card.append(h('p', { class: 'muted' }, t('homeDoneToday')));
  }
  const status = confirmStatus || 'none';
  card.append(h('p', { class: status === 'updated' ? 'hint warn-text' : 'hint' },
    t(COUNT_KEYS[status], { n: day.tasks.length })));
  return card;
}

/** 不是活動日（例如活動前）：顯示第一個有排班的日子的第一項任務。 */
function upcomingTaskCard(days) {
  const dayIndex = days.findIndex((d) => d.tasks.length > 0);
  const card = h('section', { class: 'card' }, cardHeader(t('homeUpcomingTasks'), t('homeAllTasks'), '#/tasks'));
  if (dayIndex === -1) {
    card.append(h('p', { class: 'muted' }, t('homeNoTaskAtAll')));
    return card;
  }
  const day = days[dayIndex];
  const task = day.tasks[0];
  card.append(taskLink(dayIndex, 0, t('homeFirstShift', { date: day.date, time: timeRange(task) }), task));
  return card;
}

function eventsCard(events) {
  if (events.length === 0) return null;
  return h('section', { class: 'card' },
    h('h2', {}, t('homeEvents')),
    events.map((ev) => h('div', { class: 'event-row' },
      h('div', { class: 'event-time' }, ev.end ? `${ev.time}–${ev.end}` : ev.time),
      h('div', {}, ev.text))));
}

function noticesCard(notices) {
  if (notices.length === 0) return null;
  return h('section', { class: 'card' },
    h('h2', {}, t('homeNotices')),
    notices.map((n) => h('p', { class: 'notice' }, n.text)));
}

function emergencyCard(contacts) {
  if (contacts.length === 0) return null;
  return h('section', { class: 'card' },
    h('h2', {}, t('homeEmergency')),
    contacts.map((c) => contactRow(c.text, c.phone)));
}

export function contactRow(label, phone, caption) {
  const href = telHref(phone);
  return h('div', { class: 'contact-row' },
    h('div', { class: 'contact-text' },
      caption ? h('div', { class: 'hint' }, caption) : null,
      h('div', { class: 'contact-name' }, label),
      phone ? h('div', { class: 'hint' }, phone) : null),
    href ? h('a', { class: 'btn-call', href }, t('call')) : null);
}
