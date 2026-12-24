const store = require('../../lib/store')
const ui = require('../../lib/ui')
const clock = require('../../lib/deadline')

Page({
  data:{top:44,bar:44,trip:null,car:store.driver(),timing:null,completed:0},
  onLoad() {
    const menu = wx.getMenuButtonBoundingClientRect()
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    const top = info.statusBarHeight || 20
    this.setData({top,bar:menu && menu.height ? Math.max(42,(menu.top-top)*2+menu.height) : 44})
  },
  onShow() {
    const trip = store.current()
    const old = this.data.trip
    this.setData({trip,completed:store.history().length})
    clock.watch(this,trip)
    if (old && (!trip || old.id !== trip.id || old.cursor !== trip.cursor || old.arrivedAt !== trip.arrivedAt)) {
      wx.pageScrollTo({scrollTop:0,duration:0})
    }
  },
  onHide(){clock.stop(this)},
  onUnload(){clock.stop(this)},
  expand(){ui.open('guide',this.data.trip.id)},
  position(e){ui.open('guide',this.data.trip.id,'&focus='+e.currentTarget.dataset.index)},
  start() {
    ui.attempt(()=>{
      const trip = store.apply(this.data.trip.id,{type:'accept'})
      this.setData({trip})
      wx.pageScrollTo({scrollTop:0,duration:180})
    })
  },
  navigate(){ui.open('guide',this.data.trip.id,'&leg=1')},
  enter(){
    const trip = this.data.trip
    if(trip.arrivedAt) ui.open('entry',trip.id)
    else ui.arrive(trip,view=>{
      this.setData({trip:view})
      ui.open('entry',trip.id)
    })
  },
  receipts(){wx.switchTab({url:'/pages/account/index'})}
})
