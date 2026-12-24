const ui=require('../../lib/ui')
const clock=require('../../lib/deadline')
const store=require('../../lib/store')
const {sources,checkEntry}=require('../../lib/dispatch')
Page({
  data:{trip:null,sources,fields:{amount:'',source:'',type:'',person:'',note:'',confirmed:false},
    busy:false,scanning:false,scanError:''},
  onLoad(query) {
    this.id=query.id
    const trip=ui.refresh(this)
    if(!trip)return
    if(trip.status!=='active' || !trip.arrivedAt) return wx.navigateBack()
    const end=trip.current.end
    wx.setNavigationBarTitle({title:end?'厂方交接':'收运登记'})
    this.setData({
      remaining:Math.round((trip.car.capacity-trip.collected)*1000)/1000,
      fields:Object.assign({},this.data.fields,{type:trip.current.waterType,source:end?sources[1]:sources[0]})
    })
  },
  onShow(){clock.watch(this,this.data.trip)},
  onHide(){clock.stop(this)},
  onUnload(){this.closed=true;clock.stop(this)},
  scan(){
    const {trip,scanning,busy}=this.data
    if(!trip || busy || scanning || trip.verification)return
    this.setData({scanning:true,scanError:''})
    const finish=patch=>{
      if(!this.closed)this.setData(Object.assign({scanning:false},patch))
    }
    try {
      wx.scanCode({
        onlyFromCamera:true,
        scanType:['qrCode','barCode'],
        success:result=>{
          if(this.closed)return
          try {
            const updated=store.apply(trip.id,{type:'verify',id:trip.current.id,code:result.result})
            finish({trip:updated})
            ui.notify('本站订单核销成功')
          } catch(error) {
            finish({scanError:error.message || '核销未保存，请重新扫描'})
          }
        },
        fail:error=>{
          const message=String(error.errMsg || '')
          finish({scanError:/cancel/i.test(message)?'已取消扫码，请重新扫描':
            '扫码失败，请检查相机权限后重试'})
        }
      })
    } catch(error) {
      finish({scanError:'无法打开相机，请在微信小程序中重试'})
    }
  },
  change(e){
    const key=e.currentTarget.dataset.field
    this.setData({fields:Object.assign({},this.data.fields,{[key]:e.detail.value})})
  },
  choose(e){
    this.setData({fields:Object.assign({},this.data.fields,{source:e.currentTarget.dataset.source})})
  },
  toggle(){
    const fields=this.data.fields
    this.setData({fields:Object.assign({},fields,{confirmed:!fields.confirmed})})
  },
  submit(){
    if(this.data.busy || this.data.scanning)return
    const {trip,fields}=this.data
    if(!trip.verification)return ui.notify('请先扫码核销本站订单')
    const end=trip.current.end
    const entry=ui.attempt(()=>checkEntry(trip,fields))
    if(!entry)return
    const content=end
      ? trip.destination.title+'接收 '+entry.amount+' 吨，接收人 '+entry.person+'。'+(entry.difference?'与收运量相差 '+Math.abs(entry.difference)+' 吨，将记录量差。':'')+'确认后整趟任务完成。'
      : trip.current.point.title+' · '+entry.type+' '+entry.amount+' 吨。下一站为'+trip.stops[trip.cursor+1].point.title+'。'
    ui.confirm(end?'确认完成交接？':'确认收到废水？',content,end?'完成交接':'确认收到',()=>{
      if(this.data.busy)return
      const updated=store.apply(this.id,{type:end?'deliver':'collect',id:trip.current.id,fields})
      this.setData({busy:true})
      const message=end ? (store.current()?'交接完成，已派发下一单':'全部派单已完成') : (updated.current.end?'收运完毕，请前往处理厂':'已登记，继续下一站')
      wx.navigateBack({success(){ui.notify(message)}})
    })
  }
})
