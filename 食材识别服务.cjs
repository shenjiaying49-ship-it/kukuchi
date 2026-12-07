const http = require('node:http')
const community = require('./社区服务.cjs')
const { spawn } = require('node:child_process')
const { units, categories } = require('./小程序/lib/kitchen')
const { screenshotItems, voiceItems } = require('./小程序/lib/screenshot')

const apiKey = process.env.DASHSCOPE_API_KEY
const base = (process.env.DASHSCOPE_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1').replace(/\/$/, '')
const vision = process.env.KUKU_VISION_MODEL || 'qwen3-vl-plus'
const speech = process.env.KUKU_ASR_MODEL || 'qwen3-asr-flash'
const localOcr = process.env.KUKU_OCR_BINARY
const prompt = '只提取输入中实际可见的食材，忽略订单中的非食材和个人资料。' +
  '返回 JSON 对象 {"items":[{"name":"食材名","amount":数字或null,"unit":"单位或空字符串"}]}。' +
  '不得猜测数量，半盒写 0.5 盒。名称规范化为常见中文食材名。' +
  '可以增加 category 字段，分类只从这些值中选：' + categories.join('、') + '。单位只从这些值中选：' + units.join('、') + '。可从明确的包装规格换算数量。'

async function completion(model, content) {
  const response = await fetch(base + '/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages: [{ role: 'user', content }], stream: false }),
    signal: AbortSignal.timeout(18000)
  })
  if (!response.ok) throw new Error('模型服务暂不可用，请重试或换一张截图')
  const message = (await response.json()).choices?.[0]?.message?.content
  if (typeof message !== 'string' || !message.trim()) throw new Error('没识别到内容，请换一张截图')
  return message.trim()
}

function send(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(data))
}

function recognizeLocally(image, binary = localOcr) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, [], { stdio: ['pipe', 'pipe', 'ignore'], timeout: 40000 })
    const chunks = []
    child.stdout.on('data', chunk => chunks.push(chunk))
    child.stdin.on('error', reject)
    child.on('error', reject)
    child.on('close', code => {
      if (code !== 0) return reject(new Error('本机识别失败'))
      try { resolve(screenshotItems(JSON.parse(Buffer.concat(chunks).toString('utf8')))) }
      catch (error) { reject(error) }
    })
    child.stdin.end(image)
  })
}

const server = http.createServer(async (request, response) => {
  if (request.url.startsWith('/community/')) {
    try { return await community(request, response, send) }
    catch (error) {
      if (error.code) return send(response, 500, { error: '社区服务暂不可用' })
      return send(response, 400, { error: error.message || '提交失败，请重试' })
    }
  }
  if (request.method !== 'POST' || request.url !== '/parse') return send(response, 404, { error: '地址不存在' })
  if (!apiKey && !localOcr) return send(response, 503, { error: '识别服务未配置，请换一张截图' })
  let payload
  try {
    const chunks = []
    let size = 0
    for await (const chunk of request) {
      size += chunk.length
      if (size > 8_000_000) return send(response, 413, { error: '文件太大，请换一张截图' })
      chunks.push(chunk)
    }
    payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return send(response, 400, { error: '无法读取上传内容' })
  }

  const { kind, mime, data } = payload || {}
  const validMime = (kind === 'image' && ['image/png', 'image/jpeg', 'image/webp'].includes(mime)) ||
    (kind === 'audio' && mime === 'audio/mpeg')
  if (!validMime || typeof data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
    return send(response, 400, { error: '暂不支持这种文件格式' })
  }
  const url = 'data:' + mime + ';base64,' + data
  try {
    if (kind === 'audio') {
      if (!apiKey) return send(response, 503, { error: '语音识别需配置百炼，可先手动输入' })
      const transcript = await completion(speech, [{ type: 'input_audio', input_audio: { data: url } }])
      return send(response, 200, { items: voiceItems(transcript), transcript })
    }
    if (!apiKey) return send(response, 200, { items: await recognizeLocally(Buffer.from(data, 'base64')) })
    const result = await completion(vision, [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url } }])
    const decoded = JSON.parse(result.replace(/^```(?:json)?\s*|\s*```$/gi, ''))
    if (!Array.isArray(decoded.items)) throw new Error('识别结果需要重试')
    const items = decoded.items.slice(0, 40).flatMap(row => {
      if (typeof row?.name !== 'string' || !row.name.trim()) return []
      return [{
        name: row.name.trim().slice(0, 32),
        category: categories.includes(row.category) ? row.category : '',
        unit: units.includes(row.unit) ? row.unit : '',
        amount: typeof row.amount === 'number' && Number.isFinite(row.amount) && row.amount > 0 ? row.amount : ''
      }]
    })
    return send(response, 200, { items })
  } catch {
    return send(response, 502, { error: '识别未完成，请重试或换一张截图' })
  }
})

if (require.main === module) {
  server.listen(8787, '127.0.0.1', () => console.log('库库吃识别服务 http://127.0.0.1:8787/parse'))
}

module.exports = { recognizeLocally }
