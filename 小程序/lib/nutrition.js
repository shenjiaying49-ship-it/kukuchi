// USDA FoodData Central SR Legacy, April 2018. Per 100 g: kcal, protein g, carbohydrate g, fat g.
// https://fdc.nal.usda.gov/download-datasets/
const per100g = new Map(Object.entries({
  鸡蛋: [143, 12.56, 0.72, 9.51], // FDC 171287
  菠菜: [23, 2.86, 3.63, 0.39], // FDC 168462
  奶酪: [403, 22.87, 3.37, 33.31], // FDC 173414
  牛奶: [61, 3.15, 4.78, 3.27], // FDC 172217
  苹果: [52, 0.26, 13.81, 0.17], // FDC 171688
  柚子: [38, 0.76, 9.62, 0.04], // FDC 167754
  牛肉: [155, 21.22, 0, 7.17], // FDC 169563
  豆芽: [30, 3.04, 5.94, 0.18], // FDC 169957
  小米辣: [40, 1.87, 8.81, 0.44], // FDC 170106
  空心菜: [19, 2.6, 3.13, 0.2], // FDC 169301
  虾仁: [71, 13.61, 0.91, 1.01], // FDC 174210
  豆腐: [76, 8.08, 1.87, 4.78], // FDC 172476
  鸡中翅: [191, 17.52, 0, 12.85], // FDC 172390
  南瓜: [26, 1, 6.5, 0.1], // FDC 168448
  燕麦: [379, 13.15, 67.7, 6.52], // FDC 173904
  香菇: [34, 2.24, 6.79, 0.49], // FDC 169242
  黄瓜: [15, 0.65, 3.63, 0.11], // FDC 168409
  卷心菜: [25, 1.28, 5.8, 0.1], // FDC 169975
  大米: [365, 7.13, 79.95, 0.66], // FDC 169756
  三文鱼: [208, 20.42, 0, 13.42], // FDC 175167
  小米: [378, 11.02, 72.85, 4.22], // FDC 169702
  玉米: [86, 3.27, 18.7, 1.35], // FDC 169998
  红薯: [86, 1.57, 20.12, 0.05], // FDC 168482
  酸菜: [19, 0.91, 4.28, 0.14], // FDC 169279
  淀粉: [381, 0.26, 91.27, 0.05], // FDC 169698
  番茄: [18, 0.88, 3.89, 0.2], // FDC 170457
  面条: [371, 13.04, 74.67, 1.51], // FDC 168927
  青菜: [13, 1.5, 2.18, 0.2], // FDC 170390
  鸡胸肉: [120, 22.5, 0, 2.62], // FDC 171077
  胡萝卜: [41, 0.93, 9.58, 0.24], // FDC 170393
  土豆: [77, 2.05, 17.49, 0.09], // FDC 170026
  西兰花: [34, 2.82, 6.64, 0.37], // FDC 170379
  吐司: [266, 8.85, 49.42, 3.33], // FDC 174924
  恰巴塔: [272, 10.75, 51.88, 2.42], // FDC 172675
  全麦面包: [252, 12.45, 42.71, 3.5], // FDC 172688
  鲈鱼: [97, 18.43, 0, 2], // FDC 175142
  鲤鱼: [127, 17.83, 0, 5.6], // FDC 171952
  鳕鱼: [82, 17.81, 0, 0.67], // FDC 171955
  罗非鱼: [96, 20.08, 0, 1.7], // FDC 175176
  鲶鱼: [119, 15.23, 0, 5.94], // FDC 175165
  鲅鱼: [139, 19.29, 0, 6.3], // FDC 173673
  牛筋丸: [168, 17.5, 1.1, 10.4], // HK Consumer Council sample 18. Starch as carbohydrate proxy.
  鲅鱼水饺: [131, 6.9, 15.5, 4.5] // Cookidoo r754421. Recipe nutrients divided by estimated dough and filling mass.
}))

// Edible weights for counted units. Wingettes, dumplings and rolls use representative sizes.
const portions = new Map(Object.entries({
  鸡蛋: { 个: 50, 枚: 50 }, 苹果: { 个: 182 }, 番茄: { 个: 123 },
  鸡中翅: { 个: 25 }, 鲅鱼水饺: { 个: 25 }, 恰巴塔: { 个: 80 },
  吐司: { 片: 29 }, 全麦面包: { 片: 32 }, 牛奶: { 毫升: 244 / 240, 升: 244 / 0.24 }
}))

const aliases = new Map(Object.entries({
  牛肉片: '牛肉', 纯牛奶: '牛奶', 鸡翅中: '鸡中翅', 鲜香菇: '香菇', 包菜: '卷心菜',
  鲅鱼饺子: '鲅鱼水饺', 西红柿: '番茄', 青花菜: '西兰花', 辣椒: '小米辣', 鲑鱼: '三文鱼'
}))

function estimateNutrition(uses) {
  let calories = 0
  let protein = 0
  let carbs = 0
  let fat = 0
  let available = false
  const missing = new Set()
  for (const { name, unit, amount } of uses) {
    const quantity = Number(amount)
    if (quantity === 0 && amount !== '' && amount != null) continue
    const ingredient = name.replace(/^(?:冷冻|速冻|新鲜|鲜)/, '')
    const trimmed = ingredient.replace(/(?:鱼片|[片柳])$/, match => match === '鱼片' ? '鱼' : '')
    const key = per100g.has(ingredient) ? ingredient : aliases.get(ingredient) || aliases.get(trimmed) || trimmed
    const profile = per100g.get(key)
    const gramsPerUnit = unit === '克' ? 1 : unit === '千克' ? 1000 : portions.get(key)?.[unit]
    if (!profile || !Number.isFinite(gramsPerUnit) || !Number.isFinite(quantity) || quantity <= 0) {
      missing.add(name)
      continue
    }
    const factor = quantity * gramsPerUnit / 100
    calories += profile[0] * factor
    protein += profile[1] * factor
    carbs += profile[2] * factor
    fat += profile[3] * factor
    available = true
  }
  return { calories: Math.round(calories), protein: Math.round(protein * 10) / 10,
    carbs: Math.round(carbs * 10) / 10, fat: Math.round(fat * 10) / 10, available,
    missing: [...missing].join('、') }
}

function mealNutrition(meal) {
  return estimateNutrition(meal.actual || meal.uses)
}

function dailyNutrition(meals) {
  const eaten = meals.filter(meal => meal.done).length
  const planned = meals.length - eaten
  const people = new Set(meals.map(meal => meal.people))
  const scope = people.size === 1 && meals[0].people ? meals[0].people + ' 人合计' : '全份合计'
  const caption = [planned ? planned + ' 餐计划' : '', eaten ? eaten + ' 餐已吃' : '', scope].filter(Boolean).join(' · ')
  return { ...estimateNutrition(meals.flatMap(meal => meal.actual || meal.uses)), caption }
}

module.exports = { estimateNutrition, mealNutrition, dailyNutrition }
