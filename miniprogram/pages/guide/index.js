const ui=require('../../lib/ui')
const clock=require('../../lib/deadline')
const {openMap}=require('../../lib/location')
Page({
  data:{trip:null,leg:false,focus:-1,point:null,progress:0,playing:false,leftKm:0,leftMin:0},
  onLoad(query){
    this.id=query.id
    const trip=ui.refresh(this)
    if(!trip)return
    const leg=!!(query.leg && trip.status==='active' && !trip.arrivedAt)
    const stop=trip.stops.find(s=>s.point.index===Number(query.focus))
    this.setData({leg,focus:stop ? stop.point.index : -1,point:stop ? stop.point : trip.current.point,
      leftKm:trip.current.km,leftMin:trip.current.mins})
    wx.setNavigationBarTitle({title:leg?'模拟导航':stop?'站点位置':'收运路线'})
  },
  onShow(){clock.watch(this,this.data.trip)},
  onHide(){clock.stop(this);this.pause()},
  onUnload(){clock.stop(this);clearInterval(this.timer)},
  pick(e){
    if(this.data.leg)return
    const s=this.data.trip.stops.find(s=>s.point.index===e.detail.index)
    if(s)this.setData({point:s.point,focus:s.point.index})
  },
  full(){
    this.setData({focus:-1})
    this.selectComponent('#map').reset()
  },
  pause(){
    clearInterval(this.timer)
    if(this.data.playing)this.setData({playing:false})
  },
  play(){
    if(this.data.playing)return this.pause()
    const start=Date.now()-(this.data.progress===1?0:this.data.progress)*18000
    const stop=this.data.trip.current
    this.setData({playing:true})
    this.timer=setInterval(()=>{
      const progress=Math.min(1,(Date.now()-start)/18000)
      this.setData({progress,leftKm:(stop.km*(1-progress)).toFixed(1),leftMin:Math.ceil(stop.mins*(1-progress))})
      if(progress===1)this.pause()
    },100)
  },
  locate(){this.pause();openMap(this.data.point)},
  arrive(){
    this.pause()
    ui.arrive(this.data.trip,()=>wx.redirectTo({url:'/pages/entry/index?id='+this.id}))
  }
})
