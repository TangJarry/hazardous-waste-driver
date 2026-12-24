const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {spawnSync}=require('node:child_process')
const root=path.resolve(__dirname,'../miniprogram')
const all=fs.readdirSync(root,{recursive:true}).filter(p=>fs.statSync(path.join(root,p)).isFile())
const absolute=name=>path.join(root,name)
const exists=file=>assert(fs.existsSync(absolute(file)),file)
test('页面、组件和图标路径存在，脚本可解析，主包体积小于 2 MiB',()=>{
  const app=require('../miniprogram/app.json')
  for(const page of app.pages) {
    for(const ext of ['.wxml','.json','.js','.wxss'])exists(page+ext)
    const config=JSON.parse(fs.readFileSync(absolute(page+'.json')))
    for(const base of Object.values(config.usingComponents||{})) {
      for(const ext of ['.wxml','.json','.js','.wxss'])exists(base+ext)
    }
  }
  for(const item of app.tabBar.list) {
    assert(app.pages.includes(item.pagePath))
    exists(item.iconPath)
    exists(item.selectedIconPath)
  }
  for (const f of all) {
    const src=fs.readFileSync(absolute(f),'utf8')
    if(f.endsWith('.js')) new Function(src)
    if(f.endsWith('.json')) JSON.parse(src)
    if(f.endsWith('.wxml'))for(const ref of src.matchAll(/src="(\/assets\/[^"]+)"/g))exists(ref[1])
  }
  const size=all.reduce((sum,f)=>sum+fs.statSync(absolute(f)).size,0)
  assert(size<2*1024*1024)
})
const dir=process.env.WECHAT_DEVTOOLS || 'D:/微信web开发者工具'
for(const [name,ext] of [['wcc','wxml'],['wcsc','wxss']]){
  const exe=path.join(dir,'code/package.nw/node_modules/wcc-exec',name+'.exe')
  test('微信开发者工具 '+name+' 编译 '+ext,{skip:!fs.existsSync(exe)},()=>{
    const args=all.filter(f=>f.endsWith('.'+ext)).map(f=>'./'+f.replaceAll('\\','/'))
    const result=spawnSync(exe,args,{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024})
    assert.equal(result.status,0,result.stderr || String(result.error))
    assert(result.stdout.length>0)
  })
}
