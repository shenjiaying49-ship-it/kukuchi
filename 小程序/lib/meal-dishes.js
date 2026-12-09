const recipeFamily = recipe => recipe.baseId || recipe.id

function chooseSharedMeal(people, stock, candidatesFor, subtract) {
  if (people < 2) return null

  function choose(remaining, portions, dishes) {
    const portion = portions[dishes.length]
    if (!portion) return dishes
    for (const recipe of candidatesFor(remaining, portion)) {
      if (dishes.some(dish => recipeFamily(dish) === recipeFamily(recipe))) continue
      const combination = choose(subtract(remaining, recipe.uses), portions, [...dishes, { ...recipe, people: portion }])
      if (combination) return combination
    }
    return null
  }

  for (let size = people >= 4 ? 3 : 2; size >= 2; size--) {
    const portions = Array.from({ length: size }, (_, index) =>
      Math.floor(people / size) + Number(index < people % size))
    const dishes = choose(stock, portions, [])
    if (dishes) return combineDishes(dishes, people)
  }
  return null
}

function combineDishes(dishes, people) {
  const uses = new Map()
  const tools = new Set()
  for (const dish of dishes) {
    for (const row of dish.uses) {
      const key = JSON.stringify([row.name, row.unit])
      const amount = Math.round(((uses.get(key)?.amount || 0) + row.amount) * 1000) / 1000
      uses.set(key, { ...row, amount })
    }
    dish.selectedTools.split('、').filter(Boolean).forEach(tool => tools.add(tool))
  }
  return { ...dishes[0], people, side: undefined, selectedTools: [...tools].join('、'), uses: [...uses.values()],
    dishes: dishes.map(dish => ({ recipeId: dish.id, title: dish.title, people: dish.people, uses: dish.uses, side: dish.side })) }
}

module.exports = { chooseSharedMeal }
