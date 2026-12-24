// Local test fixture only. No dependency or test generator is shipped to WeChat.
import {createRequire} from 'node:module'
import {writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import app from '../miniprogram/lib/dispatch.js'
const {tasks,defaultCar,initial,describe,orderCode}=app
const require=createRequire(import.meta.url)
const root=fileURLToPath(new URL('../',import.meta.url))
const bin=dirname(process.execPath)
const paths=[root,join(bin,'node_modules/npm'),join(bin,'../lib/node_modules/npm')]
if(process.env.npm_execpath) paths.push(dirname(process.env.npm_execpath))
const path=require.resolve('qrcode-terminal/vendor/QRCode',{paths})
const QRCode=require(path)
const levels=require(join(dirname(path),'QRErrorCorrectLevel'))
const html=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function symbol(code){
  const qr=new QRCode(-1,levels.M)
  qr.addData(code)
  qr.make()
  const size=qr.getModuleCount()+8
  let path=''
  qr.modules.forEach((row,y)=>row.forEach((on,x)=>{
    if(on) path+='M'+(x+4)+' '+(y+4)+'h1v1h-1Z'
  }))
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+size+' '+size+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="'+path+'"/></svg>'
}
const orders=tasks.filter(t=>t.plate===defaultCar.plate)
  .sort((a,b)=>(a.day+a.slot).localeCompare(b.day+b.slot)||a.id.localeCompare(b.id))
const cards=[]
orders.forEach((task,index)=>{
  const trip=describe(task,initial(task))
  for(const stop of trip.stops){
    if(stop.done)continue
    const code=orderCode(trip,stop)
    cards.push('<article><div><b>第 '+(index+1)+' 单 · '+(stop.end?'厂方交接':'第 '+stop.number+' 站')+'</b> '+html(task.slot)+'</div>'+
      '<h2>'+html(stop.point.title)+'</h2>'+symbol(code)+'<code>'+html(code)+'</code></article>')
  }
})
const page=`<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>收运司机端 · 现场核销测试码</title>
<style>
*{box-sizing:border-box}
body{font-family:system-ui,"Microsoft YaHei",sans-serif;background:#edf4f7;color:#0c2534;margin:0 auto;padding:28px 18px;max-width:930px}
header{border-bottom:2px solid #117567;margin-bottom:15px}
h1{font-size:24px;margin:0 0 10px}
p{font-size:14px;line-height:1.6;color:#395464}
button{float:right;background:#0c534e;color:white;padding:10px 22px;border:0;border-radius:8px;cursor:pointer;font-size:14px}
main{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
article{break-inside:avoid;text-align:center;background:white;border:1px dashed #89a6af;padding:13px 6px;border-radius:10px}
article div{color:#557182;font-size:13px}b{color:#087668;margin-right:6px}
h2{font-size:16px;margin:6px 0 0}
svg{display:block;width:190px;max-width:100%;margin:0 auto}
code{font-size:15px;letter-spacing:.4px;font-weight:bold}
@media screen and (max-width:705px){main{grid-template-columns:repeat(2,1fr)}}
@media screen and (max-width:470px){main{grid-template-columns:1fr}h1{font-size:19px}}
@page{size:A4;margin:10mm}
@media print{body{background:white;padding:0}button{display:none}svg{width:41mm}p{font-size:12px}article{padding:3mm 1mm}main{gap:3mm}h2{font-size:14px}}
</style>
<header><button onclick="window.print()">打印</button>
<h1>收运司机端 · 现场核销测试码</h1>
<p>${html(defaultCar.driver)}　${html(defaultCar.plate)}　仅供模拟演练<br>到站后，在微信小程序登记页点「扫码核销」，扫描对应企业的订单码。处理中心须出示本单的厂方交接码。</p>
</header><main>${cards.join('\n')}</main></html>`
writeFileSync(join(root,'docs/order-codes.html'),page)
console.log('已生成 '+cards.length+' 个核销测试码 · docs/order-codes.html')
