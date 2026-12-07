import { readFile, mkdir, writeFile } from 'node:fs/promises'

const page = await readFile(new URL('./index.html', import.meta.url), 'utf8')
const source = await readFile(new URL('./worker/index.js', import.meta.url), 'utf8')
const serverDir = new URL('./dist/server/', import.meta.url)
await mkdir(serverDir, { recursive: true })
await writeFile(new URL('index.js', serverDir), 'const page = ' +
  JSON.stringify(page.replace('<html lang="zh-CN">', '<html lang="zh-CN" data-hosted="true">')) + '\n' + source)
