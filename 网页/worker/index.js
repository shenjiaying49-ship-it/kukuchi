const demoIds = new Set(['demo-a', 'demo-b', 'demo-c'])
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
const bad = (message, status = 400) => json({ error: message }, status)

async function knownPost(db, id) {
  return demoIds.has(id) || (uuid.test(id) && Boolean(await db.prepare('SELECT 1 AS found FROM posts WHERE id = ?').bind(id).first()))
}

function visitorName(id, visitor) {
  return id === visitor ? '我' : '厨友 ' + id.slice(0, 4).toUpperCase()
}

async function communityFeed(db, visitor) {
  const [posts, comments, likes] = await db.batch([
    db.prepare('SELECT id, author_id, title, note, photo, created_at FROM posts ORDER BY created_at DESC LIMIT 50'),
    db.prepare('SELECT post_id, author_id, body FROM comments WHERE post_id IN (\'demo-a\',\'demo-b\',\'demo-c\') OR post_id IN (SELECT id FROM posts ORDER BY created_at DESC LIMIT 50) ORDER BY created_at DESC LIMIT 500'),
    db.prepare('SELECT post_id, COUNT(*) AS total, MAX(visitor_id = ?) AS liked FROM likes GROUP BY post_id').bind(visitor)
  ])
  const summaries = {}
  for (const row of likes.results) summaries[row.post_id] = { likeCount: row.total, liked: Boolean(row.liked) }
  for (const row of comments.results.reverse()) {
    const summary = summaries[row.post_id] ||= { likeCount: 0, liked: false }
    ;(summary.comments ||= []).push({ author: visitorName(row.author_id, visitor), text: row.body })
  }
  return json({
    posts: posts.results.map(row => ({ id: row.id, title: row.title, note: row.note, photo: row.photo,
      mine: row.author_id === visitor, author: visitorName(row.author_id, visitor), createdAt: row.created_at })),
    summaries
  })
}

async function api(request, db, pathname) {
  const visitor = request.headers.get('x-kuku-visitor') || ''
  if (!uuid.test(visitor)) return bad('无法识别当前浏览器，请刷新重试')
  if (request.method === 'GET' && pathname === '/api/community') return communityFeed(db, visitor)
  if (request.method !== 'POST') return bad('页面不存在', 404)
  if (request.headers.get('origin') !== new URL(request.url).origin) return bad('请从库库吃网页提交', 403)
  const raw = await request.text()
  if (raw.length > 350000) return bad('照片太大，请换一张')
  let input
  try { input = JSON.parse(raw) } catch { return bad('提交内容无效') }
  if (!input || typeof input !== 'object') return bad('提交内容无效')

  if (pathname === '/api/posts') {
    const { id, title, note, photo } = input
    if (!uuid.test(id || '') || typeof title !== 'string' || !title.trim() || title.length > 40 ||
        typeof note !== 'string' || note.length > 500 || typeof photo !== 'string' ||
        !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(photo)) return bad('请检查菜名、文字和照片')
    await db.prepare('INSERT OR IGNORE INTO posts (id, author_id, title, note, photo, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, visitor, title.trim(), note.trim(), photo, new Date().toISOString()).run()
    return communityFeed(db, visitor)
  }

  const match = pathname.match(/^\/api\/posts\/([^/]+)\/(like|comments)$/)
  if (!match || !await knownPost(db, match[1])) return bad('找不到这道菜', 404)
  const [, id, action] = match
  if (action === 'like') {
    if (typeof input.liked !== 'boolean') return bad('点赞状态无效')
    const sql = input.liked ? 'INSERT OR IGNORE INTO likes (post_id, visitor_id) VALUES (?, ?)' :
      'DELETE FROM likes WHERE post_id = ? AND visitor_id = ?'
    await db.prepare(sql).bind(id, visitor).run()
  } else {
    if (!uuid.test(input.id || '') || typeof input.text !== 'string' || !input.text.trim() || input.text.length > 240) {
      return bad('请填写 240 字以内的回复')
    }
    await db.prepare('INSERT OR IGNORE INTO comments (id, post_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(input.id, id, visitor, input.text.trim(), new Date().toISOString()).run()
  }
  return communityFeed(db, visitor)
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith('/api/')) {
      try { return await api(request, env.DB, pathname) }
      catch { return bad('社区暂时无法连接，请稍后重试', 503) }
    }
    if (pathname !== '/') return bad('页面不存在', 404)
    return new Response(page, { headers: { 'Content-Type': 'text/html; charset=utf-8',
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' } })
  }
}
