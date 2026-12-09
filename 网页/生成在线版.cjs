const { createHash } = require('node:crypto')
const { copyFileSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { join, resolve } = require('node:path')

const destination = process.argv[2] && resolve(process.argv[2])
if (!destination || destination === __dirname) {
  throw new Error('请指定与网页源码分开的部署目录')
}

const assets = join(destination, 'assets')
mkdirSync(assets, { recursive: true })
mkdirSync(join(destination, 'demo'), { recursive: true })

const source = readFileSync(join(__dirname, 'index.html'), 'utf8')
const html = source.replace(/data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/]+={0,2})/g, (_, format, base64) => {
  const content = Buffer.from(base64, 'base64')
  const digest = createHash('sha256').update(content).digest('hex').slice(0, 24)
  const filename = digest + (format === 'jpeg' ? '.jpg' : '.' + format)
  writeFileSync(join(assets, filename), content)
  return 'assets/' + filename
})

writeFileSync(join(destination, 'index.html'), html)
copyFileSync(join(__dirname, 'demo', 'index.html'), join(destination, 'demo', 'index.html'))
writeFileSync(join(destination, '.nojekyll'), '')
