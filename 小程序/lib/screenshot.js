// The local OCR fallback reads explicit quantities. Unclear rows stay editable.
function screenshotItems(lines) {
  const items = []
  const quantity = /(\d+(?:\.\d+)?)\s*(千克|毫升|公斤|kg|ml|克|升|g|枚|个|袋|盒|根|颗|把|包|瓶|份)(?:\s*[×xX*]\s*(\d+))?/i
  const excluded = /合计|小计|支付|配送|送达|订单|地址|退款|运费|手机号|优惠|预计|商品总额|实付/
  let previous = ''
  for (const raw of lines) {
    const line = raw.trim()
    const match = line.match(quantity)
    if (excluded.test(line)) { previous = ''; continue }
    if (!match) {
      previous = /^[\u3400-\u9fff][\u3400-\u9fff\s]{1,20}$/.test(line) ? line : ''
      continue
    }
    const rest = line.slice(match.index + match[0].length)
    if (/^\s*(?:[×xX*]|\d|\/)/.test(rest)) { previous = ''; continue }
    const name = line.slice(0, match.index).trim() || previous
    previous = ''
    if (!/^[\u3400-\u9fff][\u3400-\u9fff\s]{0,23}$/.test(name)) continue
    const unit = { kg: '千克', 公斤: '千克', ml: '毫升', g: '克' }[match[2].toLowerCase()] || match[2]
    items.push({ name, unit, amount: Number(match[1]) * Number(match[3] || 1) })
  }
  return items.slice(0, 40)
}

function voiceItems(transcript) {
  const digits = '零一二三四五六七八九'
  const number = raw => {
    if (raw === '半') return 0.5
    if (/^\d/.test(raw)) return Number(raw)
    const parts = raw.replace(/两/g, '二').split('十')
    if (parts.length === 1) return digits.indexOf(parts[0])
    return (parts[0] ? digits.indexOf(parts[0]) : 1) * 10 + (parts[1] ? digits.indexOf(parts[1]) : 0)
  }
  const quantity = /(\d+(?:\.\d+)?|[一二两三四五六七八九十]{1,3}|半)\s*(千克|毫升|公斤|克|斤|升|枚|个|袋|盒|根|颗|把|包|瓶|份)/g
  const items = []
  const clean = name => name.replace(/^(?:冰箱里|还有|剩下|剩|有|买了|以及|和|再加)\s*/g, '').trim()
  for (const clause of transcript.replace(/(?:冰箱里)?(?:还有|剩下|有|买了)/g, '，').split(/[，,。；;、]|以及|和|再加/)) {
    const matches = [...clause.matchAll(quantity)]
    if (matches.length !== 1) continue
    const match = matches[0]
    const before = clean(clause.slice(0, match.index))
    const after = clean(clause.slice(match.index + match[0].length))
    if (before && after) continue
    const name = before || after
    if (!/^[\u3400-\u9fff]{1,24}$/.test(name)) continue
    const amount = number(match[1])
    if (amount <= 0) continue
    const unit = match[2]
    items.push({ name, amount: unit === '斤' ? amount * 500 : amount,
      unit: unit === '斤' ? '克' : unit === '公斤' ? '千克' : unit })
  }
  return items.slice(0, 40)
}

module.exports = { screenshotItems, voiceItems }
