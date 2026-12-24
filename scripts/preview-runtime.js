// Limited adapter for this project's WXML bindings, events and wx APIs.
// All expressions originate from the bundled local source files.
const $=id=>document.getElementById(id)
const app=JSON.parse(files['/app.json'])
const tabs=app.tabBar.list
const pages=[], cache={}, templates={}, bindings={}
const asset=path=>files['/'+path.replace(/^\//,'')]
const road='/components/road-map/index'
let active,component,timer,serial=0
function load(path) {
  if(cache[path])return cache[path]
  const mod={exports:{}}
  function localGet(p) {
    const ref=new URL(p,'https://preview.invalid'+path).pathname
    return load(ref+'.js')
  }
  const register=obj=>{mod.exports=obj}
  new Function('require','module','Page','Component','wx',files[path])(localGet,mod,register,register,wx)
  cache[path]=mod.exports
  return mod.exports
}
function dialog(title,content,actions,vertical=false) {
  const box=$('dialog')
  box.replaceChildren()
  for(const [tag,text] of [['h3',title],['p',content]]) {
    if(text){const e=document.createElement(tag);e.textContent=text;box.append(e)}
  }
  const row=document.createElement('section')
  if(vertical)row.className='menu-list'
  for(const [text,fn] of actions) {
    const el=document.createElement('button')
    el.textContent=text
    el.onclick=()=>{$('modal').hidden=true;if(fn)fn()}
    row.append(el)
  }
  box.append(row)
  $('modal').hidden=false
}
const wx={
  getStorageSync(key){const value=localStorage.getItem(key);return value?JSON.parse(value):''},
  setStorageSync(key,value){localStorage.setItem(key,JSON.stringify(value))},
  showModal(o){dialog(o.title,o.content,[['取消'],[o.confirmText,()=>o.success({confirm:true})]])},
  scanCode(o){
    // Browser demonstration only. The native page calls the device camera.
    const code=load('/lib/dispatch.js').orderCode(active.data.trip)
    dialog('模拟扫码','浏览器演示扫码结果。微信小程序使用现场相机。',[
      ['取消',()=>o.fail({errMsg:'scanCode:fail cancel'})],
      ['模拟错码',()=>o.success({result:'OTHER-ORDER'})],
      ['模拟本站码',()=>o.success({result:code})]
    ],true)
  },
  showToast(o){clearTimeout(timer);$('toast').textContent=o.title;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,1500)},
  getWindowInfo(){return {statusBarHeight:7,pixelRatio:devicePixelRatio}},
  getMenuButtonBoundingClientRect(){return {top:15,height:29}},
  createOffscreenCanvas({width,height}){const el=document.createElement('canvas');el.width=width;el.height=height;return el},
  navigateTo:o=>visit(o.url),
  redirectTo:o=>visit(o.url,'replace'),
  switchTab:o=>visit(o.url,'tab'),
  navigateBack(o){if(pages.length>1)visit(null,'back');o?.success?.()},
  setNavigationBarTitle(o){active.title=o.title},
  pageScrollTo(o){$('page').scrollTop=o.scrollTop},
  openLocation(o){dialog(o.name,o.address+'。微信地图功能请在小程序内体验。',[['知道了']])}
}
function template(path) {
  if(!templates[path]) {
    const t=document.createElement('template')
    t.innerHTML=files[path+'.wxml'].replace(/\{\{([\s\S]*?)\}\}/g,(_,code)=>{
      const token='__expr'+serial+++'__'
      bindings[token]=new Function('ctx','with(ctx){return ('+code+')}')
      return token
    }).replace(/<([\w-]+)([^<>]*?)\/>/g,'<$1$2></$1>')
      .replace(/<(\/?)(input|image|canvas|textarea)(?=[\s>])/g,'<$1wx-$2')
    templates[path]=t.content
  }
  return templates[path]
}
function evaluate(raw,data) {
  if(bindings[raw])return bindings[raw](data)
  return raw.replace(/__expr\d+__/g,s=>bindings[s](data)??'')
}
function invoke(ctrl,method,el,detail={},e={}) {
  if(!method)return
  ctrl[method]({currentTarget:el,detail,touches:e.touches})
}
function drawTree(node,dest,data,ctrl) {
  let match=false
  for(const child of node.childNodes) {
    if(child.nodeType===3){
      if(child.textContent.trim())dest.append(document.createTextNode(evaluate(child.textContent,data)??''))
      continue
    }
    if(child.nodeType!==1)continue
    const attr=k=>child.hasAttribute(k)?evaluate(child.getAttribute(k),data):undefined
    if(child.hasAttribute('wx:if')){match=!!attr('wx:if');if(!match)continue}
    else if(child.hasAttribute('wx:elif')){if(match)continue;match=!!attr('wx:elif');if(!match)continue}
    else if(child.hasAttribute('wx:else')&&match)continue
    const items=attr('wx:for')
    if(items){
      const wrap=document.createElement('div'),copy=child.cloneNode(true)
      copy.removeAttribute('wx:for')
      wrap.append(copy)
      items.forEach((item,index)=>drawTree(wrap,dest,{...data,item,index},ctrl))
      continue
    }
    const tag=child.localName
    if(tag==='block'){drawTree(child,dest,data,ctrl);continue}
    const mapping={view:'div',text:'wx-text','wx-image':'img','wx-input':'input','wx-textarea':'textarea','wx-canvas':'canvas','scroll-view':'div','road-map':'wx-road-map'}
    const el=document.createElement(mapping[tag]||tag)
    dest.append(el)
    if(tag==='scroll-view')el.style.overflowY='auto'
    if(tag==='road-map') {
      const def=load(road+'.js')
      const props={...def.data}
      for(const [key,v] of Object.entries(def.properties))props[key]=attr(key)??v.value??false
      component={...def.methods,el,data:props,setData(o){Object.assign(this.data,o)},
        triggerEvent(name,detail){invoke(ctrl,attr('bind:'+name),el,detail)},
        createSelectorQuery(){return {select(){return this},fields(){return this},exec(fn){
          const node=el.shadowRoot.querySelector('canvas')
          fn([{node,width:node.clientWidth,height:node.clientHeight}])
        }}}
      }
      const shadow=el.attachShadow({mode:'open'})
      const style=document.createElement('style')
      style.textContent=css(road)+'canvas{display:block;touch-action:none} .tools view,.tools div{cursor:pointer}'+css(road).replaceAll(' view',' div').replaceAll('+view','+div').replaceAll(' image',' img')
      shadow.append(style)
      drawTree(template(road),shadow,props,component)
      continue
    }
    for(const a of child.attributes) {
      const name=a.name,v=evaluate(a.value,data)
      if(name==='src')el.src=asset(v)
      else if(name==='value')el.value=v??''
      else if(name==='hidden'||name==='disabled')el[name]=!!v
      else if(name==='style')el.style.cssText=String(v).replace(/(\d+)rpx/g,'calc($1 * var(--rpx))')
      else if(name==='bindtap'||name==='catchtap'){
        el.dataset.action=v
        el.onclick=e=>{if(name==='catchtap')e.stopPropagation();invoke(ctrl,v,el)}
      } else if(name==='bindinput')el.oninput=()=>invoke(ctrl,v,el,{value:el.value})
      else if(name==='bindfocus')el.onfocus=()=>{if(!data.searching)invoke(ctrl,v,el)}
      else if(['class','id','placeholder','maxlength'].includes(name)||name.startsWith('data-'))el.setAttribute(name,v)
    }
    if(tag==='wx-canvas') {
      const pointers=new Map()
      for(const evt of ['pointerdown','pointermove','pointerup','pointercancel'])el.addEventListener(evt,e=>{
        if(evt!=='pointerdown'&&!pointers.has(e.pointerId))return
        if(evt==='pointerdown')el.setPointerCapture(e.pointerId)
        pointers.set(e.pointerId,{x:e.offsetX,y:e.offsetY})
        const method={pointerdown:'start',pointerup:'end',pointermove:'move',pointercancel:'cancel'}[evt]
        ctrl[method]({touches:[...pointers.values()]})
        if(method==='end'||method==='cancel')pointers.delete(e.pointerId)
      })
    }
    drawTree(child,el,data,ctrl)
  }
}
function css(path){
  return (files[path+'.wxss']||'').replace(/(-?[\d.]+)rpx/g,'calc($1 * var(--rpx))')
    .replace(/(^|\n)page\{/g,'$1#page{').replaceAll('100vh','var(--height)')
    .replace(/>text/g,'>wx-text').replaceAll(' image',' img')
}
function render(){
  const path=active.path
  const tab=tabs.findIndex(t=>'/'+t.pagePath===path)
  $('native').hidden=active.config.navigationStyle==='custom'
  $('native').querySelector('span').textContent=active.title
  $('back').hidden=tab>=0
  $('tabs').hidden=tab<0
  $('tabs').replaceChildren()
  tabs.forEach((item,i)=>{
    const el=document.createElement('div'),img=document.createElement('img')
    img.src=asset(i===tab?item.selectedIconPath:item.iconPath)
    el.style.color=i===tab?app.tabBar.selectedColor:app.tabBar.color
    el.append(img,item.text)
    el.onclick=()=>wx.switchTab({url:'/'+item.pagePath})
    $('tabs').append(el)
  })
  $('styles').textContent=css('/app')+css(path)
  const body=$('page')
  const scroll=body.scrollTop
  $('phone').style.setProperty('--rpx',$('phone').clientWidth/750+'px')
  $('phone').style.setProperty('--height',body.clientHeight+'px')
  body.replaceChildren()
  if(component)load(road+'.js').lifetimes.detached.call(component)
  component=null
  drawTree(template(path),body,active.data,active)
  if(component && !active.data.searching)load(road+'.js').lifetimes.ready.call(component)
  body.scrollTop=scroll
  if(active.data.searching) {
    const input=body.querySelector('input')
    input.focus()
    input.setSelectionRange(input.value.length,input.value.length)
  }
}
function update(o) {
  Object.assign(this.data,o)
  if(this!==active || this.loading)return
  if(Object.keys(o).length===1 && o.fields && document.activeElement.matches('input,textarea'))return
  // Preserve an in-progress form and the map viewport across minute ticks.
  if(Object.keys(o).length===1 && o.timing && document.querySelector('#page .timing')){
    const node=template(this.path).querySelector('.timing')
    const wrapper=document.createElement('div')
    wrapper.append(node.cloneNode(true))
    const temp=document.createElement('div')
    drawTree(wrapper,temp,this.data,this)
    document.querySelector('#page .timing').replaceWith(temp.firstElementChild)
    return
  }
  if(component && this.data.leg && !('trip' in o)){
    component.data.progress=this.data.progress
    component.paint(false)
    const bar=document.querySelector('#page .bar')
    const temp=document.createElement('div')
    const copy=template(this.path).firstElementChild.firstElementChild
    drawTree(copy,temp,this.data,this)
    bar.replaceChildren(...temp.childNodes)
    return
  }
  render()
}
function visit(url,mode) {
  active?.onHide?.()
  $('toast').hidden=true
  if(mode==='tab')while(pages.length)pages.pop().onUnload?.()
  if(mode==='back'||mode==='replace')pages.pop().onUnload?.()
  let query
  if(url){
    const [path,args]=url.split('?')
    query=Object.fromEntries(new URLSearchParams(args))
    const config=JSON.parse(files[path+'.json']),p=load(path+'.js')
    pages.push({...p,path,config,title:config.navigationBarTitleText,data:structuredClone(p.data),
      setData:update,selectComponent:()=>component})
  }
  active=pages.at(-1)
  active.loading=true
  if(query)active.onLoad?.(query)
  active.onShow?.()
  active.loading=false
  render()
  $('page').scrollTop=0
}
$('back').onclick=()=>wx.navigateBack()
window.onresize=()=>render()
wx.switchTab({url:'/'+app.pages[0]})
