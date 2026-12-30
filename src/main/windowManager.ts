import path from 'path'
import { BrowserWindow, screen } from 'electron'
import { IPC_CHANNELS } from '../shared/ipc'
import type { WindowCommandEvent } from '../shared/types'
import { createAppNativeIcon } from './iconFactory'
import type { PortableStore } from './storage'

export const FLOATING_WINDOW_WIDTH = 480
export const FLOATING_WINDOW_HEIGHT = 610

type DragMode = 'top-edge' | 'free'

interface DragSession {
  mode: DragMode
  startCursorX: number
  startCursorY: number
  startWinX: number
  startWinY: number
}

export class WindowManager {
  private win: BrowserWindow | null = null
  private ignoringMouse = false
  private dragSession: DragSession | null = null
  private isQuitting = false
  private cursorWatchTimer: NodeJS.Timeout | null = null
  private lastCursorWasOutside = false

  constructor(private readonly store: PortableStore) {}

  public getWindow(): BrowserWindow | null {
    return this.win
  }

  public markQuitting(): void {
    this.isQuitting = true
  }

  public createMainWindow(): BrowserWindow {
    const initialPos = this.computeInitialPosition()

    const win = new BrowserWindow({
      width: FLOATING_WINDOW_WIDTH,
      height: FLOATING_WINDOW_HEIGHT,
      x: initialPos.x,
      y: initialPos.y,
      frame: false,
      transparent: true,
      thickFrame: false,
      roundedCorners: false,
      backgroundColor: '#00000000',
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      hasShadow: false,
      show: false,
      icon: createAppNativeIcon(64),
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false
      }
    })

    this.win = win
    win.setAlwaysOnTop(true, 'screen-saver')
    try {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    } catch {
      // Windows 部分版本忽略此项
    }

    win.on('ready-to-show', () => {
      // 启动静默置顶显示，不抢占用户当前键盘焦点
      win.showInactive()
      this.setIgnoreMouseEvents(true)
    })

    win.on('blur', () => {
      if (process.platform === 'win32' && !win.isDestroyed()) {
        // 防御 Windows DWM 在透明无边框窗口失焦时残留非客户区标题条/白边
        win.setBackgroundColor('#00000000')
      }
      if (this.dragSession) {
        this.endDrag()
      }
      this.sendWindowCommand({ type: 'window-blurred', source: 'system' })
    })

    win.on('close', (event) => {
      if (!this.isQuitting) {
        event.preventDefault()
        this.sendWindowCommand({ type: 'collapse', source: 'system' })
      }
    })

    win.on('closed', () => {
      this.stopCursorWatcher()
      this.win = null
    })

    if (process.env.ELECTRON_RENDERER_URL) {
      void win.loadURL(process.env.ELECTRON_RENDERER_URL)
    } else {
      void win.loadFile(path.join(__dirname, '../renderer/index.html'))
    }

    return win
  }

  private getPrimaryTopPosition(preferredX: number | null): { x: number; y: number } {
    const primary = screen.getPrimaryDisplay()
    const { x: areaX, width: areaW } = primary.workArea
    // 默认相对屏幕正中右移 265px，开箱自动避让 PixelPerch 等顶部中置胶囊，同时不遮挡右上角窗口按钮
    const centerOffset = areaW >= 1280 ? 265 : 0
    const defaultX = areaX + Math.round((areaW - FLOATING_WINDOW_WIDTH) / 2) + centerOffset
    const rawX = preferredX !== null ? preferredX : defaultX
    const minX = areaX
    const maxX = Math.max(areaX, areaX + areaW - FLOATING_WINDOW_WIDTH)
    return {
      x: Math.max(minX, Math.min(maxX, Math.round(rawX))),
      y: primary.bounds.y
    }
  }

  private clampFreePosition(x: number, y: number): { x: number; y: number } {
    const targetDisplay = screen.getDisplayNearestPoint({
      x: Math.round(x + FLOATING_WINDOW_WIDTH / 2),
      y: Math.round(y + 40)
    })
    const wa = targetDisplay.workArea
    const minX = wa.x - FLOATING_WINDOW_WIDTH + 120
    const maxX = wa.x + wa.width - 120
    const minY = targetDisplay.bounds.y
    const maxY = wa.y + wa.height - 90
    return {
      x: Math.max(minX, Math.min(maxX, Math.round(x))),
      y: Math.max(minY, Math.min(maxY, Math.round(y)))
    }
  }

  private computeInitialPosition(): { x: number; y: number } {
    const { settings } = this.store.getData()
    if (settings.pinned && settings.freeFloatPos) {
      return this.clampFreePosition(settings.freeFloatPos.x, settings.freeFloatPos.y)
    }
    return this.getPrimaryTopPosition(settings.capsuleTopX)
  }

  private stopCursorWatcher(): void {
    if (this.cursorWatchTimer) {
      clearInterval(this.cursorWatchTimer)
      this.cursorWatchTimer = null
    }
    this.lastCursorWasOutside = false
  }

  private syncCursorWatcher(): void {
    if (!this.win || this.win.isDestroyed() || this.ignoringMouse || this.dragSession) {
      this.stopCursorWatcher()
      return
    }
    if (this.cursorWatchTimer) return
    this.lastCursorWasOutside = false
    this.cursorWatchTimer = setInterval(() => {
      if (!this.win || this.win.isDestroyed() || this.ignoringMouse || this.dragSession) {
        this.stopCursorWatcher()
        return
      }
      const cursor = screen.getCursorScreenPoint()
      const bounds = this.win.getBounds()
      const outside =
        cursor.x < bounds.x ||
        cursor.x >= bounds.x + bounds.width ||
        cursor.y < bounds.y ||
        cursor.y >= bounds.y + bounds.height
      if (outside && !this.lastCursorWasOutside) {
        this.lastCursorWasOutside = true
        this.sendWindowCommand({ type: 'cursor-left-window', source: 'system' })
      } else if (!outside) {
        this.lastCursorWasOutside = false
      }
    }, 100)
  }

  public setIgnoreMouseEvents(ignore: boolean): void {
    if (!this.win || this.win.isDestroyed()) return
    // 拖拽中严禁开启鼠标穿透
    const effectiveIgnore = this.dragSession ? false : ignore
    if (this.ignoringMouse === effectiveIgnore) {
      this.syncCursorWatcher()
      return
    }
    this.ignoringMouse = effectiveIgnore
    this.win.setIgnoreMouseEvents(effectiveIgnore, { forward: true })
    this.syncCursorWatcher()
  }

  public startDrag(mode: DragMode): void {
    if (!this.win || this.win.isDestroyed()) return
    const cursor = screen.getCursorScreenPoint()
    const bounds = this.win.getBounds()
    this.dragSession = {
      mode,
      startCursorX: cursor.x,
      startCursorY: cursor.y,
      startWinX: bounds.x,
      startWinY: bounds.y
    }
    this.setIgnoreMouseEvents(false)
  }

  public updateDrag(): void {
    if (!this.win || this.win.isDestroyed() || !this.dragSession) return
    const cursor = screen.getCursorScreenPoint()
    const dx = cursor.x - this.dragSession.startCursorX
    const dy = cursor.y - this.dragSession.startCursorY

    if (this.dragSession.mode === 'top-edge') {
      const display = screen.getDisplayNearestPoint(cursor)
      const wa = display.workArea
      const minX = wa.x
      const maxX = Math.max(wa.x, wa.x + wa.width - FLOATING_WINDOW_WIDTH)
      const nextX = Math.max(minX, Math.min(maxX, Math.round(this.dragSession.startWinX + dx)))
      const nextY = display.bounds.y
      this.win.setPosition(nextX, nextY, false)
    } else {
      const clamped = this.clampFreePosition(
        this.dragSession.startWinX + dx,
        this.dragSession.startWinY + dy
      )
      this.win.setPosition(clamped.x, clamped.y, false)
    }
  }

  public endDrag(): void {
    if (!this.win || this.win.isDestroyed() || !this.dragSession) return
    const mode = this.dragSession.mode
    this.dragSession = null
    this.syncCursorWatcher()
    const bounds = this.win.getBounds()

    if (mode === 'top-edge') {
      this.store.updateSettings({ capsuleTopX: bounds.x })
    } else {
      this.store.updateSettings({ freeFloatPos: { x: bounds.x, y: bounds.y } })
    }
  }

  public setPinned(pinned: boolean): void {
    if (!this.win || this.win.isDestroyed()) return
    const { settings } = this.store.getData()

    if (pinned) {
      const currentBounds = this.win.getBounds()
      const target = settings.freeFloatPos
        ? this.clampFreePosition(settings.freeFloatPos.x, settings.freeFloatPos.y)
        : this.clampFreePosition(currentBounds.x, Math.max(24, currentBounds.y))
      this.win.setPosition(target.x, target.y, false)
      this.store.updateSettings({ pinned: true, freeFloatPos: target })
    } else {
      const topPos = this.getPrimaryTopPosition(settings.capsuleTopX)
      this.win.setPosition(topPos.x, topPos.y, false)
      this.store.updateSettings({ pinned: false })
    }
  }

  public resetToTopCenter(): void {
    if (!this.win || this.win.isDestroyed()) return
    const centered = this.getPrimaryTopPosition(null)
    this.win.setPosition(centered.x, centered.y, false)
    this.store.updateSettings({
      pinned: false,
      capsuleTopX: null,
      freeFloatPos: null
    })
    this.win.showInactive()
  }

  public showAndFocus(): void {
    if (!this.win || this.win.isDestroyed()) return
    if (!this.win.isVisible()) {
      this.win.show()
    }
    this.win.setAlwaysOnTop(true, 'screen-saver')
    this.win.focus()
  }

  public showInactiveForAlert(): void {
    if (!this.win || this.win.isDestroyed()) return
    this.win.setAlwaysOnTop(true, 'screen-saver')
    this.win.showInactive()
  }

  public toggleExpandFromShortcut(source: 'shortcut' | 'tray' = 'shortcut'): void {
    if (!this.win || this.win.isDestroyed()) return
    this.showAndFocus()
    this.sendWindowCommand({ type: 'toggle-expand', source })
  }

  public focusTodoFromNotification(todoId: string): void {
    if (!this.win || this.win.isDestroyed()) return
    this.showAndFocus()
    this.sendWindowCommand({ type: 'focus-todo', todoId, source: 'notification' })
  }

  public sendWindowCommand(event: WindowCommandEvent): void {
    if (!this.win || this.win.isDestroyed()) return
    this.win.webContents.send(IPC_CHANNELS.ON_WINDOW_COMMAND, event)
  }
}
