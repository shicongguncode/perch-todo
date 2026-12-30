import { describe, expect, it } from 'vitest'
import {
  clampHoverCloseDelayMs,
  clampHoverOpenDelayMs,
  clampOpacity,
  clampPomodoroMinutes,
  collectPastReminderKeys,
  computeAlarmProgressionMultiplier,
  computeEffectiveCardAlpha,
  computeEffectiveSurfaceOpacity,
  computeFocusStats,
  extractInlineTags,
  findAutoArchivableIds,
  findDueReminders,
  formatDueBadge,
  formatDurationShort,
  formatTodoReminderSummary,
  getCapsuleIdleSummary,
  isTimePassedToday,
  isTodoInTodayFocus,
  isTodoOverdue,
  normalizeMinutesInput,
  normalizeOpenTriggerMode,
  normalizePomodoroAlarmMode,
  normalizeSoundPreset,
  normalizeSoundVolume,
  normalizeTimeInput,
  resolveDateForSelectedTime,
  settleFocusSession,
  shouldScheduleAutoHideOnLeave,
  shouldTriggerReminder,
  sortActiveTodos,
  type AutoHideGuardState
} from '../domain'
import {
  DEFAULT_SETTINGS,
  POMODORO_ALARM_REPEAT_INTERVAL_MS,
  SOUND_PRESETS,
  type FocusSessionRecord,
  type TodoItem
} from '../types'

function makeTodo(overrides: Partial<TodoItem> = {}): TodoItem {
  return {
    id: 'todo-1',
    title: '测试任务',
    priority: 'normal',
    tags: [],
    isMyDay: false,
    dueDate: null,
    dueTime: null,
    reminderOffsets: [15],
    customReminders: [],
    snoozedUntil: null,
    remindedForKey: null,
    remindedKeys: [],
    completed: false,
    completedAt: null,
    archived: false,
    archivedAt: null,
    pomodoroCount: 0,
    focusSeconds: 0,
    createdAt: '2026-06-15T08:00:00.000Z',
    updatedAt: '2026-06-15T08:00:00.000Z',
    ...overrides
  }
}

describe('multi-point due reminders (DingTalk style)', () => {
  const baseSettings = {
    defaultDailyReminderTime: '09:00'
  }

  it('triggers at exact dueDate + dueTime with offset 0 and stays idempotent once reminded', () => {
    const todo = makeTodo({
      dueDate: '2026-06-15',
      dueTime: '14:30',
      reminderOffsets: [0]
    })

    expect(shouldTriggerReminder(todo, baseSettings, new Date(2026, 5, 15, 14, 29, 59)).shouldTrigger).toBe(
      false
    )

    const exact = shouldTriggerReminder(todo, baseSettings, new Date(2026, 5, 15, 14, 30, 0))
    expect(exact.shouldTrigger).toBe(true)
    expect(exact.reminderKey).toBe('due:2026-06-15T14:30-off0')
    expect(exact.reminderLabel).toBe('截止时')

    const alreadyReminded = shouldTriggerReminder(
      { ...todo, remindedKeys: [exact.reminderKey!] },
      baseSettings,
      new Date(2026, 5, 15, 14, 35, 0)
    )
    expect(alreadyReminded.shouldTrigger).toBe(false)
  })

  it('supports multiple offsets (1 day + 1 hour + 15 min) firing independently in order', () => {
    const todo = makeTodo({
      dueDate: '2026-06-16',
      dueTime: '18:00',
      reminderOffsets: [15, 60, 1440]
    })

    // 截止前 1 天：6月15日 18:00
    const hit1Day = findDueReminders(todo, baseSettings, new Date(2026, 5, 15, 18, 0, 0))
    expect(hit1Day).toHaveLength(1)
    expect(hit1Day[0].label).toBe('截止前 1 天')

    // 确认第一个点后，6月16日 17:00 触发截止前 1 小时
    const after1Day = { ...todo, remindedKeys: [hit1Day[0].key] }
    expect(findDueReminders(after1Day, baseSettings, new Date(2026, 5, 16, 16, 59, 0))).toHaveLength(0)

    const hit1Hour = findDueReminders(after1Day, baseSettings, new Date(2026, 5, 16, 17, 0, 0))
    expect(hit1Hour).toHaveLength(1)
    expect(hit1Hour[0].label).toBe('截止前 1 小时')

    // 确认第二个点后，6月16日 17:45 触发截止前 15 分钟
    const after1Hour = { ...todo, remindedKeys: [hit1Day[0].key, hit1Hour[0].key] }
    const hit15Min = findDueReminders(after1Hour, baseSettings, new Date(2026, 5, 16, 17, 45, 0))
    expect(hit15Min).toHaveLength(1)
    expect(hit15Min[0].label).toBe('截止前 15 分钟')
  })

  it('falls back to defaultDailyReminderTime when dueTime is null', () => {
    const todo = makeTodo({
      dueDate: '2026-06-16',
      dueTime: null,
      reminderOffsets: [15, 1440]
    })
    const settings = { defaultDailyReminderTime: '09:30' }

    // 提前 1 天 -> 6月15日 09:30
    expect(findDueReminders(todo, settings, new Date(2026, 5, 15, 9, 29)).length).toBe(0)
    const dayBefore = findDueReminders(todo, settings, new Date(2026, 5, 15, 9, 30))
    expect(dayBefore).toHaveLength(1)
    expect(dayBefore[0].label).toBe('截止前 1 天')

    // 提前 15 分钟 -> 6月16日 09:15
    const afterDayBefore = { ...todo, remindedKeys: [dayBefore[0].key] }
    const minsBefore = findDueReminders(afterDayBefore, settings, new Date(2026, 5, 16, 9, 15))
    expect(minsBefore).toHaveLength(1)
    expect(minsBefore[0].label).toBe('截止前 15 分钟')
  })

  it('supports custom absolute reminders even without dueDate', () => {
    const todo = makeTodo({
      dueDate: null,
      dueTime: null,
      reminderOffsets: [],
      customReminders: ['2026-06-15T15:20']
    })

    expect(findDueReminders(todo, baseSettings, new Date(2026, 5, 15, 15, 19))).toHaveLength(0)
    const hits = findDueReminders(todo, baseSettings, new Date(2026, 5, 15, 15, 20))
    expect(hits).toHaveLength(1)
    expect(hits[0].key).toBe('custom:2026-06-15T15:20')
    expect(hits[0].label).toBe('指定提醒 06-15 15:20')
  })

  it('skips already-past reminder points at creation time while keeping future points armed', () => {
    // 当前 11:40 创建今天 12:00 截止、勾了提前1天 + 提前15分（11:45）的任务
    const createdAt = new Date(2026, 5, 15, 11, 40, 0)
    const todo = makeTodo({
      dueDate: '2026-06-15',
      dueTime: '12:00',
      reminderOffsets: [15, 1440]
    })

    const pastKeys = collectPastReminderKeys(todo, baseSettings, createdAt)
    expect(pastKeys).toEqual(['due:2026-06-15T12:00-off1440'])

    const armedTodo = { ...todo, remindedKeys: pastKeys }
    // 刚创建 10 秒后不误弹窗
    expect(findDueReminders(armedTodo, baseSettings, new Date(2026, 5, 15, 11, 40, 10))).toHaveLength(0)
    // 到达 11:45 正常触发截止前 15 分钟
    const hit = findDueReminders(armedTodo, baseSettings, new Date(2026, 5, 15, 11, 45, 0))
    expect(hit).toHaveLength(1)
    expect(hit[0].label).toBe('截止前 15 分钟')
  })

  it('honors snooze without blocking later scheduled reminder points', () => {
    const snoozeTarget = new Date(2026, 5, 15, 17, 15, 0).toISOString()
    const todo = makeTodo({
      dueDate: '2026-06-15',
      dueTime: '18:00',
      reminderOffsets: [15, 60],
      snoozedUntil: snoozeTarget,
      remindedKeys: ['due:2026-06-15T18:00-off60']
    })

    // 延后期间不触发
    expect(findDueReminders(todo, baseSettings, new Date(2026, 5, 15, 17, 10, 0))).toHaveLength(0)

    // 17:15 触发延后提醒
    const snoozeHit = findDueReminders(todo, baseSettings, new Date(2026, 5, 15, 17, 15, 0))
    expect(snoozeHit).toHaveLength(1)
    expect(snoozeHit[0].kind).toBe('snooze')

    // 延后确认后，17:45 仍照常触发截止前 15 分钟
    const afterSnooze = {
      ...todo,
      remindedKeys: [...todo.remindedKeys, snoozeHit[0].key]
    }
    const nextHit = findDueReminders(afterSnooze, baseSettings, new Date(2026, 5, 15, 17, 45, 0))
    expect(nextHit).toHaveLength(1)
    expect(nextHit[0].label).toBe('截止前 15 分钟')
  })

  it('never triggers for completed, archived, or reminder-disabled todos', () => {
    const now = new Date(2026, 5, 15, 15, 0)
    const completed = makeTodo({ dueDate: '2026-06-15', dueTime: '14:00', completed: true })
    const archived = makeTodo({ dueDate: '2026-06-15', dueTime: '14:00', archived: true })
    const disabled = makeTodo({
      dueDate: '2026-06-15',
      dueTime: '14:00',
      reminderOffsets: [],
      customReminders: []
    })

    expect(findDueReminders(completed, baseSettings, now)).toHaveLength(0)
    expect(findDueReminders(archived, baseSettings, now)).toHaveLength(0)
    expect(findDueReminders(disabled, baseSettings, now)).toHaveLength(0)
  })

  it('formats concise reminder summary badges for 0, 1, and multiple reminders', () => {
    const now = new Date(2026, 5, 15, 10, 0)
    expect(
      formatTodoReminderSummary({ dueDate: '2026-06-15', reminderOffsets: [], customReminders: [] }, now)
        .text
    ).toBeNull()
    expect(
      formatTodoReminderSummary({ dueDate: '2026-06-15', reminderOffsets: [15], customReminders: [] }, now)
        .text
    ).toBe('提前15分')
    expect(
      formatTodoReminderSummary(
        { dueDate: '2026-06-15', reminderOffsets: [15, 1440], customReminders: [] },
        now
      ).text
    ).toBe('2个提醒')
    expect(
      formatTodoReminderSummary(
        { dueDate: null, reminderOffsets: [15], customReminders: ['2026-06-15T16:00'] },
        now
      ).text
    ).toBe('今天 16:00')
  })
})

describe('findAutoArchivableIds', () => {
  it('only selects unarchived todos completed before current local day', () => {
    const now = new Date(2026, 5, 16, 0, 5, 0)
    const todos = [
      makeTodo({
        id: 'yesterday-done',
        completed: true,
        completedAt: new Date(2026, 5, 15, 23, 50, 0).toISOString()
      }),
      makeTodo({
        id: 'today-done',
        completed: true,
        completedAt: new Date(2026, 5, 16, 0, 1, 0).toISOString()
      }),
      makeTodo({
        id: 'already-archived',
        completed: true,
        archived: true,
        completedAt: new Date(2026, 5, 14, 12, 0, 0).toISOString()
      }),
      makeTodo({
        id: 'still-active',
        completed: false,
        completedAt: null
      })
    ]

    expect(findAutoArchivableIds(todos, now)).toEqual(['yesterday-done'])
  })
})

describe('settleFocusSession', () => {
  it('ignores sessions shorter than 60 seconds', () => {
    expect(settleFocusSession(45, false)).toEqual({
      shouldRecord: false,
      recordedSeconds: 0,
      pomodoroDelta: 0
    })
    expect(settleFocusSession(59, true)).toEqual({
      shouldRecord: false,
      recordedSeconds: 0,
      pomodoroDelta: 0
    })
  })

  it('records actual seconds without full pomodoro on early finish (>= 60s)', () => {
    expect(settleFocusSession(600, false)).toEqual({
      shouldRecord: true,
      recordedSeconds: 600,
      pomodoroDelta: 0
    })
  })

  it('records actual seconds and +1 pomodoro on full natural completion', () => {
    expect(settleFocusSession(1500, true)).toEqual({
      shouldRecord: true,
      recordedSeconds: 1500,
      pomodoroDelta: 1
    })
  })
})

describe('extractInlineTags', () => {
  it('extracts deduplicated Chinese and English tags and cleans title', () => {
    expect(extractInlineTags('#工作 写周报 #紧急 #工作')).toEqual({
      title: '写周报',
      tags: ['工作', '紧急']
    })

    expect(extractInlineTags('周五交房租 #生活 #finance-2026')).toEqual({
      title: '周五交房租',
      tags: ['生活', 'finance-2026']
    })
  })
})

describe('computeFocusStats', () => {
  it('aggregates today, current week, and last 7 days buckets accurately', () => {
    const now = new Date(2026, 5, 17, 15, 0, 0)
    const sessions: FocusSessionRecord[] = [
      {
        id: 's1',
        taskId: 't1',
        taskTitleSnapshot: '任务A',
        startedAt: new Date(2026, 5, 17, 9, 0).toISOString(),
        endedAt: new Date(2026, 5, 17, 9, 25).toISOString(),
        durationSeconds: 1500,
        completedFullPomodoro: true
      },
      {
        id: 's2',
        taskId: 't1',
        taskTitleSnapshot: '任务A',
        startedAt: new Date(2026, 5, 17, 10, 0).toISOString(),
        endedAt: new Date(2026, 5, 17, 10, 10).toISOString(),
        durationSeconds: 600,
        completedFullPomodoro: false
      },
      {
        id: 's3',
        taskId: null,
        taskTitleSnapshot: '自由专注',
        startedAt: new Date(2026, 5, 15, 14, 0).toISOString(),
        endedAt: new Date(2026, 5, 15, 14, 25).toISOString(),
        durationSeconds: 1500,
        completedFullPomodoro: true
      },
      {
        id: 's4',
        taskId: null,
        taskTitleSnapshot: '上周任务',
        startedAt: new Date(2026, 5, 13, 14, 0).toISOString(),
        endedAt: new Date(2026, 5, 13, 14, 25).toISOString(),
        durationSeconds: 1500,
        completedFullPomodoro: true
      }
    ]

    const stats = computeFocusStats(sessions, now)
    expect(stats.todayPomodoros).toBe(1)
    expect(stats.todaySeconds).toBe(2100)
    expect(stats.todayMinutes).toBe(35)
    expect(stats.weekPomodoros).toBe(2)
    expect(stats.weekSeconds).toBe(3600)
    expect(stats.weekMinutes).toBe(60)
    expect(stats.last7Days).toHaveLength(7)
    expect(stats.last7Days[6].date).toBe('2026-06-17')
    expect(stats.last7Days[6].totalMinutes).toBe(35)
    expect(stats.last7Days[2].date).toBe('2026-06-13')
    expect(stats.last7Days[2].totalMinutes).toBe(25)
  })
})

describe('capsule summary & overdue helpers', () => {
  it('picks overdue or earliest due-today task for idle capsule display', () => {
    const now = new Date(2026, 5, 17, 11, 0, 0)
    const todos = [
      makeTodo({ id: 't1', title: '晚间任务', dueDate: '2026-06-17', dueTime: '18:00' }),
      makeTodo({ id: 't2', title: '已逾期任务', dueDate: '2026-06-17', dueTime: '09:30' }),
      makeTodo({ id: 't3', title: '普通今日聚焦', isMyDay: true })
    ]

    expect(isTodoOverdue(todos[1], now)).toBe(true)
    expect(isTodoOverdue(todos[0], now)).toBe(false)

    const summary = getCapsuleIdleSummary(todos, now)
    expect(summary.urgentTodo?.id).toBe('t2')
    expect(summary.urgentIsOverdue).toBe(true)
    expect(summary.todayActiveCount).toBe(3)
    expect(summary.overdueCount).toBe(1)
    expect(formatDueBadge('2026-06-17', '18:00', now)).toBe('今天 18:00')
  })

  it('orders overdue first, then due datetime, then priority, and formats durations cleanly', () => {
    const now = new Date(2026, 5, 17, 11, 0, 0)
    const todos = [
      makeTodo({ id: 'normal-nodue', priority: 'normal', isMyDay: true }),
      makeTodo({ id: 'high-nodue', priority: 'high', isMyDay: true }),
      makeTodo({ id: 'due-later', dueDate: '2026-06-17', dueTime: '19:00', priority: 'normal' }),
      makeTodo({ id: 'overdue', dueDate: '2026-06-16', dueTime: '10:00', priority: 'normal' }),
      makeTodo({ id: 'future', dueDate: '2026-06-20', priority: 'high', isMyDay: false })
    ]

    expect(isTodoInTodayFocus(todos[4], now)).toBe(false)
    expect(isTodoInTodayFocus(todos[3], now)).toBe(true)

    const sortedIds = sortActiveTodos(todos.slice(0, 4), now).map((t) => t.id)
    expect(sortedIds).toEqual(['overdue', 'due-later', 'high-nodue', 'normal-nodue'])

    expect(formatDurationShort(600)).toBe('10m')
    expect(formatDurationShort(3600)).toBe('1h')
    expect(formatDurationShort(4500)).toBe('1h 15m')
  })
})

describe('floating behavior settings & smart auto-hide guards', () => {
  const baseGuard: AutoHideGuardState = {
    pinned: false,
    autoHideOnMouseLeave: true,
    pointerEnteredPanel: true,
    isDragging: false,
    isPointerButtonDown: false,
    hasQuickAddDraft: false,
    isInlineEditing: false,
    isRecordingShortcut: false,
    hasOpenPopover: false,
    hasNativePickerFocus: false
  }

  it('normalizes open trigger mode and clamps hover open/close delays to 50ms steps', () => {
    expect(normalizeOpenTriggerMode('click')).toBe('click')
    expect(normalizeOpenTriggerMode('hover')).toBe('hover')
    expect(normalizeOpenTriggerMode('invalid')).toBe('hover')

    expect(clampHoverOpenDelayMs(-50)).toBe(0)
    expect(clampHoverOpenDelayMs(0)).toBe(0)
    expect(clampHoverOpenDelayMs(126)).toBe(150)
    expect(clampHoverOpenDelayMs(1500)).toBe(1000)
    expect(clampHoverOpenDelayMs(undefined)).toBe(150)

    expect(clampHoverCloseDelayMs(20)).toBe(100)
    expect(clampHoverCloseDelayMs(525)).toBe(550)
    expect(clampHoverCloseDelayMs(5000)).toBe(2000)
    expect(clampHoverCloseDelayMs(Number.NaN)).toBe(500)
  })

  it('allows auto-hide on normal hover/click leave even after empty focus', () => {
    expect(shouldScheduleAutoHideOnLeave(baseGuard)).toBe(true)
  })

  it('blocks auto-hide when pinned, disabled, or opened externally before pointer enters', () => {
    expect(shouldScheduleAutoHideOnLeave({ ...baseGuard, pinned: true })).toBe(false)
    expect(shouldScheduleAutoHideOnLeave({ ...baseGuard, autoHideOnMouseLeave: false })).toBe(false)
    expect(shouldScheduleAutoHideOnLeave({ ...baseGuard, pointerEnteredPanel: false })).toBe(false)
  })

  it('protects active drafts, inline edits, popovers, native pickers, drags, and shortcut recording', () => {
    expect(shouldScheduleAutoHideOnLeave({ ...baseGuard, hasQuickAddDraft: true })).toBe(false)
    expect(shouldScheduleAutoHideOnLeave({ ...baseGuard, isInlineEditing: true })).toBe(false)
    expect(shouldScheduleAutoHideOnLeave({ ...baseGuard, hasOpenPopover: true })).toBe(false)
    expect(shouldScheduleAutoHideOnLeave({ ...baseGuard, hasNativePickerFocus: true })).toBe(false)
    expect(shouldScheduleAutoHideOnLeave({ ...baseGuard, isDragging: true })).toBe(false)
    expect(shouldScheduleAutoHideOnLeave({ ...baseGuard, isPointerButtonDown: true })).toBe(false)
    expect(shouldScheduleAutoHideOnLeave({ ...baseGuard, isRecordingShortcut: true })).toBe(false)
  })
})

describe('time picker helpers (normalizeTimeInput & smart date rollover)', () => {
  it('normalizes standard, single-digit, full-width colon, and compact numeric times', () => {
    expect(normalizeTimeInput('9:5')).toBe('09:05')
    expect(normalizeTimeInput('09:30')).toBe('09:30')
    expect(normalizeTimeInput('18：00')).toBe('18:00')
    expect(normalizeTimeInput('23.30')).toBe('23:30')
    expect(normalizeTimeInput('1417')).toBe('14:17')
    expect(normalizeTimeInput('930')).toBe('09:30')
    expect(normalizeTimeInput('00:00')).toBe('00:00')
    expect(normalizeTimeInput('23:59')).toBe('23:59')
  })

  it('rejects out-of-range or malformed time strings', () => {
    expect(normalizeTimeInput('')).toBeNull()
    expect(normalizeTimeInput('24:00')).toBeNull()
    expect(normalizeTimeInput('12:60')).toBeNull()
    expect(normalizeTimeInput('99:99')).toBeNull()
    expect(normalizeTimeInput('abc')).toBeNull()
    expect(normalizeTimeInput('12')).toBeNull()
  })

  it('detects whether a time has already passed today', () => {
    const now = new Date(2026, 11, 30, 13, 55, 10)
    expect(isTimePassedToday('09:00', now)).toBe(true)
    expect(isTimePassedToday('12:00', now)).toBe(true)
    expect(isTimePassedToday('13:55', now)).toBe(true)
    expect(isTimePassedToday('14:00', now)).toBe(false)
    expect(isTimePassedToday('18:00', now)).toBe(false)
    expect(isTimePassedToday('23:30', now)).toBe(false)
  })

  it('rolls empty date to tomorrow for past times, fills today for future times, and preserves explicit dates', () => {
    const now = new Date(2026, 11, 30, 13, 55, 0)

    // 未选日期 + 已过时刻 -> 自动顺延明天
    expect(resolveDateForSelectedTime('', '12:00', now)).toEqual({
      dueDate: '2026-12-31',
      rolledToTomorrow: true
    })

    // 未选日期 + 未来时刻 -> 自动补今天
    expect(resolveDateForSelectedTime('', '18:00', now)).toEqual({
      dueDate: '2026-12-30',
      rolledToTomorrow: false
    })

    // 已手动选「今天」+ 已过时刻 -> 严格保留今天，不擅自顺延
    expect(resolveDateForSelectedTime('2026-12-30', '12:00', now)).toEqual({
      dueDate: '2026-12-30',
      rolledToTomorrow: false
    })

    // 已选指定未来日期 -> 保留原日期
    expect(resolveDateForSelectedTime('2027-01-05', '09:00', now)).toEqual({
      dueDate: '2027-01-05',
      rolledToTomorrow: false
    })

    // 清空时刻 -> 不改动空日期
    expect(resolveDateForSelectedTime('', '', now)).toEqual({
      dueDate: '',
      rolledToTomorrow: false
    })
  })
})

describe('pomodoro custom duration helpers', () => {
  it('normalizes ASCII and full-width digit strings and clamps to valid bounds', () => {
    expect(normalizeMinutesInput('8', 1, 60)).toBe(8)
    expect(normalizeMinutesInput(' 25 ', 1, 120)).toBe(25)
    expect(normalizeMinutesInput('１８', 1, 90)).toBe(18)
    expect(normalizeMinutesInput('0', 1, 60)).toBe(1)
    expect(normalizeMinutesInput('999', 1, 60)).toBe(60)
    expect(normalizeMinutesInput('120', 1, 90)).toBe(90)
    expect(normalizeMinutesInput('', 1, 60)).toBeNull()
    expect(normalizeMinutesInput('abc', 1, 60)).toBeNull()
    expect(normalizeMinutesInput('-5', 1, 60)).toBeNull()
  })

  it('clamps persisted pomodoro durations with fallback on invalid values', () => {
    expect(clampPomodoroMinutes(8, 1, 60, 5)).toBe(8)
    expect(clampPomodoroMinutes(75, 1, 60, 5)).toBe(60)
    expect(clampPomodoroMinutes(45.6, 1, 90, 15)).toBe(46)
    expect(clampPomodoroMinutes(0, 1, 60, 5)).toBe(5)
    expect(clampPomodoroMinutes(-3, 1, 90, 15)).toBe(15)
    expect(clampPomodoroMinutes(Number.NaN, 1, 120, 25)).toBe(25)
    expect(clampPomodoroMinutes('10', 1, 60, 5)).toBe(5)
  })

  it('clamps opacity within 30%~100% with 2-decimal precision and safe fallback', () => {
    expect(clampOpacity(0.85)).toBe(0.85)
    expect(clampOpacity(0.3)).toBe(0.3)
    expect(clampOpacity(0.1)).toBe(0.3)
    expect(clampOpacity(1.25)).toBe(1)
    expect(clampOpacity(0.756)).toBe(0.76)
    expect(clampOpacity(Number.NaN)).toBe(0.85)
    expect(clampOpacity('0.8', 0.9)).toBe(0.9)
  })

  it('maps display opacity onto perceptual surface & card shielding curve monotonically', () => {
    expect(computeEffectiveSurfaceOpacity(1)).toBe(1)
    expect(computeEffectiveSurfaceOpacity(0.96)).toBeCloseTo(0.992, 3)
    expect(computeEffectiveSurfaceOpacity(0.9)).toBeCloseTo(0.968, 3)
    expect(computeEffectiveSurfaceOpacity(0.85)).toBeCloseTo(0.942, 3)
    expect(computeEffectiveSurfaceOpacity(0.5)).toBeCloseTo(0.646, 3)
    expect(computeEffectiveSurfaceOpacity(0.3)).toBeCloseTo(0.414, 3)
    expect(computeEffectiveSurfaceOpacity(0.1)).toBeCloseTo(0.414, 3)
    expect(computeEffectiveSurfaceOpacity(Number.NaN)).toBeCloseTo(0.942, 3)

    // 卡片遮罩随主面板不透明度联动：高不透明度稳稳压字，浅色模式更亮实
    expect(computeEffectiveCardAlpha(1, false)).toBeCloseTo(0.58, 3)
    expect(computeEffectiveCardAlpha(0.85, false)).toBeCloseTo(0.546, 3)
    expect(computeEffectiveCardAlpha(0.85, true)).toBeCloseTo(0.754, 3)
    expect(computeEffectiveCardAlpha(0.3, false)).toBeLessThan(0.3)
  })

  it('normalizes pomodoro alarm mode, sound volume, sound preset, and progressive alarm curve safely', () => {
    expect(normalizePomodoroAlarmMode('alarm')).toBe('alarm')
    expect(normalizePomodoroAlarmMode('once')).toBe('once')
    expect(normalizePomodoroAlarmMode('invalid')).toBe('once')
    expect(normalizePomodoroAlarmMode(undefined)).toBe('once')

    expect(normalizeSoundVolume('low')).toBe('low')
    expect(normalizeSoundVolume('medium')).toBe('medium')
    expect(normalizeSoundVolume('high')).toBe('high')
    expect(normalizeSoundVolume('loud')).toBe('medium')
    expect(normalizeSoundVolume(null)).toBe('medium')

    expect(SOUND_PRESETS.map((p) => p.id)).toEqual([
      'marimba',
      'singing-bowl',
      'felt-piano',
      'water-drop'
    ])
    expect(DEFAULT_SETTINGS.soundPreset).toBe('marimba')
    expect(POMODORO_ALARM_REPEAT_INTERVAL_MS).toBe(4200)

    expect(normalizeSoundPreset('marimba')).toBe('marimba')
    expect(normalizeSoundPreset('singing-bowl')).toBe('singing-bowl')
    expect(normalizeSoundPreset('felt-piano')).toBe('felt-piano')
    expect(normalizeSoundPreset('water-drop')).toBe('water-drop')
    expect(normalizeSoundPreset('glass')).toBe('marimba')
    expect(normalizeSoundPreset(undefined)).toBe('marimba')
    expect(normalizeSoundPreset(null)).toBe('marimba')

    expect(computeAlarmProgressionMultiplier(-1)).toBe(0.45)
    expect(computeAlarmProgressionMultiplier(0)).toBe(0.45)
    expect(computeAlarmProgressionMultiplier(1)).toBe(0.72)
    expect(computeAlarmProgressionMultiplier(2)).toBe(1)
    expect(computeAlarmProgressionMultiplier(5)).toBe(1)
  })
})
