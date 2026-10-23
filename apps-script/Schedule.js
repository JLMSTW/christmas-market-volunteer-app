/**
 * 管理：排班與重新指派。App 直接改「排班總表」。
 *
 * 只寫這幾欄，「地點（自動）」「檢查（自動）」「系統用」等公式欄完全不碰。
 * 移除任務時只清空這幾欄，不刪整列，公式會留著給下次用。
 */
const SCHEDULE_FIELDS = ['日期', '班次', '組別', '志工', '工作', '開始', '結束', '特殊事項'];

/** 一班的排班資料，給排班畫面和重新指派畫面用。 */
function adminSchedule_(date, shift) {
  const settings = getSettings_();
  const schedule = readSchedule_();
  const availability = {};
  readTable_(SHEET.availability).forEach(function (r) { availability[r['姓名']] = r; });
  const column = date + shift;

  const rows = schedule
    .filter(function (r) { return r['日期'] === date && r['班次'] === shift; })
    .map(function (r) {
      const t = toTask_(r, null);
      return {
        id: r._row,
        name: r['志工'],
        job: t.job,
        start: t.start,
        end: t.end,
        group: t.group,
        isLeader: t.isLeader,
        note: t.note,
        available: Boolean(availability[r['志工']] && availability[r['志工']][column] === '✓'),
      };
    });

  // 換人時要用：每個志工這班有沒有空、這天已經排了什麼（判斷時間重疊）
  const volunteers = readTable_(SHEET.volunteers).map(function (v) {
    const name = v['姓名'];
    return {
      name: name,
      available: Boolean(availability[name] && availability[name][column] === '✓'),
      tasks: schedule
        .filter(function (r) { return r['志工'] === name && r['日期'] === date; })
        .map(function (r) { return { id: r._row, shift: r['班次'], job: r['工作'], start: padTime_(r['開始']), end: padTime_(r['結束']) }; }),
    };
  });

  const jobs = readTable_(SHEET.jobs).map(function (j) {
    return { name: j['工作名稱'], location: j['地點'] || '', needed: Number(j['每班需要人數']) || 0 };
  });

  const shiftInfo = settings.shifts.filter(function (s) { return s.name === shift; })[0];
  return { date: date, shift: shift, shiftStart: shiftInfo.start, shiftEnd: shiftInfo.end, rows: rows, volunteers: volunteers, jobs: jobs };
}

// ---- 寫入 ----

/** 加一項任務。寫進第一個空著的列（保留那一列的公式）；都滿了才加在最後。 */
function scheduleAdd_(task) {
  const fields = validateTask_(task);
  withLock_(function () {
    const empty = readTable_(SHEET.schedule).filter(function (r) {
      return !r['志工'] && !r['日期'] && !r['工作'];
    })[0];
    if (empty) updateRecord_(SHEET.schedule, empty._row, fields);
    else appendRecord_(SHEET.schedule, fields);
  });
}

/**
 * 修改一項任務。expect 是畫面上看到的內容（志工、日期、班次、工作），
 * 跟 Sheets 對不上時（有人同時改了）就停下來，不會蓋掉別人的修改。
 * applyToGroup：工作和時間的修改，同一天同一班同一組的人一起改。
 */
function scheduleUpdate_(id, expect, task, applyToGroup) {
  const fields = validateTask_(task);
  withLock_(function () {
    const row = requireScheduleRow_(id, expect);
    updateRecord_(SHEET.schedule, row._row, fields);

    const group = String(row['組別'] || '').replace('★', '');
    if (applyToGroup && group) {
      readTable_(SHEET.schedule).forEach(function (r) {
        if (r._row === row._row) return;
        if (r['日期'] === row['日期'] && r['班次'] === row['班次'] && String(r['組別']).replace('★', '') === group && r['志工']) {
          updateRecord_(SHEET.schedule, r._row, { '工作': fields['工作'], '開始': fields['開始'], '結束': fields['結束'] });
        }
      });
    }
  });
}

/** 移除一項任務：清空輸入的欄位，保留公式。 */
function scheduleRemove_(id, expect) {
  withLock_(function () {
    const row = requireScheduleRow_(id, expect);
    const blank = {};
    SCHEDULE_FIELDS.forEach(function (f) { blank[f] = ''; });
    updateRecord_(SHEET.schedule, row._row, blank);
  });
}

function requireScheduleRow_(id, expect) {
  const row = readTable_(SHEET.schedule).filter(function (r) { return r._row === Number(id); })[0];
  expect = expect || {};
  if (!row || row['志工'] !== expect.name || row['日期'] !== expect.date ||
      row['班次'] !== expect.shift || row['工作'] !== expect.job) {
    throw new AppError_('schedule_changed');
  }
  return row;
}

/** 檢查並轉成「排班總表」的欄位。日期、班次、志工、工作都要是存在的。 */
function validateTask_(task) {
  task = task || {};
  const settings = getSettings_();
  const shift = settings.shifts.filter(function (s) { return s.name === task.shift; })[0];
  if (settings.days.indexOf(task.date) === -1 || !shift) throw new AppError_('bad_request');
  if (!findVolunteer_(task.name)) throw new AppError_('bad_request');
  if (!getJobsByName_()[task.job]) throw new AppError_('bad_request');
  if (task.group && !/^[A-Z]★?$/.test(task.group)) throw new AppError_('bad_request');

  const start = padTime_(task.start) || shift.start;
  const end = padTime_(task.end) || shift.end;
  if (end <= start) throw new AppError_('bad_time');

  return {
    '日期': task.date,
    '班次': task.shift,
    '組別': task.group || '',
    '志工': task.name,
    '工作': task.job,
    '開始': start,
    '結束': end,
    '特殊事項': String(task.note || '').trim().slice(0, 500),
  };
}
