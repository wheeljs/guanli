import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'

import { zipSync } from 'fflate'

function pad2(value) {
  return value < 10 ? `0${value}` : String(value)
}

function defaultVersion(date) {
  return [
    date.getFullYear(),
    pad2(date.getMonth() + 1),
    pad2(date.getDate()),
    `${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`,
  ].join('.')
}

function collectFiles(rootDir) {
  const files = {}
  const stack = [rootDir]
  while (stack.length > 0) {
    const dir = stack.pop()
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = join(dir, entry.name)
      if (entry.isDirectory()) {
        stack.push(fullPath)
        continue
      }
      if (!entry.isFile()) {
        continue
      }
      const relativePath = fullPath
        .slice(rootDir.length + 1)
        .split('\\')
        .join('/')
      files[relativePath] = new Uint8Array(readFileSync(fullPath))
    }
  }
  return files
}

const projectRoot = resolve(import.meta.dirname, '..')
const distDir = resolve(projectRoot, process.env.OTA_DIST_DIR ?? 'dist')
const outDir = resolve(projectRoot, process.env.OTA_OUT_DIR ?? 'ota')
const version = (process.env.OTA_VERSION ?? defaultVersion(new Date())).trim()
const notes = (process.env.OTA_NOTES ?? '').trim()
const minNativeVersion = (process.env.OTA_MIN_NATIVE_VERSION ?? '').trim()

if (!version) {
  throw new Error('OTA_VERSION 不能为空')
}
if (!existsSync(join(distDir, 'index.html'))) {
  throw new Error(`未找到 ${distDir} 下的 index.html，请先执行 pnpm build`)
}

const files = collectFiles(distDir)
if (!files['index.html']) {
  throw new Error('dist 根目录缺少 index.html')
}
for (const name of Object.keys(files)) {
  if (name.startsWith('.') || name.includes('/.')) {
    throw new Error(`资源包不能包含隐藏文件或目录：${name}`)
  }
}

const zipBytes = zipSync(files, { level: 6 })
const checksum = createHash('sha256').update(zipBytes).digest('hex')
const zipName = `guanli-web-${version.replace(/[^0-9A-Za-z._-]/g, '_')}.zip`
const manifest = {
  version,
  url: zipName,
  checksum,
  size: zipBytes.byteLength,
  publishedAt: new Date().toISOString(),
  ...(notes ? { notes } : {}),
  ...(minNativeVersion ? { minNativeVersion } : {}),
}

mkdirSync(outDir, { recursive: true })
const zipPath = join(outDir, zipName)
const manifestPath = join(outDir, 'latest.json')
writeFileSync(zipPath, zipBytes)
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

const fileCount = Object.keys(files).length
const sizeKb = (statSync(zipPath).size / 1024).toFixed(1)
console.log(`已生成资源包：${zipPath}`)
console.log(`已生成清单：${manifestPath}`)
console.log(`版本 ${version} · ${fileCount} 个文件 · ${sizeKb} KB · SHA-256 ${checksum}`)
console.log('把这两个文件上传到同一个 HTTPS 目录后，在 App 设置页填写 latest.json 的完整地址即可。')
