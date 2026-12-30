import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS } from '../shared/ipc'
import type {
  AppSettings,
  BackupActionResult,
  CreateTodoInput,
  RecordFocusSessionInput,
  ReminderAlertPayload,
  ShortcutUpdateResult,
  StoreData,
  TodoItem,
  UpdateTodoInput,
  WallpaperThemePalette,
  WindowCommandEvent
} from '../shared/types'

export interface PerchApi {
  getState: () => Promise<StoreData>
  getDataDir: () => Promise<string>
  getWallpaperTheme: () => Promise<WallpaperThemePalette>
  refreshWallpaperTheme: () => Promise<WallpaperThemePalette>
  createTodo: (input: CreateTodoInput) => Promise<TodoItem>
  updateTodo: (id: string, patch: UpdateTodoInput) => Promise<TodoItem | null>
  toggleTodoCompleted: (id: string) => Promise<TodoItem | null>
  deleteTodo: (id: string) => Promise<boolean>
  archiveCompleted: (ids?: string[]) => Promise<number>
  restoreTodo: (id: string) => Promise<TodoItem | null>
  clearArchived: () => Promise<number>
  snoozeReminder: (id: string, minutes: number) => Promise<TodoItem | null>
  dismissReminder: (id: string, reminderKey: string) => Promise<TodoItem | null>
  recordFocusSession: (input: RecordFocusSessionInput) => Promise<{
    recorded: boolean
    recordedSeconds: number
    pomodoroDelta: number
    data: StoreData
  }>
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>
  setGlobalShortcut: (accelerator: string) => Promise<ShortcutUpdateResult>
  exportBackup: () => Promise<BackupActionResult>
  importBackup: () => Promise<BackupActionResult>
  openDataDir: () => Promise<boolean>

  setIgnoreMouseEvents: (ignore: boolean) => void
  setPinned: (pinned: boolean) => Promise<AppSettings>
  startWindowDrag: (mode: 'top-edge' | 'free') => void
  updateWindowDrag: () => void
  endWindowDrag: () => void
  resetWindowPosition: () => Promise<AppSettings>
  focusWindow: () => void
  showInactive: () => void
  notifyPomodoroEvent: (title: string, body: string) => void

  onStateChanged: (cb: (data: StoreData) => void) => () => void
  onReminderTriggered: (cb: (payload: ReminderAlertPayload) => void) => () => void
  onWindowCommand: (cb: (event: WindowCommandEvent) => void) => () => void
  onWallpaperThemeChanged: (cb: (palette: WallpaperThemePalette) => void) => () => void
}

const perchApi: PerchApi = {
  getState: () => ipcRenderer.invoke(IPC_CHANNELS.GET_STATE),
  getDataDir: () => ipcRenderer.invoke(IPC_CHANNELS.GET_DATA_DIR),
  getWallpaperTheme: () => ipcRenderer.invoke(IPC_CHANNELS.GET_WALLPAPER_THEME),
  refreshWallpaperTheme: () => ipcRenderer.invoke(IPC_CHANNELS.REFRESH_WALLPAPER_THEME),
  createTodo: (input) => ipcRenderer.invoke(IPC_CHANNELS.CREATE_TODO, input),
  updateTodo: (id, patch) => ipcRenderer.invoke(IPC_CHANNELS.UPDATE_TODO, id, patch),
  toggleTodoCompleted: (id) => ipcRenderer.invoke(IPC_CHANNELS.TOGGLE_TODO_COMPLETED, id),
  deleteTodo: (id) => ipcRenderer.invoke(IPC_CHANNELS.DELETE_TODO, id),
  archiveCompleted: (ids) => ipcRenderer.invoke(IPC_CHANNELS.ARCHIVE_COMPLETED, ids),
  restoreTodo: (id) => ipcRenderer.invoke(IPC_CHANNELS.RESTORE_TODO, id),
  clearArchived: () => ipcRenderer.invoke(IPC_CHANNELS.CLEAR_ARCHIVED),
  snoozeReminder: (id, minutes) =>
    ipcRenderer.invoke(IPC_CHANNELS.SNOOZE_REMINDER, id, minutes),
  dismissReminder: (id, reminderKey) =>
    ipcRenderer.invoke(IPC_CHANNELS.DISMISS_REMINDER, id, reminderKey),
  recordFocusSession: (input) =>
    ipcRenderer.invoke(IPC_CHANNELS.RECORD_FOCUS_SESSION, input),
  updateSettings: (patch) => ipcRenderer.invoke(IPC_CHANNELS.UPDATE_SETTINGS, patch),
  setGlobalShortcut: (accelerator) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_GLOBAL_SHORTCUT, accelerator),
  exportBackup: () => ipcRenderer.invoke(IPC_CHANNELS.EXPORT_BACKUP),
  importBackup: () => ipcRenderer.invoke(IPC_CHANNELS.IMPORT_BACKUP),
  openDataDir: () => ipcRenderer.invoke(IPC_CHANNELS.OPEN_DATA_DIR),

  setIgnoreMouseEvents: (ignore) => ipcRenderer.send(IPC_CHANNELS.SET_IGNORE_MOUSE, ignore),
  setPinned: (pinned) => ipcRenderer.invoke(IPC_CHANNELS.SET_PINNED, pinned),
  startWindowDrag: (mode) => ipcRenderer.send(IPC_CHANNELS.START_WINDOW_DRAG, mode),
  updateWindowDrag: () => ipcRenderer.send(IPC_CHANNELS.UPDATE_WINDOW_DRAG),
  endWindowDrag: () => ipcRenderer.send(IPC_CHANNELS.END_WINDOW_DRAG),
  resetWindowPosition: () => ipcRenderer.invoke(IPC_CHANNELS.RESET_WINDOW_POSITION),
  focusWindow: () => ipcRenderer.send(IPC_CHANNELS.FOCUS_WINDOW),
  showInactive: () => ipcRenderer.send(IPC_CHANNELS.SHOW_INACTIVE),
  notifyPomodoroEvent: (title, body) =>
    ipcRenderer.send(IPC_CHANNELS.NOTIFY_POMODORO_EVENT, title, body),

  onStateChanged: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, data: StoreData) => cb(data)
    ipcRenderer.on(IPC_CHANNELS.ON_STATE_CHANGED, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.ON_STATE_CHANGED, handler)
  },
  onReminderTriggered: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: ReminderAlertPayload) =>
      cb(payload)
    ipcRenderer.on(IPC_CHANNELS.ON_REMINDER_TRIGGERED, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.ON_REMINDER_TRIGGERED, handler)
  },
  onWindowCommand: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, event: WindowCommandEvent) => cb(event)
    ipcRenderer.on(IPC_CHANNELS.ON_WINDOW_COMMAND, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.ON_WINDOW_COMMAND, handler)
  },
  onWallpaperThemeChanged: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, palette: WallpaperThemePalette) =>
      cb(palette)
    ipcRenderer.on(IPC_CHANNELS.ON_WALLPAPER_THEME_CHANGED, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.ON_WALLPAPER_THEME_CHANGED, handler)
  }
}

contextBridge.exposeInMainWorld('perchApi', perchApi)
