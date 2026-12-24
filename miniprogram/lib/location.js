const ui=require('./ui')
// The platform uses WGS84. Only the optional WeChat location preview
// needs approximate GCJ-02 coordinates for these Dongguan samples.
function gcj02({lng,lat}) {
  const pi=Math.PI
  const x=lng-105,y=lat-35
  const wave=(v,a,b)=>2*(a*Math.sin(v*pi)+b*Math.sin(v*pi/3))/3
  const base=wave(x*6,20,20)
  const dy=-100+2*x+3*y+.2*y*y+.1*x*y+.2*Math.sqrt(Math.abs(x))+base+wave(y,20,40)+wave(y/12,160,320)
  const dx=300+x+2*y+.1*x*x+.1*x*y+.1*Math.sqrt(Math.abs(x))+base+wave(x,20,40)+wave(x/12,150,300)
  const rad=lat*pi/180, a=6378245, e=.006693421622965943
  const q=1-e*Math.sin(rad)*Math.sin(rad)
  return {
    longitude:lng+dx*180*Math.sqrt(q)/(a*Math.cos(rad)*pi),
    latitude:lat+dy*180*q*Math.sqrt(q)/(a*(1-e)*pi)
  }
}
function openMap(point) {
  ui.confirm('查看微信地图？','将打开'+point.title+'的模拟坐标。该位置为虚构样本，请勿据此实际行驶。','查看位置',()=>{
    wx.openLocation(Object.assign(gcj02(point),{
      scale:15,name:point.name,address:point.address,
      fail(){ui.notify('暂时无法打开微信地图，请使用离线地图')}
    }))
  })
}
module.exports={gcj02,openMap}
