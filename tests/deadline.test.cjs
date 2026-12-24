const {test} = require('node:test')
const assert = require('node:assert/strict')
const {deadline,watch,stop} = require('../miniprogram/lib/deadline')
const {businessDay} = require('../miniprogram/data/platform')
const task = {day:businessDay,slot:'06:00–09:00',status:'pending'}
const at = (h,m)=>new Date(2030,0,8,h,m)
test('监管平台时间口径，使用业务日与本机时分，30 分钟临近，截止后超时',()=>{
  for (const [hour,minute,left,level] of [
    [8,29,31,'normal'],[8,30,30,'near'],[8,59,1,'near'],[9,0,0,'near'],[9,1,-1,'late']
  ]) {
    const value = deadline(task,at(hour,minute))
    assert.equal(value.minutes,left)
    assert.equal(value.level,level)
  }
  assert.equal(deadline(task,at(9,0)).text,'已到截止时间')
  assert.equal(deadline({...task,status:'active'},at(10,12)).text,'已超时 1小时12分钟')
  assert.equal(deadline({...task,status:'done'},at(12,0)),null)
  assert.equal(deadline(null),null)
})
test('跨日和未预约不会误报',()=>{
  const value = deadline({...task,day:'2026-12-18',slot:'06:00-09:00'},at(23,30),'2026-12-17')
  assert.equal(value.minutes,570)
  assert.equal(value.level,'normal')
  for (const slot of ['','未登记','12:00–07:30','06:00–09:60']) {
    assert.equal(deadline({...task,slot},at(9,0)).level,'unknown')
  }
})
test('前台时钟跨临界点提醒一次，页面隐藏后停止',t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:at(8,29).getTime()})
  const messages=[]
  global.wx={showToast:o=>messages.push(o.title)}
  const page={setData({timing}){this.timing=timing}}
  watch(page,task)
  assert.equal(page.timing.level,'normal')
  t.mock.timers.tick(60100)
  assert.equal(page.timing.level,'near')
  t.mock.timers.tick(60000)
  assert.deepEqual(messages,['当前派单临近超时'])
  t.mock.timers.tick(30*60000)
  assert.equal(page.timing.level,'late')
  assert.deepEqual(messages,['当前派单临近超时','当前派单已超时'])
  stop(page)
  const last=page.timing
  t.mock.timers.tick(120000)
  assert.equal(page.timing,last)
})
