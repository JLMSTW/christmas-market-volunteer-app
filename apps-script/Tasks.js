/**
 * 我的任務：只回傳登入者自己在「排班總表」的列，依日期分組。
 * 工作的地點、說明、注意事項、負責人依工作名稱從「工作說明」帶出。
 */
function getMyTasks_(user) {
  const settings = getSettings_();
  const rows = readSchedule_().filter(function (r) { return r['志工'] === user.name; });
  const jobsByName = getJobsByName_();

  const days = settings.days.map(function (day) {
    return { date: day, isToday: isToday_(day), tasks: tasksOfDay_(rows, day, jobsByName) };
  });

  return { days: days };
}

/**
 * 某人某一天的任務（rows 已經篩成這個人的列），依開始時間排序。
 * 任務確認的摘要用這個順序算，所以志工端和管理端都要經過這裡。
 */
function tasksOfDay_(rows, day, jobsByName) {
  return rows
    .filter(function (r) { return r['日期'] === day; })
    .map(function (r) { return toTask_(r, jobsByName[r['工作']]); })
    .sort(function (a, b) { return a.start.localeCompare(b.start); });
}

/**
 * 讀「排班總表」，志工端和管理端都經過這裡，看到的才會一致：
 * - 志工、日期、班次、工作有空白的列不算任務（還沒排完）
 * - 開始或結束沒填時，用「設定」裡那個班次的時間
 */
function readSchedule_() {
  const shifts = {};
  getSettings_().shifts.forEach(function (s) { shifts[s.name] = s; });
  return readTable_(SHEET.schedule)
    .filter(function (r) { return r['志工'] && r['日期'] && r['班次'] && r['工作']; })
    .map(function (r) {
      const shift = shifts[r['班次']] || {};
      return Object.assign({}, r, {
        '開始': r['開始'] || shift.start || '',
        '結束': r['結束'] || shift.end || '',
      });
    });
}

function getJobsByName_() {
  const jobsByName = {};
  readTable_(SHEET.jobs).forEach(function (j) { jobsByName[j['工作名稱']] = j; });
  return jobsByName;
}

function toTask_(row, job) {
  job = job || {};
  const group = row['組別'] || '';
  return {
    date: row['日期'],
    shift: row['班次'],
    group: group.replace('★', ''),
    isLeader: group.indexOf('★') !== -1,
    job: row['工作'],
    start: padTime_(row['開始']),
    end: padTime_(row['結束']),
    location: job['地點'] || '',
    note: row['特殊事項'] || '',
    description: job['工作說明'] || '',
    caution: job['注意事項'] || '',
    contactName: job['現場負責人'] || '',
    contactPhone: job['負責人電話'] || '',
    imageUrl: job['圖片連結'] || '',
  };
}

/** 「9:00」補成「09:00」，排序和顯示才一致。 */
function padTime_(time) {
  const m = String(time || '').match(/^(\d{1,2}):(\d{2})/);
  return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
}
