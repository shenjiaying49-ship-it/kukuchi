const { communityUrl } = require('../../lib/config')
const { dateLabel, monthPosts, drawRecap } = require('../../lib/recap')

const sessionKey = 'kuku-community-session-v1'
const operation = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
const toast = title => wx.showToast({ title, icon: 'none' })
const request = (route, method, data, token) => new Promise((resolve, reject) => {
  wx.request({ url: communityUrl + '/community/' + route, method, data, timeout: 15000,
    header: { 'x-kuku-session': token || '' },
    success: result => {
      if (result.statusCode >= 200 && result.statusCode < 300) return resolve(result.data)
      const error = new Error(result.data?.error || '社区暂时无法连接')
      error.status = result.statusCode
      reject(error)
    }, fail: () => reject(new Error('社区服务未连接，请重试')) })
})
const fileData = filePath => new Promise((resolve, reject) => {
  wx.getFileSystemManager().readFile({ filePath, encoding: 'base64', success: result => resolve(result.data), fail: reject })
})

Page({
  data: {
    view: 'feed', posts: [], mine: [], month: dateLabel().slice(0, 7), loading: false,
    busy: false, error: '', selected: null, title: '', note: '', photoPath: '', comment: '', imagePath: ''
  },

  onLoad() { this.load() },
  onPullDownRefresh() { this.load().finally(() => wx.stopPullDownRefresh()) },

  async session() {
    if (this.token) return this.token
    this.token = wx.getStorageSync(sessionKey)
    if (!this.token) {
      const session = await request('session', 'POST')
      wx.setStorageSync(sessionKey, session.token)
      this.token = session.token
    }
    return this.token
  },

  async load() {
    if (this.data.loading || this.data.busy) return
    this.setData({ loading: true, error: '' })
    try {
      let result
      try { result = await request('posts', 'GET', undefined, await this.session()) }
      catch (error) {
        if (error.status !== 401) throw error
        wx.removeStorageSync(sessionKey)
        this.token = ''
        result = await request('posts', 'GET', undefined, await this.session())
      }
      this.setPosts(result.posts.map(post => this.viewPost(post)))
    } catch (error) { this.setData({ error: error.message }) }
    finally { this.setData({ loading: false }) }
  },

  viewPost(post) {
    return { ...post, photo: communityUrl + post.photo, date: dateLabel(post.createdAt),
      avatar: post.mine ? '我' : post.author.slice(-1),
      comments: post.comments.map(comment => ({ ...comment, avatar: comment.author.slice(-1) })) }
  },

  setPosts(posts) {
    const selected = posts.find(post => post.id === this.data.selected?.id) || null
    this.setData({ posts, selected, mine: monthPosts(posts, this.data.month), imagePath: '' })
  },

  updatePost(post) {
    const updated = this.viewPost(post)
    const posts = this.data.posts
    this.setPosts(posts.some(item => item.id === updated.id) ?
      posts.map(item => item.id === updated.id ? updated : item) : [updated, ...posts])
  },

  feed() { if (!this.data.busy) this.setData({ view: 'feed' }) },

  compose() {
    if (this.data.busy || this.data.loading) return
    this.postOperation = operation()
    this.setData({ view: 'compose', title: '', note: '', photoPath: '' })
  },

  choosePhoto() {
    if (this.data.busy) return
    wx.chooseMedia({ count: 1, mediaType: ['image'], sizeType: ['compressed'], sourceType: ['album', 'camera'],
      success: result => {
        const file = result.tempFiles[0]
        if (file?.size > 2500000) return toast('照片太大，请选 2.5 MB 以内')
        if (file) this.setData({ photoPath: file.tempFilePath })
      } })
  },

  field(event) {
    const field = event.currentTarget.dataset.field
    this.setData({ [field]: event.detail.value })
  },

  async publish() {
    if (this.data.busy) return
    const { title, note, photoPath } = this.data
    if (!title.trim() || !photoPath) return toast('请选照片并填写菜名')
    this.setData({ busy: true })
    try {
      const data = await fileData(photoPath)
      const mime = data.startsWith('iVBOR') ? 'png' : data.startsWith('UklGR') ? 'webp' : 'jpeg'
      const { post } = await request('posts', 'POST', { title, note, operation: this.postOperation,
        photo: 'data:image/' + mime + ';base64,' + data }, await this.session())
      this.updatePost(post)
      this.setData({ view: 'feed' })
      toast('已发布到社区')
    } catch (error) { toast(error.message || '照片读取失败') }
    finally { this.setData({ busy: false }) }
  },

  discussion(event) {
    const selected = this.data.posts.find(post => post.id === event.currentTarget.dataset.id)
    if (!selected) return
    this.commentOperation = operation()
    this.setData({ view: 'discussion', selected, comment: '' })
    this.load()
  },

  async addComment() {
    const { selected, comment } = this.data
    if (!selected || !comment.trim() || this.data.busy || this.data.loading) return
    this.setData({ busy: true })
    try {
      const { post } = await request('posts/' + selected.id + '/comments', 'POST',
        { text: comment, operation: this.commentOperation }, await this.session())
      this.updatePost(post)
      this.commentOperation = operation()
      this.setData({ comment: '' })
    } catch (error) { toast(error.message) }
    finally { this.setData({ busy: false }) }
  },

  recap() {
    if (this.data.busy) return
    this.setData({ view: 'recap', mine: monthPosts(this.data.posts, this.data.month), imagePath: '' })
    this.load()
  },

  selectMonth(event) {
    const month = event.detail.value
    this.setData({ month, mine: monthPosts(this.data.posts, month), imagePath: '' })
  },

  async makeImage() {
    const { mine, month } = this.data
    if (!mine.length || this.data.busy || this.data.loading) return
    this.setData({ busy: true })
    try {
      const canvas = await new Promise((resolve, reject) => {
        wx.createSelectorQuery().select('#recapCanvas').fields({ node: true }).exec(result => {
          const node = result?.[0]?.node
          if (node) resolve(node)
          else reject(new Error('无法打开长图画布'))
        })
      })
      const images = []
      for (const post of mine) {
        const path = await new Promise((resolve, reject) => wx.downloadFile({ url: post.photo,
          success: result => result.statusCode === 200 ? resolve(result.tempFilePath) : reject(new Error('菜品照片无法读取')),
          fail: reject }))
        images.push(await new Promise((resolve, reject) => {
          const image = canvas.createImage()
          image.onload = () => resolve(image)
          image.onerror = reject
          image.src = path
        }))
      }
      drawRecap(canvas, month, mine, images)
      const imagePath = await new Promise((resolve, reject) => wx.canvasToTempFilePath({ canvas, fileType: 'png',
        success: result => resolve(result.tempFilePath), fail: reject }))
      this.setData({ imagePath })
    } catch { toast('长图生成失败，请稍后重试') }
    finally { this.setData({ busy: false }) }
  },

  viewImage() {
    if (this.data.imagePath) wx.previewImage({ urls: [this.data.imagePath] })
  },

  saveImage() {
    if (!this.data.imagePath) return
    wx.saveImageToPhotosAlbum({ filePath: this.data.imagePath, success: () => toast('已保存到相册'),
      fail: () => toast('保存失败，请检查相册权限') })
  }
})
