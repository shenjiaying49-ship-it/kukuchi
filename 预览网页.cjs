const { createServer } = require('node:http')
const { readFile } = require('node:fs/promises')
const { mkdtempSync, rmSync } = require('node:fs')
const { execFile } = require('node:child_process')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { promisify } = require('node:util')
const { recognizeLocally } = require('./食材识别服务.cjs')

const host = '127.0.0.1'
const port = Number(process.env.KUKU_PREVIEW_PORT || 8765)
const origin = `http://${host}:${port}`
const maxImageSize = 5_000_000
const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp'])

async function buildOcr() {
  if (process.env.KUKU_OCR_BINARY) return process.env.KUKU_OCR_BINARY
  if (process.platform !== 'darwin') return ''
  const dir = mkdtempSync(join(tmpdir(), 'kuku-ocr-'))
  process.once('exit', () => rmSync(dir, { recursive: true, force: true }))
  const binary = join(dir, 'recognize')
  try {
    await promisify(execFile)('clang', ['-fobjc-arc', '-framework', 'Foundation', '-framework', 'Vision',
      join(__dirname, '截图文字识别.m'), '-o', binary], { timeout: 45_000 })
    return binary
  } catch (error) {
    console.warn('未能准备 macOS 本机截图识别，网页仍可手动录入。', error.code || error.signal || '')
    return ''
  }
}

let ocrAvailable = process.platform === 'darwin' || Boolean(process.env.KUKU_OCR_BINARY)
const ocrReady = buildOcr().then(binary => {
  ocrAvailable = Boolean(binary)
  return binary
})
const json = (response, status, data) => {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(data))
}

async function scan(request, response) {
  if (request.headers.origin && request.headers.origin !== origin) {
    return json(response, 403, { error: '请从库库吃本机预览上传截图。' })
  }
  if (!imageTypes.has(request.headers['content-type'])) {
    return json(response, 415, { error: '请使用 PNG、JPEG 或 WebP 截图。' })
  }
  if (Number(request.headers['content-length']) > maxImageSize) {
    return json(response, 413, { error: '请选择 5 MB 以内的截图。' })
  }
  const binary = await ocrReady
  if (!binary) return json(response, 503, { error: '本机截图识别不可用，请手动填写。' })
  try {
    const chunks = []
    let size = 0
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      size += chunk.length
      if (size > maxImageSize) {
        request.resume()
        return json(response, 413, { error: '请选择 5 MB 以内的截图。' })
      }
      chunks.push(chunk)
    }
    if (!size) return json(response, 400, { error: '没有读取到截图。' })
    return json(response, 200, { items: await recognizeLocally(Buffer.concat(chunks), binary) })
  } catch {
    return json(response, 422, { error: '截图识别未完成，请换一张截图或手动填写。' })
  }
}

const pages = new Map([
  ['/', 'index.html'], ['/index.html', 'index.html'],
  ['/demo', 'demo/index.html'], ['/demo/', 'demo/index.html'], ['/demo/index.html', 'demo/index.html']
])

const server = createServer(async (request, response) => {
  if (request.method === 'POST' && request.url === '/api/stock/recognize') return scan(request, response)
  const page = request.method === 'GET' && pages.get(request.url.split('?')[0])
  if (page) {
    try {
      const html = await readFile(join(__dirname, '网页', page), 'utf8')
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
      return response.end(ocrAvailable && page === 'index.html' ?
        html.replace('<html lang="zh-CN">', '<html lang="zh-CN" data-local-ocr="true">') : html)
    } catch {
      return json(response, 500, { error: '无法读取网页版入口。' })
    }
  }
  if (request.method === 'GET' && request.url === '/favicon.ico') {
    response.writeHead(204)
    return response.end()
  }
  return json(response, 404, { error: '地址不存在。' })
})

server.listen(port, host, () => console.log(`库库吃本地预览 ${origin}/`))
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => process.exit()))
}
