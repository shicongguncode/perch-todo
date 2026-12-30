import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(__dirname, '..')
const releaseDir = path.join(projectRoot, 'release')
const unpackedDir = path.join(releaseDir, 'win-unpacked')
const liveDataDir = path.join(unpackedDir, 'data')
const backupDataDir = path.join(releaseDir, '.preserved-data')

function runStep(command, args) {
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: process.env
  })
  if (result.error) {
    throw result.error
  }
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${command} ${args.join(' ')}`)
  }
}

function hasAnyFile(dirPath) {
  if (!fs.existsSync(dirPath)) return false
  return fs.readdirSync(dirPath).length > 0
}

function backupUserData() {
  if (!hasAnyFile(liveDataDir)) {
    return fs.existsSync(backupDataDir)
  }
  fs.mkdirSync(releaseDir, { recursive: true })
  fs.rmSync(backupDataDir, { recursive: true, force: true })
  fs.cpSync(liveDataDir, backupDataDir, { recursive: true, force: true })
  console.log(`[build:portable] 已备份用户数据目录 -> ${backupDataDir}`)
  return true
}

function restoreUserData(buildSucceeded) {
  if (!fs.existsSync(backupDataDir)) return
  if (!fs.existsSync(unpackedDir)) {
    console.warn(`[build:portable] 打包目录尚未生成，用户数据备份仍安全保留在：${backupDataDir}`)
    return
  }
  fs.cpSync(backupDataDir, liveDataDir, { recursive: true, force: true })
  const backedStore = path.join(backupDataDir, 'store.json')
  const restoredStore = path.join(liveDataDir, 'store.json')
  if (fs.existsSync(backedStore) && !fs.existsSync(restoredStore)) {
    throw new Error(`数据还原校验失败，备份保留在：${backupDataDir}`)
  }
  if (buildSucceeded) {
    fs.rmSync(backupDataDir, { recursive: true, force: true })
  }
  console.log(`[build:portable] 已自动还原用户数据目录 -> ${liveDataDir}`)
}

let hasBackup = false
let buildSucceeded = false

try {
  // 1. 先编译产物；若编译失败，完全不触碰现有 release/win-unpacked
  runStep('pnpm', ['exec', 'electron-vite', 'build'])

  // 2. 在 electron-builder 清空 release/win-unpacked 前备份现有 data/
  hasBackup = backupUserData()

  // 3. 执行绿色便携目录打包
  runStep('pnpm', ['exec', 'electron-builder', '--win', 'dir', '--config', 'electron-builder.yml'])
  buildSucceeded = true
} finally {
  if (hasBackup) {
    restoreUserData(buildSucceeded)
  }
}
