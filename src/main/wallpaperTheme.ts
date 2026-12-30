import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { nativeImage } from 'electron'
import {
  bgraToRgba,
  DEFAULT_WALLPAPER_PALETTE,
  deriveWallpaperPaletteFromRgba
} from '../shared/theme'
import type { WallpaperThemePalette } from '../shared/types'

function queryRegistryWallpaperPath(): Promise<string | null> {
  if (process.platform !== 'win32') return Promise.resolve(null)
  return new Promise((resolve) => {
    execFile(
      'reg',
      ['query', 'HKCU\\Control Panel\\Desktop', '/v', 'WallPaper'],
      { windowsHide: true, timeout: 2500 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve(null)
          return
        }
        const match = /WallPaper\s+REG_\w+\s+(.+)/i.exec(stdout)
        const filePath = match?.[1]?.trim()
        resolve(filePath && fs.existsSync(filePath) ? filePath : null)
      }
    )
  })
}

export class WallpaperThemeService {
  private palette: WallpaperThemePalette = {
    ...DEFAULT_WALLPAPER_PALETTE,
    updatedAt: new Date().toISOString()
  }
  private watcher: fs.FSWatcher | null = null
  private debounceTimer: NodeJS.Timeout | null = null
  private readonly listeners = new Set<(palette: WallpaperThemePalette) => void>()

  public getPalette(): WallpaperThemePalette {
    return this.palette
  }

  public subscribe(listener: (palette: WallpaperThemePalette) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.palette)
    }
  }

  public async init(): Promise<WallpaperThemePalette> {
    await this.refresh()
    this.startWatcher()
    return this.palette
  }

  private getThemesDir(): string | null {
    if (process.platform !== 'win32') return null
    const appData = process.env.APPDATA
    if (!appData) return null
    return path.join(appData, 'Microsoft', 'Windows', 'Themes')
  }

  private async resolveWallpaperFile(): Promise<string | null> {
    const themesDir = this.getThemesDir()
    if (themesDir) {
      const transcoded = path.join(themesDir, 'TranscodedWallpaper')
      if (fs.existsSync(transcoded)) {
        return transcoded
      }
    }
    return queryRegistryWallpaperPath()
  }

  public async refresh(): Promise<WallpaperThemePalette> {
    const nowIso = new Date().toISOString()
    try {
      const filePath = await this.resolveWallpaperFile()
      if (!filePath) {
        this.palette = { ...DEFAULT_WALLPAPER_PALETTE, updatedAt: nowIso }
        this.emit()
        return this.palette
      }

      const image = nativeImage.createFromPath(filePath)
      if (image.isEmpty()) {
        this.palette = { ...DEFAULT_WALLPAPER_PALETTE, updatedAt: nowIso }
        this.emit()
        return this.palette
      }

      const thumb = image.resize({ width: 32, height: 32, quality: 'good' })
      const bitmap = thumb.toBitmap()
      if (!bitmap || bitmap.length < 4) {
        this.palette = { ...DEFAULT_WALLPAPER_PALETTE, updatedAt: nowIso }
        this.emit()
        return this.palette
      }

      const rgba = bgraToRgba(new Uint8Array(bitmap.buffer, bitmap.byteOffset, bitmap.byteLength))
      this.palette = deriveWallpaperPaletteFromRgba(rgba, nowIso)
      this.emit()
      return this.palette
    } catch {
      this.palette = { ...DEFAULT_WALLPAPER_PALETTE, updatedAt: nowIso }
      this.emit()
      return this.palette
    }
  }

  private startWatcher(): void {
    const themesDir = this.getThemesDir()
    if (!themesDir || !fs.existsSync(themesDir)) return
    try {
      this.watcher = fs.watch(themesDir, (_eventType, filename) => {
        if (filename && !filename.toLowerCase().includes('wallpaper')) {
          return
        }
        if (this.debounceTimer) clearTimeout(this.debounceTimer)
        this.debounceTimer = setTimeout(() => {
          this.debounceTimer = null
          void this.refresh()
        }, 650)
      })
      this.watcher.on('error', () => {
        // 忽略偶发权限或目录监听错误
      })
    } catch {
      // ignore watcher setup error
    }
  }

  public dispose(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    if (this.watcher) {
      try {
        this.watcher.close()
      } catch {
        // ignore
      }
      this.watcher = null
    }
  }
}
