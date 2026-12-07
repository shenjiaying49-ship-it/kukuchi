const { stockGroups, item, addStock, subtract, shortages } = require('./kitchen')
const { voiceItems } = require('./screenshot')

const welcome = '我是小库。发照片、语音或文字，我可以帮你登记、扣减或查看冰箱库存。'
const examples = '可以说「加三个苹果」「吃掉一个苹果」，或问「帮我生成一周食谱」。'

function formatRows(rows) {
  return rows.map(row => row.name + ' ' + row.amount + ' ' + row.unit).join('、')
}

function understand(text, stock) {
  const message = text.trim().replace(/[？！?！。]+$/, '')
  if (/^(?:请\s*)?(?:帮我\s*)?(?:(?:生成|安排|规划|做|排)\s*)?(?:一周|这周|本周|未来一周)(?:的)?(?:食谱|菜单|餐食|三餐)$/.test(message)) {
    return { openMenu: true, reply: '我会按已确认库存和做饭设置安排三餐。' }
  }
  if (/^(?:冰箱(?:里)?|家里)?(?:还)?(?:有|剩)(?:什么|哪些)|^(?:查看|看看|看一下)(?:冰箱|库存)|^库存$/.test(message)) {
    const groups = stockGroups(stock).filter(group => group.rows.length)
    return { reply: groups.length ? groups.map(group => group.title + ' · ' + formatRows(group.rows)).join('\n') : '冰箱里暂时没有食材。' }
  }
  const lookup = message.match(/^(?:冰箱(?:里)?|家里)?(.{1,24}?)(?:还剩|还有|剩|有)(?:多少|几个|几克)$/)
  if (lookup) {
    const found = stock.filter(row => row.name === lookup[1])
    return { reply: found.length ? '当前库存 · ' + formatRows(found) : '冰箱里没有登记' + lookup[1] + '。' }
  }
  const prefix = /^(?:请|帮我|我|刚刚|刚|把|从冰箱里|从冰箱)+\s*/
  const command = message.replace(prefix, '')
  const consume = /^(?:吃掉了?|吃了|用掉了?|用了|消耗了?|扣减|扣掉|扣除|减去|减少)/
  const incoming = /^(?:增加|添加|加入|加上|加|放入|放进|放|买了)/
  const action = consume.test(command) ? 'consume' : 'add'
  const ingredients = command.replace(action === 'consume' ? consume : incoming, '')
    .replace(/(?:到|进|入)(?:我的)?冰箱$/, '').trim()
  if (/[,，、；;]|和/.test(ingredients) && /(?:扣除|扣掉|吃掉|用了|加入|增加|添加)/.test(ingredients)) {
    return { reply: '一次可以登记多样食材。同一条消息里请只做入库或扣减中的一种。' }
  }
  const rows = voiceItems(ingredients)
  if (!rows.length) return { reply: '我还没读到明确的食材和数量。' + examples }
  return { action, rows, reply: action === 'consume' ? '请核对实际消耗，再确认扣减。' : '我整理了这次要放进冰箱的食材，请核对后确认。' }
}

function applyChange(stock, action, rows) {
  if (action === 'add') return addStock(stock, rows)
  if (action !== 'consume') throw new Error('请重新发一条库存指令')
  const used = addStock([], rows.map(row => item({ ...row, boughtOn: '', eatBy: '' })))
  const missing = shortages(stock, used)
  if (missing.length) throw new Error('库存还差 ' + formatRows(missing))
  return subtract(stock, used)
}

module.exports = { welcome, examples, understand, applyChange, formatRows }
