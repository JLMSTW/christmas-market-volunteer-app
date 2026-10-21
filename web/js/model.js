// 從後端資料算出畫面要用的東西（今天是第幾天、下一項任務等）。

/** 今天是活動第幾天（0 起算）；不是活動日回傳 -1。 */
export function todayIndex(days) {
  return days.findIndex((d) => d.isToday);
}

/** 「我的任務」預設顯示哪一天：今天 > 第一個有排班的日子 > 第 1 天。 */
export function defaultDayIndex(days) {
  const today = todayIndex(days);
  if (today !== -1) return today;
  const first = days.findIndex((d) => d.tasks.length > 0);
  return first !== -1 ? first : 0;
}

/** 現在時間，格式 HH:MM，跟任務的 start / end 同格式可以直接比較。 */
export function nowTime() {
  const d = new Date();
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

/**
 * 今天的任務裡，現在進行中或下一項。
 * 回傳 { index, task, isNow }，今天都結束了回傳 null。
 */
export function currentOrNextTask(tasks) {
  const now = nowTime();
  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    if (task.end > now) return { index: i, task, isNow: task.start <= now };
  }
  return null;
}

/** 某一天出現的班次（依「設定」的順序）。 */
export function shiftsOfDay(day, shifts) {
  const names = new Set(day.tasks.map((x) => x.shift));
  return shifts.map((s) => s.name).filter((name) => names.has(name))
    .concat([...names].filter((name) => !shifts.some((s) => s.name === name)));
}

/** 「資訊」裡屬於某一天的項目（日期空白＝每天）。 */
export function infoForDay(info, type, date) {
  return info
    .filter((i) => i.type === type && (!i.date || i.date === date))
    .sort((a, b) => a.time.localeCompare(b.time));
}

export function timeRange(task) {
  return task.start + '–' + task.end;
}
