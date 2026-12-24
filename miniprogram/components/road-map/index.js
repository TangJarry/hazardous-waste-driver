const map=require('../../lib/cartography')
function distance(t) {return Math.hypot(t[1].x-t[0].x,t[1].y-t[0].y)}
function clamp(n,min,max) {return Math.min(max,Math.max(min,n))}
Component({
  properties:{
    trip:{type:Object,value:null},leg:Boolean,compact:Boolean,
    focus:{type:Number,value:-1},progress:{type:Number,value:0}
  },
  data:{error:false},
  observers:{
    'trip, leg, focus'(){if(this.ctx) this.build()},
    progress(){if(this.ctx) this.paint(false)}
  },
  lifetimes:{
    ready(){this.init()},
    detached(){this.removed=true;this.ctx=null;this.bg=null}
  },
  methods:{
    init() {
      this.createSelectorQuery().select('#road').fields({node:true,size:true}).exec(res=>{
        if(this.removed) return
        const item=res[0]
        if(!item || !item.node || !item.width || !item.height) {
          this.setData({error:true})
          return
        }
        this.setData({error:false})
        const info=wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
        const dpr=Math.min(2,info.pixelRatio||1)
        const {node,width,height}=item
        this.w=width
        this.h=height
        node.width=Math.round(width*dpr)
        node.height=Math.round(height*dpr)
        this.ctx=node.getContext('2d')
        this.ctx.scale(dpr,dpr)
        if(this.data.leg && wx.createOffscreenCanvas) {
          try {
            this.bg=wx.createOffscreenCanvas({type:'2d',width:node.width,height:node.height})
            this.bg.getContext('2d').scale(dpr,dpr)
          }catch(e) {this.bg=null}
        }
        this.build()
      })
    },
    build() {
      this.model=map.scene(this.data.trip,this.data.leg,this.data.focus)
      this.reset()
    },
    reset() {
      if(!this.model) return
      this.view=map.fit(this.w,this.h,this.model,this.data.focus)
      this.paint(true)
    },
    paint(full) {
      if(!this.ctx || !this.model)return
      const {ctx,w,h,view}=this
      if(this.bg) {
        try {
          if(full) map.backdrop(this.bg.getContext('2d'),w,h,view)
          ctx.drawImage(this.bg,0,0,w,h)
        } catch(e) {this.bg=null}
      }
      if(!this.bg) map.backdrop(ctx,w,h,view)
      this.hits=map.overlay(ctx,w,h,view,this.model,this.data.progress)
    },
    zoom(ratio) {
      if(!this.view)return
      this.view.k=clamp(this.view.k*ratio,Math.min(this.w/1050,this.h/780),12)
      this.paint(true)
    },
    plus(){this.zoom(1.5)},
    minus(){this.zoom(1/1.5)},
    start(e) {
      const t=e.touches
      if(!this.view || !t.length) return
      this.gesture={x:t[0].x,y:t[0].y,base:Object.assign({},this.view),d:t.length>1?distance(t):0}
    },
    move(e) {
      const g=this.gesture,t=e.touches
      if(!g || !t.length)return
      if(this.data.compact) {
        if(Math.hypot(t[0].x-g.x,t[0].y-g.y)>6) g.moved=true
        return
      }
      const dx=t[0].x-g.x,dy=t[0].y-g.y
      if(t.length>1 && g.d) {
        g.moved=true
        this.view.k=clamp(g.base.k*distance(t)/g.d,Math.min(this.w/1050,this.h/780),12)
      } else if(!g.d && Math.hypot(dx,dy)>4) {
        g.moved=true
        this.view.x=clamp(g.base.x-dx/g.base.k,0,1000)
        this.view.y=clamp(g.base.y-dy/g.base.k,0,740)
      }
      this.paint(true)
    },
    cancel(){this.gesture=null},
    end() {
      const g=this.gesture
      this.cancel()
      if(!g || g.moved || g.d)return
      if(this.data.compact) {this.triggerEvent('expand');return}
      let best=22, target
      this.hits.forEach(p=>{
        const d=Math.hypot(p.a-g.x,p.b-g.y)
        if(d<=best) {best=d;target=p.id}
      })
      if(target!=null)this.triggerEvent('pick',{index:target})
    }
  }
})
