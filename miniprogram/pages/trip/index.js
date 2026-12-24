const store = require('../../lib/store')
const ui = require('../../lib/ui')
Page({
  data:{trip:null},
  onLoad(query) {
    const trip = store.history().find(item => item.id === query.id)
    if (!trip) {
      wx.switchTab({url:'/pages/tasks/index'})
      return
    }
    this.setData({trip})
  },
  expand(){ui.open('guide',this.data.trip.id)},
  home(){wx.switchTab({url:'/pages/tasks/index'})}
})
