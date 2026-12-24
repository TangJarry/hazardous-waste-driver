const {businessDay} = require('../data/platform')

// Same business-day + local HH:mm convention as the dispatch cockpit's
// taskTiming.js. The platform water manifest stores day and slot separately.
function deadline(trip, now = new Date(), today = businessDay) {
  if (!trip || trip.status === 'done') return null
  const pad = n => ('0'+n).slice(-2)
  const clock = pad(now.getHours())+':'+pad(now.getMinutes())
  const match = String(trip.slot || '').match(/(\d{2}):(\d{2})\s*[-—–~至]\s*(\d{2}):(\d{2})/)
  const days = (Date.parse(trip.day) - Date.parse(today)) / 86400000
  const missing = {clock,level:'unknown',label:'未预约',minutes:null,text:'未设置时限',end:''}
  if (!match || !Number.isFinite(days)) return missing
  const [, h1, m1, h2, m2] = match.map(Number)
  const start = h1*60 + m1, end = h2*60 + m2
  if (start >= end || m1>59 || m2>59 || end>1440) return missing
  const minutes = days*1440 + end - now.getHours()*60 - now.getMinutes()
  const level = minutes < 0 ? 'late' : minutes <= 30 ? 'near' : 'normal'
  const label = {normal:'正常',near:'临近超时',late:'已超时'}[level]
  const n = Math.abs(minutes)
  const duration = (n>=60 ? Math.floor(n/60)+'小时' : '') + (n%60 ? n%60+'分钟' : '')
  const text = minutes === 0 ? '已到截止时间' : (minutes<0 ? '已超时 ' : '剩余 ')+duration
  return {clock,level,label,minutes,text,end:match[3]+':'+match[4]}
}
function stop(page) {
  clearTimeout(page.deadlineTimer)
  page.deadlineTimer = null
}
function watch(page,trip) {
  stop(page)
  let last = null
  function tick() {
    const now = new Date()
    const timing = deadline(trip,now)
    page.setData({timing})
    if (!timing) return
    if (last && last !== timing.level && ['near','late'].includes(timing.level)) {
      wx.showToast({title:'当前派单'+timing.label,icon:'none',duration:2600})
    }
    last = timing.level
    page.deadlineTimer = setTimeout(tick,60000 - now.getSeconds()*1000 - now.getMilliseconds() + 50)
  }
  tick()
}
module.exports = {deadline,watch,stop}
