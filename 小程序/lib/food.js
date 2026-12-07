const condiments = ['盐', '生抽', '老抽', '蚝油', '醋', '白糖', '食用油', '香油', '胡椒粉', '辣椒粉', '料酒', '番茄酱']

const ingredientArt = new Map([
  ['南瓜', 'pumpkin'], ['香菇', 'shiitake'], ['鲜香菇', 'shiitake'], ['黄瓜', 'cucumber'],
  ['卷心菜', 'cabbage'], ['包菜', 'cabbage'], ['三文鱼', 'salmon'], ['鲑鱼', 'salmon'],
  ['三文鱼片', 'salmon'], ['三文鱼柳', 'salmon'], ['牛肉', 'beef'], ['大米', 'rice'], ['燕麦', 'oats']
])

function ingredientPhoto(name) {
  const id = ingredientArt.get(name.replace(/^(?:冷冻|速冻|新鲜)/, ''))
  return id ? '/assets/stock/' + id + '.jpg' : ''
}

const uses = {
  大米: '常用来煮饭、煮粥或做焖饭。菜谱里的克数指下锅前的生米。',
  小米: '颗粒较小，常用来煮小米粥，也可以搭配红薯。',
  燕麦: '可加水煮成燕麦粥。不同产品的做法可以看包装。',
  鸡蛋: '可以水煮、蒸、炒，也常用于汤面和炒饭。',
  番茄: '酸甜多汁，可用于煮面汤、炖菜或做烩饭。',
  豆腐: '可蒸、炖或煮汤。嫩豆腐较软，切块时可以稍大一些。',
  青菜: '适合快炒、焯水或煮汤，通常在料理快完成时加入。',
  鸡胸肉: '可切块做焖饭，也可以与土豆或蔬菜一起炖。',
  土豆: '可煮、炖或烤，适合切块搭配鸡肉。',
  胡萝卜: '可切丁做焖饭，或切块加进炖菜和汤。',
  面条: '可做汤面或拌面。菜谱的重量以入锅前为准。',
  玉米: '可直接煮，也可以用玉米粒做粥。',
  西兰花: '通常掰成小朵，用来焯水、蒸或搭配主菜。',
  红薯: '适合蒸、煮或切块煮粥。',
  南瓜: '切块后适合煮粥，也可以蒸熟压成南瓜泥。',
  香菇: '鲜香菇洗净后可以切片烧豆腐、炒菜或煮汤。',
  黄瓜: '洗净切片后，可以快炒或拌着吃。',
  卷心菜: '也叫包菜。切丝适合清炒，也能和大米一起焖煮。',
  三文鱼: '适合煎或蒸。冷冻鱼可提前放入冷藏解冻，再加热至熟透。',
  饼干: '通常作为即食零食。口味和配料可以看包装。'
}

const recipeCondiments = {
  'tomato-noodle': ['盐', '生抽'], 'tofu-noodle': ['盐', '香油'],
  rice: ['生抽', '食用油'], 'tofu-rice': ['盐', '生抽'],
  chicken: ['生抽', '料酒'], broccoli: ['盐', '胡椒粉'],
  'fried-egg': ['食用油', '盐'], 'air-potato': ['食用油', '胡椒粉'],
  'steam-tofu': ['生抽', '香油'], baked: ['食用油', '胡椒粉'],
  'mushroom-tofu': ['生抽'], 'cucumber-egg': ['食用油', '盐'], 'salmon-rice': ['食用油', '盐']
}

function foodInfo(row, recipes) {
  return { description: Object.prototype.hasOwnProperty.call(uses, row.name) ? uses[row.name] : '可以从包装查看品种、配料及储存说明。',
    recipes: recipes.filter(recipe => recipe.uses.some(ingredient => ingredient.name === row.name))
      .map(recipe => recipe.title).slice(0, 3) }
}

function cleanCondiments(values) {
  return [...new Set(values.flatMap(value => String(value).split(/[、，,；;\n]/))
    .map(value => value.trim()).filter(Boolean))].slice(0, 50)
}

function seasoningInfo(recipeId, owned, exclusions = '') {
  const avoid = exclusions.split(/[、，,；;\s]+/).filter(Boolean)
  return (recipeCondiments[recipeId] || []).filter(name => !avoid.some(term => name.includes(term)))
    .map(name => ({ name, owned: owned.includes(name) }))
}

module.exports = { condiments, ingredientPhoto, foodInfo, cleanCondiments, seasoningInfo }
