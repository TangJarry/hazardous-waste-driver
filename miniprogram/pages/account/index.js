const store = require('../../lib/store')
const platform = require('../../data/platform')
const ui = require('../../lib/ui')

Page({
  data:{car:store.driver(),origin:platform.origin,day:platform.businessDay,
    version:platform.version.slice(0,8),date:platform.date.slice(0,10),done:[],total:0,finished:false},
  onShow(){
    const done = store.history().map(t=>({
      id:t.id,name:t.destination.title,time:t.receipt.time,count:t.count,
      amount:t.collected,received:t.receipt.amount,difference:t.receipt.difference
    }))
    this.setData({done,finished:!store.current() && done.length>0,
      total:done.reduce((n,t)=>n+Math.round(t.amount*1000),0)/1000})
  },
  receipt(e){ui.open('trip',e.currentTarget.dataset.id)},
  reset(){
    ui.confirm('重新演示全部派单？','将清除本机此次演示的回单，从第一张派单开始。监管平台数据不受影响。','重新演示',()=>{
      store.reset()
      wx.switchTab({url:'/pages/tasks/index'})
    })
  }
})
