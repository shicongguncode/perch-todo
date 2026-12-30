import React, { useMemo, useState } from 'react'
import clsx from 'clsx'
import { RotateCcw, Search, Trash2, X } from 'lucide-react'
import {
  addDaysToLocalDate,
  formatDurationShort,
  formatLocalDate,
  getLocalDateFromIso
} from '@shared/domain'
import type { Priority, TodoItem } from '@shared/types'

interface ArchiveViewProps {
  todos: TodoItem[]
  now: Date
  onRestoreTodo: (id: string) => Promise<void>
  onDeleteTodo: (id: string) => Promise<void>
  onClearArchived: () => Promise<void>
}

const PRIORITY_DOT: Record<Priority, string> = {
  high: 'bg-[#F43F5E]',
  medium: 'bg-[#F59E0B]',
  normal: 'bg-ink/30'
}

export const ArchiveView: React.FC<ArchiveViewProps> = ({
  todos,
  now,
  onRestoreTodo,
  onDeleteTodo,
  onClearArchived
}) => {
  const [query, setQuery] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)

  const archivedAll = useMemo(
    () =>
      todos
        .filter((t) => t.archived)
        .sort((a, b) =>
          (b.archivedAt || b.completedAt || b.updatedAt).localeCompare(
            a.archivedAt || a.completedAt || a.updatedAt
          )
        ),
    [todos]
  )

  const totalFocusSeconds = useMemo(
    () => archivedAll.reduce((acc, item) => acc + item.focusSeconds, 0),
    [archivedAll]
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return archivedAll
    return archivedAll.filter(
      (todo) =>
        todo.title.toLowerCase().includes(q) ||
        todo.tags.some((tag) => tag.toLowerCase().includes(q))
    )
  }, [archivedAll, query])

  const grouped = useMemo(() => {
    const todayStr = formatLocalDate(now)
    const yesterdayStr = addDaysToLocalDate(todayStr, -1)
    const map = new Map<string, TodoItem[]>()

    for (const todo of filtered) {
      const dateKey =
        getLocalDateFromIso(todo.archivedAt || todo.completedAt || todo.updatedAt) || todayStr
      const list = map.get(dateKey)
      if (list) list.push(todo)
      else map.set(dateKey, [todo])
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([dateKey, items]) => ({
        dateKey,
        label:
          dateKey === todayStr ? '今天' : dateKey === yesterdayStr ? '昨天' : dateKey,
        items
      }))
  }, [filtered, now])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3.5 pb-3">
      {/* 搜索框 + 归档摘要 */}
      <div className="perch-input-shell flex h-[36px] shrink-0 items-center gap-2 rounded-full px-3">
        <Search className="h-3.5 w-3.5 text-ink/40" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索归档任务或 #标签..."
          className="w-full bg-transparent text-[12.5px] text-ink placeholder-ink/38 outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="cursor-pointer text-ink/40 hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="mt-2 mb-2 flex shrink-0 items-center justify-between px-1 text-[11.5px]">
        <span className="text-ink/50">
          已归档 <strong className="font-medium text-ink/82">{archivedAll.length}</strong> 项
          {totalFocusSeconds >= 60 && (
            <span className="ml-2 text-accent-text">
              · 累计专注 {formatDurationShort(totalFocusSeconds)}
            </span>
          )}
        </span>

        {archivedAll.length > 0 &&
          (confirmClear ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setConfirmClear(false)
                  void onClearArchived()
                }}
                className="cursor-pointer rounded-md bg-[#F43F5E]/20 px-2 py-0.5 text-[11px] font-medium text-danger hover:bg-[#F43F5E]/30"
              >
                确认清空
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="cursor-pointer rounded-md bg-ink/8 px-2 py-0.5 text-[11px] text-ink/65 hover:bg-ink/14"
              >
                取消
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="cursor-pointer text-[11px] text-ink/42 transition hover:text-danger"
            >
              清空归档
            </button>
          ))}
      </div>

      {/* 按日分组时间轴列表 */}
      <div className="perch-scroll flex-1 overflow-y-auto pr-0.5">
        {grouped.length === 0 ? (
          <div className="flex h-[240px] flex-col items-center justify-center text-center">
            <p className="text-[13px] text-ink/40">
              {query ? '没有匹配的归档记录' : '暂无归档记录'}
            </p>
            <p className="mt-1 text-[11.5px] text-ink/28">
              已完成待办支持一键归档，或于次日 00:00 自动归入此处
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {grouped.map((group) => (
              <div key={group.dateKey}>
                <div className="mb-1.5 flex items-center gap-2 px-1">
                  <span className="text-[11px] font-medium text-ink/55">{group.label}</span>
                  <span className="h-px flex-1 bg-ink/[0.06]" />
                  <span className="text-[10.5px] text-ink/38">{group.items.length}</span>
                </div>

                <ul className="space-y-1">
                  {group.items.map((todo) => (
                    <li
                      key={todo.id}
                      className="perch-card group flex items-center gap-2.5 rounded-xl px-2.5 py-2 transition hover:border-ink/16"
                    >
                      <span
                        className={clsx(
                          'h-2 w-2 shrink-0 rounded-full',
                          PRIORITY_DOT[todo.priority]
                        )}
                      />

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] text-ink/78">{todo.title}</p>
                        {(todo.tags.length > 0 ||
                          todo.pomodoroCount > 0 ||
                          todo.focusSeconds >= 60) && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            {todo.tags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded bg-ink/[0.06] px-1.5 py-0.2 text-[10px] text-ink/50"
                              >
                                #{tag}
                              </span>
                            ))}
                            {(todo.pomodoroCount > 0 || todo.focusSeconds >= 60) && (
                              <span className="text-[10.5px] text-warn">
                                {todo.pomodoroCount > 0 ? `🍅${todo.pomodoroCount}` : '⏱'}
                                {todo.focusSeconds >= 60 &&
                                  ` · ${formatDurationShort(todo.focusSeconds)}`}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => void onRestoreTodo(todo.id)}
                          title="恢复至待办列表"
                          className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-accent-text transition hover:bg-accent/18"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteTodo(todo.id)}
                          title="彻底删除"
                          className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-ink/40 transition hover:bg-[#F43F5E]/18 hover:text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
