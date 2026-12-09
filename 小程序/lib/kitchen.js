const { pantry, supplementalPantry, recipes, tools } = require('./recipes')
const { storageOptions, storagePlaces, storagePlace, storageAdvice } = require('./storage')
const { chooseSharedMeal } = require('./meal-dishes')

const periods = [{ id: '早', title: '早餐' }, { id: '午', title: '午餐' }, { id: '晚', title: '晚餐' }]
const diningModes = [{ id: 'dine-in', title: '堂食' }, { id: 'takeout', title: '外卖' }]
const diningPresets = [
  { id: 'tomato-beef-rice', title: '番茄牛肉饭' },
  { id: 'teriyaki-chicken-rice', title: '照烧鸡腿饭' },
  { id: 'mapo-tofu-rice', title: '麻婆豆腐饭' },
  { id: 'pickled-fish-rice', title: '酸菜鱼饭' },
  { id: 'shrimp-fried-rice', title: '虾仁炒饭' },
  { id: 'braised-beef-noodles', title: '红烧牛肉面' },
  { id: 'shrimp-wonton-noodles', title: '鲜虾云吞面' },
  { id: 'pork-soup-dumplings', title: '鲜肉小笼包' },
  { id: 'chicken-curry-rice', title: '咖喱鸡肉饭' },
  { id: 'chicken-avocado-salad', title: '鸡肉牛油果沙拉' }
]
const units = ['克', '千克', '毫升', '升', '个', '枚', '盒', '袋', '根', '颗', '把', '包', '瓶', '份']
const flavors = ['家常', '清淡', '酸甜']
const categories = ['碳水化合物', '蛋白质', '膳食纤维', '零食', '水果']
const round = number => Math.round(number * 1000) / 1000
const key = (name, unit) => JSON.stringify([name, unit])

const stickers = [
  [/西瓜/, '🍉'], [/苹果/, '🍎'], [/香蕉/, '🍌'], [/蓝莓/, '🫐'], [/草莓/, '🍓'],
  [/橙|橘|柑/, '🍊'], [/葡萄/, '🍇'], [/梨/, '🍐'], [/桃/, '🍑'], [/芒果/, '🥭'],
  [/番茄/, '🍅'], [/胡萝卜/, '🥕'], [/西兰花/, '🥦'], [/土豆/, '🥔'], [/红薯/, '🍠'],
  [/玉米/, '🌽'], [/鸡蛋|鸭蛋/, '🥚'], [/鸡胸|鸡腿|鸡翅/, '🍗'], [/牛肉|猪肉/, '🥩'],
  [/面条|意面/, '🍜'], [/米/, '🍚'], [/燕麦/, '🥣'], [/豆腐/, '◻️'],
  [/饼干/, '🍪'], [/巧克力/, '🍫'], [/鱼/, '🐟'], [/牛奶/, '🥛'], [/青菜/, '🥬']
]
const categoryIcons = ['🍚', '🥚', '🥬', '🍪', '🍎']

function categoryFor(name) {
  if (/饼干|薯片|巧克力|糖果|果冻|零食|坚果|糕点|果干/.test(name)) return '零食'
  if (/西瓜|苹果|香蕉|草莓|蓝莓|橙|橘|柑|葡萄|梨|桃|芒果|猕猴桃|菠萝|火龙果|荔枝|柚|樱桃|水果/.test(name)) return '水果'
  if (/肉|鸡胸|鸡腿|鸡翅|鸡蛋|鸭蛋|鱼|虾|豆腐|牛奶|酸奶|豆浆|蛋白/.test(name)) return '蛋白质'
  if (/米|面条|面包|馒头|燕麦|玉米|土豆|红薯|粉丝|意面/.test(name)) return '碳水化合物'
  return '膳食纤维'
}

function stockCategory(row) {
  if (row.category === '主食／碳水') return '碳水化合物'
  if (row.category === '膳食纤维' && categoryFor(row.name) === '水果') return '水果'
  return categories.includes(row.category) ? row.category : categoryFor(row.name)
}

function stockGroups(stock, byPlace = false) {
  const rows = stock.map((row, index) => {
    const category = stockCategory(row)
    const icon = stickers.find(([pattern]) => pattern.test(row.name))?.[1] || categoryIcons[categories.indexOf(category)]
    return { ...row, index, category, icon, storagePlace: storagePlace(row) }
  })
  if (byPlace) {
    return [...storagePlaces.slice(1), storagePlaces[0]].map(place => ({
      title: place.label, unplaced: !place.id, rows: rows.filter(row => row.storagePlace === place.id)
    })).filter(group => !group.unplaced || group.rows.length)
  }
  return categories.map(title => ({ title, rows: rows.filter(row => row.category === title) }))
}

function item(row) {
  const name = String(row.name || '').trim()
  let unit = row.unit
  let amount = row.amount === '' || row.amount == null ? NaN : Number(row.amount)
  if (unit === '千克' || unit === '升') {
    amount *= 1000
    unit = unit === '千克' ? '克' : '毫升'
  }
  if (unit === '枚' && name === '鸡蛋') unit = '个'
  if (!name || name.length > 32 || !units.includes(unit) || !Number.isFinite(amount) || amount < 0 || amount > 10000000) {
    throw new Error('请填写食材名、有效数量和单位')
  }
  const category = stockCategory({ ...row, name })
  const boughtOn = checkDate(row.boughtOn)
  const eatBy = checkDate(row.eatBy)
  const labelBy = checkDate(row.labelBy)
  const storage = storageOptions.find(option => option.id === row.storage)?.id || ''
  if (boughtOn && eatBy && eatBy < boughtOn) throw new Error('建议吃完日期不能早于购买日期')
  return { name, unit, amount: round(amount), category, priority: Boolean(row.priority), boughtOn, eatBy, storage, labelBy, storagePlace: storagePlace(row) }
}

function empty() {
  return { stock: [], settings: { people: 1, flavors: [], exclusions: '', tools: [] },
    plan: {}, diningOut: {}, favorites: [], condiments: [] }
}

function sampleStock(presets) {
  const room = ['大米', '小米', '燕麦', '土豆', '面条', '红薯']
  return presets.map(([name, unit, amount, place]) => item({
    name, unit, amount, priority: name === '豆腐',
    storagePlace: place || (room.includes(name) ? 'pantry' : name === '鸡胸肉' ? 'freezer' : 'fridge'),
    storage: place === 'freezer' ? 'other' : place === 'fridge' ? 'chilled' : ''
  }))
}

function missingSampleIngredients(stock) {
  const names = new Set(stock.map(row => row.name))
  return sampleStock(supplementalPantry.filter(([name]) => !names.has(name)))
}

function sample() {
  const state = empty()
  state.stock = sampleStock(pantry)
  state.stock = addStock(state.stock, [
    { name: '苹果', amount: 3, unit: '个', boughtOn: offsetDate(-1), storage: 'chilled' }, { name: '饼干', amount: 2, unit: '袋', storagePlace: 'pantry' }
  ])
  state.settings.tools = ['煮锅', '炒锅', '电饭煲']
  return state
}

function dateKey(date) {
  const pad = n => String(n).padStart(2, '0')
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
}

function checkDate(value) {
  if (!value) return ''
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('请选择有效日期')
  const date = new Date(value + 'T12:00:00')
  if (!Number.isFinite(date.getTime()) || dateKey(date) !== value) throw new Error('请选择有效日期')
  return value
}

function offsetDate(days, from = '') {
  const date = from ? new Date(checkDate(from) + 'T12:00:00') : new Date()
  date.setDate(date.getDate() + days)
  return dateKey(date)
}

function suggestEatBy(row) {
  return storageAdvice(row, offsetDate)
}

function week(start = new Date()) {
  return Array.from({ length: 7 }, (_, offset) => {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset)
    return { key: dateKey(day), label: offset === 0 ? '今天' : '周' + '日一二三四五六'[day.getDay()],
      short: (day.getMonth() + 1) + '/' + day.getDate() }
  })
}

function saveDiningOut(state, draft, originalId = '') {
  const date = checkDate(draft.date)
  const { period, mode, status } = draft
  const place = String(draft.place || '').trim()
  const dish = String(draft.dish || '').trim()
  if (!date || !periods.some(option => option.id === period)) throw new Error('请选择日期和餐次')
  if (!diningModes.some(option => option.id === mode) || !['planned', 'done'].includes(status)) {
    throw new Error('请选择外食方式和状态')
  }
  if (status === 'done' && date > offsetDate(0)) throw new Error('未来的餐请先设为计划外食')
  if (place.length > 40 || dish.length > 80) throw new Error('店名最多 40 字，菜名或备注最多 80 字')

  const id = date + '/' + period
  const records = { ...state.diningOut }
  if (originalId && !records[originalId]) throw new Error('这条外食记录已变更，请重新打开')
  if (records[id] && id !== originalId) throw new Error('这个餐次已有外食，请打开原记录编辑')
  if (state.plan[id]?.done) throw new Error('这餐已在家吃过，请另选餐次')

  if (originalId && originalId !== id) delete records[originalId]
  const preset = diningPresets.find(item => item.id === draft.presetId && item.title === dish)
  records[id] = { id, date, period, mode, status, place, dish, ...(preset ? { presetId: preset.id } : {}) }
  return { ...state, diningOut: records }
}

function removeDiningOut(state, id) {
  const records = { ...state.diningOut }
  delete records[id]
  return { ...state, diningOut: records }
}

function diningOutEntries(state) {
  const order = period => periods.findIndex(option => option.id === period)
  return Object.values(state.diningOut || {})
    .sort((a, b) => b.date.localeCompare(a.date) || order(b.period) - order(a.period))
    .map(row => ({ ...row, periodTitle: periods[order(row.period)].title,
      modeTitle: diningModes.find(option => option.id === row.mode).title }))
}

function matchesStock(entry, row) {
  return entry.name === row.name && entry.unit === row.unit
}

function useByDate(row) {
  const suggested = suggestEatBy(row).date
  if (suggested && row.eatBy) return suggested < row.eatBy ? suggested : row.eatBy
  return suggested || row.eatBy || ''
}

function priorityStock(row, through) {
  const date = useByDate(row)
  return row.priority || Boolean(date && date <= through)
}

function batchDate(row) {
  return useByDate(row) || row.boughtOn || '9999-12-31'
}

function addStock(stock, rows) {
  const result = stock.slice()
  for (const row of rows.map(item)) {
    if (row.amount <= 0) throw new Error('入库数量须大于 0')
    const index = result.findIndex(entry => matchesStock(entry, row) &&
      (entry.boughtOn || '') === row.boughtOn && (entry.eatBy || '') === row.eatBy &&
      (entry.storage || '') === row.storage && (entry.labelBy || '') === row.labelBy &&
      storagePlace(entry) === row.storagePlace)
    if (index < 0) result.push(row)
    else result[index] = item({ ...row, amount: result[index].amount + row.amount,
      priority: result[index].priority || row.priority })
  }
  return result
}

function settingsFrom(raw) {
  const people = Number(raw.people)
  if (!Number.isInteger(people) || people < 1 || people > 12) throw new Error('用餐人数须为 1 到 12 人')
  if (!raw.tools.length) throw new Error('请选择至少一件厨具')
  return { ...raw, people }
}

function exclusions(settings) {
  return settings.exclusions.split(/[、，,；;\s]+/).filter(Boolean)
}

function mealIssue(settings, meal) {
  if (meal.done) return ''
  const avoid = exclusions(settings)
  const excluded = meal.uses.find(row => avoid.some(term => row.name.includes(term)))
  if (excluded) return '这餐含有需避开的' + excluded.name
  const missingTools = meal.equipment.split('、').filter(tool => tool && !settings.tools.includes(tool))
  if (missingTools.length) return '还需厨具 ' + missingTools.join('、')
  return meal.people === settings.people ? '' : '当前安排为 ' + meal.people + ' 人份，请按新人数换菜或重排'
}

function options(settings, period) {
  const avoid = exclusions(settings)
  return recipes.flatMap(recipe => {
    const equipment = recipe.equipment.find(group => group.every(tool => settings.tools.includes(tool)))
    const excluded = recipe.uses.some(row => avoid.some(term => row.name.includes(term)))
    if (!equipment || excluded || (period && !recipe.periods.includes(period))) return []
    return [{ ...recipe, selectedTools: equipment.join('、'),
      uses: recipe.uses.map(row => ({ ...row, amount: round(row.amount * settings.people) })) }]
  })
}

function shortages(stock, uses) {
  const totals = new Map()
  for (const row of stock) {
    const id = key(row.name, row.unit)
    totals.set(id, round((totals.get(id) || 0) + row.amount))
  }
  return uses.flatMap(row => {
    const id = key(row.name, row.unit)
    const available = totals.get(id) || 0
    totals.set(id, Math.max(0, round(available - row.amount)))
    return available < row.amount ? [{ ...row, amount: round(row.amount - available) }] : []
  })
}

function subtract(stock, uses) {
  const result = stock.slice()
  for (const row of uses) {
    let remaining = row.amount
    if (!remaining) continue
    const indices = result.map((entry, index) => matchesStock(entry, row) ? index : -1)
      .filter(index => index >= 0)
      .sort((a, b) => batchDate(result[a]).localeCompare(batchDate(result[b])))
    for (const index of indices) {
      const batch = result[index]
      const used = Math.min(batch.amount, remaining)
      result[index] = { ...batch, amount: round(batch.amount - used) }
      remaining = round(remaining - used)
      if (!remaining) break
    }
    if (remaining > 0) throw new Error('库存不足，请核对实际用量')
  }
  return result.filter(row => row.amount > 0)
}

function orderedSlots(days) {
  return days.flatMap(day => periods.map(period => ({
    id: day.key + '/' + period.id, period: period.id, title: period.title
  })))
}

function replan(state, days, random) {
  if (!days.length) return state
  const plan = { ...state.plan }
  let available = state.stock.slice()
  const priorityThrough = offsetDate(2, days[0].key)
  const counts = new Map()
  let previous = ''
  const recordDishes = meal => {
    for (const dish of meal.dishes || [meal]) {
      counts.set(dish.recipeId, (counts.get(dish.recipeId) || 0) + 1)
      previous = dish.recipeId
    }
  }
  for (const slot of orderedSlots(days)) {
    if (state.diningOut?.[slot.id]) continue
    const current = plan[slot.id]
    if (current?.done) {
      recordDishes(current)
      continue
    }
    const candidatesFor = (remaining, people) => options({ ...state.settings, people }, slot.period)
      .filter(recipe => !shortages(remaining, recipe.uses).length)
      .map(recipe => {
        const priorities = recipe.uses.filter(row => remaining.some(entry =>
          matchesStock(entry, row) && priorityStock(entry, priorityThrough))).length
        const likes = Number(state.settings.flavors.includes(recipe.flavor))
        const variety = random ? random() * 5 - (current?.recipeId === recipe.id ? 7 : 0) : 0
        const score = priorities * 12 + likes * 2 + variety - Number(previous === recipe.id) * 3
        return { recipe, score, priority: Number(priorities > 0), timesPlanned: counts.get(recipe.id) || 0 }
      }).sort((a, b) => b.priority - a.priority || a.timesPlanned - b.timesPlanned || b.score - a.score)
      .map(candidate => candidate.recipe)
    const people = state.settings.people
    const best = chooseSharedMeal(people, available, candidatesFor, subtract) || candidatesFor(available, people)[0]
    if (!best) {
      delete plan[slot.id]
      continue
    }
    plan[slot.id] = replaceMeal({ ...state, plan }, slot.id, best).plan[slot.id]
    recordDishes(plan[slot.id])
    available = subtract(available, best.uses)
  }
  return { ...state, plan }
}

function shufflePlan(state, days) {
  const slots = orderedSlots(days)
  const recipeIds = meal => (meal?.dishes || (meal ? [meal] : [])).map(dish => dish.recipeId).join(',')
  let best
  for (let attempt = 0; attempt < 12; attempt++) {
    const next = replan(state, days, Math.random)
    const changed = slots.filter(slot => recipeIds(next.plan[slot.id]) !== recipeIds(state.plan[slot.id])).length
    const feasible = Object.values(allocation(next, days)).filter(missing => !missing.length).length
    if (!changed) continue
    if (!best || feasible > best.feasible || (feasible === best.feasible && changed > best.changed)) {
      best = { next, feasible, changed }
    }
  }
  return best?.next || state
}

function allocation(state, days) {
  let available = state.stock.slice()
  const results = {}
  for (const slot of orderedSlots(days)) {
    if (state.diningOut?.[slot.id]) continue
    const meal = state.plan[slot.id]
    if (!meal || meal.done || mealIssue(state.settings, meal)) continue
    const missing = shortages(available, meal.uses)
    results[slot.id] = missing
    if (!missing.length) available = subtract(available, meal.uses)
  }
  return results
}

function replaceMeal(state, id, recipe) {
  if (state.diningOut?.[id]) throw new Error('这餐已安排外食')
  if (state.plan[id]?.done) throw new Error('这餐已经吃过了')
  return { ...state, plan: { ...state.plan, [id]: { recipeId: recipe.id, title: recipe.title,
    uses: recipe.uses, dishes: recipe.dishes, people: recipe.people ?? state.settings.people,
    equipment: recipe.selectedTools, done: false } } }
}

function mealChoices(state, days, id) {
  const current = state.plan[id]
  if (current?.done || state.diningOut?.[id]) return []
  const currentFits = current && !mealIssue(state.settings, current)
  const before = allocation(state, days)
  return options(state.settings, id.split('/')[1])
    .filter(recipe => !currentFits || current.dishes || recipe.id !== current.recipeId)
    .map(recipe => {
      const after = allocation(replaceMeal(state, id, recipe), days)
      const impacts = Object.entries(after).flatMap(([slot, missing]) => {
        if (slot === id || !before[slot] || !missing.length) return []
        const extra = shortages(before[slot], missing)
        return extra.length ? [{ id: slot, missing: extra, alreadyMissing: before[slot].length > 0 }] : []
      })
      return { ...recipe, missing: after[id] || [], impacts, favorite: state.favorites.includes(recipe.id) }
    }).sort((a, b) => a.missing.length - b.missing.length || a.impacts.length - b.impacts.length ||
      Number(b.favorite) - Number(a.favorite))
}

function eat(state, id, amounts) {
  if (state.diningOut?.[id]) throw new Error('外食不会扣减冰箱库存')
  const meal = state.plan[id]
  if (!meal || meal.done) throw new Error('这餐已经记录或尚未安排')
  const issue = mealIssue(state.settings, meal)
  if (issue) throw new Error(issue)
  if (!Array.isArray(amounts) || amounts.length !== meal.uses.length) throw new Error('请核对这餐用量')
  const uses = meal.uses.map((row, index) => item({ ...row, amount: amounts[index] }))
  if (uses.every(row => row.amount === 0)) throw new Error('至少填写一项实际用量')
  const missing = shortages(state.stock, uses)
  if (missing.length) throw new Error('库存还差' + missing.map(row => row.name + row.amount + row.unit).join('、'))
  const stock = subtract(state.stock, uses)
  return { ...state, stock, plan: { ...state.plan, [id]: { ...meal, done: true, actual: uses } } }
}

module.exports = { units, flavors, tools, periods, recipes, categories, categoryFor, stockCategory, stockGroups,
  empty, sample, missingSampleIngredients, item, addStock, week, options, settingsFrom, replan, shufflePlan, allocation, mealIssue, priorityStock, useByDate,
  replaceMeal, mealChoices, eat, shortages, subtract, offsetDate, storageOptions, storagePlaces, storagePlace, suggestEatBy,
  diningModes, diningPresets, saveDiningOut, removeDiningOut, diningOutEntries }
