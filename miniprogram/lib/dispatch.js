const platform = require('../data/platform')
const { plan, edge } = require('./route')
const points = platform.points.map(p => Object.assign({},p, {
  title:p.name.replace('（模拟）',''),
  coord:p.lat.toFixed(5)+'° N  ·  '+p.lng.toFixed(5)+'° E'
}))
const metrics = ['km','mins']
const sources = ['流量计','地磅','现场称重','人工计量']
const vehicles = platform.vehicles.filter(v=>platform.orders.some(o=>o.plate===v.plate))
const tasks = platform.orders.map(o=>({
  id:o.id,day:o.day,slot:o.slot,plate:o.plate,dest:o.dest,stops:[o],demo:false
}))

// Extra assignments are isolated from YW manifests. Only their quantities
// and windows are synthetic. Site, water type and plant come from the snapshot.
const defaultCar = platform.vehicles.find(v=>v.plate==='粤S·T0002') || vehicles[0] || platform.vehicles[0]
if (defaultCar && !vehicles.includes(defaultCar)) vehicles.push(defaultCar)
function addRound(id,slot,items) {
  if (!defaultCar || defaultCar.plate!=='粤S·T0002') return
  const rows = items.map(([code,amount],i)=>{
    const point = points.find(p=>p.id==='QY-2612-'+code)
    if (!point || !point.destination || !point.waterType) return null
    return {id:id+'-'+(i+1),from:point.index,waterType:point.waterType,amount,
      dest:points.findIndex(p=>p.name===point.destination)}
  })
  if (rows.some(row=>!row || row.dest<0 || row.dest!==rows[0].dest)) return
  const sample = platform.orders.find(o=>o.plate===defaultCar.plate)
  tasks.push({id,slot,day:sample ? sample.day : platform.businessDay,plate:defaultCar.plate,
    dest:rows[0].dest,stops:rows,demo:true})
}
addRound('SIM-2612-001','06:00–09:00',[['002',1.5],['011',1],['016',2]])
addRound('SIM-2612-002','14:00–17:00',[['034',1.6],['031',2.2]])

function requireThat(test,msg) {
  if (!test) throw Error(msg)
}
function initial(task) {
  const row = task.stops[0]
  const state = {status:'pending', metric:'km', records:[], arrivedAt:'', acceptedAt:'', receipt:null, verification:null}
  if (row.status==='转移中') {
    state.status='active'
    state.records.push({
      id:row.id, type:row.waterType, amount:row.collected, source:row.collectSource,
      note:'平台已收运', time:row.collectDay, imported:true
    })
  }
  return state
}
function total(rows) {
  return rows.reduce((sum,r)=>sum+Math.round(Number(r.amount)*1000),0) / 1000
}
function describe(task,state,metric) {
  const car = vehicles.find(v=>v.plate===task.plate)
  const {status,records,receipt,arrivedAt} = state
  const cursor = records.length
  const selected = status==='pending' && metrics.includes(metric) ? metric : state.metric
  const route = plan(task,selected)
  const destination = points[task.dest]
  const stops = route.order.concat({from:task.dest,id:'delivery'}).map((row,index)=>{
    const end = index===task.stops.length
    const point = points[row.from]
    const prev = index ? route.order[index-1].from : task.dest
    const leg = edge(prev,row.from,selected)
    const current = status==='active' && cursor===index
    return {
      point,prev,id:row.id,number:index+1,end,current,arrived:current && !!arrivedAt,
      done:index<cursor || status==='done',record:end ? receipt : records[index] || null,
      waterType:row.waterType || '',amount:row.amount || 0,precautions:row.precautions || '',
      km:leg.km.toFixed(1),mins:Math.ceil(leg.mins)
    }
  })
  const current = stops[cursor]
  const label = status==='done' ? '已完成' : status==='pending' ? '待确认' :
    arrivedAt && !state.verification ? '待核销' :
    current.end ? (arrivedAt ? '待交接' : '送往处理厂') : (arrivedAt ? '待登记' : '收运中')
  const transport = platform.transport[task.id] || {}
  const types = [...new Set(task.stops.map(s=>s.waterType))]
  return {
    id:task.id,day:task.day,slot:task.slot,car,destination,demo:task.demo,
    metric:selected,km:route.km.toFixed(1),mins:Math.ceil(route.mins),stops,
    total:total(task.stops),collected:total(records),count:task.stops.length,
    cursor,status,current,label,arrivedAt,acceptedAt:state.acceptedAt,receipt,verification:state.verification || null,
    waterTypes:types.join('、'),carrier:transport.carrier || destination.title,licence:transport.licence || '',
    progress:Math.round(cursor*100/task.stops.length)
  }
}

// The demo uses the assigned water manifest or child order ID at pickup.
// A separate code is required for plant handover, even for a one-stop order.
function orderCode(trip,stop=trip.current) {
  return stop.end ? trip.id+'-JJ' : stop.id
}

function parseAmount(value) {
  const s = String(value).trim()
  requireThat(/^(0|[1-9]\d{0,3})(\.\d{1,3})?$/.test(s) && Number(s)>0,'请输入正数，最多保留三位小数')
  return Number(s)
}
function checkEntry(view,fields) {
  const amount=parseAmount(fields.amount)
  requireThat(sources.includes(fields.source),'请选择计量依据')
  const note=String(fields.note||'').trim()
  const person=String(fields.person||'').trim()
  requireThat(person && person.length<=20,view.current.end ? '请填写厂方接收人' : '请填写现场交接人')
  requireThat(note.length<=150,'备注过长')
  const record={amount,source:fields.source,note,person}
  if(view.current.end) {
    const difference=(Math.round(amount*1000)-Math.round(view.collected*1000))/1000
    requireThat(!difference || note,'接收量有差异，请在备注中填写原因')
    requireThat(fields.confirmed===true,'请确认已与厂方完成交接')
    return Object.assign(record,{difference})
  }
  const type=String(fields.type||'').trim()
  requireThat(type && type.length<=30,'请填写废水类别')
  const remaining = Math.round((view.car.capacity-view.collected)*1000)/1000
  requireThat(amount<=remaining,'超过车辆剩余核载 '+remaining+' 吨')
  requireThat(view.cursor===view.count-1 || amount<remaining,'请为后续站点预留车辆容量')
  return Object.assign(record,{type})
}

// Every action is tied to the displayed station. A stale form or repeated tap
// must never commit a second record against the next stop.
function transition(task,state,action,time) {
  const view=describe(task,state,action.metric)
  const next=Object.assign({},state)
  if(action.type==='accept') {
    requireThat(state.status==='pending','任务已接单')
    requireThat(view.total<=view.car.capacity,'预计收运量超过车辆核载')
    return Object.assign(next,{status:'active',metric:view.metric,acceptedAt:time})
  }
  requireThat(state.status==='active','请核对任务状态')
  requireThat(action.id===view.current.id,'站点已变更，请返回任务详情')
  if(action.type==='arrive') {
    requireThat(!state.arrivedAt,'已确认到达')
    return Object.assign(next,{arrivedAt:time,verification:null})
  }
  requireThat(state.arrivedAt,'请先确认到达')
  if(action.type==='verify') {
    requireThat(!state.verification,'本站订单已核销')
    const code=typeof action.code==='string' ? action.code.trim() : ''
    requireThat(code,'未识别订单编码，请重新扫码')
    requireThat(!state.records.some(r=>r.verification && r.verification.code===code),'该订单码已在前一站核销')
    requireThat(code===orderCode(view),'订单码与当前站点不符，请核对后重扫')
    next.verification={code,time,pointId:view.current.point.id}
    return next
  }
  requireThat(action.type===(view.current.end?'deliver':'collect'),'当前步骤不能办理该操作')
  requireThat(state.verification && state.verification.code===orderCode(view) &&
    state.verification.pointId===view.current.point.id,'请先扫码核销本站订单')
  const entry=checkEntry(view,action.fields)
  Object.assign(entry,{time,arrivedAt:state.arrivedAt,id:action.id,verification:state.verification})
  next.arrivedAt=''
  next.verification=null
  if(view.current.end) {
    next.receipt=entry
    next.status='done'
  } else {
    next.records=state.records.concat(entry)
  }
  return next
}
module.exports={points,vehicles,defaultCar,tasks,initial,describe,checkEntry,transition,sources,orderCode}
