const pad = n => String(n).padStart(2, '0')
function dateLabel(value = new Date()) {
  const date = new Date(value)
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

function monthPosts(posts, month) {
  return posts.filter(post => post.mine && dateLabel(post.createdAt).startsWith(month + '-'))
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
}

function wrap(context, value, width) {
  const lines = []
  for (const paragraph of String(value || '').split('\n')) {
    let line = ''
    for (const character of Array.from(paragraph)) {
      if (line && context.measureText(line + character).width > width) {
        lines.push(line)
        line = ''
      }
      line += character
    }
    lines.push(line)
  }
  return lines
}

function drawRecap(canvas, month, posts, images) {
  const context = canvas.getContext('2d')
  const width = 720
  const gap = 20
  const cardWidth = 324
  const imageHeight = 228
  context.font = '21px sans-serif'
  const content = posts.map(post => wrap(context, post.note, cardWidth - 32))
  const heights = []
  for (let i = 0; i < posts.length; i += 2) {
    heights.push(imageHeight + 106 + Math.max(content[i].length, content[i + 1]?.length || 0) * 28)
  }
  const height = 176 + heights.reduce((sum, row) => sum + row + gap, 0)
  const scale = Math.min(1, 8000 / height)
  canvas.width = Math.floor(width * scale)
  canvas.height = Math.floor(height * scale)
  context.scale(scale, scale)
  context.fillStyle = '#f4f0e6'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#264936'
  context.font = '24px sans-serif'
  context.fillText('库库吃  /  我的做菜日记', 26, 45)
  context.font = 'bold 42px sans-serif'
  context.fillText(month.replace('-', ' 年 ') + ' 月回顾', 26, 100)
  context.font = '22px sans-serif'
  context.fillText(posts.length + ' 道菜', 26, 139)

  let y = 158
  for (let i = 0; i < posts.length; i += 2) {
    for (let j = i; j < Math.min(i + 2, posts.length); j++) {
      const x = 26 + (j % 2) * (cardWidth + gap)
      const image = images[j]
      context.fillStyle = '#fffdf8'
      context.fillRect(x, y, cardWidth, heights[i / 2])
      if (image) {
        const ratio = Math.max(cardWidth / image.width, imageHeight / image.height)
        const cropWidth = cardWidth / ratio
        const cropHeight = imageHeight / ratio
        context.drawImage(image, (image.width - cropWidth) / 2, (image.height - cropHeight) / 2,
          cropWidth, cropHeight, x, y, cardWidth, imageHeight)
      }
      if (!image && posts[j].icon) {
        context.fillStyle = '#e3ecdf'
        context.fillRect(x, y, cardWidth, imageHeight)
        context.font = '72px sans-serif'
        context.fillText(posts[j].icon, x + cardWidth / 2 - 42, y + imageHeight / 2 + 22)
      }
      context.fillStyle = '#264936'
      context.font = 'bold 23px sans-serif'
      const title = wrap(context, posts[j].title, cardWidth - 32)
      context.fillText(title[0] + (title.length > 1 ? '…' : ''), x + 16, y + imageHeight + 39)
      context.fillStyle = '#54665b'
      context.font = '18px sans-serif'
      context.fillText(dateLabel(posts[j].createdAt), x + 16, y + imageHeight + 71)
      context.font = '21px sans-serif'
      content[j].forEach((line, index) => context.fillText(line, x + 16, y + imageHeight + 102 + index * 28))
    }
    y += heights[i / 2] + gap
  }
}

module.exports = { dateLabel, monthPosts, drawRecap }
