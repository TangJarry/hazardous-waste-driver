const {test} = require('node:test')
const assert = require('node:assert/strict')
const store = require('../miniprogram/lib/store')
const {tasks,describe,initial,orderCode} = require('../miniprogram/lib/dispatch')
const entry = {amount:'1',source:'流量计',type:'检测废水',person:'李工'}

function fresh() {
  const cache = new Map()
  global.wx = {
    getStorageSync:k=>structuredClone(cache.get(k)),
    setStorageSync:(k,v)=>cache.set(k,structuredClone(v)),
    setNavigationBarTitle(){},showToast(){}
  }
  const trip=store.current()
  return store.apply(trip.id,{type:'accept'})
}
test('每单的各收集点和厂方使用各自独立的订单码',()=>{
  const codes = tasks.flatMap(task=>{
    const trip=describe(task,initial(task))
    return trip.stops.map(stop=>orderCode(trip,stop))
  })
  assert.equal(new Set(codes).size,codes.length)
})
test('未到站、空码、错站、提前扫厂方码、重复核销及跨站复用均被拦截',()=>{
  const trip=fresh()
  const id=trip.current.id
  const code=orderCode(trip)
  const scan=value=>store.apply(trip.id,{type:'verify',id,code:value})
  assert.throws(()=>scan(code),/到达/)
  store.apply(trip.id,{type:'arrive',id})
  for(const wrong of ['','  ',undefined,'https://invalid.example/',trip.stops[1].id,trip.id+'-JJ']) {
    assert.throws(()=>scan(wrong))
    assert.equal(store.current().verification,null)
  }
  const verified=scan(' '+code+' ')
  assert.equal(verified.verification.code,code)
  assert.equal(store.current().verification.pointId,trip.current.point.id)
  assert.throws(()=>scan(code),/已核销/)
  assert.throws(()=>store.apply(trip.id,{type:'collect',id,fields:{...entry,amount:7}}))
  assert.deepEqual(store.current().verification,verified.verification)
  const next=store.apply(trip.id,{type:'collect',id,fields:entry})
  assert.equal(next.verification,null)
  assert.deepEqual(next.stops[0].record.verification,verified.verification)
  const nextId=next.current.id
  store.apply(trip.id,{type:'arrive',id:nextId})
  assert.throws(()=>scan(code),/站点已变更/)
  assert.throws(()=>store.apply(trip.id,{type:'verify',id:nextId,code}),/前一站/)
  assert.throws(()=>store.apply(trip.id,{type:'collect',id:nextId,fields:{...entry,verification:verified.verification}}),/扫码/)
})
test('原生扫码接口仅限相机，取消或错误可重试，扫码不会清空表单',()=>{
  const trip=fresh()
  store.apply(trip.id,{type:'arrive',id:trip.current.id})
  let page,request,count=0
  wx.scanCode=o=>{request=o;count++}
  global.Page=options=>{page={...options,setData(p){Object.assign(this.data,p)}}}
  require('../miniprogram/pages/entry/index.js')
  page.onLoad({id:trip.id})
  page.change({currentTarget:{dataset:{field:'person'}},detail:{value:'王工'}})
  page.scan()
  page.scan()
  assert.equal(count,1)
  assert.equal(request.onlyFromCamera,true)
  assert.deepEqual(request.scanType,['qrCode','barCode'])
  request.fail({errMsg:'scanCode:fail cancel'})
  assert.match(page.data.scanError,/取消/)
  page.scan()
  request.success({result:'invalid'})
  assert.equal(page.data.trip.verification,null)
  page.scan()
  request.success({result:orderCode(trip)})
  assert.equal(page.data.fields.person,'王工')
  assert.equal(page.data.trip.verification.code,orderCode(trip))
  page.scan()
  assert.equal(count,3)
})
