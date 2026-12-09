const kitchen = require('../../lib/kitchen')
const food = require('../../lib/food')
const assistant = require('../../lib/assistant')
const nutrition = require('../../lib/nutrition')
const { importUrl } = require('../../lib/config')
const storageKey = 'kuku-kitchen-v1'
const hint = text => wx.showToast({ title: text, icon: 'none' })
const missingText = rows => rows.map(row => row.name + ' ' + row.amount + row.unit).join('、')

const storageLabels = kitchen.storageOptions.map(option => option.label)
const placeLabels = kitchen.storagePlaces.map(place => place.label)
const peopleOptions = Array.from({ length: 12 }, (_, index) => index + 1 + ' 人')
const withDateAdvice = row => ({
  ...row,
  placeLabel: kitchen.storagePlaces.find(place => place.id === kitchen.storagePlace(row)).label,
  placeIndex: kitchen.storagePlaces.findIndex(place => place.id === kitchen.storagePlace(row)),
  storageLabel: kitchen.storageOptions.find(option => option.id === row.storage)?.label || storageLabels[0],
  advice: kitchen.suggestEatBy(row)
})

Page({
  data: {
    tab: 'fridge', panel: '', days: [], activeDay: '', meals: [], stock: [], groups: [], categories: kitchen.categories, units: kitchen.units, storageLabels, placeLabels,
    drafts: [], settingsForm: {}, tools: [], flavors: [], favorites: [], choices: [],
    fridgeView: 'shelves', chat: [{ role: 'assistant', text: assistant.welcome }],
    assistantText: '', assistantAction: '', chatScroll: 0,
    detail: null, amounts: [], loading: false, recording: false, hasPlan: false, peopleOptions,
    diningPeriods: kitchen.periods, diningModes: kitchen.diningModes, diningPresets: kitchen.diningPresets, diningDraft: {}
  },

  onLoad() {
    try {
      this.state = { ...kitchen.empty(), ...wx.getStorageSync(storageKey) }
    } catch {
      this.state = kitchen.empty()
    }
    this.refresh()
  },

  onShow() {
    if (this.state) this.refresh()
  },

  refresh() {
    const week = kitchen.week()
    const today = week[0].key
    const diningEntries = kitchen.diningOutEntries(this.state).map(row => ({ ...row,
      caption: [row.place, row.dish].filter(Boolean).join(' · '), canComplete: row.status === 'planned' && row.date <= today }))
    const diningBySlot = Object.fromEntries(diningEntries.map(row => [row.id, row]))
    const allocation = kitchen.allocation(this.state, week)
    const days = week.map(day => {
      const ids = kitchen.periods.map(period => day.key + '/' + period.id)
      const home = ids.filter(id => !diningBySlot[id])
      const dining = ids.length - home.length
      const done = home.filter(id => this.state.plan[id]?.done).length
      const ready = ids.filter(id => allocation[id]?.length === 0).length
      return { ...day, done, ready, dining, arranged: done + ready + dining }
    })
    const activeDay = days.some(day => day.key === this.data.activeDay) ? this.data.activeDay : days[0].key
    const favoriteIds = this.state.favorites
    const meals = kitchen.periods.map(period => {
      const id = activeDay + '/' + period.id
      const meal = this.state.plan[id]
      return { id, period: period.title, ...meal, dining: diningBySlot[id] || null,
        favorite: favoriteIds.includes(meal?.recipeId), missing: missingText(allocation[id] || []),
        issue: meal ? kitchen.mealIssue(this.state.settings, meal) : '',
        nutrition: meal && !diningBySlot[id] ? nutrition.mealNutrition(meal) : null }
    })
    const settings = this.state.settings
    const hasPlan = days.some(day => kitchen.periods.some(period => {
      const id = day.key + '/' + period.id
      return Boolean(this.state.plan[id] && !diningBySlot[id])
    }))
    const ready = days.reduce((total, day) => total + day.ready, 0)
    const done = days.reduce((total, day) => total + day.done, 0)
    const diningCount = days.reduce((total, day) => total + day.dining, 0)
    const priorityThrough = kitchen.offsetDate(2, days[0].key)
    const groups = kitchen.stockGroups(this.state.stock, this.data.fridgeView === 'shelves').map(group => ({
      ...group, rows: group.rows.map(row => ({
        ...row, picture: food.ingredientPhoto(row.name), useFirst: kitchen.priorityStock(row, priorityThrough)
      }))
    }))
    this.setData({
      days, activeDay, meals, stock: this.state.stock, groups, hasPlan, ready, done, today, diningCount,
      dayNutrition: nutrition.dailyNutrition(meals.filter(meal => meal.recipeId && !meal.dining && !meal.missing && !meal.issue)),
      sampleCount: this.state.stock.length ? kitchen.missingSampleIngredients(this.state.stock).length : 0,
      remaining: days.length * kitchen.periods.length - ready - done - diningCount,
      plannedDining: diningEntries.filter(row => row.status === 'planned').reverse(),
      completedDining: diningEntries.filter(row => row.status === 'done'),
      hasTools: settings.tools.length > 0,
      equipmentSummary: settings.tools.join(' · '),
      people: settings.people,
      condimentCount: (this.state.condiments || []).length,
      favorites: kitchen.recipes.filter(recipe => favoriteIds.includes(recipe.id))
    })
  },

  save(next) {
    wx.setStorageSync(storageKey, next)
    this.state = next
    this.refresh()
  },

  run(action) {
    try { action() } catch (error) { hint(error.message || '操作失败，请重试') }
  },

  switchTab(event) { this.changeTab(event.currentTarget.dataset.tab) },

  changeTab(tab) {
    if (tab === this.data.tab || this.data.loading || this.data.recording) return
    if (this.data.tab === 'assistant') {
      this.pendingAssistant = { drafts: this.data.drafts, assistantAction: this.data.assistantAction }
    }
    const assistantState = tab === 'assistant' ? this.pendingAssistant : null
    this.setData({ tab, panel: '', editing: -1, drafts: [], assistantAction: '',
      ...assistantState, chatScroll: this.data.chatScroll + 10000 })
    this.refresh()
  },

  openCommunity() {
    if (!this.data.loading && !this.data.recording) wx.navigateTo({ url: '/pages/community/index' })
  },

  goMenu() { this.changeTab('menu') },

  selectDay(event) {
    this.setData({ activeDay: event.currentTarget.dataset.day })
    this.refresh()
  },

  selectPlanPeople(event) {
    const people = Number(event.detail.value) + 1
    if (!Number.isInteger(people) || people < 1 || people > peopleOptions.length) return
    this.save({ ...this.state, settings: { ...this.state.settings, people } })
  },

  openDining(event) {
    const slot = event.currentTarget.dataset.id || ''
    const planning = Boolean(event.currentTarget.dataset.plan)
    const entry = this.state.diningOut[slot]
    const presetId = entry?.presetId || event.currentTarget.dataset.preset
    const preset = kitchen.diningPresets.find(item => item.id === presetId)
    const [date, period] = slot ? slot.split('/') : [kitchen.offsetDate(0), '午']
    this.setData({ panel: 'dining', diningEditId: entry?.id || '',
      diningTitle: entry ? '编辑外食' : planning ? '安排外食' : '记一餐外食',
      diningPresetTitle: preset?.title || '',
      diningDraft: entry ? { ...entry } : { date, period, mode: 'dine-in', status: planning ? 'planned' : 'done',
        place: '', dish: preset?.title || '', presetId: preset?.id || '' } })
  },

  diningDate(event) {
    const date = event.detail.value
    const status = date > this.data.today ? 'planned' : this.data.diningDraft.status
    this.setData({ 'diningDraft.date': date, 'diningDraft.status': status })
  },

  diningOption(event) {
    const { field, value } = event.currentTarget.dataset
    this.setData({ ['diningDraft.' + field]: value })
  },

  diningText(event) {
    this.setData({ ['diningDraft.' + event.currentTarget.dataset.field]: event.detail.value })
  },

  saveDining() {
    this.run(() => {
      const { diningDraft, diningEditId } = this.data
      this.save(kitchen.saveDiningOut(this.state, diningDraft, diningEditId))
      this.setData({ panel: '' })
      hint(diningDraft.status === 'planned' ? '已安排外食' : '已记录这餐外食')
    })
  },

  completeDining(event) {
    const id = event.currentTarget.dataset.id
    const entry = this.state.diningOut[id]
    if (!entry) return
    this.run(() => {
      this.save(kitchen.saveDiningOut(this.state, { ...entry, status: 'done' }, id))
      hint('已记录这餐外食')
    })
  },

  removeDining() {
    const id = this.data.diningEditId
    if (!this.state.diningOut[id]) return
    wx.showModal({ title: '移除外食记录',
      content: this.state.plan[id] ? '这餐会恢复原来的在家安排。' : '这餐会回到待安排。',
      confirmText: '移除', success: ({ confirm }) => {
        if (!confirm) return
        this.run(() => {
          this.save(kitchen.removeDiningOut(this.state, id))
          this.setData({ panel: '' })
          hint('已移除外食记录')
        })
      } })
  },

  setFridgeView(event) {
    const fridgeView = event.currentTarget.dataset.view
    this.setData({ fridgeView })
    this.refresh()
  },

  openAssistant() { this.changeTab('assistant') },

  typeAssistant(event) { this.setData({ assistantText: event.detail.value }) },

  assistantMessage(text, result) {
    const chat = [...this.data.chat, { role: 'user', text }, { role: 'assistant', text: result.reply }].slice(-20)
    this.setData({ chat, assistantText: '', assistantAction: result.action || '',
      chatScroll: this.data.chatScroll + 10000,
      drafts: (result.rows || []).map(row => withDateAdvice({ ...row, category: kitchen.stockCategory(row), priority: false })) })
    if (result.openMenu) {
      this.changeTab('menu')
      this.generate()
    }
  },

  sendAssistant() {
    const message = this.data.assistantText.trim()
    if (!message || this.data.loading || this.data.recording || this.data.assistantAction) return
    this.assistantMessage(message, assistant.understand(message, this.state.stock))
  },

  askInventory() {
    const message = '冰箱里还有什么？'
    this.assistantMessage(message, assistant.understand(message, this.state.stock))
  },

  cancelAssistantChange() {
    this.setData({ drafts: [], assistantAction: '' })
  },

  confirmAssistant() {
    this.run(() => {
      const { assistantAction, drafts } = this.data
      if (!assistantAction || !drafts.length) return
      const stock = assistant.applyChange(this.state.stock, assistantAction, drafts)
      this.save({ ...this.state, stock })
      const text = (assistantAction === 'consume' ? '已扣减 · ' : '已放进冰箱 · ') +
        assistant.formatRows(drafts.map(kitchen.item))
      this.setData({ chat: [...this.data.chat, { role: 'assistant', text }].slice(-20),
        drafts: [], assistantAction: '', chatScroll: this.data.chatScroll + 10000 })
    })
  },

  openIntake() {
    this.setData({ panel: 'intake', drafts: [], editing: -1, assistantAction: '' })
  },

  loadSample() {
    if (this.state.stock.length || this.data.hasPlan) return
    this.run(() => {
      const sample = kitchen.sample()
      this.save({ ...this.state, stock: sample.stock,
        settings: this.state.settings.tools.length ? this.state.settings : sample.settings })
      hint('已添加示例食材')
    })
  },

  loadMoreSample() {
    if (this.data.loading || this.data.recording || this.data.drafts.length) return
    this.run(() => {
      const rows = kitchen.missingSampleIngredients(this.state.stock)
      if (!rows.length) return
      this.save({ ...this.state, stock: kitchen.addStock(this.state.stock, rows) })
      this.setData({ panel: '' })
      hint('已补充 ' + rows.length + ' 种示例食材')
    })
  },

  addDraft() {
    this.setData({ drafts: [...this.data.drafts, withDateAdvice({ name: '', amount: '', unit: '克', category: '', priority: false })] })
  },

  viewStock(event) {
    const index = Number(event.currentTarget.dataset.index)
    const row = this.state.stock[index]
    if (!row) return
    this.setData({ panel: 'food', foodIndex: index, foodDetail: { ...withDateAdvice(row),
      category: kitchen.stockCategory(row), picture: food.ingredientPhoto(row.name), ...food.foodInfo(row, kitchen.recipes) } })
  },

  openCondiments() {
    const owned = this.state.condiments || []
    this.setData({ panel: 'condiments', condimentOptions: food.cleanCondiments([...food.condiments, ...owned])
      .map(name => ({ name, checked: owned.includes(name) })), condimentSelection: owned, customCondiments: '' })
  },

  selectCondiments(event) { this.setData({ condimentSelection: event.detail.value }) },
  editCondiments(event) { this.setData({ customCondiments: event.detail.value }) },

  saveCondiments() {
    this.run(() => {
      const condiments = food.cleanCondiments([...this.data.condimentSelection, this.data.customCondiments])
      this.save({ ...this.state, condiments })
      this.setData({ panel: '' })
      hint('调料已保存')
    })
  },

  recipeSeasonings(id) {
    return food.seasoningInfo(id, this.state.condiments || [], this.state.settings.exclusions)
  },

  removeDraft(event) {
    const index = Number(event.currentTarget.dataset.index)
    this.setData({ drafts: this.data.drafts.filter((_, i) => i !== index) })
  },

  editStock(event) {
    const index = Number(event.currentTarget.dataset.index)
    this.setData({ panel: 'intake', editing: index, assistantAction: '', drafts: [withDateAdvice({ ...this.state.stock[index], category: kitchen.stockCategory(this.state.stock[index]) })] })
  },

  editDraft(event) {
    const { index, field } = event.currentTarget.dataset
    const choices = { unit: kitchen.units, category: kitchen.categories }[field]
    const options = { storage: kitchen.storageOptions, storagePlace: kitchen.storagePlaces }[field]
    const selected = Number(event.detail.value)
    const value = options ? options[selected].id : choices ? choices[selected] : event.detail.value
    const row = withDateAdvice({ ...this.data.drafts[index], [field]: value })
    this.setData({ ['drafts[' + index + ']']: row })
  },

  applySuggestedDate(event) {
    const { index } = event.currentTarget.dataset
    const date = kitchen.suggestEatBy(this.data.drafts[index]).date
    if (date) this.setData({ ['drafts[' + index + '].eatBy']: date })
  },

  clearDraftDate(event) {
    const { index, field } = event.currentTarget.dataset
    this.setData({ ['drafts[' + index + ']']: withDateAdvice({ ...this.data.drafts[index], [field]: '' }) })
  },

  saveDrafts() {
    this.run(() => {
      if (!this.data.drafts.length) throw new Error('请先添加食材')
      let stock = this.state.stock
      if (this.data.editing >= 0) {
        const updated = kitchen.item(this.data.drafts[0])
        stock = stock.filter((_, index) => index !== this.data.editing)
        if (updated.amount > 0) stock = kitchen.addStock(stock, [updated])
      } else {
        stock = kitchen.addStock(stock, this.data.drafts)
      }
      this.save({ ...this.state, stock })
      this.setData({ panel: '' })
      hint(this.data.editing >= 0 ? '库存已更新' : '食材已保存，可去排一周食谱')
    })
  },

  removeStock() {
    this.setData({ 'drafts[0].amount': 0 })
    this.saveDrafts()
  },

  photo() {
    if (this.data.loading || this.data.recording) return
    wx.chooseMedia({ count: 1, mediaType: ['image'], sourceType: ['album', 'camera'],
      success: ({ tempFiles }) => {
        if ((this.data.panel === 'intake' || this.data.tab === 'assistant') && tempFiles.length) this.importMedia(tempFiles[0].tempFilePath, 'image')
      } })
  },

  voice() {
    if (this.data.loading) return
    if (!this.recorder) {
      this.recorder = wx.getRecorderManager()
      this.recorder.onStop(result => {
        const shouldImport = this.data.recording && (this.data.panel === 'intake' || this.data.tab === 'assistant')
        this.setData({ recording: false })
        if (shouldImport) this.importMedia(result.tempFilePath, 'audio')
      })
      this.recorder.onError(() => {
        this.setData({ recording: false })
        hint('无法录音，请检查麦克风权限')
      })
    }
    if (this.data.recording) {
      this.recorder.stop()
      return
    }
    this.setData({ recording: true })
    this.recorder.start({ duration: 30000, format: 'mp3' })
  },

  onUnload() {
    if (this.data.recording && this.recorder) {
      this.setData({ recording: false })
      this.recorder.stop()
    }
  },

  importMedia(path, kind) {
    this.setData({ loading: true })
    const finish = () => this.setData({ loading: false })
    wx.getFileSystemManager().readFile({ filePath: path, encoding: 'base64', success: ({ data }) => {
      const mime = kind === 'audio' ? 'audio/mpeg' : /\.png$/i.test(path) ? 'image/png' : /\.webp$/i.test(path) ? 'image/webp' : 'image/jpeg'
      wx.request({ url: importUrl, method: 'POST', timeout: 45000, data: { kind, mime, data },
        success: response => {
          if (response.statusCode === 200 && kind === 'audio' &&
              this.data.tab === 'assistant' && response.data?.transcript) {
            const text = response.data.transcript
            this.assistantMessage('语音 · ' + text, assistant.understand(text, this.state.stock))
            return
          }
          if (response.statusCode !== 200 || !Array.isArray(response.data?.items) || !response.data.items.length) {
            hint(response.data?.error || '没识别到食材，请重试或手动输入')
            return
          }
          const drafts = response.data.items.map(row => withDateAdvice({ ...row, priority: false,
            recognizedAmount: kind === 'image' && row.amount && row.unit ? row.amount + ' ' + row.unit : '',
            category: kitchen.stockCategory(row) }))
          if (this.data.tab === 'assistant') {
            this.assistantMessage('发来一张食材照片', { action: 'add', rows: drafts,
              reply: '我整理了照片里的食材。请核对名称和实际剩余量。' })
          } else {
            this.setData({ drafts: [...this.data.drafts, ...drafts] })
          }
        },
        fail: () => hint('识别服务未连接'),
        complete: finish
      })
    }, fail: () => { finish(); hint('无法读取文件，请重试') } })
  },

  generate() {
    if (!this.data.hasPlan && !this.state.stock.length) { hint('先到冰箱添加食材'); return }
    if (!this.state.settings.tools.length) { this.openSettings(true); return }
    this.run(() => this.savePlan(kitchen.replan(this.state, this.data.days)))
  },

  shuffle() {
    this.run(() => {
      const next = kitchen.shufflePlan(this.state, this.data.days)
      if (next === this.state) { hint('当前没有其他匹配菜谱'); return }
      this.savePlan(next)
    })
  },

  savePlan(next) {
    this.save(next)
    hint(this.data.ready ? '已用库存安排 ' + this.data.ready + ' 餐' : '当前条件下排不出可做的餐，可查看备选')
  },

  openSettings(generate = false) {
    this.setData({ panel: 'settings', settingsForm: { ...this.state.settings }, settingGenerate: generate === true })
    this.refreshSettings()
  },

  refreshSettings() {
    this.setData({
      tools: kitchen.tools.map(name => ({ name, checked: this.data.settingsForm.tools.includes(name) })),
      flavors: kitchen.flavors.map(name => ({ name, checked: this.data.settingsForm.flavors.includes(name) }))
    })
  },

  settingInput(event) {
    this.setData({ ['settingsForm.' + event.currentTarget.dataset.field]: event.detail.value })
  },

  settingChecks(event) {
    this.settingInput(event)
    this.refreshSettings()
  },

  openTools() { this.setData({ panel: 'tools' }) },
  openMenuTools() {
    this.openSettings()
    this.openTools()
  },
  backSettings() { this.setData({ panel: 'settings' }) },

  saveSettings() {
    this.run(() => {
      const settings = kitchen.settingsFrom(this.data.settingsForm)
      const next = { ...this.state, settings }
      if (this.data.settingGenerate) this.savePlan(kitchen.replan(next, this.data.days))
      else this.save(next)
      this.setData({ panel: '' })
    })
  },

  favorite(event) {
    const id = event.currentTarget.dataset.recipe
    if (!id) return
    this.run(() => {
      const current = this.state.favorites
      const favorites = current.includes(id) ? current.filter(value => value !== id) : [...current, id]
      this.save({ ...this.state, favorites })
      if (this.data.detail) this.setData({ 'detail.favorite': favorites.includes(this.data.detail.recipeId) })
    })
  },

  openFavorites() { this.setData({ panel: 'favorites' }) },

  viewFavorite(event) {
    const recipe = this.data.favorites.find(item => item.id === event.currentTarget.dataset.recipe)
    if (!recipe) return
    this.setData({ panel: 'detail', detail: { recipeId: recipe.id, title: recipe.title,
      steps: recipe.steps, uses: recipe.uses, seasonings: this.recipeSeasonings(recipe.id), people: 1, favorite: true,
      nutrition: nutrition.estimateNutrition(recipe.uses),
      equipment: recipe.equipment.map(group => group.join('、')).join(' 或 ') }, detailBack: 'favorites' })
  },

  openMeal(event) {
    const id = event.currentTarget.dataset.id
    const meal = this.state.plan[id]
    if (!meal) return
    const recipe = kitchen.recipes.find(candidate => candidate.id === meal.recipeId)
    const dishes = meal.dishes?.map(dish => ({ ...dish, amountText: missingText(dish.uses),
      steps: kitchen.recipes.find(candidate => candidate.id === dish.recipeId)?.steps || [] }))
    const seasonings = [...new Map((dishes || [meal]).flatMap(dish => this.recipeSeasonings(dish.recipeId))
      .map(row => [row.name, row])).values()]
    this.setData({ panel: 'detail', detailBack: '', detail: { ...meal, id, dishes: dishes || null, steps: recipe?.steps || [],
      title: dishes ? meal.people + ' 人餐 · ' + dishes.length + ' 道菜' : meal.title,
      seasonings, nutrition: nutrition.mealNutrition(meal),
      issue: kitchen.mealIssue(this.state.settings, meal),
      favorite: this.state.favorites.includes(meal.recipeId) },
      amounts: (meal.actual || meal.uses).map(row => row.amount) })
  },

  editAmount(event) {
    this.setData({ ['amounts[' + event.currentTarget.dataset.index + ']']: event.detail.value })
  },

  eat(event) {
    const id = event.currentTarget.dataset.id
    const meal = this.state.plan[id]
    if (!meal || meal.done) return
    this.run(() => {
      this.save(kitchen.eat(this.state, id, this.data.amounts))
      this.setData({ panel: '' })
      hint('已吃过，冰箱库存已扣减')
    })
  },

  openChoices(event) {
    const id = event.currentTarget.dataset.id
    if (!this.state.settings.tools.length) { this.openSettings(); return }
    const choices = kitchen.mealChoices(this.state, this.data.days, id).map(recipe => ({
      ...recipe, missing: missingText(recipe.missing), impacts: recipe.impacts.map(impact => {
        const [date, period] = impact.id.split('/')
        const day = this.data.days.find(item => item.key === date)
        const meal = kitchen.periods.find(item => item.id === period)
        return { id: impact.id, label: (day?.short || date) + ' ' + meal.title,
          missing: missingText(impact.missing), alreadyMissing: impact.alreadyMissing }
      })
    }))
    this.setData({ panel: 'choices', choices, choiceId: id, favoriteChoicesOnly: false,
      favoriteChoiceCount: choices.filter(recipe => recipe.favorite).length })
  },

  toggleChoiceFavorites() {
    this.setData({ favoriteChoicesOnly: !this.data.favoriteChoicesOnly })
  },

  chooseMeal(event) {
    const recipe = kitchen.mealChoices(this.state, this.data.days, this.data.choiceId)
      .find(item => item.id === event.currentTarget.dataset.recipe)
    if (!recipe) return
    this.run(() => {
      this.save(kitchen.replaceMeal(this.state, this.data.choiceId, recipe))
      this.setData({ panel: '' })
      hint('已安排' + recipe.title + (recipe.missing.length ? '，待补食材' : ''))
    })
  },

  closePanel() {
    if (this.data.loading || this.data.recording) return
    const panel = this.data.panel === 'detail' ? this.data.detailBack : ''
    this.setData({ panel, detail: null })
  }
})
