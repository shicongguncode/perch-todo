import {
  HOVER_CLOSE_DELAY_MAX_MS,
  HOVER_CLOSE_DELAY_MIN_MS,
  HOVER_CLOSE_DELAY_STEP_MS,
  HOVER_OPEN_DELAY_MAX_MS,
  HOVER_OPEN_DELAY_MIN_MS,
  HOVER_OPEN_DELAY_STEP_MS,
  OPACITY_DEFAULT,
  OPACITY_MAX,
  OPACITY_MIN,
  REMINDER_OFFSET_PRESETS,
  type AppSettings,
  type DailyFocusBucket,
  type FocusSessionRecord,
  type FocusStatsSummary,
  type OpenTriggerMode,
  type PomodoroAlarmMode,
  type Priority,
  type SoundPresetId,
  type SoundVolumeLevel,
  type TodoItem
} from './types'

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'] as const

const PRIORITY_WEIGHT: Record<Priority, number> = {
  high: 0,
  medium: 1,
  normal: 2
}

/**
 * 格式化本地日期为 YYYY-MM-DD（避免 UTC 偏移导致跨零点错日）
 */
export function formatLocalDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * 格式化本地时间为 HH:mm
 */
export function formatLocalTime(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

/**
 * 规范化用户输入的时刻字符串为 'HH:mm'
 * 支持 '9:5' / '09:30' / '9：30'（全角冒号）/ '14.30' / '1430' / '930'
 */
export function normalizeTimeInput(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  let hourStr: string
  let minuteStr: string

  const sepMatch = /^(\d{1,2})\s*[:：.\s]\s*(\d{1,2})$/.exec(trimmed)
  if (sepMatch) {
    hourStr = sepMatch[1]
    minuteStr = sepMatch[2]
  } else if (/^\d{4}$/.test(trimmed)) {
    hourStr = trimmed.slice(0, 2)
    minuteStr = trimmed.slice(2, 4)
  } else if (/^\d{3}$/.test(trimmed)) {
    hourStr = trimmed.slice(0, 1)
    minuteStr = trimmed.slice(1, 3)
  } else {
    return null
  }

  const hour = Number(hourStr)
  const minute = Number(minuteStr)
  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null
  }

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

/**
 * 判断指定时刻在今天是否已早于当前时间（与逾期判定口径一致）
 */
export function isTimePassedToday(timeStr: string, now: Date): boolean {
  const normalized = normalizeTimeInput(timeStr)
  if (!normalized) return false
  const target = parseLocalDateTime(formatLocalDate(now), normalized)
  return target !== null && target.getTime() < now.getTime()
}

/**
 * 根据所选时刻推导截止日期：
 * - 若已选截止日期，严格保留原日期；
 * - 若未选截止日期且选择了今天已过时刻，自动顺延为明天；
 * - 若未选截止日期且为未来时刻，自动补今天。
 */
export function resolveDateForSelectedTime(
  currentDueDate: string,
  selectedTime: string,
  now: Date
): { dueDate: string; rolledToTomorrow: boolean } {
  const existing = currentDueDate.trim()
  if (existing) {
    return { dueDate: existing, rolledToTomorrow: false }
  }
  const normalized = normalizeTimeInput(selectedTime)
  if (!normalized) {
    return { dueDate: '', rolledToTomorrow: false }
  }
  const todayStr = formatLocalDate(now)
  if (isTimePassedToday(normalized, now)) {
    return { dueDate: addDaysToLocalDate(todayStr, 1), rolledToTomorrow: true }
  }
  return { dueDate: todayStr, rolledToTomorrow: false }
}

/**
 * 按本地时区解析 'YYYY-MM-DD' 与 'HH:mm'
 */
export function parseLocalDateTime(dateStr: string, timeStr: string): Date | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeStr.trim())
  if (!dateMatch || !timeMatch) return null

  const year = Number(dateMatch[1])
  const month = Number(dateMatch[2])
  const day = Number(dateMatch[3])
  const hour = Number(timeMatch[1])
  const minute = Number(timeMatch[2])

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    return null
  }

  const parsed = new Date(year, month - 1, day, hour, minute, 0, 0)
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null
  }
  return parsed
}

/**
 * 解析 'YYYY-MM-DDTHH:mm' 绝对提醒时间字符串
 */
export function parseCustomReminderDateTime(dtStr: string): Date | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(dtStr.trim())
  if (!match) return null
  return parseLocalDateTime(match[1], match[2])
}

/**
 * 规范化相对提前分钟数集合（去重、升序、非负整数）
 */
export function normalizeReminderOffsets(offsets: number[]): number[] {
  const set = new Set<number>()
  for (const raw of offsets) {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
      set.add(Math.min(43200, Math.round(raw)))
    }
  }
  return Array.from(set).sort((a, b) => a - b)
}

/**
 * 规范化指定提醒时间集合（校验格式、去重、升序）
 */
export function normalizeCustomReminders(values: string[]): string[] {
  const set = new Set<string>()
  for (const raw of values) {
    if (typeof raw !== 'string') continue
    const trimmed = raw.trim()
    if (parseCustomReminderDateTime(trimmed)) {
      set.add(trimmed)
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b))
}

/**
 * 格式化相对提前量完整文案（用于提醒弹窗与菜单）
 */
export function formatReminderOffsetLabel(minutes: number): string {
  const found = REMINDER_OFFSET_PRESETS.find((p) => p.minutes === minutes)
  if (found) return found.label
  if (minutes === 0) return '截止时'
  if (minutes % 1440 === 0) return `截止前 ${minutes / 1440} 天`
  if (minutes % 60 === 0) return `截止前 ${minutes / 60} 小时`
  return `截止前 ${minutes} 分钟`
}

/**
 * 格式化相对提前量短标签（用于徽章）
 */
export function formatReminderOffsetShort(minutes: number): string {
  const found = REMINDER_OFFSET_PRESETS.find((p) => p.minutes === minutes)
  if (found) return found.shortLabel
  if (minutes === 0) return '准时'
  if (minutes % 1440 === 0) return `提前${minutes / 1440}天`
  if (minutes % 60 === 0) return `提前${minutes / 60}小时`
  return `提前${minutes}分`
}

/**
 * 格式化自定义提醒时刻短文案
 */
export function formatCustomReminderShort(dtStr: string, now: Date): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(dtStr)
  if (!match) return dtStr
  const [, datePart, timePart] = match
  const todayStr = formatLocalDate(now)
  const tomorrowStr = addDaysToLocalDate(todayStr, 1)
  if (datePart === todayStr) return `今天 ${timePart}`
  if (datePart === tomorrowStr) return `明天 ${timePart}`
  return `${datePart.slice(5)} ${timePart}`
}

/**
 * 汇总单条待办的提醒简明徽章文案（如 "提前15分" / "2个提醒" / null）
 */
export function formatTodoReminderSummary(
  todo: Pick<TodoItem, 'dueDate' | 'reminderOffsets' | 'customReminders'>,
  now: Date
): { text: string | null; count: number; details: string[] } {
  const activeOffsets = todo.dueDate ? normalizeReminderOffsets(todo.reminderOffsets ?? []) : []
  const customs = normalizeCustomReminders(todo.customReminders ?? [])
  const details: string[] = [
    ...activeOffsets.map((m) => formatReminderOffsetLabel(m)),
    ...customs.map((c) => `指定 ${formatCustomReminderShort(c, now)}`)
  ]
  const count = details.length
  if (count === 0) {
    return { text: null, count: 0, details: [] }
  }
  if (count === 1) {
    const single =
      activeOffsets.length === 1
        ? formatReminderOffsetShort(activeOffsets[0])
        : formatCustomReminderShort(customs[0], now)
    return { text: single, count: 1, details }
  }
  return { text: `${count}个提醒`, count, details }
}

/**
 * 在本地自然日字符串基础上增减天数
 */
export function addDaysToLocalDate(dateStr: string, deltaDays: number): string {
  const parsed = parseLocalDateTime(dateStr, '12:00')
  if (!parsed) return dateStr
  parsed.setDate(parsed.getDate() + deltaDays)
  return formatLocalDate(parsed)
}

export function getLocalDateFromIso(isoOrDate: string | Date): string | null {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate
  if (Number.isNaN(d.getTime())) return null
  return formatLocalDate(d)
}

export function isSameLocalDay(isoOrDate: string | Date, ref: Date): boolean {
  const dateStr = getLocalDateFromIso(isoOrDate)
  if (!dateStr) return false
  return dateStr === formatLocalDate(ref)
}

export function isBeforeLocalDay(isoOrDate: string | Date, ref: Date): boolean {
  const dateStr = getLocalDateFromIso(isoOrDate)
  if (!dateStr) return false
  return dateStr < formatLocalDate(ref)
}

export interface ScheduledReminderPoint {
  key: string
  triggerAt: Date
  label: string
  kind: 'offset' | 'custom' | 'snooze'
}

export type ReminderCapableTodo = Pick<
  TodoItem,
  | 'completed'
  | 'archived'
  | 'dueDate'
  | 'dueTime'
  | 'reminderOffsets'
  | 'customReminders'
  | 'snoozedUntil'
  | 'remindedForKey'
  | 'remindedKeys'
>

/**
 * 展开某条待办的所有计划提醒时间点（相对截止偏移 + 自定义指定时刻 + 单次延后）
 */
export function buildScheduledReminders(
  todo: Pick<TodoItem, 'dueDate' | 'dueTime' | 'reminderOffsets' | 'customReminders' | 'snoozedUntil'>,
  settings: Pick<AppSettings, 'defaultDailyReminderTime'>,
  includeSnooze = true
): ScheduledReminderPoint[] {
  const points: ScheduledReminderPoint[] = []

  // 1. 相对截止时间的提前提醒点（无 dueTime 时以设置页默认每日提醒时间为基准）
  if (todo.dueDate) {
    const offsets = normalizeReminderOffsets(todo.reminderOffsets ?? [])
    if (offsets.length > 0) {
      const effectiveTime = todo.dueTime || settings.defaultDailyReminderTime || '09:00'
      const dueDateTime = parseLocalDateTime(todo.dueDate, effectiveTime)
      if (dueDateTime) {
        for (const offsetMin of offsets) {
          const triggerAt = new Date(dueDateTime.getTime() - offsetMin * 60_000)
          points.push({
            key: `due:${todo.dueDate}T${effectiveTime}-off${offsetMin}`,
            triggerAt,
            label: formatReminderOffsetLabel(offsetMin),
            kind: 'offset'
          })
        }
      }
    }
  }

  // 2. 自定义指定绝对提醒时刻（即使无截止日期也照常生效）
  for (const dtStr of normalizeCustomReminders(todo.customReminders ?? [])) {
    const triggerAt = parseCustomReminderDateTime(dtStr)
    if (triggerAt) {
      points.push({
        key: `custom:${dtStr}`,
        triggerAt,
        label: `指定提醒 ${dtStr.slice(5).replace('T', ' ')}`,
        kind: 'custom'
      })
    }
  }

  // 3. 单次延后提醒点（与其它未来预设点互不干扰）
  if (includeSnooze && todo.snoozedUntil) {
    const snoozeDate = new Date(todo.snoozedUntil)
    if (!Number.isNaN(snoozeDate.getTime())) {
      points.push({
        key: `snooze:${todo.snoozedUntil}`,
        triggerAt: snoozeDate,
        label: '延后提醒',
        kind: 'snooze'
      })
    }
  }

  return points.sort((a, b) => a.triggerAt.getTime() - b.triggerAt.getTime())
}

/**
 * 收集在创建/修改提醒规则瞬间已经早于当前时刻（<= referenceNow）的历史提醒 key，
 * 写入 remindedKeys 以防止刚建完任务即立刻误弹过期提醒（休眠错过的既有未来点仍会补发）。
 */
export function collectPastReminderKeys(
  todo: Pick<TodoItem, 'dueDate' | 'dueTime' | 'reminderOffsets' | 'customReminders' | 'snoozedUntil'>,
  settings: Pick<AppSettings, 'defaultDailyReminderTime'>,
  referenceNow: Date
): string[] {
  const points = buildScheduledReminders(todo, settings, false)
  return points
    .filter((pt) => pt.triggerAt.getTime() <= referenceNow.getTime())
    .map((pt) => pt.key)
}

/**
 * 返回当前时刻所有命中且尚未提醒/跳过的到期提醒点（按触发时间升序）
 */
export function findDueReminders(
  todo: ReminderCapableTodo,
  settings: Pick<AppSettings, 'defaultDailyReminderTime'>,
  now: Date
): ScheduledReminderPoint[] {
  if (todo.completed || todo.archived) return []

  const remindedSet = new Set<string>(todo.remindedKeys ?? [])
  if (todo.remindedForKey) remindedSet.add(todo.remindedForKey)

  const points = buildScheduledReminders(todo, settings, true)
  return points.filter(
    (pt) => !remindedSet.has(pt.key) && now.getTime() >= pt.triggerAt.getTime()
  )
}

export interface ReminderEvaluation {
  shouldTrigger: boolean
  reminderKey: string | null
  reminderLabel: string | null
  triggerAt: Date | null
}

/**
 * 便捷单点判断：返回最近一个命中的提醒点（便于单测与简要判定）
 */
export function shouldTriggerReminder(
  todo: ReminderCapableTodo,
  settings: Pick<AppSettings, 'defaultDailyReminderTime'>,
  now: Date
): ReminderEvaluation {
  const hits = findDueReminders(todo, settings, now)
  if (hits.length === 0) {
    return { shouldTrigger: false, reminderKey: null, reminderLabel: null, triggerAt: null }
  }
  const latest = hits[hits.length - 1]
  return {
    shouldTrigger: true,
    reminderKey: latest.key,
    reminderLabel: latest.label,
    triggerAt: latest.triggerAt
  }
}

/**
 * 筛选满足跨日自动归档条件的已完成待办 ID（完成本地自然日早于 today）
 */
export function findAutoArchivableIds(
  todos: Pick<TodoItem, 'id' | 'completed' | 'archived' | 'completedAt'>[],
  now: Date
): string[] {
  const todayStr = formatLocalDate(now)
  const ids: string[] = []
  for (const todo of todos) {
    if (!todo.completed || todo.archived || !todo.completedAt) continue
    const completedDay = getLocalDateFromIso(todo.completedAt)
    if (completedDay && completedDay < todayStr) {
      ids.push(todo.id)
    }
  }
  return ids
}

export interface FocusSettlement {
  shouldRecord: boolean
  recordedSeconds: number
  pomodoroDelta: number
}

/**
 * 番茄钟结算口径：
 * - < 60 秒：忽略，不记录耗时也不计番茄数
 * - >= 60 秒且中途结束/提前完成：记录真实专注秒数，pomodoroDelta = 0
 * - >= 60 秒且跑满整轮自然完成：记录真实专注秒数，pomodoroDelta = 1
 */
export function settleFocusSession(
  elapsedSeconds: number,
  isNaturalCompletion: boolean
): FocusSettlement {
  const normalized = Math.max(0, Math.floor(elapsedSeconds))
  if (normalized < 60) {
    return {
      shouldRecord: false,
      recordedSeconds: 0,
      pomodoroDelta: 0
    }
  }
  return {
    shouldRecord: true,
    recordedSeconds: normalized,
    pomodoroDelta: isNaturalCompletion ? 1 : 0
  }
}

/**
 * 汇总今日、本周与最近 7 日的番茄专注统计
 */
export function computeFocusStats(
  sessions: FocusSessionRecord[],
  now: Date
): FocusStatsSummary {
  const todayStr = formatLocalDate(now)

  const dayOfWeek = now.getDay()
  const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
  const mondayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetToMonday)
  const mondayStr = formatLocalDate(mondayDate)

  const bucketMap = new Map<string, DailyFocusBucket>()
  const last7Days: DailyFocusBucket[] = []
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
    const key = formatLocalDate(d)
    const bucket: DailyFocusBucket = {
      date: key,
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      shortDay: WEEKDAY_LABELS[d.getDay()],
      totalSeconds: 0,
      totalMinutes: 0,
      pomodoros: 0
    }
    bucketMap.set(key, bucket)
    last7Days.push(bucket)
  }

  let todayPomodoros = 0
  let todaySeconds = 0
  let weekPomodoros = 0
  let weekSeconds = 0

  for (const session of sessions) {
    if (session.durationSeconds < 60) continue
    const sessionDay = getLocalDateFromIso(session.endedAt)
    if (!sessionDay) continue

    if (sessionDay === todayStr) {
      todaySeconds += session.durationSeconds
      if (session.completedFullPomodoro) todayPomodoros += 1
    }

    if (sessionDay >= mondayStr && sessionDay <= todayStr) {
      weekSeconds += session.durationSeconds
      if (session.completedFullPomodoro) weekPomodoros += 1
    }

    const bucket = bucketMap.get(sessionDay)
    if (bucket) {
      bucket.totalSeconds += session.durationSeconds
      if (session.completedFullPomodoro) bucket.pomodoros += 1
    }
  }

  for (const bucket of last7Days) {
    bucket.totalMinutes = Math.floor(bucket.totalSeconds / 60)
  }

  return {
    todayPomodoros,
    todaySeconds,
    todayMinutes: Math.floor(todaySeconds / 60),
    weekPomodoros,
    weekSeconds,
    weekMinutes: Math.floor(weekSeconds / 60),
    last7Days
  }
}

export interface ParsedInlineInput {
  title: string
  tags: string[]
}

/**
 * 从单行快速输入中提取 `#标签` 并清理标题文本
 */
export function extractInlineTags(rawInput: string): ParsedInlineInput {
  const tags: string[] = []
  const seen = new Set<string>()

  const cleaned = rawInput
    .replace(/(^|\s)#([\p{L}\p{N}_-]+)/gu, (_match, prefix: string, tagName: string) => {
      const normalized = tagName.trim()
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized)
        tags.push(normalized)
      }
      return prefix
    })
    .replace(/\s+/g, ' ')
    .trim()

  return {
    title: cleaned,
    tags
  }
}

/**
 * 判断待办是否已逾期
 */
export function isTodoOverdue(
  todo: Pick<TodoItem, 'completed' | 'archived' | 'dueDate' | 'dueTime'>,
  now: Date
): boolean {
  if (todo.completed || todo.archived || !todo.dueDate) return false
  const todayStr = formatLocalDate(now)
  if (todo.dueTime) {
    const dt = parseLocalDateTime(todo.dueDate, todo.dueTime)
    return dt !== null && dt.getTime() < now.getTime()
  }
  return todo.dueDate < todayStr
}

/**
 * 判断待办是否为今日到期
 */
export function isTodoDueToday(todo: Pick<TodoItem, 'dueDate'>, now: Date): boolean {
  if (!todo.dueDate) return false
  return todo.dueDate === formatLocalDate(now)
}

/**
 * 判断未归档待办是否属于“今日聚焦”视图
 */
export function isTodoInTodayFocus(todo: TodoItem, now: Date): boolean {
  if (todo.archived) return false
  if (todo.isMyDay) return true
  if (todo.dueDate && todo.dueDate <= formatLocalDate(now)) return true
  if (todo.completed && todo.completedAt && isSameLocalDay(todo.completedAt, now)) return true
  return false
}

/**
 * 活动待办排序：逾期优先 -> 截止时间近优先 -> 优先级高优先 -> 创建时间新优先
 */
export function sortActiveTodos(todos: TodoItem[], now: Date): TodoItem[] {
  return [...todos].sort((a, b) => {
    const aOverdue = isTodoOverdue(a, now) ? 0 : 1
    const bOverdue = isTodoOverdue(b, now) ? 0 : 1
    if (aOverdue !== bOverdue) return aOverdue - bOverdue

    const aDueKey = a.dueDate ? `${a.dueDate}T${a.dueTime || '23:59'}` : '9999-99-99T99:99'
    const bDueKey = b.dueDate ? `${b.dueDate}T${b.dueTime || '23:59'}` : '9999-99-99T99:99'
    if (aDueKey !== bDueKey) return aDueKey.localeCompare(bDueKey)

    const pDiff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority]
    if (pDiff !== 0) return pDiff

    return b.createdAt.localeCompare(a.createdAt)
  })
}

/**
 * 获取迷你胶囊空闲态摘要（优先展示最近逾期或今日即将截止的任务）
 */
export function getCapsuleIdleSummary(
  todos: TodoItem[],
  now: Date
): {
  urgentTodo: TodoItem | null
  urgentIsOverdue: boolean
  todayActiveCount: number
  overdueCount: number
} {
  const active = todos.filter((t) => !t.completed && !t.archived)
  const todayActive = active.filter((t) => isTodoInTodayFocus(t, now))
  const overdue = active.filter((t) => isTodoOverdue(t, now))
  const dueTodayOrOverdue = active.filter((t) => isTodoOverdue(t, now) || isTodoDueToday(t, now))

  const sortedUrgent = sortActiveTodos(dueTodayOrOverdue, now)
  const urgentTodo = sortedUrgent[0] ?? null

  return {
    urgentTodo,
    urgentIsOverdue: urgentTodo ? isTodoOverdue(urgentTodo, now) : false,
    todayActiveCount: todayActive.length,
    overdueCount: overdue.length
  }
}

/**
 * 格式化专注时长（例：600 -> "10m", 4500 -> "1h 15m"）
 */
export function formatDurationShort(totalSeconds: number): string {
  const mins = Math.floor(Math.max(0, totalSeconds) / 60)
  if (mins < 60) return `${mins}m`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}

/**
 * 格式化截止日期短标签（今天 / 明天 / 昨天 / MM-DD）
 */
export function formatDueBadge(
  dueDate: string | null,
  dueTime: string | null,
  now: Date
): string | null {
  if (!dueDate) return null
  const todayStr = formatLocalDate(now)
  const tomorrowStr = addDaysToLocalDate(todayStr, 1)
  const yesterdayStr = addDaysToLocalDate(todayStr, -1)

  let dayPart: string
  if (dueDate === todayStr) dayPart = '今天'
  else if (dueDate === tomorrowStr) dayPart = '明天'
  else if (dueDate === yesterdayStr) dayPart = '昨天'
  else dayPart = dueDate.slice(5) // MM-DD

  return dueTime ? `${dayPart} ${dueTime}` : dayPart
}

/**
 * 悬浮行为参数校验与步进对齐
 */
export function normalizeOpenTriggerMode(value: unknown): OpenTriggerMode {
  return value === 'click' ? 'click' : 'hover'
}

export function clampHoverOpenDelayMs(value: unknown, fallback = 150): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  const clamped = Math.max(
    HOVER_OPEN_DELAY_MIN_MS,
    Math.min(HOVER_OPEN_DELAY_MAX_MS, Math.round(value))
  )
  return Math.round(clamped / HOVER_OPEN_DELAY_STEP_MS) * HOVER_OPEN_DELAY_STEP_MS
}

export function clampHoverCloseDelayMs(value: unknown, fallback = 500): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  const clamped = Math.max(
    HOVER_CLOSE_DELAY_MIN_MS,
    Math.min(HOVER_CLOSE_DELAY_MAX_MS, Math.round(value))
  )
  return Math.round(clamped / HOVER_CLOSE_DELAY_STEP_MS) * HOVER_CLOSE_DELAY_STEP_MS
}

/**
 * 规范化不透明度（30% ~ 100%，保留 2 位小数避免浮点误差）
 */
export function clampOpacity(value: unknown, fallback = OPACITY_DEFAULT): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  const clamped = Math.max(OPACITY_MIN, Math.min(OPACITY_MAX, value))
  return Math.round(clamped * 100) / 100
}

/**
 * 无系统级背景模糊场景下的观感等效不透明度映射（1 - (1 - s)^1.5）：
 * - 100% -> 100%（完全实底）
 * - 96%  -> ~99.2%（几乎纯实底，微光层次不透字）
 * - 90%  -> ~96.8%（彻底压住后方锐利文字）
 * - 85%  -> ~94.2%（主观厚实度对齐 PixelPerch DWM 模糊 85%）
 * - 30%  -> ~41.4%（仍保留低不透明度下的明显透光效果）
 */
export function computeEffectiveSurfaceOpacity(
  displayOpacity: unknown,
  fallback = OPACITY_DEFAULT
): number {
  const s = clampOpacity(displayOpacity, fallback)
  if (s >= 1) return 1
  const effective = 1 - Math.pow(1 - s, 1.5)
  return Math.round(effective * 1000) / 1000
}

/**
 * 派生子卡片（.perch-card）与主面板联动的不透明度比例：
 * 高不透明度下叠加一层轻度主题色遮罩以进一步压制后方文字穿透，低不透明度下平滑跟随变透
 */
export function computeEffectiveCardAlpha(
  displayOpacity: unknown,
  isLight = false,
  fallback = OPACITY_DEFAULT
): number {
  const effective = computeEffectiveSurfaceOpacity(displayOpacity, fallback)
  const scale = isLight ? 0.8 : 0.58
  return Math.round(effective * scale * 1000) / 1000
}

/**
 * 规范化番茄时长自定义分钟输入（支持全角数字与首尾空白，自动钳制在 [min, max] 区间）
 */
export function normalizeMinutesInput(raw: string, min: number, max: number): number | null {
  const ascii = raw
    .trim()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
  if (!/^\d+$/.test(ascii)) return null
  const num = Number(ascii)
  if (!Number.isFinite(num)) return null
  return Math.max(min, Math.min(max, Math.round(num)))
}

/**
 * 番茄时长持久化兜底钳制
 */
export function clampPomodoroMinutes(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min) return fallback
  return Math.min(max, Math.round(value))
}

/**
 * 规范化番茄钟到点响铃模式
 */
export function normalizePomodoroAlarmMode(value: unknown): PomodoroAlarmMode {
  return value === 'alarm' ? 'alarm' : 'once'
}

/**
 * 规范化提示音量档位
 */
export function normalizeSoundVolume(value: unknown): SoundVolumeLevel {
  if (value === 'low' || value === 'medium' || value === 'high') {
    return value
  }
  return 'medium'
}

/**
 * 规范化内置柔和提示音色预设（旧配置无此字段时平滑回退到温润木琴）
 */
export function normalizeSoundPreset(value: unknown): SoundPresetId {
  if (
    value === 'marimba' ||
    value === 'singing-bowl' ||
    value === 'felt-piano' ||
    value === 'water-drop'
  ) {
    return value
  }
  return 'marimba'
}

/**
 * 持续闹钟前 3 声渐强唤醒增益倍率（第 1 声 45% -> 第 2 声 72% -> 第 3 声起 100%）
 */
export function computeAlarmProgressionMultiplier(strikeIndex: number): number {
  if (!Number.isFinite(strikeIndex) || strikeIndex <= 0) return 0.45
  if (strikeIndex === 1) return 0.72
  return 1
}

export interface AutoHideGuardState {
  pinned: boolean
  autoHideOnMouseLeave: boolean
  pointerEnteredPanel: boolean
  isDragging: boolean
  isPointerButtonDown: boolean
  hasQuickAddDraft: boolean
  isInlineEditing: boolean
  isRecordingShortcut: boolean
  hasOpenPopover: boolean
  hasNativePickerFocus: boolean
}

/**
 * 智能防误关判定：决定光标离开面板时是否应启动自动收起倒计时
 */
export function shouldScheduleAutoHideOnLeave(state: AutoHideGuardState): boolean {
  if (state.pinned) return false
  if (!state.autoHideOnMouseLeave) return false
  if (!state.pointerEnteredPanel) return false
  if (
    state.isDragging ||
    state.isPointerButtonDown ||
    state.hasQuickAddDraft ||
    state.isInlineEditing ||
    state.isRecordingShortcut ||
    state.hasOpenPopover ||
    state.hasNativePickerFocus
  ) {
    return false
  }
  return true
}
