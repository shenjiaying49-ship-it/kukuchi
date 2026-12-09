const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')
const vm = require('node:vm')

const html = readFileSync(join(__dirname, '网页', 'index.html'), 'utf8')
const script = html.slice(html.indexOf('const recipeModule'), html.indexOf('const recapModule'))
const web = vm.runInNewContext(script + '\n({ kitchen: kitchenModule.exports, screenshot: screenshotModule.exports, assistant: assistantModule.exports, nutrition: nutritionModule.exports })')
const variants = [
  ['网页', web],
  ['小程序', { kitchen: require('./小程序/lib/kitchen'), screenshot: require('./小程序/lib/screenshot'),
    assistant: require('./小程序/lib/assistant'), nutrition: require('./小程序/lib/nutrition') }]
]
const start = new Date(2026, 11, 3, 12)
const intake = (name, amount, unit = '克', dates = {}) => ({ name, amount, unit, ...dates })

function stateFor(core, rows, settings = {}) {
  const state = core.empty()
  return { ...state, stock: core.addStock([], rows),
    settings: core.settingsFrom({ ...state.settings, tools: ['煮锅'], ...settings }) }
}

function verifyPlan(initial, next, days) {
  assert.equal(JSON.stringify(initial.stock), JSON.stringify(next.stock), '生成计划时不应扣库存')
  const available = new Map()
  for (const { name, unit, amount } of initial.stock) {
    const id = JSON.stringify([name, unit])
    available.set(id, (available.get(id) || 0) + amount)
  }
  const exclusions = initial.settings.exclusions.split('、').filter(Boolean)
  for (const [id, meal] of Object.entries(next.plan)) {
    if (meal.done || next.diningOut?.[id]) continue
    assert(days.some(day => id.startsWith(day.key + '/')))
    assert.equal(meal.people, initial.settings.people)
    for (const tool of meal.equipment.split('、').filter(Boolean)) assert(initial.settings.tools.includes(tool))
    for (const { name, unit, amount } of meal.uses) {
      assert(!exclusions.some(exclusion => name.includes(exclusion)), '菜谱包含忌口食材')
      const key = JSON.stringify([name, unit])
      const remainder = (available.get(key) || 0) - amount
      assert(remainder >= -1e-8, '多餐合计超出已确认库存')
      available.set(key, remainder)
    }
  }
}

const fixtures = [
  ['库存只够两顿', [intake('小米', 100)], {}, 2],
  ['人数翻倍后只够一顿', [intake('小米', 130)], { people: 2 }, 1],
  ['只有空气炸锅时无解', [intake('小米', 100)], { tools: ['空气炸锅'] }, 0],
  ['库存匹配菜谱时可排', [intake('鸡蛋', 4, '个'), intake('玉米', 300)], {}, 2],
  ['忌口排除全部可行菜谱', [intake('鸡蛋', 4, '个'), intake('玉米', 300)], { exclusions: '鸡蛋' }, 0]
]

test('网页 · 原样旧示例只补齐一次，保留已有菜单及手动编辑的库存', () => {
  const core = web.kitchen
  const demo = core.sample()
  const oldStock = demo.stock.slice(0, 19).map(row => row.storagePlace === 'freezer' ? { ...row, storage: '' } : row)
  const state = core.replan({ ...core.empty(), stock: oldStock, settings: demo.settings }, core.week(start))
  const upgraded = core.upgradeLegacySampleStock(state)
  assert.equal(upgraded.stock.length, 24)
  assert.deepEqual(upgraded.stock.slice(0, 19), oldStock)
  assert.strictEqual(upgraded.plan, state.plan)
  assert.strictEqual(core.upgradeLegacySampleStock(upgraded), upgraded)

  const afterRemoval = { ...upgraded, stock: oldStock }
  assert.strictEqual(core.upgradeLegacySampleStock(afterRemoval), afterRemoval)

  const edited = { ...state, stock: [{ ...oldStock[0], amount: oldStock[0].amount - 1 }, ...oldStock.slice(1)] }
  assert.strictEqual(core.upgradeLegacySampleStock(edited), edited)
  assert.equal(core.supplementSampleStock(edited).stock.length, 24)
})

for (const [name, { kitchen: core, screenshot, assistant, nutrition }] of variants) {
  const days = core.week(start)
  const first = days[0].key + '/早'
  const second = days[1].key + '/早'

  for (const [scenario, stock, settings, expected] of fixtures) {
    test(`${name} · ${scenario}`, () => {
      const state = stateFor(core, stock, settings)
      const next = core.replan(state, days)
      assert.equal(Object.keys(next.plan).length, expected)
      verifyPlan(state, next, days)
    })
  }

  test(`${name} · 两人餐分配两道菜并合并同类食材的用量`, () => {
    const state = stateFor(core, [intake('鸡蛋', 2, '个'), intake('玉米', 150), intake('红薯', 150)], { people: 2 })
    const planned = core.replan(state, days)
    const meal = planned.plan[first]
    assert.equal(meal.people, 2)
    assert.equal(new Set(meal.dishes.map(dish => dish.recipeId)).size, 2)
    assert.equal(meal.dishes.reduce((sum, dish) => sum + dish.people, 0), 2)
    const eggs = meal.uses.filter(row => row.name === '鸡蛋')
    assert.equal(eggs.length, 1)
    assert.equal(eggs[0].amount, 2)
    verifyPlan(state, planned, days)
    const done = core.eat(planned, first, meal.uses.map(row => row.amount))
    assert.equal(done.stock.length, 0)
    assert.equal(core.replan(done, days).plan[first].dishes.length, 2)
  })

  test(`${name} · 四人餐用库存分摊三道菜的份量`, () => {
    const state = stateFor(core, [intake('小米', 100), intake('燕麦', 45), intake('鸡蛋', 1, '个'),
      intake('玉米', 150)], { people: 4 })
    const planned = core.replan(state, days)
    const meal = planned.plan[first]
    assert.equal(new Set(meal.dishes.map(dish => dish.recipeId)).size, 3)
    assert.equal(meal.dishes.reduce((sum, dish) => sum + dish.people, 0), 4)
    verifyPlan(state, planned, days)
  })

  test(`${name} · 营养按份量、实耗和食材覆盖范围计算，全天仅合计一次`, () => {
    const eggs = intake('鸡蛋', 1, '个')
    const planned = { uses: [eggs] }
    const eaten = { uses: [intake('鸡蛋', 2, '个')], actual: [eggs], done: true }
    assert.equal(nutrition.mealNutrition(eaten).calories, 72)
    assert.equal(nutrition.dailyNutrition([planned, eaten]).calories, 143)
    const result = nutrition.estimateNutrition([intake('大米', 0.1, '千克'), intake('未知食材', 1, '盒')])
    assert.equal(result.calories, 365)
    assert.equal(result.protein, 7.1)
    assert.equal(result.missing, '未知食材')
    assert.equal(nutrition.estimateNutrition([intake('未知食材', 1, '盒')]).available, false)
  })

  test(`${name} · 优先安排较早建议用完的食材`, () => {
    const state = stateFor(core, [intake('小米', 100), intake('燕麦', 45, '克', { eatBy: days[1].key })])
    const next = core.replan(state, days)
    assert.equal(next.plan[first].recipeId, 'oats')
    verifyPlan(state, next, days)
  })

  test(`${name} · 有两道菜可消耗优先食材时，同一天优先安排不同菜`, () => {
    const state = stateFor(core, [
      intake('青菜', 300, '克', { priority: true }), intake('豆腐', 360, '克', { priority: true }),
      intake('面条', 650), intake('番茄', 3, '个', { priority: true }), intake('鸡蛋', 3, '个')
    ])
    const today = days.slice(0, 1)
    const next = core.replan(state, today)
    assert.equal(next.plan[days[0].key + '/午'].recipeId, 'tofu-noodle')
    assert.equal(next.plan[days[0].key + '/晚'].recipeId, 'tomato-noodle')
    verifyPlan(state, next, today)
  })

  test(`${name} · 五种新增示例食材有对应菜谱，并按名称补齐旧库存`, () => {
    const names = ['南瓜', '香菇', '黄瓜', '卷心菜', '三文鱼']
    const recipes = ['pumpkin-oats', 'mushroom-tofu', 'cucumber-egg', 'cabbage-rice', 'salmon-rice']
    const sample = core.sample()
    const next = core.replan(sample, days)
    const planned = new Set(Object.values(next.plan).map(meal => meal.recipeId))
    for (const [index, name] of names.entries()) {
      const id = recipes[index]
      assert(sample.stock.some(row => row.name === name))
      assert(core.recipes.find(recipe => recipe.id === id).uses.some(row => row.name === name))
      assert(planned.has(id), '示例菜单应能安排 ' + id)
    }
    verifyPlan(sample, next, days)
    const stock = core.addStock([], [intake('黄瓜', 1, '根'), intake('豆腐', 110)])
    const missing = core.missingSampleIngredients(stock)
    assert.deepEqual(Array.from(missing, row => row.name), names.filter(name => name !== '黄瓜'))
    const supplemented = core.addStock(stock, missing)
    assert.equal(JSON.stringify(supplemented.slice(0, stock.length)), JSON.stringify(stock))
    assert.equal(core.missingSampleIngredients(supplemented).length, 0)
  })

  test(`${name} · 换菜前显示后续餐次和实际缺量`, () => {
    let state = stateFor(core, [intake('小米', 50), intake('燕麦', 45)])
    const recipe = (id, selectedTools) => ({ ...core.recipes.find(item => item.id === id), selectedTools })
    state = core.replaceMeal(state, first, recipe('millet', '煮锅'))
    state = core.replaceMeal(state, second, recipe('oats', '煮锅'))
    const next = core.mealChoices(state, days, first).find(row => row.id === 'oats')
    assert.equal(next.missing.length, 0)
    assert.equal(next.impacts.length, 1)
    assert.equal(next.impacts[0].id, second)
    assert.equal(next.impacts[0].missing[0].name, '燕麦')
    assert.equal(next.impacts[0].missing[0].amount, 45)
    assert.equal(state.plan[first].recipeId, 'millet')
  })

  test(`${name} · 已有菜谱随新的忌口判为需调整`, () => {
    const state = stateFor(core, [intake('鸡蛋', 2, '个'), intake('玉米', 150)])
    const initial = core.replan(state, days)
    const restricted = { ...initial, settings: { ...initial.settings, exclusions: '鸡蛋' } }
    assert.match(core.mealIssue(restricted.settings, restricted.plan[first]), /鸡蛋/)
    assert.equal(core.allocation(restricted, days)[first], undefined)
    assert.throws(() => core.eat(restricted, first, restricted.plan[first].uses.map(row => row.amount)), /鸡蛋/)
    assert.equal(Object.keys(core.replan(restricted, days).plan).length, 0)
  })

  test(`${name} · 超量不扣、按批次扣实耗、重排保留完成记录`, () => {
    const stock = [intake('小米', 30, '克', { eatBy: days[0].key }), intake('小米', 50, '克', { eatBy: days[4].key })]
    const state = core.replan(stateFor(core, stock), days)
    assert.throws(() => core.eat(state, first, [81]), /库存还差/)
    assert.equal(state.stock.map(row => row.amount).join(','), '30,50')
    const eaten = core.eat(state, first, [41])
    assert.equal(eaten.stock.length, 1)
    assert.equal(eaten.stock[0].amount, 39)
    assert.equal(eaten.stock[0].eatBy, days[4].key)
    assert.throws(() => core.eat(eaten, first, [1]), /已经记录/)
    assert.equal(core.replan(eaten, days).plan[first].actual[0].amount, 41)
  })

  test(`${name} · 外食腾出库存给下一餐，移除后恢复原安排`, () => {
    const state = core.replan(stateFor(core, [intake('小米', 50)]), days)
    assert.equal(state.plan[first].recipeId, 'millet')
    const away = core.saveDiningOut(state, { date: days[0].key, period: '早', mode: 'dine-in', status: 'planned' })
    assert.equal(core.allocation(away, days)[first], undefined)
    assert.equal(core.mealChoices(away, days, first).length, 0)
    assert.throws(() => core.eat(away, first, [50]), /外食/)
    const next = core.replan(away, days)
    assert.equal(next.plan[second].recipeId, 'millet')
    assert.equal(next.diningOut[first].status, 'planned')
    verifyPlan(away, next, days)
    const restored = core.removeDiningOut(next, first)
    assert.equal(restored.diningOut[first], undefined)
    assert.equal(core.allocation(restored, days)[first].length, 0)
    assert.equal(core.allocation(restored, days)[second][0].amount, 50)
    assert.equal(restored.stock[0].amount, 50)
  })

  test(`${name} · 外食可编辑且保留已扣库存的在家记录`, () => {
    const today = core.week()
    const state = core.replan(stateFor(core, [intake('小米', 50)]), today)
    const breakfast = today[0].key + '/早'
    const lunch = today[0].key + '/午'
    const cooked = core.eat(state, breakfast, [50])
    const draft = { date: today[0].key, period: '午', mode: 'takeout', status: 'done', dish: '便当' }
    assert.throws(() => core.saveDiningOut(cooked, { ...draft, period: '早' }), /在家吃过/)
    assert.throws(() => core.saveDiningOut(cooked, { ...draft, date: today[1].key }), /未来/)
    const { diningOut: _unused, ...legacy } = cooked
    const saved = core.saveDiningOut(legacy, draft)
    assert.throws(() => core.saveDiningOut(saved, draft), /已有外食/)
    const edited = core.saveDiningOut(saved, { ...draft, period: '晚', place: '小店' }, lunch)
    assert.equal(edited.diningOut[lunch], undefined)
    assert.equal(core.diningOutEntries(edited)[0].place, '小店')
    assert.equal(edited.plan[breakfast].actual[0].amount, 50)
    assert.equal(edited.stock.length, 0)
  })

  test(`${name} · 预设菜照片随外食保留，改菜名后移除照片关联`, () => {
    assert.equal(core.diningPresets.length, 10)
    assert.equal(new Set(core.diningPresets.map(row => row.id)).size, 10)
    const preset = core.diningPresets[0]
    const date = core.offsetDate(0)
    const draft = { date, period: '午', mode: 'dine-in', status: 'done', dish: preset.title, presetId: preset.id }
    const state = core.saveDiningOut(core.empty(), draft)
    const saved = core.diningOutEntries(state)[0]
    assert.equal(saved.presetId, preset.id)
    const changed = core.saveDiningOut(state, { ...saved, dish: '自填菜名' }, saved.id)
    assert.equal(core.diningOutEntries(changed)[0].presetId, undefined)
  })

  test(`${name} · 合成订单仅提取有明确份量的食材`, () => {
    const rows = screenshot.screenshotItems(['订单详情', '鸡蛋 6 个', '西兰花 300 克', '合计 31 元', '豆腐'])
    assert.equal(rows.map(row => `${row.name}:${row.amount}${row.unit}`).join(';'), '鸡蛋:6个;西兰花:300克')
  })

  test(`${name} · 小库区分排餐与库存录入`, () => {
    const stock = core.addStock([], [intake('鸡蛋', 4, '个')])
    const request = assistant.understand('请帮我生成一周食谱！', stock)
    assert.equal(request.openMenu, true)
    assert.equal(request.action, undefined)
    const intakeRequest = assistant.understand('加两个番茄、半盒豆腐', stock)
    assert.equal(intakeRequest.action, 'add')
    assert.equal(intakeRequest.rows.map(row => row.amount).join(','), '2,0.5')
    assert.equal(stock[0].amount, 4)
  })
}
