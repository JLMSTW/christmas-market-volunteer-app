/**
 * 管理：總覽的「出勤狀況」。選一天一班，看這班的人簽到、志工須知、任務確認的情況。
 */
function adminAttendance_(date, shift) {
  const settings = getSettings_();
  const dayIndex = settings.days.indexOf(date);
  if (dayIndex === -1 || !settings.shifts.some(function (s) { return s.name === shift; })) {
    throw new AppError_('bad_request');
  }

  const schedule = readSchedule_();
  const jobsByName = getJobsByName_();
  const phones = {};
  readTable_(SHEET.volunteers).forEach(function (v) { phones[v['姓名']] = v['手機']; });

  // 這班有排到的人，依排班總表的順序
  const names = [];
  schedule.forEach(function (r) {
    if (r['日期'] === date && r['班次'] === shift && r['志工'] && names.indexOf(r['志工']) === -1) names.push(r['志工']);
  });

  const checkins = readTable_(SHEET.checkins).filter(function (r) { return r['日期'] === date && r['簽到時間']; });
  const confirmations = readTable_(SHEET.confirmations);

  // 簽到只對今天和已經過去的活動日有意義（活動前看第 3 天，不會有人簽到）
  const todayIndex = settings.days.indexOf(todayLabel_(settings));
  const checkinApplies = todayIndex !== -1 && dayIndex <= todayIndex;

  const people = names.map(function (name) {
    const mine = schedule.filter(function (r) { return r['志工'] === name; });
    const shiftRows = mine.filter(function (r) { return r['日期'] === date && r['班次'] === shift; });
    const leaderRow = shiftRows.filter(function (r) { return r['組別'].indexOf('★') !== -1; })[0];
    const group = (leaderRow || shiftRows[0])['組別'];

    const conf = confirmations.filter(function (r) { return r['志工'] === name; });
    const notice = findConfirmation_(conf, ITEM.notice, '');
    const taskConf = findConfirmation_(conf, ITEM.tasks, date);
    let taskStatus = 'none';
    if (taskConf && taskConf['確認時間']) {
      taskStatus = taskConf['任務摘要'] === taskDigest_(tasksOfDay_(mine, date, jobsByName)) ? 'confirmed' : 'updated';
    }

    return {
      name: name,
      phone: phones[name] || '',
      group: group.replace('★', ''),
      isLeader: group.indexOf('★') !== -1,
      checkedIn: checkins.some(function (r) { return r['志工'] === name; }),
      noticeConfirmed: Boolean(notice && notice['確認時間']),
      taskStatus: taskStatus,
    };
  });

  return {
    date: date,
    shift: shift,
    checkinApplies: checkinApplies,
    people: people,
    available: availableUnscheduled_(date, shift, names),
  };
}

/**
 * 管理：總覽的「全天場景」。一天裡每個人每項任務，加上簽到、是否有空、主要活動。
 * 「現在誰在哪裡」和時間軸都由前端依這份資料畫出來。
 */
function adminDay_(date) {
  const settings = getSettings_();
  const dayIndex = settings.days.indexOf(date);
  if (dayIndex === -1) throw new AppError_('bad_request');

  const jobs = readTable_(SHEET.jobs);
  const jobsByName = {};
  jobs.forEach(function (j) { jobsByName[j['工作名稱']] = j; });
  const availability = {};
  readTable_(SHEET.availability).forEach(function (r) { availability[r['姓名']] = r; });
  const checkedIn = {};
  readTable_(SHEET.checkins).forEach(function (r) {
    if (r['日期'] === date && r['簽到時間']) checkedIn[r['志工']] = true;
  });

  const todayIndex = settings.days.indexOf(todayLabel_(settings));
  const tasks = readSchedule_()
    .filter(function (r) { return r['日期'] === date && r['志工'] && r['工作']; })
    .map(function (r) {
      const t = toTask_(r, jobsByName[r['工作']]);
      const avail = availability[r['志工']];
      return {
        id: r._row,
        name: r['志工'],
        shift: t.shift,
        group: t.group,
        isLeader: t.isLeader,
        job: t.job,
        start: t.start,
        end: t.end,
        location: t.location,
        available: Boolean(avail && avail[date + t.shift] === '✓'),
        checkedIn: Boolean(checkedIn[r['志工']]),
      };
    });

  // 工作依「工作說明」的順序；排班總表有但說明沒寫的工作放最後
  const jobOrder = jobs.map(function (j) { return j['工作名稱']; });
  tasks.forEach(function (t) { if (jobOrder.indexOf(t.job) === -1) jobOrder.push(t.job); });
  const usedJobs = jobOrder
    .filter(function (name) { return tasks.some(function (t) { return t.job === name; }); })
    .map(function (name) { return { name: name, location: (jobsByName[name] || {})['地點'] || '' }; });

  return {
    date: date,
    isToday: dayIndex === todayIndex,
    checkinApplies: todayIndex !== -1 && dayIndex <= todayIndex,
    tasks: tasks,
    jobs: usedJobs,
    events: getInfo_()
      .filter(function (i) { return i.type === 'event' && (!i.date || i.date === date); })
      .map(function (i) { return { time: i.time, end: i.end, text: i.text }; }),
  };
}

/** 「可出勤」打 ✓ 但這班沒排到的人。欄位名稱是「12/3（四）早班」這種格式。 */
function availableUnscheduled_(date, shift, scheduledNames) {
  const column = date + shift;
  return readTable_(SHEET.availability)
    .filter(function (r) { return r['姓名'] && r[column] === '✓' && scheduledNames.indexOf(r['姓名']) === -1; })
    .map(function (r) { return r['姓名']; });
}

/** 總覽預設顯示哪一天哪一班：活動日用今天和現在的班次，否則第 1 天第 1 班。 */
function defaultSlot_(settings) {
  const today = todayLabel_(settings);
  const date = today || settings.days[0];
  const now = nowText_('HH:mm');
  const current = settings.shifts.filter(function (s) { return now < s.end; })[0];
  const shift = today && current ? current.name : (today ? settings.shifts[settings.shifts.length - 1] : settings.shifts[0]).name;
  return { date: date, shift: shift };
}
