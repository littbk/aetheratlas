'use strict';
// Transfer heightfield cells at their existing coordinates, independently of roads and objects.
const TerrainLayerTransfer=(()=>{
  const owns=(o,k)=>Object.hasOwn(o||{},k);
  function prepare(source,target,bounds=null,{replace=false,includePaint=false}={}){
    if(!source||!target||source===target)throw Error('Escolha outra camada de destino.');
    if(source.locked||target.locked)throw Error('Desbloqueie as camadas de origem e destino.');
    if(bounds&&(!['x0','y0','x1','y1'].every(k=>Number.isFinite(bounds[k]))||bounds.x1<=bounds.x0||bounds.y1<=bounds.y0))throw Error('Selecione uma área válida.');
    const groups=[];let count=0,conflicts=0;
    for(const item of [{source,gx:0,gy:0},...(source.tiles||[]).map(t=>({source:t,gx:t.gx,gy:t.gy}))]){
      const {gx,gy}=item,t=item.source.terrain,d=WorldSurface.child(target,gx,gy)?.terrain;
      const x0=bounds?Math.max(0,Math.floor((bounds.x0-gx*1600)/4)):0,x1=bounds?Math.min(400,Math.ceil((bounds.x1-gx*1600)/4)):400;
      const y0=bounds?Math.max(0,Math.floor((bounds.y0-gy*1100)/4)):0,y1=bounds?Math.min(275,Math.ceil((bounds.y1-gy*1100)/4)):275;
      if(x1<=x0||y1<=y0)continue;
      const cells=[];
      for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
        const k=y*400+x;if(!t.coverage[k]&&!t.treeOverlay?.[k]&&!owns(t.waterLevels,k)&&!t.fog[k])continue;
        cells.push(k);
        if(d&&!replace&&((t.coverage[k]&&(d.coverage[k]||d.treeOverlay?.[k]||owns(d.waterLevels,k)))||(t.treeOverlay?.[k]&&d.treeOverlay?.[k])||(owns(t.waterLevels,k)&&owns(d.waterLevels,k))))conflicts++;
      }
      if(cells.length||includePaint){groups.push({...item,cells,rect:{x:x0*4,y:y0*4,width:(x1-x0)*4,height:(y1-y0)*4}});count+=cells.length;}
    }
    if(conflicts)throw Error('O destino já tem terreno nessa área. Escolha uma nova camada ou marque “Substituir terreno no destino”.');
    if(!groups.length)throw Error('Não há terreno da camada de origem nessa seleção.');
    return{source,target,groups,count,includePaint};
  }
  function apply(plan){
    for(const {source,gx,gy,cells,rect} of plan.groups){
      const target=WorldSurface.child(plan.target,gx,gy,true),a=source.terrain,b=target.terrain;
      Terrain.freezeTreeColors(a);Terrain.freezeTreeColors(b);
      const styles=new Map(b.treeStyles.map((s,i)=>[JSON.stringify(s),i+1])),ids=new Map();
      const style=id=>{if(!id)return 0;if(ids.has(id))return ids.get(id);const value=a.treeStyles[id-1],key=JSON.stringify(value);let next=styles.get(key);if(!next){next=b.treeStyles.push({...value});styles.set(key,next);}ids.set(id,next);return next;};
      for(const k of cells){
        if(a.coverage[k]){
          b.heights[k]=a.heights[k];b.coverage[k]=a.coverage[k];b.biomes[k]=a.biomes[k];b.treeStyleIds[k]=style(a.treeStyleIds[k]);
          delete b.treeOverlay[k];delete b.waterLevels[k];delete b.waterColors[k];b.treeExclusions.delete(k);
        }
        if(a.treeOverlay?.[k])b.treeOverlay[k]={...a.treeOverlay[k],style:style(a.treeOverlay[k].style)};
        if(owns(a.waterLevels,k))b.waterLevels[k]=a.waterLevels[k];if(owns(a.waterColors,k))b.waterColors[k]=a.waterColors[k];
        if(a.fog[k])b.fog[k]=a.fog[k];if(a.treeExclusions.has(k))b.treeExclusions.add(k);
        a.coverage[k]=0;a.heights[k]=0;a.biomes[k]=0;a.treeStyleIds[k]=0;a.fog[k]=0;
        delete a.treeOverlay[k];delete a.waterLevels[k];delete a.waterColors[k];a.treeExclusions.delete(k);
      }
      if(plan.includePaint)for(const key of ['c','ink'])if(source[key]){
        if(!target[key]){target[key]=document.createElement('canvas');target[key].width=1600;target[key].height=1100;}
        const {x,y,width,height}=rect,g=target[key].getContext('2d'),s=source[key].getContext('2d');
        g.save();g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';g.drawImage(source[key],x,y,width,height,x,y,width,height);g.restore();
        s.save();s.setTransform(1,0,0,1,0,0);s.clearRect(x,y,width,height);s.restore();
      }
      a.dirty=true;b.dirty=true;
    }
    return plan.count;
  }
  return{prepare,apply};
})();
