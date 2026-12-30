export const IPC_CHANNELS = {
  // Store & Data
  GET_STATE: 'perch:get-state',
  CREATE_TODO: 'perch:create-todo',
  UPDATE_TODO: 'perch:update-todo',
  TOGGLE_TODO_COMPLETED: 'perch:toggle-todo-completed',
  DELETE_TODO: 'perch:delete-todo',
  ARCHIVE_COMPLETED: 'perch:archive-completed',
  RESTORE_TODO: 'perch:restore-todo',
  CLEAR_ARCHIVED: 'perch:clear-archived',
  SNOOZE_REMINDER: 'perch:snooze-reminder',
  DISMISS_REMINDER: 'perch:dismiss-reminder',
  RECORD_FOCUS_SESSION: 'perch:record-focus-session',
  UPDATE_SETTINGS: 'perch:update-settings',
  SET_GLOBAL_SHORTCUT: 'perch:set-global-shortcut',
  EXPORT_BACKUP: 'perch:export-backup',
  IMPORT_BACKUP: 'perch:import-backup',
  OPEN_DATA_DIR: 'perch:open-data-dir',
  GET_DATA_DIR: 'perch:get-data-dir',
  GET_WALLPAPER_THEME: 'perch:get-wallpaper-theme',
  REFRESH_WALLPAPER_THEME: 'perch:refresh-wallpaper-theme',

  // Window & Interaction
  SET_IGNORE_MOUSE: 'perch:set-ignore-mouse',
  SET_PINNED: 'perch:set-pinned',
  START_WINDOW_DRAG: 'perch:start-window-drag',
  UPDATE_WINDOW_DRAG: 'perch:update-window-drag',
  END_WINDOW_DRAG: 'perch:end-window-drag',
  RESET_WINDOW_POSITION: 'perch:reset-window-position',
  FOCUS_WINDOW: 'perch:focus-window',
  SHOW_INACTIVE: 'perch:show-inactive',
  NOTIFY_POMODORO_EVENT: 'perch:notify-pomodoro-event',

  // Main -> Renderer push events
  ON_STATE_CHANGED: 'perch:on-state-changed',
  ON_REMINDER_TRIGGERED: 'perch:on-reminder-triggered',
  ON_WINDOW_COMMAND: 'perch:on-window-command',
  ON_WALLPAPER_THEME_CHANGED: 'perch:on-wallpaper-theme-changed'
} as const
