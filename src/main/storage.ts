import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { app, dialog, type BrowserWindow } from 'electron'
import {
  buildScheduledReminders,
  clampHoverCloseDelayMs,
  clampHoverOpenDelayMs,
  clampOpacity,
  clampPomodoroMinutes,
  collectPastReminderKeys,
  normalizeCustomReminders,
  normalizeOpenTriggerMode,
  normalizePomodoroAlarmMode,
  normalizeReminderOffsets,
  normalizeSoundPreset,
  normalizeSoundVolume,
  settleFocusSession
} from '../shared/domain'
import { normalizeThemeId } from '../shared/theme'
import {
  createDefaultStoreData,
  DEFAULT_SETTINGS,
  POMODORO_LONG_BREAK_MAX_MINUTES,
  POMODORO_LONG_BREAK_MIN_MINUTES,
  POMODORO_SHORT_BREAK_MAX_MINUTES,
  POMODORO_SHORT_BREAK_MIN_MINUTES,
  POMODORO_WORK_MAX_MINUTES,
  POMODORO_WORK_MIN_MINUTES,
  type AppSettings,
  type BackupActionResult,
  type CreateTodoInput,
  type FocusSessionRecord,
  type RecordFocusSessionInput,
  type StoreData,
  type TodoItem,
  type UpdateTodoInput
} from '../shared/types'

function sanitizeSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SETTINGS }
  }
  const obj = raw as Partial<AppSettings>
  return {
    globalShortcut:
      typeof obj.globalShortcut === 'string'
        ? obj.globalShortcut.trim()
        : DEFAULT_SETTINGS.globalShortcut,
    openTriggerMode: normalizeOpenTriggerMode(obj.openTriggerMode),
    autoHideOnMouseLeave:
      typeof obj.autoHideOnMouseLeave === 'boolean'
        ? obj.autoHideOnMouseLeave
        : DEFAULT_SETTINGS.autoHideOnMouseLeave,
    hoverOpenDelayMs: clampHoverOpenDelayMs(obj.hoverOpenDelayMs, DEFAULT_SETTINGS.hoverOpenDelayMs),
    hoverCloseDelayMs: clampHoverCloseDelayMs(
      obj.hoverCloseDelayMs,
      DEFAULT_SETTINGS.hoverCloseDelayMs
    ),
    autoLaunch: typeof obj.autoLaunch === 'boolean' ? obj.autoLaunch : DEFAULT_SETTINGS.autoLaunch,
    theme: normalizeThemeId(obj.theme, DEFAULT_SETTINGS.theme),
    opacity: clampOpacity(obj.opacity, DEFAULT_SETTINGS.opacity),
    opaqueWhenCollapsed:
      typeof obj.opaqueWhenCollapsed === 'boolean'
        ? obj.opaqueWhenCollapsed
        : DEFAULT_SETTINGS.opaqueWhenCollapsed,
    pinned: typeof obj.pinned === 'boolean' ? obj.pinned : DEFAULT_SETTINGS.pinned,
    capsuleTopX:
      typeof obj.capsuleTopX === 'number' && Number.isFinite(obj.capsuleTopX)
        ? Math.round(obj.capsuleTopX)
        : null,
    freeFloatPos:
      obj.freeFloatPos &&
      typeof obj.freeFloatPos.x === 'number' &&
      typeof obj.freeFloatPos.y === 'number' &&
      Number.isFinite(obj.freeFloatPos.x) &&
      Number.isFinite(obj.freeFloatPos.y)
        ? { x: Math.round(obj.freeFloatPos.x), y: Math.round(obj.freeFloatPos.y) }
        : null,
    pomodoroWorkMinutes: clampPomodoroMinutes(
      obj.pomodoroWorkMinutes,
      POMODORO_WORK_MIN_MINUTES,
      POMODORO_WORK_MAX_MINUTES,
      DEFAULT_SETTINGS.pomodoroWorkMinutes
    ),
    pomodoroShortBreakMinutes: clampPomodoroMinutes(
      obj.pomodoroShortBreakMinutes,
      POMODORO_SHORT_BREAK_MIN_MINUTES,
      POMODORO_SHORT_BREAK_MAX_MINUTES,
      DEFAULT_SETTINGS.pomodoroShortBreakMinutes
    ),
    pomodoroLongBreakMinutes: clampPomodoroMinutes(
      obj.pomodoroLongBreakMinutes,
      POMODORO_LONG_BREAK_MIN_MINUTES,
      POMODORO_LONG_BREAK_MAX_MINUTES,
      DEFAULT_SETTINGS.pomodoroLongBreakMinutes
    ),
    pomodoroLongBreakInterval:
      typeof obj.pomodoroLongBreakInterval === 'number' && obj.pomodoroLongBreakInterval >= 1
        ? Math.min(12, Math.round(obj.pomodoroLongBreakInterval))
        : DEFAULT_SETTINGS.pomodoroLongBreakInterval,
    defaultDailyReminderTime:
      typeof obj.defaultDailyReminderTime === 'string' &&
      /^\d{2}:\d{2}$/.test(obj.defaultDailyReminderTime)
        ? obj.defaultDailyReminderTime
        : DEFAULT_SETTINGS.defaultDailyReminderTime,
    defaultReminderOffsets: Array.isArray(obj.defaultReminderOffsets)
      ? normalizeReminderOffsets(obj.defaultReminderOffsets)
      : typeof obj.reminderAdvanceMinutes === 'number' && obj.reminderAdvanceMinutes > 0
        ? [Math.round(obj.reminderAdvanceMinutes)]
        : [...DEFAULT_SETTINGS.defaultReminderOffsets],
    reminderAdvanceMinutes:
      typeof obj.reminderAdvanceMinutes === 'number' && obj.reminderAdvanceMinutes >= 0
        ? Math.min(43200, Math.round(obj.reminderAdvanceMinutes))
        : DEFAULT_SETTINGS.reminderAdvanceMinutes,
    soundEnabled:
      typeof obj.soundEnabled === 'boolean' ? obj.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    soundPreset: normalizeSoundPreset(obj.soundPreset),
    pomodoroAlarmMode: normalizePomodoroAlarmMode(obj.pomodoroAlarmMode),
    soundVolume: normalizeSoundVolume(obj.soundVolume),
    systemNotificationEnabled:
      typeof obj.systemNotificationEnabled === 'boolean'
        ? obj.systemNotificationEnabled
        : DEFAULT_SETTINGS.systemNotificationEnabled
  }
}

function sanitizeStoreData(raw: unknown): StoreData | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Partial<StoreData>
  if (!Array.isArray(obj.todos) || !Array.isArray(obj.focusSessions)) {
    return null
  }

  const settings = sanitizeSettings(obj.settings)

  const todos: TodoItem[] = obj.todos
    .filter((item): item is TodoItem => Boolean(item && typeof item === 'object' && item.id && item.title))
    .map((item) => {
      const dueDate = typeof item.dueDate === 'string' && item.dueDate ? item.dueDate : null
      const dueTime = dueDate && typeof item.dueTime === 'string' && item.dueTime ? item.dueTime : null
      const reminderOffsets = Array.isArray(item.reminderOffsets)
        ? normalizeReminderOffsets(item.reminderOffsets)
        : dueDate
          ? [...settings.defaultReminderOffsets]
          : []
      const customReminders = Array.isArray(item.customReminders)
        ? normalizeCustomReminders(item.customReminders)
        : []
      const rawKeys = Array.isArray(item.remindedKeys)
        ? item.remindedKeys.map((k) => String(k)).filter(Boolean)
        : []
      if (typeof item.remindedForKey === 'string' && item.remindedForKey && !rawKeys.includes(item.remindedForKey)) {
        rawKeys.push(item.remindedForKey)
      }

      return {
        id: String(item.id),
        title: String(item.title),
        priority:
          item.priority === 'high' || item.priority === 'medium' || item.priority === 'normal'
            ? item.priority
            : 'normal',
        tags: Array.isArray(item.tags)
          ? Array.from(new Set(item.tags.map((t) => String(t).trim()).filter(Boolean)))
          : [],
        isMyDay: Boolean(item.isMyDay),
        dueDate,
        dueTime,
        reminderOffsets,
        customReminders,
        snoozedUntil: typeof item.snoozedUntil === 'string' ? item.snoozedUntil : null,
        remindedForKey: typeof item.remindedForKey === 'string' ? item.remindedForKey : null,
        remindedKeys: Array.from(new Set(rawKeys)),
        completed: Boolean(item.completed),
        completedAt: typeof item.completedAt === 'string' ? item.completedAt : null,
        archived: Boolean(item.archived),
        archivedAt: typeof item.archivedAt === 'string' ? item.archivedAt : null,
        pomodoroCount:
          typeof item.pomodoroCount === 'number' && Number.isFinite(item.pomodoroCount)
            ? Math.max(0, Math.floor(item.pomodoroCount))
            : 0,
        focusSeconds:
          typeof item.focusSeconds === 'number' && Number.isFinite(item.focusSeconds)
            ? Math.max(0, Math.floor(item.focusSeconds))
            : 0,
        createdAt:
          typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        updatedAt:
          typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString()
      }
    })

  const focusSessions: FocusSessionRecord[] = obj.focusSessions
    .filter((s): s is FocusSessionRecord => Boolean(s && typeof s === 'object' && s.id))
    .map((s) => ({
      id: String(s.id),
      taskId: typeof s.taskId === 'string' ? s.taskId : null,
      taskTitleSnapshot:
        typeof s.taskTitleSnapshot === 'string' && s.taskTitleSnapshot
          ? s.taskTitleSnapshot
          : '自由专注',
      startedAt: typeof s.startedAt === 'string' ? s.startedAt : new Date().toISOString(),
      endedAt: typeof s.endedAt === 'string' ? s.endedAt : new Date().toISOString(),
      durationSeconds:
        typeof s.durationSeconds === 'number' && Number.isFinite(s.durationSeconds)
          ? Math.max(0, Math.floor(s.durationSeconds))
          : 0,
      completedFullPomodoro: Boolean(s.completedFullPomodoro)
    }))

  return {
    version: 1,
    todos,
    focusSessions,
    settings
  }
}

export class PortableStore {
  private readonly dataDir: string
  private readonly storePath: string
  private readonly tmpPath: string
  private data: StoreData
  private readonly listeners = new Set<(data: StoreData) => void>()

  constructor() {
    const baseDir = app.isPackaged
      ? process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(app.getPath('exe'))
      : app.getAppPath()

    this.dataDir = path.join(baseDir, 'data')
    this.storePath = path.join(this.dataDir, 'store.json')
    this.tmpPath = path.join(this.dataDir, 'store.json.tmp')
    this.data = this.loadOrInit()
  }

  public getDataDir(): string {
    return this.dataDir
  }

  public getStorePath(): string {
    return this.storePath
  }

  public getData(): StoreData {
    return this.data
  }

  public subscribe(listener: (data: StoreData) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emitChange(): void {
    for (const listener of this.listeners) {
      listener(this.data)
    }
  }

  private ensureDir(): void {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true })
    }
  }

  private loadOrInit(): StoreData {
    this.ensureDir()
    if (!fs.existsSync(this.storePath)) {
      const initial = createDefaultStoreData()
      this.persistAtomic(initial)
      return initial
    }

    try {
      const rawText = fs.readFileSync(this.storePath, 'utf-8')
      const parsed = JSON.parse(rawText)
      const sanitized = sanitizeStoreData(parsed)
      if (sanitized) {
        return sanitized
      }
      throw new Error('Invalid store schema')
    } catch {
      // 保留损坏副本防止数据意外丢失
      try {
        const backupPath = path.join(
          this.dataDir,
          `store.json.corrupt.${Date.now()}.bak`
        )
        fs.copyFileSync(this.storePath, backupPath)
      } catch {
        // ignore backup error
      }
      const fallback = createDefaultStoreData()
      this.persistAtomic(fallback)
      return fallback
    }
  }

  private persistAtomic(nextData: StoreData): void {
    this.ensureDir()
    const payload = JSON.stringify(nextData, null, 2)
    fs.writeFileSync(this.tmpPath, payload, 'utf-8')

    let lastErr: unknown = null
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        fs.renameSync(this.tmpPath, this.storePath)
        return
      } catch (err) {
        lastErr = err
      }
    }
    // Windows 杀软短时占锁兜底
    try {
      fs.writeFileSync(this.storePath, payload, 'utf-8')
      if (fs.existsSync(this.tmpPath)) {
        fs.unlinkSync(this.tmpPath)
      }
    } catch {
      throw lastErr
    }
  }

  private commit(nextData: StoreData): StoreData {
    this.data = nextData
    this.persistAtomic(nextData)
    this.emitChange()
    return this.data
  }

  public createTodo(input: CreateTodoInput): TodoItem {
    const now = new Date()
    const nowIso = now.toISOString()
    const cleanTitle = input.title.trim()
    if (!cleanTitle) {
      throw new Error('待办标题不能为空')
    }

    const tags = Array.from(
      new Set((input.tags ?? []).map((t) => t.trim()).filter(Boolean))
    )
    const dueDate = input.dueDate || null
    const dueTime = dueDate && input.dueTime ? input.dueTime : null
    const reminderOffsets =
      input.reminderOffsets !== undefined
        ? normalizeReminderOffsets(input.reminderOffsets)
        : dueDate
          ? [...this.data.settings.defaultReminderOffsets]
          : []
    const customReminders = normalizeCustomReminders(input.customReminders ?? [])

    const draft: TodoItem = {
      id: crypto.randomUUID(),
      title: cleanTitle,
      priority: input.priority ?? 'normal',
      tags,
      isMyDay: Boolean(input.isMyDay),
      dueDate,
      dueTime,
      reminderOffsets,
      customReminders,
      snoozedUntil: null,
      remindedForKey: null,
      remindedKeys: [],
      completed: false,
      completedAt: null,
      archived: false,
      archivedAt: null,
      pomodoroCount: 0,
      focusSeconds: 0,
      createdAt: nowIso,
      updatedAt: nowIso
    }

    // 创建瞬间已早于当前时刻的历史点位自动跳过，防止刚创建即误弹过期提醒
    draft.remindedKeys = collectPastReminderKeys(draft, this.data.settings, now)

    this.commit({
      ...this.data,
      todos: [draft, ...this.data.todos]
    })
    return draft
  }

  public updateTodo(id: string, patch: UpdateTodoInput): TodoItem | null {
    const idx = this.data.todos.findIndex((t) => t.id === id)
    if (idx === -1) return null

    const prev = this.data.todos[idx]
    const now = new Date()
    const nowIso = now.toISOString()

    const nextDueDate = patch.dueDate !== undefined ? patch.dueDate || null : prev.dueDate
    const nextDueTime =
      patch.dueTime !== undefined
        ? nextDueDate && patch.dueTime
          ? patch.dueTime
          : null
        : nextDueDate
          ? prev.dueTime
          : null

    const nextReminderOffsets =
      patch.reminderOffsets !== undefined
        ? normalizeReminderOffsets(patch.reminderOffsets)
        : !prev.dueDate && nextDueDate && prev.reminderOffsets.length === 0
          ? [...this.data.settings.defaultReminderOffsets]
          : prev.reminderOffsets

    const nextCustomReminders =
      patch.customReminders !== undefined
        ? normalizeCustomReminders(patch.customReminders)
        : prev.customReminders

    const dueChanged = nextDueDate !== prev.dueDate || nextDueTime !== prev.dueTime
    const reminderConfigChanged =
      dueChanged ||
      patch.reminderOffsets !== undefined ||
      patch.customReminders !== undefined

    let nextCompleted = prev.completed
    let nextCompletedAt = prev.completedAt
    let nextArchived = prev.archived
    let nextArchivedAt = prev.archivedAt
    let nextSnoozedUntil = dueChanged ? null : prev.snoozedUntil
    let nextRemindedKeys = [...prev.remindedKeys]
    let nextRemindedForKey = dueChanged ? null : prev.remindedForKey

    if (patch.completed !== undefined && patch.completed !== prev.completed) {
      nextCompleted = patch.completed
      if (nextCompleted) {
        nextCompletedAt = nowIso
        nextSnoozedUntil = null
      } else {
        nextCompletedAt = null
        nextArchived = false
        nextArchivedAt = null
      }
    }

    if (patch.archived !== undefined && patch.archived !== prev.archived) {
      nextArchived = patch.archived
      nextArchivedAt = nextArchived ? nowIso : null
    }

    const updated: TodoItem = {
      ...prev,
      title:
        patch.title !== undefined && patch.title.trim() ? patch.title.trim() : prev.title,
      priority: patch.priority ?? prev.priority,
      tags:
        patch.tags !== undefined
          ? Array.from(new Set(patch.tags.map((t) => t.trim()).filter(Boolean)))
          : prev.tags,
      isMyDay: patch.isMyDay !== undefined ? patch.isMyDay : prev.isMyDay,
      dueDate: nextDueDate,
      dueTime: nextDueTime,
      reminderOffsets: nextReminderOffsets,
      customReminders: nextCustomReminders,
      snoozedUntil: nextSnoozedUntil,
      remindedForKey: nextRemindedForKey,
      remindedKeys: nextRemindedKeys,
      completed: nextCompleted,
      completedAt: nextCompletedAt,
      archived: nextArchived,
      archivedAt: nextArchivedAt,
      updatedAt: nowIso
    }

    if (reminderConfigChanged) {
      // 保留仍有效的旧已提醒 key，并跳过本次修改瞬间已过期的历史点位
      const activeKeys = new Set(
        buildScheduledReminders(updated, this.data.settings, true).map((pt) => pt.key)
      )
      const preserved = prev.remindedKeys.filter((k) => activeKeys.has(k))
      const pastKeys = collectPastReminderKeys(updated, this.data.settings, now)
      updated.remindedKeys = Array.from(new Set([...preserved, ...pastKeys]))
      updated.remindedForKey = updated.remindedKeys[updated.remindedKeys.length - 1] ?? null
    }

    const nextTodos = [...this.data.todos]
    nextTodos[idx] = updated
    this.commit({ ...this.data, todos: nextTodos })
    return updated
  }

  public toggleTodoCompleted(id: string): TodoItem | null {
    const existing = this.data.todos.find((t) => t.id === id)
    if (!existing) return null
    return this.updateTodo(id, { completed: !existing.completed })
  }

  public deleteTodo(id: string): boolean {
    const nextTodos = this.data.todos.filter((t) => t.id !== id)
    if (nextTodos.length === this.data.todos.length) return false
    this.commit({ ...this.data, todos: nextTodos })
    return true
  }

  public archiveCompleted(targetIds?: string[]): number {
    const idSet = targetIds ? new Set(targetIds) : null
    const nowIso = new Date().toISOString()
    let count = 0

    const nextTodos = this.data.todos.map((todo) => {
      const match = todo.completed && !todo.archived && (!idSet || idSet.has(todo.id))
      if (!match) return todo
      count += 1
      return {
        ...todo,
        archived: true,
        archivedAt: nowIso,
        updatedAt: nowIso
      }
    })

    if (count > 0) {
      this.commit({ ...this.data, todos: nextTodos })
    }
    return count
  }

  public restoreTodo(id: string): TodoItem | null {
    const idx = this.data.todos.findIndex((t) => t.id === id)
    if (idx === -1) return null
    const nowIso = new Date().toISOString()
    const restored: TodoItem = {
      ...this.data.todos[idx],
      completed: false,
      completedAt: null,
      archived: false,
      archivedAt: null,
      updatedAt: nowIso
    }
    const nextTodos = [...this.data.todos]
    nextTodos[idx] = restored
    this.commit({ ...this.data, todos: nextTodos })
    return restored
  }

  public clearArchived(): number {
    const nextTodos = this.data.todos.filter((t) => !t.archived)
    const removed = this.data.todos.length - nextTodos.length
    if (removed > 0) {
      this.commit({ ...this.data, todos: nextTodos })
    }
    return removed
  }

  public markRemindedKeys(id: string, reminderKeys: string[]): boolean {
    if (reminderKeys.length === 0) return false
    const idx = this.data.todos.findIndex((t) => t.id === id)
    if (idx === -1) return false
    const prev = this.data.todos[idx]
    const merged = Array.from(new Set([...prev.remindedKeys, ...reminderKeys]))
    if (merged.length === prev.remindedKeys.length) return false

    const nextTodos = [...this.data.todos]
    nextTodos[idx] = {
      ...prev,
      remindedKeys: merged,
      remindedForKey: reminderKeys[reminderKeys.length - 1] ?? prev.remindedForKey,
      updatedAt: new Date().toISOString()
    }
    this.commit({ ...this.data, todos: nextTodos })
    return true
  }

  public snoozeReminder(id: string, minutes: number): TodoItem | null {
    const idx = this.data.todos.findIndex((t) => t.id === id)
    if (idx === -1) return null
    const now = Date.now()
    const snoozeUntilIso = new Date(now + Math.max(1, minutes) * 60_000).toISOString()
    const nextTodos = [...this.data.todos]
    nextTodos[idx] = {
      ...this.data.todos[idx],
      snoozedUntil: snoozeUntilIso,
      updatedAt: new Date(now).toISOString()
    }
    this.commit({ ...this.data, todos: nextTodos })
    return nextTodos[idx]
  }

  public dismissReminder(id: string, reminderKey: string): TodoItem | null {
    const idx = this.data.todos.findIndex((t) => t.id === id)
    if (idx === -1) return null
    const prev = this.data.todos[idx]
    const merged = Array.from(new Set([...prev.remindedKeys, reminderKey]))
    const nextTodos = [...this.data.todos]
    nextTodos[idx] = {
      ...prev,
      remindedKeys: merged,
      remindedForKey: reminderKey,
      updatedAt: new Date().toISOString()
    }
    this.commit({ ...this.data, todos: nextTodos })
    return nextTodos[idx]
  }

  public recordFocusSession(input: RecordFocusSessionInput): {
    recorded: boolean
    recordedSeconds: number
    pomodoroDelta: number
    data: StoreData
  } {
    const settlement = settleFocusSession(input.elapsedSeconds, input.isNaturalCompletion)
    if (!settlement.shouldRecord) {
      return {
        recorded: false,
        recordedSeconds: 0,
        pomodoroDelta: 0,
        data: this.data
      }
    }

    const record: FocusSessionRecord = {
      id: crypto.randomUUID(),
      taskId: input.taskId,
      taskTitleSnapshot: input.taskTitleSnapshot.trim() || '自由专注',
      startedAt: input.startedAt,
      endedAt: input.endedAt,
      durationSeconds: settlement.recordedSeconds,
      completedFullPomodoro: settlement.pomodoroDelta > 0
    }

    const nowIso = new Date().toISOString()
    const nextTodos = this.data.todos.map((todo) => {
      if (!input.taskId || todo.id !== input.taskId) return todo
      return {
        ...todo,
        focusSeconds: todo.focusSeconds + settlement.recordedSeconds,
        pomodoroCount: todo.pomodoroCount + settlement.pomodoroDelta,
        updatedAt: nowIso
      }
    })

    const committed = this.commit({
      ...this.data,
      todos: nextTodos,
      focusSessions: [record, ...this.data.focusSessions]
    })

    return {
      recorded: true,
      recordedSeconds: settlement.recordedSeconds,
      pomodoroDelta: settlement.pomodoroDelta,
      data: committed
    }
  }

  public updateSettings(patch: Partial<AppSettings>): AppSettings {
    const merged = sanitizeSettings({ ...this.data.settings, ...patch })
    this.commit({
      ...this.data,
      settings: merged
    })
    return merged
  }

  public async exportBackup(parentWindow: BrowserWindow | null): Promise<BackupActionResult> {
    const dateTag = new Date().toISOString().slice(0, 10)
    const options = {
      title: '导出 PerchTodo 数据备份',
      defaultPath: path.join(this.dataDir, `perchtodo-backup-${dateTag}.json`),
      filters: [{ name: 'JSON 备份文件', extensions: ['json'] }]
    }

    const result = parentWindow
      ? await dialog.showSaveDialog(parentWindow, options)
      : await dialog.showSaveDialog(options)

    if (result.canceled || !result.filePath) {
      return { ok: false, canceled: true }
    }

    try {
      fs.writeFileSync(result.filePath, JSON.stringify(this.data, null, 2), 'utf-8')
      return { ok: true, filePath: result.filePath }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : '导出备份失败'
      }
    }
  }

  public async importBackup(parentWindow: BrowserWindow | null): Promise<BackupActionResult> {
    const options = {
      title: '导入 PerchTodo 数据备份',
      defaultPath: this.dataDir,
      properties: ['openFile' as const],
      filters: [{ name: 'JSON 备份文件', extensions: ['json'] }]
    }

    const result = parentWindow
      ? await dialog.showOpenDialog(parentWindow, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true }
    }

    const filePath = result.filePaths[0]
    try {
      const rawText = fs.readFileSync(filePath, 'utf-8')
      const parsed = JSON.parse(rawText)
      const sanitized = sanitizeStoreData(parsed)
      if (!sanitized) {
        return { ok: false, error: '备份文件格式无效：缺少 todos 或 focusSessions 字段' }
      }
      const committed = this.commit(sanitized)
      return { ok: true, filePath, data: committed }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : '解析备份文件失败'
      }
    }
  }
}
