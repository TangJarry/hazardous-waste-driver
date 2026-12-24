const {points}=require('../../lib/dispatch')
const {openMap}=require('../../lib/location')
Page({
  data:{points,results:points,point:null,focus:-1,query:'',searching:false,
    plants:points.filter(p=>p.type==='处置单位').length},
  search(){this.setData({searching:true})},
  filter(e){
    const query=e.detail.value
    const key=query.trim().toLowerCase()
    this.setData({query,searching:true,results:points.filter(p=>
      [p.name,p.town,p.site,p.address,p.id,p.waterType].join(' ').toLowerCase().includes(key))})
  },
  showMap(point){
    this.setData({point,focus:point ? point.index : -1,query:'',results:points,searching:false},()=>{
      const map=this.selectComponent('#map')
      if(map) map.init()
    })
  },
  close(){this.showMap(null)},
  select(e){
    const focus=Number(e.currentTarget.dataset.id)
    this.focusOn(focus)
  },
  pick(e){this.focusOn(e.detail.index)},
  focusOn(focus){
    this.showMap(points[focus])
  },
  locate(){openMap(this.data.point)}
})
