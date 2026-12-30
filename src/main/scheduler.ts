import { Notification, powerMonitor } from 'electron'
import { findAutoArchivableIds, findDueReminders, formatDueBadge } from '../shared/domain'
import { IPC_CHANNELS } from '../shared/ipc'
import type { ReminderAlertPayload } from '../shared/types'
import { createAppNativeIcon } from './iconFactory'
import type { PortableStore } from './storage'
import type { WindowManager } from './windowManager'

export class BackgroundScheduler {
  private timer: NodeJS.Timeout | null = null
  private readonly resumeHandler: () => void

  constructor(
    private readonly store: PortableStore,
    private readonly windowManager: WindowManager
  ) {
    this.resumeHandler = () => {
      this.runTick()
    }
  }

  public start(): void {
    this.runTick()
    this.timer = setInterval(() => {
      this.runTick()
    }, 10_000)
    powerMonitor.on('resume', this.resumeHandler)
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    powerMonitor.off('resume', this.resumeHandler)
  }

  public runTick(): void {
    const now = new Date()
    this.checkAutoArchive(now)
    this.checkDueReminders(now)
  }

  private checkAutoArchive(now: Date): void {
    const { todos } = this.store.getData()
    const archivableIds = findAutoArchivableIds(todos, now)
    if (archivableIds.length > 0) {
      this.store.archiveCompleted(archivableIds)
    }
  }

  private checkDueReminders(now: Date): void {
    const { todos, settings } = this.store.getData()
    const win = this.windowManager.getWindow()

    for (const todo of todos) {
      const hits = findDueReminders(todo, settings, now)
      if (hits.length === 0) continue

      // 先落盘标记全部已命中点位，防止重复弹窗或在休眠唤醒时刷屏
      this.store.markRemindedKeys(
        todo.id,
        hits.map((h) => h.key)
      )

      // 若休眠唤醒同时错过多个点位，展示最近/最紧迫的一个提醒点
      const latest = hits[hits.length - 1]

      const payload: ReminderAlertPayload = {
        todoId: todo.id,
        title: todo.title,
        priority: todo.priority,
        dueDate: todo.dueDate,
        dueTime: todo.dueTime,
        reminderKey: latest.key,
        reminderLabel: latest.label,
        triggeredAt: now.toISOString()
      }

      // 通道一：showInactive 不抢焦点唤醒悬浮胶囊高亮提醒条
      this.windowManager.showInactiveForAlert()
      if (win && !win.isDestroyed()) {
        win.webContents.send(IPC_CHANNELS.ON_REMINDER_TRIGGERED, payload)
      }

      // 通道二：Windows 原生系统通知兜底
      if (settings.systemNotificationEnabled && Notification.isSupported()) {
        const dueLabel = formatDueBadge(todo.dueDate, todo.dueTime, now)
        const notification = new Notification({
          title: `PerchTodo · ${latest.label}`,
          body: dueLabel ? `${todo.title}（截止 ${dueLabel}）` : todo.title,
          icon: createAppNativeIcon(64),
          silent: true
        })
        notification.on('click', () => {
          this.windowManager.focusTodoFromNotification(todo.id)
        })
        notification.show()
      }
    }
  }

  public sendPomodoroNativeNotification(title: string, body: string): void {
    const { settings } = this.store.getData()
    this.windowManager.showInactiveForAlert()
    if (settings.systemNotificationEnabled && Notification.isSupported()) {
      const notification = new Notification({
        title,
        body,
        icon: createAppNativeIcon(64),
        silent: true
      })
      notification.on('click', () => {
        this.windowManager.showAndFocus()
      })
      notification.show()
    }
  }
}
