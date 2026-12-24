const test = require('node:test')
const assert = require('node:assert/strict')
const dispatch = require('../miniprogram/lib/dispatch')
const store = require('../miniprogram/lib/store')
const platform = require('../miniprogram/data/platform')
const {edge,plan,positions,geometry} = require('../miniprogram/lib/route')
const map = require('../miniprogram/lib/cartography')
const {gcj02} = require('../miniprogram/lib/location')
const {tasks,initial,transition,describe,checkEntry} = dispatch
const round = tasks.find(t=>t.stops.length===3)
const when = '2026-12-17 08:00'
const start = () => transition(round,initial(round),{type:'accept',metric:'km'},when)
const entry = {amount:'1',source:'地磅',person:'林工',type:'检测废水'}

test('每个收水联单匹配平台车辆、点位及指定处理中心',()=>{
  assert.equal(dispatch.points.length,50)
  for(const task of tasks){
    const view=describe(task,initial(task))
    assert.equal(view.destination.type,'处置单位')
    assert.equal(view.total<=view.car.capacity,true)
    assert.equal(view.stops.at(-1).point.index,task.dest)
    assert.equal(view.stops[0].prev,task.dest)
    for(const stop of view.stops.slice(0,-1)) {
      assert.equal(stop.point.type,'产废企业')
      if(task.demo)assert.equal(stop.point.destination,view.destination.name)
    }
  }
  assert.equal(tasks.filter(t=>!t.demo).length,platform.orders.length)
})

test('验证两套矩阵的所有往返线路，并对齐底图坐标',()=>{
  for(const metric of ['km','mins'])for(const a of dispatch.points){
    for(const b of dispatch.points){
      const ab=geometry(a.index,b.index,metric)
      assert.deepEqual(ab[0],positions[a.index])
      assert.deepEqual(ab.at(-1),positions[b.index])
      assert.deepEqual(ab,geometry(b.index,a.index,metric).reverse())
    }
  }
  const layers=map.layers()
  assert(layers.town.some(t=>t.name==='厚街镇'))
  for(const layer of Object.values(layers))for(const f of layer) {
    assert(f.xy.length>0 && f.xy.length%2===0)
    assert(f.xy.every(Number.isFinite))
  }
  const point=gcj02(dispatch.points[0])
  assert(point.latitude>22 && point.latitude<24 && point.longitude>113 && point.longitude<115)
})

test('三站最优解含出车和回厂，切换策略后行驶时间或里程相应优化',()=>{
  const km=plan(round,'km'),mins=plan(round,'mins')
  assert(km.km<=mins.km && km.mins>=mins.mins)
  for(const metric of ['km','mins']) {
    const best=plan(round,metric)
    const [a,b,c]=round.stops.map(s=>s.from)
    for(const p of [[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]]){
      const path=[round.dest,...p,round.dest]
      const cost=path.slice(1).reduce((n,id,i)=>n+edge(path[i],id,metric)[metric],0)
      assert(best[metric]<=cost+1e-6)
    }
    const state=transition(round,initial(round),{type:'accept',metric},when)
    const trip=describe(round,state,metric==='km'?'mins':'km')
    assert.equal(trip.metric,metric)
    assert.equal(map.scene(trip,true).legs.length,1)
    assert.equal(map.scene(trip,false).legs.length,4)
  }
})

test('未接单、未到达、提前交接、过期表单及重复登记均被拦截',()=>{
  const current=start()
  const id=describe(round,current).current.id
  const arrive={type:'arrive',id}, collect={type:'collect',id,fields:entry}
  const act=(state,action)=>transition(round,state,action,when)
  assert.throws(()=>act(initial(round),arrive))
  assert.throws(()=>act(current,{type:'accept'}))
  assert.throws(()=>act(current,{type:'arrive',id:'delivery'}))
  assert.throws(()=>act(current,collect))
  const arrived=act(current,arrive)
  assert.throws(()=>act(arrived,arrive))
  assert.throws(()=>act(arrived,{type:'deliver',id,fields:{...entry,confirmed:true}}))
  assert.throws(()=>act(arrived,collect),/扫码/)
  const verified=act(arrived,{type:'verify',id,code:id})
  const next=act(verified,collect)
  assert.throws(()=>act(next,collect))
  assert.equal(arrived.records.length,0)
  assert.equal(next.records.length,1)
  assert.equal(next.arrivedAt,'')
})

test('逐站实收、吨数精度、核载、交接签收与量差校验',()=>{
  const trip=describe(round,start())
  for(const amount of ['',' ','0','0.000','1.3333','-1','2e-1','NaN','6','5']) {
    assert.throws(()=>checkEntry(trip,{...entry,amount}))
  }
  for(const k of ['source','person','type'])assert.throws(()=>checkEntry(trip,{...entry,[k]:''}))
  let state=start()
  function act(type,fields) {
    const id=describe(round,state).current.id
    state=transition(round,state,{type,id,fields,code:dispatch.orderCode(describe(round,state))},when)
  }
  for(const amount of ['0.001','1.799','2.7']) {
    act('arrive')
    act('verify')
    act('collect',{...entry,amount})
  }
  const v=describe(round,state)
  assert.equal(v.collected,4.5)
  assert.equal(v.status,'active')
  assert.equal(v.current.end,true)
  const delivery={...entry,amount:'4.4',confirmed:true}
  assert.throws(()=>act('deliver',delivery))
  act('arrive')
  assert.throws(()=>act('deliver',delivery),/扫码/)
  act('verify')
  assert.throws(()=>act('deliver',delivery),/差异/)
  assert.throws(()=>act('deliver',{...delivery,amount:'4.5',confirmed:false}))
  act('deliver',{...delivery,note:'模拟计量差异'})
  assert.equal(state.receipt.difference,-.1)
  assert.equal(state.status,'done')
  assert.throws(()=>act('deliver',delivery))
})

function mockStorage() {
  const storage = new Map()
  global.wx = {
    getStorageSync:key=>structuredClone(storage.get(key)),
    setStorageSync:(key,value)=>storage.set(key,structuredClone(value))
  }
}
test('只展示当前一单，拦截跨司机、提前确认、跳站、重置和司机改线',()=>{
  mockStorage()
  const view = store.current()
  assert.equal(view.id, round.id)
  assert.equal(store.select,undefined)
  assert.equal(store.list,undefined)
  for (const task of tasks.filter(t=>t.id !== view.id)) {
    assert.throws(()=>store.get(task.id),/当前派单/)
    assert.throws(()=>store.apply(task.id,{type:'accept'}),/当前派单/)
  }
  assert.throws(()=>store.reset(),/全部派单/)
  const active = store.apply(view.id,{type:'accept',metric:'mins'})
  assert.equal(active.metric,'km')
  assert.throws(()=>store.apply(view.id,{type:'arrive',id:active.stops[1].id}))
  store.apply(view.id,{type:'arrive',id:active.current.id})
  assert.equal(store.current().current.arrived,true)
  assert.throws(()=>store.reset())
  assert.equal(store.current().id,view.id)
})

test('已派单跨刷新保持，新增更早预约不能抢占当前任务',()=>{
  mockStorage()
  const first = store.current()
  tasks.push({...round,id:'TEST-EARLIER',slot:'01:00–02:00'})
  try {
    assert.equal(store.current().id,first.id)
    assert.throws(()=>store.get('TEST-EARLIER'))
  } finally {tasks.pop()}
})

test('每张单收齐后仍保留，只有交接成功才派下一单，已交接的单只能查看',()=>{
  mockStorage()
  const done = []
  const ordered = tasks.filter(t=>t.plate===store.driver().plate)
    .sort((a,b)=>(a.day+a.slot).localeCompare(b.day+b.slot))
  for (const task of ordered) {
    let view = store.current()
    assert.equal(view.id,task.id)
    if (view.status === 'pending') view = store.apply(task.id,{type:'accept'})
    for(const stop of view.stops.filter(s=>!s.done && !s.end)) {
      store.apply(task.id,{type:'arrive',id:stop.id})
      store.apply(task.id,{type:'verify',id:stop.id,code:dispatch.orderCode(view,stop)})
      view = store.apply(task.id,{type:'collect',id:stop.id,fields:{...entry,amount:stop.amount}})
      assert.equal(store.current().id,task.id)
    }
    assert.equal(view.current.end,true)
    store.apply(task.id,{type:'arrive',id:'delivery'})
    assert.throws(()=>store.apply(task.id,{type:'deliver',id:'delivery',fields:entry}))
    assert.equal(store.current().id,task.id)
    const handover={type:'deliver',id:'delivery',fields:{...entry,amount:view.collected,confirmed:true}}
    assert.throws(()=>store.apply(task.id,handover),/扫码/)
    store.apply(task.id,{type:'verify',id:'delivery',code:dispatch.orderCode(view)})
    store.apply(task.id,handover)
    assert.equal(store.get(task.id).receipt.verification.code,task.id+'-JJ')
    done.push(task.id)
    assert.equal(store.history().length,done.length)
    assert.equal(store.get(task.id).status,'done')
    assert.throws(()=>store.apply(task.id,handover))
  }
  assert.equal(store.current(),null)
  assert.equal(done.length,ordered.length)
  store.reset()
  assert.equal(store.current().id,round.id)
  assert.equal(store.history().length,0)
})

test('平台已转移的单据直接执行厂方交接',()=>{
  for(const task of tasks.filter(t=>t.stops[0].status==='转移中')) {
    const transfer=describe(task,initial(task))
    assert.equal(transfer.label,'送往处理厂')
    assert.equal(transfer.collected,task.stops[0].collected)
    assert.equal(transfer.current.end,true)
  }
})
