import React from 'react'
import clsx from 'clsx'
import {
  Archive,
  ChevronUp,
  GripHorizontal,
  ListTodo,
  Pin,
  Settings,
  SquareCheck,
  Timer
} from 'lucide-react'

export type NavTab = 'today' | 'all' | 'pomodoro' | 'archive' | 'settings'

interface TopNavBarProps {
  activeTab: NavTab
  onSelectTab: (tab: NavTab) => void
  pinned: boolean
  onTogglePinned: () => void
  onCollapse: () => void
  overdueCount: number
  pomodoroActive: boolean
  onDragStateChange: (dragging: boolean) => void
}

const NAV_ITEMS: Array<{
  id: NavTab
  label: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: 'today', label: '今日聚焦', icon: SquareCheck },
  { id: 'all', label: '全部待办', icon: ListTodo },
  { id: 'pomodoro', label: '番茄专注', icon: Timer },
  { id: 'archive', label: '归档记录', icon: Archive },
  { id: 'settings', label: '设置', icon: Settings }
]

export const TopNavBar: React.FC<TopNavBarProps> = ({
  activeTab,
  onSelectTab,
  pinned,
  onTogglePinned,
  onCollapse,
  overdueCount,
  pomodoroActive,
  onDragStateChange
}) => {
  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('button')) return

    const dragMode = pinned ? 'free' : 'top-edge'
    const el = e.currentTarget
    onDragStateChange(true)
    window.perchApi.startWindowDrag(dragMode)

    try {
      el.setPointerCapture(e.pointerId)
    } catch {
      // ignore
    }

    const onMove = () => {
      window.perchApi.updateWindowDrag()
    }

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      try {
        el.releasePointerCapture(ev.pointerId)
      } catch {
        // ignore
      }
      window.perchApi.endWindowDrag()
      onDragStateChange(false)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <div
      onPointerDown={handleHeaderPointerDown}
      title={pinned ? '拖动标题栏可自由移动浮窗' : '拖动空白处可沿屏幕顶边左右平移'}
      className={clsx(
        'relative flex h-[46px] shrink-0 items-center justify-between px-3.5 pt-1',
        pinned ? 'cursor-grab active:cursor-grabbing' : 'cursor-ew-resize'
      )}
    >
      {/* 左侧拖拽标识 */}
      <div className="flex w-[64px] items-center">
        {pinned ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-accent/14 px-1.5 py-0.5 text-[10.5px] font-medium text-accent-text">
            <GripHorizontal className="h-3 w-3" />
            已钉住
          </span>
        ) : (
          <span className="text-ink/25">
            <GripHorizontal className="h-3.5 w-3.5" />
          </span>
        )}
      </div>

      {/* 居中 5 枚 PixelPerch 同款 1.6px 线性图标 + 底部激活点 */}
      <nav className="flex items-center gap-1.5" aria-label="主导航">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              title={label}
              className={clsx(
                'group relative flex h-9 w-10 cursor-pointer flex-col items-center justify-center rounded-xl transition-colors duration-150',
                isActive ? 'text-ink' : 'text-ink/42 hover:bg-ink/[0.05] hover:text-ink/82'
              )}
            >
              <Icon className="h-[18px] w-[18px] stroke-[1.6]" />

              {/* 今日逾期克制红点角标 */}
              {id === 'today' && overdueCount > 0 && (
                <span className="absolute top-1.5 right-2 flex h-1.5 w-1.5 rounded-full bg-[#F43F5E] shadow-[0_0_5px_rgba(244,63,94,0.85)]" />
              )}

              {/* 番茄运行中强调色呼吸微点 */}
              {id === 'pomodoro' && pomodoroActive && (
                <span
                  style={{ boxShadow: '0 0 5px var(--perch-accent)' }}
                  className="absolute top-1.5 right-2 flex h-1.5 w-1.5 animate-pulse rounded-full bg-accent"
                />
              )}

              {/* 激活态底部 4px 发光点 */}
              <span
                className={clsx(
                  'mt-1 h-[3.5px] w-[3.5px] rounded-full transition-all duration-200',
                  isActive ? 'perch-active-dot scale-100 opacity-100' : 'scale-0 opacity-0'
                )}
              />
            </button>
          )
        })}
      </nav>

      {/* 右侧钉住与收起控制 */}
      <div className="flex w-[64px] items-center justify-end gap-1">
        <button
          type="button"
          onClick={onTogglePinned}
          title={pinned ? '取消钉住（恢复顶边停靠）' : '钉住桌面自由拖拽'}
          className={clsx(
            'flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors',
            pinned
              ? 'bg-accent/18 text-accent-text'
              : 'text-ink/45 hover:bg-ink/8 hover:text-ink/85'
          )}
        >
          <Pin className={clsx('h-3.5 w-3.5 stroke-[1.8]', pinned && 'rotate-45')} />
        </button>
        {!pinned && (
          <button
            type="button"
            onClick={onCollapse}
            title="收起为顶部胶囊 (Esc)"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-ink/45 transition-colors hover:bg-ink/8 hover:text-ink/85"
          >
            <ChevronUp className="h-4 w-4 stroke-[1.8]" />
          </button>
        )}
      </div>
    </div>
  )
}
