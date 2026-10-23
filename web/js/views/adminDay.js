import { h } from '../dom.js';
import { t } from '../i18n.js';
import { adminShell, overviewSwitch } from './admin.js';
import { nowTime } from '../model.js';

// 時間軸尺寸（跟設計稿一樣）：1 小時 64px，左欄 92px，每條色塊 30px 高、每道 36px
const HOUR_PX = 64;
const LABEL_W = 92;
const LANE_H = 36;
const SHORT_BAR_PX = 90; // 比這短的色塊，名字放在色塊右邊

// 組別顏色：[文字／框線, 底色]
export const GROUP_COLORS = {
  A: ['#1E5A43', '#E8F0EC'],
  B: ['#24507A', '#EAEFF6'],
  C: ['#7A4B00', '#F6EDE4'],
  D: ['#5B3A7A', '#F0EAF5'],
  E: ['#1F5E5E', '#E3F1F1'],
  F: ['#7A2E4A', '#F7E9EE'],
};
export const NO_GROUP = ['#5C635F', '#F3F5F2'];

// 自動更新重畫時，時間軸保持在原本滑到的位置（依日期記）
const scrollPositions = {};

/** 全天場景：4 天切換、各班人數、現在誰在哪裡、全天時間軸。 */
export function adminDayView(admin, onSelectDay) {
  const day = admin.day;
  const main = h('main', { class: 'content' },
    overviewSwitch('day'),
    dayTabs(admin, onSelectDay),
    statsRow(day, admin.shifts));

  if (day.tasks.length === 0) {
    main.append(h('section', { class: 'card muted' }, t('adminDayEmpty')));
  } else {
    if (day.isToday) main.append(nowCard(day, admin.shifts));
    main.append(timeline(day, admin.shifts));
  }
  return adminShell('overview', admin, null, main);
}

function dayTabs(admin, onSelectDay) {
  const tabs = h('div', { class: 'day-tabs day-tabs-sm', role: 'tablist' },
    admin.days.map((date, i) => {
      const selected = date === admin.day.date;
      const isToday = date === admin.today;
      return h('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': selected ? 'true' : 'false',
        class: 'day-tab' + (selected ? ' is-selected' : ''),
        onclick: () => {
          if (selected) return;
          // 讀取中先停用，避免連按
          tabs.querySelectorAll('button').forEach((b) => { b.disabled = true; });
          onSelectDay(date);
        },
      },
      h('span', { class: 'day-tab-label' }, t('dayN', { n: i + 1 })),
      h('span', { class: 'day-tab-sub' }, isToday ? t('today') : shortDate(date)));
    }));
  return tabs;
}

function statsRow(day, shifts) {
  const peopleIn = (shift) => new Set(day.tasks.filter((x) => x.shift === shift).map((x) => x.name)).size;
  const places = new Set(day.tasks.map((x) => x.location).filter(Boolean)).size;
  const tiles = shifts.map((s) => [s.name, peopleIn(s.name), t('adminDayPeopleUnit')])
    .concat([[t('adminDayLocations'), places, t('adminDayPlaceUnit')]]);
  return h('section', { class: 'mini-stats', style: `grid-template-columns: repeat(${tiles.length}, minmax(0, 1fr))` },
    tiles.map(([label, n, unit]) => h('div', { class: 'mini-stat' },
      h('span', { class: 'hint' }, label),
      h('span', { class: 'mini-stat-number' }, String(n), h('span', { class: 'mini-stat-unit' }, ' ' + unit)))));
}

// ---- 現在誰在哪裡 ----

function nowCard(day, shifts) {
  const now = nowTime();
  const current = shifts.find((s) => s.start <= now && now < s.end);
  const status = current ? t('adminDayShiftOn', { shift: current.name })
    : shifts.length && now < shifts[0].start ? t('adminDayNotStarted') : t('adminDayEnded');

  const rows = day.jobs.map((job) => {
    const here = day.tasks.filter((x) => x.job === job.name && x.start <= now && now < x.end);
    const label = job.location ? `${job.location} · ${job.name}` : job.name;
    let detail;
    if (here.length) {
      const missing = day.checkinApplies ? here.filter((x) => !x.checkedIn).map((x) => x.name) : [];
      detail = h('div', { class: 'where-names' },
        here.map((x) => x.name).join('、'),
        missing.length ? h('span', { class: 'where-missing' }, ' ' + t('adminDayNotCheckedIn', { names: missing.join('、') })) : null);
    } else {
      const next = day.tasks.filter((x) => x.job === job.name && x.start > now).sort((a, b) => a.start.localeCompare(b.start))[0];
      detail = h('div', { class: 'hint' }, next ? t('adminDayNext', { time: next.start }) : t('adminDayNoNext'));
    }
    return h('div', { class: 'where-row' },
      h('div', { class: 'card-head' },
        h('span', { class: 'where-label' }, label),
        h('span', { class: 'hint' }, t('adminDayPeople', { n: here.length }))),
      detail);
  });

  return h('section', { class: 'card where-card' },
    h('div', { class: 'section-head' },
      h('h2', {}, t('adminDayNowTitle', { time: now })),
      h('span', { class: 'hint' }, status)),
    rows);
}

// ---- 全天時間軸 ----

function timeline(day, shifts) {
  const range = hourRange(day, shifts);
  const width = (range.end - range.start) * HOUR_PX;
  const x = (time) => (minutes(time) / 60 - range.start) * HOUR_PX;

  const rows = [
    row(h('span', {}), hourLabels(range), 28, 'tl-row-head'),
    row(h('span', { class: 'tl-label-sub' }, t('adminRowShift')), shiftBars(shifts, x), 30),
    day.events.length ? row(h('span', { class: 'tl-label-sub' }, t('adminRowEvents')), eventMarks(day.events, x), 34) : null,
  ];
  day.jobs.forEach((job) => {
    const bars = laneLayout(day.tasks.filter((t2) => t2.job === job.name));
    const laneCount = Math.max(1, ...bars.map((b) => b.lane + 1));
    rows.push(row(
      h('span', { class: 'tl-label-job' }, h('span', { class: 'tl-job' }, job.name), job.location ? h('span', { class: 'hint tl-loc' }, job.location) : null),
      bars.map((b) => personBar(b, x, shifts, day.checkinApplies, day.date)),
      laneCount * LANE_H + 6,
      'tl-row-job'));
  });

  const now = nowTime();
  const nowX = day.isToday ? x(now) : null;
  const inner = h('div', { class: 'tl', style: `width: ${LABEL_W + width}px` },
    nowX !== null && nowX >= 0 && nowX <= width ? h('div', { class: 'tl-now', style: `left: ${LABEL_W + nowX}px` }) : null,
    rows);

  const scroller = h('div', { class: 'tl-scroll' }, inner);
  scroller.addEventListener('scroll', () => { scrollPositions[day.date] = scroller.scrollLeft; });
  // 畫面放上去後再捲動：先回到上次的位置，沒有的話今天捲到現在附近
  requestAnimationFrame(() => {
    if (scrollPositions[day.date] !== undefined) scroller.scrollLeft = scrollPositions[day.date];
    else if (nowX !== null) scroller.scrollLeft = Math.max(0, nowX - 120);
  });

  return h('section', { class: 'card timeline-card' },
    h('div', { class: 'timeline-head' },
      h('div', { class: 'section-head' },
        h('h2', {}, t('adminTimeline')),
        h('span', { class: 'hint' }, t('adminTimelineHint'))),
      legend(day)),
    scroller);
}

function row(label, content, height, className) {
  return h('div', { class: 'tl-row ' + (className || '') },
    h('div', { class: 'tl-label' }, label),
    h('div', { class: 'tl-track', style: `height: ${height}px` }, content));
}

function legend(day) {
  return h('div', { class: 'tl-legend' },
    day.checkinApplies ? [
      h('span', {}, h('span', { class: 'dot dot-in' }), t('adminLegendIn')),
      h('span', {}, h('span', { class: 'dot dot-out' }), t('adminLegendOut')),
    ] : null,
    day.isToday ? h('span', {}, h('span', { class: 'legend-now' }), t('adminLegendNow')) : null,
    h('span', {}, t('adminLegendLeader')),
    h('span', {}, h('span', { class: 'legend-unavailable' }), t('adminLegendUnavailable')));
}

function hourLabels(range) {
  const labels = [];
  for (let hour = range.start; hour < range.end; hour++) {
    labels.push(h('span', { class: 'tl-hour', style: `left: ${(hour - range.start) * HOUR_PX + 4}px` },
      String(hour).padStart(2, '0') + ':00'));
  }
  return labels;
}

function shiftBars(shifts, x) {
  return shifts.map((s, i) => h('div', {
    class: 'tl-shift' + (i % 2 ? ' tl-shift-alt' : ''),
    style: `left: ${x(s.start)}px; width: ${x(s.end) - x(s.start) - 4}px`,
  }, `${s.name} ${s.start}–${s.end}`));
}

/** 主要活動：單一時間畫成標記；有結束時間（13:00～22:00）的畫成一整段。 */
function eventMarks(events, x) {
  return events.filter((ev) => ev.time).map((ev) => h('span', {
    class: 'tl-event' + (ev.end ? ' tl-event-range' : ''),
    style: `left: ${x(ev.time)}px` + (ev.end ? `; width: ${x(ev.end) - x(ev.time)}px` : ''),
  }, ev.end ? `${ev.time}–${ev.end} ${ev.text}` : `${ev.time} ${ev.text}`));
}

/**
 * 一個人的一項任務。顏色＝組別、★＝組長、圓點＝簽到、紅色虛線框＝那班沒空。
 * 點了進入重新指派（網址帶著日期和班次，排班畫面會切到那一班）。
 */
function personBar(b, x, shifts, checkinApplies, date) {
  const task = b.task;
  const [color, bg] = GROUP_COLORS[task.group] || NO_GROUP;
  const left = x(task.start);
  const width = Math.max(x(task.end) - left, 24);
  const top = b.lane * LANE_H + 6;
  const shift = shifts.find((s) => s.name === task.shift);
  const fullShift = shift && shift.start === task.start && shift.end === task.end;

  const content = [
    checkinApplies ? h('span', { class: 'dot ' + (task.checkedIn ? 'dot-in' : 'dot-out') }) : null,
    h('span', {}, task.name),
    task.group ? h('span', { class: 'tl-group', style: `color: ${color}` }, task.group + (task.isLeader ? '★' : '')) : null,
    fullShift ? null : h('span', { class: 'tl-time' }, `${task.start}–${task.end}`),
    task.available ? null : h('span', { class: 'tl-unavailable' }, t('adminUnavailable')),
  ];
  const label = [task.name, task.group ? task.group + (task.isLeader ? '★' : '') : '', `${task.start}–${task.end}`]
    .filter(Boolean).join(' ') + (task.available ? '' : '，' + t('adminLegendUnavailable'));

  const style = `left: ${left}px; top: ${top}px; width: ${width}px; --bar-c: ${color}; --bar-bg: ${bg}`;
  const cls = 'tl-bar' + (task.available ? '' : ' tl-bar-unavailable');
  const href = `#/admin/schedule/edit/${task.id}?` + new URLSearchParams({ date, shift: task.shift }).toString();
  if (width >= SHORT_BAR_PX) {
    return h('a', { class: cls, style, href, 'aria-label': label }, content);
  }
  return [
    h('a', { class: cls, style, href, 'aria-label': label }),
    h('span', { class: 'tl-outside' + (task.available ? '' : ' tl-outside-unavailable'), style: `left: ${left + width + 6}px; top: ${top}px`, 'aria-hidden': 'true' }, content),
  ];
}

/** 把同一列的色塊分到不重疊的道上（先開始的先排，放進第一個空著的道）。 */
function laneLayout(tasks) {
  const laneEnds = [];
  return tasks.slice()
    .sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name))
    .map((task) => {
      let lane = laneEnds.findIndex((end) => end <= task.start);
      if (lane === -1) { lane = laneEnds.length; laneEnds.push(''); }
      laneEnds[lane] = task.end;
      return { task, lane };
    });
}

/** 時間軸的起訖（整點）：涵蓋當天所有班次、任務和主要活動。 */
function hourRange(day, shifts) {
  const times = []
    .concat(shifts.flatMap((s) => [s.start, s.end]))
    .concat(day.tasks.flatMap((x) => [x.start, x.end]))
    .concat(day.events.flatMap((ev) => [ev.time, ev.end]))
    .filter(Boolean)
    .map(minutes);
  if (times.length === 0) return { start: 9, end: 22 };
  return { start: Math.floor(Math.min(...times) / 60), end: Math.ceil(Math.max(...times) / 60) };
}

function minutes(time) {
  const [hh, mm] = time.split(':').map(Number);
  return hh * 60 + mm;
}

/** 「12/4（五）」→「12/4」 */
function shortDate(date) {
  const m = date.match(/\d{1,2}\/\d{1,2}/);
  return m ? m[0] : date;
}
