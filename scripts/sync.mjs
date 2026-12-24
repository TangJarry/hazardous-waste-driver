import { readFileSync, mkdirSync, writeFileSync, renameSync, watchFile, existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

const root = fileURLToPath(new URL('../', import.meta.url))
const source = resolve(root, '../hazardous-waste-supervision-platform')
const demo = join(source, 'backend/waste-regulation/src/main/resources/demo')
const routes = join(demo, 'dongguan-routes.json')
const data = join(demo, 'dongguan.json')
const tile = join(source, 'frontend/public/assets/dongguan/city.js')
const target = join(root, 'miniprogram/data')
const values = join(source, 'backend/waste-regulation/src/main/java/cn/waste/regulation/domain/Values.java')
const args = process.argv.slice(2)
const dbPath = args.includes('--db') && args[args.indexOf('--db') + 1]
if (args.includes('--db') && (!dbPath || dbPath.startsWith('--'))) throw Error('请给出东莞测试库文件路径')
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16)
const json = file => JSON.parse(readFileSync(file, 'utf8'))

// Read a temporary, isolated copy. Never open the original using a SQLite driver.
async function readDatabase(file) {
  const before = statSync(file)
  const busy = () => ['-wal','-journal'].some(ext => existsSync(file + ext) && statSync(file + ext).size)
  assert(!busy(), '请先停止东莞测试服务并等待测试库写入完成')
  const buffer = readFileSync(file)
  assert(!busy() && before.mtimeMs === statSync(file).mtimeMs, '测试库正在变化，请停止服务后重试')
  const { DatabaseSync } = await import('node:sqlite')
  const { mkdtempSync, unlinkSync, rmdirSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const dir = mkdtempSync(join(tmpdir(), 'driver-read-'))
  const copy = join(dir, 'copy.sqlite')
  try {
    writeFileSync(copy, buffer, {flag:'wx'})
    const db = new DatabaseSync(copy, {readOnly:true})
    try {
      const result = {}
      const select = db.prepare('SELECT body FROM records WHERE kind=? ORDER BY position DESC, rowid DESC')
      for(const key of ['companies','sites','dossiers','vehicles']) {
        result[key] = select.all(key).map(row => JSON.parse(row.body))
      }
      return result
    } finally { db.close() }
  } finally {
    for(const ext of ['', '-wal','-shm']) if (existsSync(copy + ext)) unlinkSync(copy + ext)
    rmdirSync(dir)
  }
}

// Encode tenths of a projected unit with signed deltas to fit the mini program package.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
function pack(xy) {
  let result = ''
  const prev = [0,0]
  for (let i = 0; i < xy.length; i++) {
    const v = Math.round(xy[i] / 10)
    const d = v - prev[i % 2]
    prev[i % 2] = v
    let n = d < 0 ? -2*d-1 : 2*d
    while(n >= 32) { result += alphabet[(n & 31) + 32]; n >>>= 5 }
    result += alphabet[n]
  }
  return result
}

function baseMap() {
  const file = readFileSync(tile, 'utf8')
  const rows = JSON.parse(file.slice(file.indexOf('export default ') + 15))
  const layers = {}
  for (const [kind, name, xy] of rows) {
    if (['rail','park','station'].includes(kind)) continue
    const items = layers[kind] ||= []
    items.push([name,pack(xy)])
  }
  assert(layers.city.length && layers.town.length && layers.primary.length)
  return layers
}

const pick = (obj,keys) => Object.fromEntries(keys.split(' ').map(k=>[k,obj[k]]))
function snapshot(d,r) {
  const points = r.places.map(({name,lat,lng},index) => {
    const c = d.companies.find(x => x.name === name)
    assert(c && c.latitude === lat && c.longitude === lng, '企业与路网坐标不匹配 ' + name)
    const site = d.sites.find(x=>x.company===name)
    const contract = d.dossiers.find(x=>x.kind==='agreement' && x.company===name && x.status==='合同有效')
    return {
      ...pick(c,'id name type town zone address contact'),
      index, lat, lng, site:site ? site.name.split(' · ').pop() : '',
      waterType:contract?.waterType, destination:contract?.destination
    }
  })
  const vehicles = d.vehicles.filter(v=>v.status==='在线').map(v=>pick(v,'driver plate capacity zone'))
  const orders = []
  const transport = {}
  for(const w of d.dossiers.filter(x=> x.kind==='pickup' && ['待转移','转移中'].includes(x.status))) {
    const from = points.find(p=>p.name===w.company)
    const dest = points.find(p=>p.name===w.destination)
    const vehicle = vehicles.find(v=>v.plate===w.plate && v.driver===w.driver)
    if(!from || !dest || !vehicle) {
      console.warn('忽略缺少平台坐标或匹配车辆的样本',w.id)
      continue
    }
    assert(w.amount>0 && (w.status!=='转移中'||w.collected>0), '联单计量异常 '+w.id)
    transport[w.id] = pick(w,'carrier licence')
    orders.push({
      ...pick(w,'id plate day slot status waterType amount collected collectDay collectSource precautions'),
      from:from.index, dest:dest.index
    })
  }
  assert(orders.length || vehicles.length, '没有可演示的车辆')
  const businessDay = readFileSync(values,'utf8').match(/TODAY\s*=\s*"(\d{4}-\d{2}-\d{2})"/)?.[1]
  assert(businessDay, '无法读取平台业务日')
  return {origin:dbPath?'东莞测试库快照':'东莞演示样本',businessDay,points,vehicles,orders,transport}
}

function save(name,value,credit) {
  const file = join(target, name + '.js')
  const content = '// 自动生成 · npm run sync · '+credit+'\nmodule.exports = '+JSON.stringify(value)+'\n'
  if(existsSync(file) && readFileSync(file,'utf8')===content) return
  writeFileSync(file+'.tmp',content)
  renameSync(file+'.tmp',file)
}
async function sync() {
  const r = json(routes)
  const sample = snapshot(dbPath ? await readDatabase(resolve(dbPath)) : json(data),r)
  const layers = baseMap()
  const offset = r.km[0][2][0]
  for (let i=1;i<r.places.length;i++) {
    for(let j=0;j<i;j++) {
      for(const metric of ['km','mins']) {
        const [km,min,path] = r[metric][i*(i-1)/2+j]
        assert(km>0 && min>0 && path[0]===j+offset && path.at(-1)===i+offset && path.every(v=>r.points[v-offset]))
      }
    }
  }
  const network = {offset,points:r.points,km:r.km,mins:r.mins}
  const version = digest([sample,network,layers])
  const credit = r.credit + ' · ' + r.date
  mkdirSync(target,{recursive:true})
  save('city',layers,credit)
  save('network',network,credit)
  save('platform',{...sample,date:r.date,credit:r.credit,version,networkId:digest(network)},credit)
  console.log(sample.origin,version,sample.points.length+' 个点位',r.km.length+' 对道路',sample.orders.length+' 张未交接联单')
  execFileSync(process.execPath,[join(root,'scripts/preview.mjs')],{stdio:'inherit'})
  try {
    execFileSync(process.execPath,[join(root,'scripts/order-codes.mjs')],{stdio:'inherit'})
  } catch {
    console.warn('核销测试码未更新，请检查 qrcode-terminal 后执行 npm run codes')
  }
}
await sync()
if(args.includes('--watch')) {
  let timer
  for(const file of [routes,tile,values,dbPath ? resolve(dbPath) : data]) {
    watchFile(file,{interval:1500},()=>{
      clearTimeout(timer)
      timer=setTimeout(()=>sync().catch(e=>console.error(e.message)),400)
    })
  }
  console.log('正在监听平台样本和地图文件，按 Ctrl+C 停止')
}
