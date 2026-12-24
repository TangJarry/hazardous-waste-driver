const { defaultCar, tasks, initial, describe, transition, vehicles } = require('./dispatch')
const platform = require('../data/platform')
const key = 'water-driver:v2:' + platform.origin + ':' + platform.networkId
const pad = n => ('0' + n).slice(-2)

function now() {
  const d = new Date()
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())
}

// A simulated driver session is fixed at startup. The ordered backlog belongs
// to dispatch. Only its first unfinished order is available to the driver.
function driver() { return defaultCar }
function assigned() {
  return tasks.filter(t => t.plate === driver().plate)
    .sort((a,b) => (a.day+a.slot).localeCompare(b.day+b.slot) || a.id.localeCompare(b.id))
}

// Keep the previous snapshot format so an upgrade preserves existing trips.
function signature(task) {
  return JSON.stringify([
    task, vehicles.find(v => v.plate === task.plate),
    platform.points[task.dest].id, task.stops.map(s => platform.points[s.from].id)
  ])
}
function read() {
  const records = wx.getStorageSync(key) || {}
  const current = {}
  for (const task of tasks) {
    const saved = records[task.id]
    if (saved && saved.signature === signature(task)) current[task.id] = saved.state
  }
  return current
}
function save(local) {
  const records = {}
  for (const task of tasks) {
    if (local[task.id]) records[task.id] = {signature:signature(task),state:local[task.id]}
  }
  wx.setStorageSync(key,records)
}
function stateOf(task, local) {
  return local[task.id] || initial(task)
}

function head(local) {
  const work = assigned().filter(t => stateOf(t,local).status !== 'done')
  // Include in-transit manifests which already have a pickup in the platform.
  return work.find(t => stateOf(t,local).status === 'active') ||
    work.find(t => local[t.id] && local[t.id].issued) || work[0]
}
function issue(local) {
  const task = head(local)
  if (!task) return null
  const state = stateOf(task,local)
  if (!state.issued) local[task.id] = Object.assign({},state,{issued:true})
  return task
}
function current() {
  const local = read()
  const task = head(local)
  if (!task) return null
  if (!local[task.id] || !local[task.id].issued) {
    issue(local)
    save(local)
  }
  return describe(task,local[task.id])
}
function history() {
  const local = read()
  return assigned().filter(t => stateOf(t,local).status === 'done')
    .map(t => describe(t,local[t.id]))
    .sort((a,b) => b.receipt.time.localeCompare(a.receipt.time))
}
function get(id) {
  const trip = current()
  if (trip && trip.id === id) return trip
  const receipt = history().find(t => t.id === id)
  if (receipt) return receipt
  throw Error('请办理平台当前派单')
}
function apply(id,action) {
  const local = read()
  const task = head(local)
  if (!task || task.id !== id) throw Error('请办理平台当前派单')
  // Route policy is assigned, never taken from the page or a deep link.
  const event = action.type === 'accept' ? {type:'accept',metric:'km'} : action
  local[id] = transition(task,stateOf(task,local),event,now())
  issue(local)
  save(local)
  return describe(task,local[id])
}
function reset() {
  const local = read()
  if (head(local)) throw Error('完成全部派单后才可重新演示')
  assigned().forEach(t => delete local[t.id])
  save(local)
}
module.exports = {current,history,get,apply,reset,driver}
