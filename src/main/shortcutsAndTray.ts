import { app, globalShortcut, Menu, shell, Tray } from 'electron'
import type { ShortcutUpdateResult } from '../shared/types'
import { createAppNativeIcon } from './iconFactory'
import type { PortableStore } from './storage'
import type { WindowManager } from './windowManager'

export class ShortcutsAndTrayManager {
  private tray: Tray | null = null
  private activeShortcut: string | null = null

  constructor(
    private readonly store: PortableStore,
    private readonly windowManager: WindowManager
  ) {}

  public init(): void {
    this.createTray()
    const { settings } = this.store.getData()
    if (settings.globalShortcut) {
      this.registerShortcut(settings.globalShortcut)
    }
    this.applyAutoLaunch(settings.autoLaunch)
  }

  private createTray(): void {
    const tray = new Tray(createAppNativeIcon(32))
    tray.setToolTip('PerchTodo · 悬浮待办与番茄钟')
    tray.on('click', () => {
      this.windowManager.toggleExpandFromShortcut('tray')
    })

    const menu = Menu.buildFromTemplate([
      {
        label: '展开 / 收起面板',
        click: () => this.windowManager.toggleExpandFromShortcut('tray')
      },
      {
        label: '重置回默认顶边位置',
        click: () => this.windowManager.resetToTopCenter()
      },
      {
        label: '立即归档已完成',
        click: () => {
          this.store.archiveCompleted()
        }
      },
      { type: 'separator' },
      {
        label: '打开本地 data/ 目录',
        click: () => {
          void shell.openPath(this.store.getDataDir())
        }
      },
      { type: 'separator' },
      {
        label: '退出 PerchTodo',
        click: () => {
          this.windowManager.markQuitting()
          app.quit()
        }
      }
    ])

    tray.setContextMenu(menu)
    this.tray = tray
  }

  private registerShortcut(accelerator: string): boolean {
    try {
      const ok = globalShortcut.register(accelerator, () => {
        this.windowManager.toggleExpandFromShortcut('shortcut')
      })
      if (ok) {
        this.activeShortcut = accelerator
      }
      return ok
    } catch {
      return false
    }
  }

  public updateShortcut(newAccelerator: string): ShortcutUpdateResult {
    const trimmed = newAccelerator.trim()
    const previous = this.activeShortcut || this.store.getData().settings.globalShortcut

    // 空字符串表示关闭全局唤起快捷键
    if (!trimmed) {
      if (this.activeShortcut) {
        try {
          globalShortcut.unregister(this.activeShortcut)
        } catch {
          // ignore
        }
        this.activeShortcut = null
      }
      this.store.updateSettings({ globalShortcut: '' })
      return { ok: true, shortcut: '' }
    }

    if (trimmed === this.activeShortcut) {
      this.store.updateSettings({ globalShortcut: trimmed })
      return { ok: true, shortcut: trimmed }
    }

    if (this.activeShortcut) {
      try {
        globalShortcut.unregister(this.activeShortcut)
      } catch {
        // ignore
      }
      this.activeShortcut = null
    }

    const ok = this.registerShortcut(trimmed)
    if (ok) {
      this.store.updateSettings({ globalShortcut: trimmed })
      return { ok: true, shortcut: trimmed }
    }

    // 注册失败回滚旧快捷键
    if (previous) {
      this.registerShortcut(previous)
    }
    return {
      ok: false,
      shortcut: previous,
      error: `快捷键 "${trimmed}" 无效或已被其他应用占用`
    }
  }

  public applyAutoLaunch(enabled: boolean): void {
    try {
      if (app.isPackaged) {
        app.setLoginItemSettings({
          openAtLogin: enabled,
          path: process.execPath
        })
      }
    } catch {
      // ignore in non-supported environments
    }
  }

  public dispose(): void {
    globalShortcut.unregisterAll()
    this.activeShortcut = null
    if (this.tray) {
      this.tray.destroy()
      this.tray = null
    }
  }
}
