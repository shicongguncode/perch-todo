import { app, ipcMain, shell } from 'electron'
import { IPC_CHANNELS } from '../shared/ipc'
import type {
  AppSettings,
  CreateTodoInput,
  RecordFocusSessionInput,
  UpdateTodoInput
} from '../shared/types'
import { BackgroundScheduler } from './scheduler'
import { ShortcutsAndTrayManager } from './shortcutsAndTray'
import { PortableStore } from './storage'
import { WallpaperThemeService } from './wallpaperTheme'
import { WindowManager } from './windowManager'

let store: PortableStore | null = null
let windowManager: WindowManager | null = null
let scheduler: BackgroundScheduler | null = null
let shortcutsAndTray: ShortcutsAndTrayManager | null = null
let wallpaperThemeService: WallpaperThemeService | null = null

app.setAppUserModelId('com.perchtodo.app')

const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    windowManager?.toggleExpandFromShortcut('tray')
  })

  app.whenReady().then(() => {
    store = new PortableStore()
    windowManager = new WindowManager(store)
    scheduler = new BackgroundScheduler(store, windowManager)
    shortcutsAndTray = new ShortcutsAndTrayManager(store, windowManager)
    wallpaperThemeService = new WallpaperThemeService()

    registerIpcHandlers(store, windowManager, scheduler, shortcutsAndTray, wallpaperThemeService)

    const win = windowManager.createMainWindow()

    // 状态变化统一广播至渲染层
    store.subscribe((nextData) => {
      if (!win.isDestroyed()) {
        win.webContents.send(IPC_CHANNELS.ON_STATE_CHANGED, nextData)
      }
    })

    wallpaperThemeService.subscribe((nextPalette) => {
      if (!win.isDestroyed()) {
        win.webContents.send(IPC_CHANNELS.ON_WALLPAPER_THEME_CHANGED, nextPalette)
      }
    })

    shortcutsAndTray.init()
    scheduler.start()
    void wallpaperThemeService.init()
  })

  app.on('before-quit', () => {
    windowManager?.markQuitting()
    scheduler?.stop()
    shortcutsAndTray?.dispose()
    wallpaperThemeService?.dispose()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}

function registerIpcHandlers(
  portableStore: PortableStore,
  winMgr: WindowManager,
  bgScheduler: BackgroundScheduler,
  trayMgr: ShortcutsAndTrayManager,
  wallpaperTheme: WallpaperThemeService
): void {
  ipcMain.handle(IPC_CHANNELS.GET_STATE, () => portableStore.getData())
  ipcMain.handle(IPC_CHANNELS.GET_DATA_DIR, () => portableStore.getDataDir())
  ipcMain.handle(IPC_CHANNELS.GET_WALLPAPER_THEME, () => wallpaperTheme.getPalette())
  ipcMain.handle(IPC_CHANNELS.REFRESH_WALLPAPER_THEME, () => wallpaperTheme.refresh())

  ipcMain.handle(IPC_CHANNELS.CREATE_TODO, (_e, input: CreateTodoInput) =>
    portableStore.createTodo(input)
  )

  ipcMain.handle(IPC_CHANNELS.UPDATE_TODO, (_e, id: string, patch: UpdateTodoInput) =>
    portableStore.updateTodo(id, patch)
  )

  ipcMain.handle(IPC_CHANNELS.TOGGLE_TODO_COMPLETED, (_e, id: string) =>
    portableStore.toggleTodoCompleted(id)
  )

  ipcMain.handle(IPC_CHANNELS.DELETE_TODO, (_e, id: string) => portableStore.deleteTodo(id))

  ipcMain.handle(IPC_CHANNELS.ARCHIVE_COMPLETED, (_e, ids?: string[]) =>
    portableStore.archiveCompleted(ids)
  )

  ipcMain.handle(IPC_CHANNELS.RESTORE_TODO, (_e, id: string) => portableStore.restoreTodo(id))

  ipcMain.handle(IPC_CHANNELS.CLEAR_ARCHIVED, () => portableStore.clearArchived())

  ipcMain.handle(IPC_CHANNELS.SNOOZE_REMINDER, (_e, id: string, minutes: number) =>
    portableStore.snoozeReminder(id, minutes)
  )

  ipcMain.handle(IPC_CHANNELS.DISMISS_REMINDER, (_e, id: string, reminderKey: string) =>
    portableStore.dismissReminder(id, reminderKey)
  )

  ipcMain.handle(IPC_CHANNELS.RECORD_FOCUS_SESSION, (_e, input: RecordFocusSessionInput) =>
    portableStore.recordFocusSession(input)
  )

  ipcMain.handle(IPC_CHANNELS.UPDATE_SETTINGS, (_e, patch: Partial<AppSettings>) => {
    const updated = portableStore.updateSettings(patch)
    if (patch.autoLaunch !== undefined) {
      trayMgr.applyAutoLaunch(updated.autoLaunch)
    }
    return updated
  })

  ipcMain.handle(IPC_CHANNELS.SET_GLOBAL_SHORTCUT, (_e, accelerator: string) =>
    trayMgr.updateShortcut(accelerator)
  )

  ipcMain.handle(IPC_CHANNELS.EXPORT_BACKUP, () =>
    portableStore.exportBackup(winMgr.getWindow())
  )

  ipcMain.handle(IPC_CHANNELS.IMPORT_BACKUP, () =>
    portableStore.importBackup(winMgr.getWindow())
  )

  ipcMain.handle(IPC_CHANNELS.OPEN_DATA_DIR, async () => {
    await shell.openPath(portableStore.getDataDir())
    return true
  })

  // 窗口鼠标穿透、钉住与拖拽控制
  ipcMain.on(IPC_CHANNELS.SET_IGNORE_MOUSE, (_e, ignore: boolean) => {
    winMgr.setIgnoreMouseEvents(Boolean(ignore))
  })

  ipcMain.handle(IPC_CHANNELS.SET_PINNED, (_e, pinned: boolean) => {
    winMgr.setPinned(Boolean(pinned))
    return portableStore.getData().settings
  })

  ipcMain.on(IPC_CHANNELS.START_WINDOW_DRAG, (_e, mode: 'top-edge' | 'free') => {
    winMgr.startDrag(mode)
  })

  ipcMain.on(IPC_CHANNELS.UPDATE_WINDOW_DRAG, () => {
    winMgr.updateDrag()
  })

  ipcMain.on(IPC_CHANNELS.END_WINDOW_DRAG, () => {
    winMgr.endDrag()
  })

  ipcMain.handle(IPC_CHANNELS.RESET_WINDOW_POSITION, () => {
    winMgr.resetToTopCenter()
    return portableStore.getData().settings
  })

  ipcMain.on(IPC_CHANNELS.FOCUS_WINDOW, () => {
    winMgr.showAndFocus()
  })

  ipcMain.on(IPC_CHANNELS.SHOW_INACTIVE, () => {
    winMgr.showInactiveForAlert()
  })

  ipcMain.on(IPC_CHANNELS.NOTIFY_POMODORO_EVENT, (_e, title: string, body: string) => {
    bgScheduler.sendPomodoroNativeNotification(title, body)
  })
}
