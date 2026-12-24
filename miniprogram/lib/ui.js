const store=require('./store')
function notify(message) {
  wx.showToast({title:message,icon:'none',duration:2000})
}
function attempt(fn) {
  try { return fn() } catch(e) { notify(e.message || e.errMsg || '操作失败，请重试') }
}
function confirm(title,content,button,callback) {
  wx.showModal({title,content,confirmText:button,confirmColor:'#0b907d',
    success(result) { if(result.confirm) attempt(callback) }
  })
}
function open(page,id,extra) {
  wx.navigateTo({url:'/pages/'+page+'/index?id='+encodeURIComponent(id)+(extra || '')})
}
function refresh(page) {
  try {
    const trip=store.get(page.id)
    page.setData({trip})
    return trip
  } catch(e) {
    notify(e.message)
    wx.switchTab({url:'/pages/tasks/index'})
  }
}
function arrive(trip,callback) {
  const stop=trip.current
  confirm('确认到达？',stop.point.title+' · '+(stop.end?'厂方交接':stop.point.site),'已到达',()=>{
    const view=store.apply(trip.id,{type:'arrive',id:stop.id})
    callback(view)
  })
}
module.exports={notify,attempt,confirm,open,refresh,arrive}
