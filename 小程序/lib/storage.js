const storageOptions = [
  { id: '', label: '保存状态未确认' },
  { id: 'chilled', label: '新鲜原态，购后持续冷藏（≤4°C）' },
  { id: 'package', label: '未开封，按包装要求保存' },
  { id: 'other', label: '已切开、开封、煮熟、冷冻或其他' }
]

const storagePlaces = [
  { id: '', label: '待放置' },
  { id: 'fridge', label: '冷藏' },
  { id: 'freezer', label: '冷冻' },
  { id: 'pantry', label: '常温' }
]

function storagePlace(row) {
  return storagePlaces.find(place => place.id && place.id === row.storagePlace)?.id ||
    (row.storage === 'chilled' ? 'fridge' : '')
}

const coldChart = 'FoodSafety.gov 冷藏指南'
const produceChart = '加州公共卫生部蔬果储存指南'

// Use the lower end of each published window. Only match known fresh items.
const chilled = [
  [/^(?:新鲜|鲜|生)?(?:鸡胸肉|鸡胸|鸡腿肉|鸡腿|鸡翅|鸡肉|火鸡肉)$/, 1, coldChart],
  [/^(?:新鲜|鲜|生)?(?:猪肉末|猪绞肉|牛肉末|牛绞肉|鸡肉末)$/, 1, coldChart],
  [/^(?:新鲜|鲜|生)?(?:牛排|猪排|羊排)$/, 3, coldChart],
  [/^(?:新鲜|鲜|生)?(?:鸡蛋|带壳鸡蛋|土鸡蛋)$/, 21, coldChart],
  [/^(?:新鲜|鲜|生)?(?:三文鱼|鲑鱼|金枪鱼|鲶鱼|鲭鱼)(?:鱼片)?$/, 1, coldChart],
  [/^(?:新鲜|鲜|生)?(?:虾|鲜虾|小龙虾)$/, 3, coldChart],
  [/^(?:新鲜|鲜)?(?:苹果|胡萝卜)$/, 21, produceChart],
  [/^(?:新鲜|鲜)?(?:草莓|蓝莓|黑莓|树莓|覆盆子)$/, 2, produceChart],
  [/^(?:新鲜|鲜)?(?:西兰花|青花菜|菠菜|生菜|羽衣甘蓝|卷心菜|四季豆|豌豆|李子)$/, 3, produceChart],
  [/^(?:新鲜|鲜)?(?:玉米|蘑菇|口蘑)$/, 1, produceChart],
  [/^(?:新鲜|鲜)?(?:花菜|花椰菜|黄瓜|葡萄|芹菜)$/, 7, produceChart],
  [/^(?:新鲜|鲜)?(?:樱桃|车厘子)$/, 4, produceChart]
]

function storageAdvice(row, offsetDate) {
  const name = String(row.name || '').trim()
  const { boughtOn, labelBy, storage } = row
  if (boughtOn && labelBy && labelBy < boughtOn) return { hint: '包装日期早于购买日期，请核对。' }
  if (storage === 'package') {
    return labelBy ? { date: offsetDate(0, labelBy), basis: '按你填写的包装到期日期。' } :
      { hint: '请填写包装上的到期日期。' }
  }
  if (storage !== 'chilled') {
    return { hint: storage ? '这个保存状态需要结合开封、切开或处理时间，请手动填写。' : '选择保存状态后，小库可以查找适用的储存建议。' }
  }
  if (storagePlace(row) !== 'fridge') return { hint: '存放位置与持续冷藏的状态不一致，请核对。' }
  const rule = chilled.find(([pattern]) => pattern.test(name))
  if (!rule) return { hint: '暂未匹配到这项食材的冷藏建议，可按包装说明手动填写。' }
  if (!boughtOn) return { hint: '补上购买日期，就能计算建议吃完日期。' }
  const [, days, source] = rule
  const date = offsetDate(days, boughtOn)
  if (labelBy && labelBy < date) return { date: offsetDate(0, labelBy), basis: '包装到期日期较早，已按包装日期计算。' }
  return { date, basis: '持续冷藏（≤4°C）· 按购买日起 ' + days + ' 天估算 · ' + source }
}

module.exports = { storageOptions, storagePlaces, storagePlace, storageAdvice }
