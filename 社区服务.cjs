const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const dir = process.env.KUKU_COMMUNITY_DIR || path.join(__dirname, '.community')
const database = path.join(dir, 'data.json')
const id = () => crypto.randomUUID()
const read = () => fs.existsSync(database) ? JSON.parse(fs.readFileSync(database, 'utf8')) : { users: {}, posts: [] }
const write = data => {
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(database + '.tmp', JSON.stringify(data), { mode: 0o600 })
  fs.renameSync(database + '.tmp', database)
}

function text(value, max, required = true) {
  const result = typeof value === 'string' ? value.trim() : ''
  if ((required && !result) || result.length > max) throw new Error('请填写内容，并检查字数')
  return result
}

function photoFrom(value) {
  const match = typeof value === 'string' && value.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/)
  if (!match) throw new Error('请选择 JPEG、PNG 或 WebP 照片')
  const photo = Buffer.from(match[2], 'base64')
  if (photo.length > 2_500_000) throw new Error('照片太大，请选 2.5 MB 以内的照片')
  const valid = {
    jpeg: photo[0] === 255 && photo[1] === 216 && photo[2] === 255,
    png: photo.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
    webp: photo.toString('ascii', 0, 4) === 'RIFF' && photo.toString('ascii', 8, 12) === 'WEBP'
  }
  if (!valid[match[1]]) throw new Error('照片格式无法读取')
  return { bytes: photo, type: match[1] }
}

function postView(post, owner) {
  const { owner: author, operation, ...fields } = post
  return { ...fields, mine: owner === author, photo: '/community/photo/' + post.id }
}

function requestBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    request.on('data', chunk => {
      total += chunk.length
      if (total <= 3_500_000) chunks.push(chunk)
    })
    request.on('end', () => {
      if (total > 3_500_000) return reject(new Error('上传内容太大'))
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}) }
      catch { reject(new Error('无法读取提交内容')) }
    })
    request.on('error', reject)
  })
}

async function community(request, response, send) {
  const { pathname } = new URL(request.url, 'http://localhost')
  const method = request.method
  if (method === 'POST' && pathname === '/community/session') {
    const data = read()
    const token = crypto.randomBytes(32).toString('hex')
    data.users[token] = '厨友 ' + token.slice(0, 4).toUpperCase()
    write(data)
    return send(response, 201, { token, name: data.users[token] })
  }

  const photoId = pathname.match(/^\/community\/photo\/([\da-f-]{36})$/)?.[1]
  if (method === 'GET' && photoId) {
    const post = read().posts.find(post => post.id === photoId)
    if (!post) return send(response, 404, { error: '照片不存在' })
    const file = fs.readFileSync(path.join(dir, photoId + '.image'))
    response.writeHead(200, { 'Content-Type': 'image/' + post.imageType,
      'Content-Length': file.length, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600' })
    return response.end(file)
  }

  const body = method === 'POST' ? await requestBody(request) : {}
  // Read and commit synchronously after upload parsing so concurrent writes cannot lose updates.
  const data = read()
  const owner = request.headers['x-kuku-session'] || ''
  if (!/^[\da-f]{64}$/.test(owner) || !data.users[owner]) return send(response, 401, { error: '请重新进入社区' })
  if (method === 'GET' && pathname === '/community/posts') {
    return send(response, 200, { posts: data.posts.map(post => postView(post, owner)) })
  }
  if (method === 'POST' && pathname === '/community/posts') {
    const operation = text(body.operation, 80)
    const existing = data.posts.find(post => post.owner === owner && post.operation === operation)
    if (existing) return send(response, 200, { post: postView(existing, owner) })
    const post = { id: id(), owner, operation, author: data.users[owner],
      title: text(body.title, 40), note: text(body.note, 500, false), comments: [], createdAt: new Date().toISOString() }
    const photo = photoFrom(body.photo)
    post.imageType = photo.type
    const file = path.join(dir, post.id + '.image')
    fs.writeFileSync(file, photo.bytes, { flag: 'wx', mode: 0o600 })
    try { data.posts.unshift(post); write(data) }
    catch (error) { fs.rmSync(file, { force: true }); throw error }
    return send(response, 201, { post: postView(post, owner) })
  }

  const commentPost = pathname.match(/^\/community\/posts\/([\da-f-]{36})\/comments$/)?.[1]
  if (method === 'POST' && commentPost) {
    const post = data.posts.find(post => post.id === commentPost)
    if (!post) return send(response, 404, { error: '这道菜已找不到' })
    const operation = text(body.operation, 80)
    const commentId = crypto.createHash('sha256').update(owner + ':' + operation).digest('hex')
    if (!post.comments.some(comment => comment.id === commentId)) {
      post.comments.push({ id: commentId, author: data.users[owner], text: text(body.text, 240),
        createdAt: new Date().toISOString() })
      write(data)
    }
    return send(response, 200, { post: postView(post, owner) })
  }
  return send(response, 404, { error: '地址不存在' })
}

module.exports = community
