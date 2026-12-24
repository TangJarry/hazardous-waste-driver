const network = require('../data/network')

// Matches the platform's triangular matrix. Paths are stored from the smaller
// index to the larger index, after the reserved non-Dongguan vertices.
function edge(a, b, metric) {
  if (a === b) return {km:0, mins:0, path:[a + network.offset]}
  const high = Math.max(a,b)
  const low = Math.min(a,b)
  const row = network[metric][high * (high - 1) / 2 + low]
  if (!row) throw Error('平台路网缺少该站点')
  return {km:row[0], mins:row[1], path:a < b ? row[2] : row[2].slice().reverse()}
}

function geometry(a,b,metric) {
  return edge(a,b,metric).path.map(id => network.points[id - network.offset])
}

// A trip starts at the depot and returns to its assigned plant. Try each
// pickup order in the small local dispatch groups, including the final leg.
function plan(task, metric) {
  let best
  function visit(order, left, from, km, mins) {
    if (left.length) {
      left.forEach((stop,i) => {
        const leg = edge(from, stop.from, metric)
        visit(order.concat(stop), left.filter((_,j)=>i!==j), stop.from, km+leg.km, mins+leg.mins)
      })
      return
    }
    const last = edge(from,task.dest,metric)
    const candidate = { order, km: km+last.km, mins: mins+last.mins }
    if (!best || candidate[metric] < best[metric] - 0.000001) best = candidate
  }
  visit([], task.stops,task.dest,0,0)
  return best
}
module.exports = {edge,geometry,plan,positions:network.points}
