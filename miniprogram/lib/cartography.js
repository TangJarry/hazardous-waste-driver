const encoded=require('../data/city')
const {positions,geometry}=require('./route')
const {points}=require('./dispatch')
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
let cache
function unpack(data) {
  const xy=[], prev=[0,0]
  let shift=0,code=0
  let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity
  for(let i=0;i<data.length;i++) {
    const n=alphabet.indexOf(data[i])
    code|=(n & 31)<<shift
    if (n>=32) {shift+=5;continue}
    const axis=xy.length%2
    prev[axis]+=code&1 ? -(code+1)/2 : code/2
    const v=prev[axis]/10
    xy.push(v)
    if(axis) {t=Math.min(t,v); b=Math.max(b,v)}
    else {l=Math.min(l,v); r=Math.max(r,v)}
    code=shift=0
  }
  return {xy,l,t,r,b}
}
function layers() {
  if(!cache) {
    cache={}
    Object.keys(encoded).forEach(key=>{
      cache[key]=encoded[key].map(([name,line])=>Object.assign(unpack(line),{name}))
    })
  }
  return cache
}
function scene(trip,leg,focus) {
  if(!trip || !trip.stops) return {legs:[],pins:points.map(p=>({id:p.index,end:p.type==='处置单位',label:'',focus:p.index===focus}))}
  const stops=leg ? [trip.current] : trip.stops
  const legs=stops.map(s=>({line:geometry(s.prev,s.point.index,trip.metric),done:s.done,active:s.current}))
  const pins=stops.map(s=>({id:s.point.index,end:s.end,focus:s.current,label:s.end?'交':String(s.number)}))
  if(leg) pins.unshift({id:trip.current.prev,label:'起',origin:true})
  return {legs,pins}
}
function fit(w,h,model,focus) {
  const overview=Math.min(w/1050,h/780)
  const home={x:500,y:370,k:overview}
  if(focus>=0) {
    const [x,y]=positions[focus]
    return {x,y,k:Math.max(2.6,overview*5)}
  }
  if(!model.legs.length) return home
  let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity
  model.legs.forEach(({line})=>line.forEach(([x,y])=>{
    l=Math.min(l,x); r=Math.max(r,x); t=Math.min(t,y); b=Math.max(b,y)
  }))
  const k=Math.min((w-90)/(r-l||1),(h-76)/(b-t||1),8)
  return {x:(r+l)/2,y:(t+b)/2,k:Math.max(k,.15)}
}

function backdrop(ctx,w,h,view) {
  const data=layers()
  const {x,y,k}=view
  const dx=w/2-k*x,dy=h/2-k*y
  ctx.fillStyle='#091e2c'
  ctx.fillRect(0,0,w,h)
  ctx.lineCap='round'
  ctx.lineJoin='round'
  const visible={}
  Object.keys(data).forEach(key=>{
    visible[key]=data[key].filter(f=>f.l*k+dx<=w && f.r*k+dx>=0 && f.t*k+dy<=h && f.b*k+dy>=0)
  })
  function paths(layer,color,width) {
    const items=visible[layer]
    if(!items || !items.length) return
    ctx.beginPath()
    for(const item of items) {
      const xy=item.xy
      ctx.moveTo(dx+k*xy[0],dy+k*xy[1])
      for(let i=2;i<xy.length;i+=2) ctx.lineTo(dx+k*xy[i],dy+k*xy[i+1])
      if(!width) ctx.closePath()
    }
    if(width) {
      ctx.lineWidth=width
      ctx.strokeStyle=color
      ctx.stroke()
    } else {ctx.fillStyle=color;ctx.fill()}
  }
  paths('city','#102c3d')
  paths('block','#17394d')
  paths('green','#12413f')
  paths('water','#125379')
  paths('river','#1c6596',Math.max(.8,Math.min(6,k*1.6)))
  paths('district','#35536a',.8)
  paths('city','#3e858e',1)
  const unit=Math.max(.45,Math.min(k,2.6))
  if(k>.72) paths('tertiary','#234457',unit*.76)
  paths('secondary','#2b5167',unit)
  paths('primary','#0c293a',unit*2.2)
  paths('primary','#456981',unit*1.4)
  paths('trunk','#0c293a',unit*2.8)
  paths('trunk','#748ca1',unit*1.65)
  paths('motorway','#0b2738',unit*3.1)
  paths('motorway','#bc9c6e',unit*1.8)
  const occupied=[]
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  function labels(key,size,color) {
    ctx.font=(key==='town'?'bold ':'')+size+'px sans-serif'
    const used = new Set()
    for(const f of visible[key]) {
      if(!f.name || used.has(f.name)) continue
      const i=Math.floor(f.xy.length/4)*2
      const px=dx+k*f.xy[i],py=dy+k*f.xy[i+1]
      const text=key==='town'?f.name.replace(/(镇|街道|园区)$/,''):f.name
      const half=size*text.length/2
      if(px<half || px>w-half || py<10 || py>h-10 ||
        occupied.some(q=>Math.abs(px-q.x)<q.half+half+8 && Math.abs(py-q.y)<size+10)) continue
      occupied.push({x:px,y:py,half})
      used.add(f.name)
      ctx.lineWidth=3
      ctx.strokeStyle='rgba(7,27,40,0.92)'
      ctx.strokeText(text,px,py)
      ctx.fillStyle=color
      ctx.fillText(text,px,py)
    }
  }
  labels('town',k>.8?14:11,'#e3f6ff')
  if(k>1.25) labels('motorway',10,'#e6c690')
  if(k>2) labels('village',11,'#a2bfd2')
  if(k>3.5) labels('primary',10,'#a2bfd2')
}

function overlay(ctx,w,h,view,model,progress) {
  const {x,y,k}=view
  const screen=([a,b])=>[w/2+k*(a-x),h/2+k*(b-y)]
  ctx.lineCap='round'
  ctx.lineJoin='round'
  function stroke(line,color,size) {
    ctx.beginPath()
    line.forEach((p,i)=>{
      const [a,b]=screen(p)
      if(i===0) ctx.moveTo(a,b)
      else ctx.lineTo(a,b)
    })
    ctx.lineWidth=size
    ctx.strokeStyle=color
    ctx.stroke()
  }
  function circle(a,b,r,color) {
    ctx.beginPath()
    ctx.arc(a,b,r,0,Math.PI*2)
    ctx.fillStyle=color
    ctx.fill()
  }
  model.legs.forEach(l=>stroke(l.line,'#082537',8))
  const active=model.legs.some(l=>l.active)
  model.legs.slice().sort((a,b)=>Number(a.active)-Number(b.active)).forEach(l=>
    stroke(l.line,l.done?'#488c9b':!active||l.active?'#31eed1':'#7ebcfa',l.active?5:3.8))
  const hits=[]
  model.pins.slice().sort((a,b)=>Number(!!a.focus)-Number(!!b.focus)).forEach(p=>{
    const [a,b]=screen(positions[p.id])
    const radius=p.label?12:p.focus?10:p.end?7:5
    if(a< -14 || a>w+14 || b< -14 || b>h+14)return
    const color=p.origin?'#c4deef':p.end?'#ffc162':'#52edd4'
    if(p.focus) circle(a,b,radius+8,'rgba(41,245,209,.26)')
    circle(a,b+1,radius+2.5,'rgba(4,24,34,.7)')
    circle(a,b,radius+2,'#09283a')
    circle(a,b,radius,color)
    if(p.label) {
      ctx.fillStyle='#062631'
      ctx.font='bold 13px sans-serif'
      ctx.textAlign='center'
      ctx.textBaseline='middle'
      ctx.fillText(p.label,a,b+.6)
    }
    hits.push({a,b,id:p.id})
  })
  if(progress>0 && progress<1 && model.legs.length===1) {
    const pos=along(model.legs[0].line,progress)
    const [a,b]=screen(pos)
    circle(a,b,12,'#fff')
    circle(a,b,10,'#0a877e')
    ctx.save()
    ctx.translate(a,b)
    ctx.rotate(pos[2])
    ctx.beginPath()
    ctx.moveTo(7,0);ctx.lineTo(-6,5);ctx.lineTo(-3,0);ctx.lineTo(-6,-5)
    ctx.fillStyle='white'
    ctx.fill()
    ctx.restore()
  }
  return hits
}
function along(line,p) {
  const distances=[0]
  for(let i=1;i<line.length;i++) distances.push(distances[i-1]+Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]))
  const target=distances[distances.length-1]*p
  const i=Math.max(1,distances.findIndex(n=>n>=target))
  const [x,y]=line[i-1], [x2,y2]=line[i]
  const offset=(target-distances[i-1])/(distances[i]-distances[i-1]||1)
  return [x+offset*(x2-x),y+offset*(y2-y),Math.atan2(y2-y,x2-x)]
}
module.exports={scene,fit,backdrop,overlay,along,layers}
