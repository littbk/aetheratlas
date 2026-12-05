'use strict';
(()=>{
  const panel=document.createElement('details');panel.className='ui-section terrain-transfer-panel';panel.id='terrainTransferPanel';
  panel.innerHTML='<summary>Mover terreno de camada</summary><p class="muted">Mova uma ilha ou parte do terreno sem mover estradas, construções e marcadores.</p><label for="terrainTransferSource">Origem</label><select id="terrainTransferSource"></select><div class="selection-position"><button type="button" id="terrainSelectArea">Selecionar área</button><button type="button" id="terrainSelectAll">Todo o terreno</button></div><p id="terrainTransferArea" class="muted">Escolha uma área ou todo o terreno da camada.</p><label for="terrainTransferTarget">Destino</label><select id="terrainTransferTarget"></select><label><input id="terrainTransferPaint" type="checkbox"> Incluir pintura livre e imagens da área</label><label><input id="terrainTransferReplace" type="checkbox"> Substituir terreno no destino</label><button type="button" id="terrainTransferApply" disabled>Mover terreno</button><button type="button" id="terrainTransferCancel">Limpar seleção</button><p class="muted">Ctrl+Z desfaz a transferência. A ordem e a opacidade das camadas influenciam a aparência.</p>';
  $('ui-layers').append(panel);
  const box=document.createElement('div');box.className='region-view-selection';box.hidden=true;$('viewport').append(box);
  let selected=null,selecting=false,start=null,sourceId=null,signature='';
  function reset(){selecting=false;selected=null;const id=start?.id;start=null;if(id!==undefined&&canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);box.hidden=true;sync();draw();}
  function sync(){
    const key=layers.map(l=>l.id+':'+l.name+':'+l.locked).join('|');
    if(key!==signature){signature=key;const previous=$('terrainTransferTarget').value,source=sourceId||layers[active]?.id;
      $('terrainTransferSource').replaceChildren();$('terrainTransferTarget').replaceChildren(new Option('Nova camada de terreno','new'));
      for(const l of layers){$('terrainTransferSource').add(new Option(l.name,l.id));const option=new Option(l.name+(l.visible?'':' (oculta)'),l.id);option.disabled=l.locked;$('terrainTransferTarget').add(option);}
      sourceId=layers.some(l=>l.id===source)?source:layers[active]?.id;$('terrainTransferSource').value=sourceId;
      if([...$('terrainTransferTarget').options].some(o=>o.value===previous))$('terrainTransferTarget').value=previous;
    }
    $('terrainTransferApply').disabled=!selected||selecting;
    $('terrainSelectArea').setAttribute('aria-pressed',String(selecting));
    $('terrainTransferArea').textContent=selecting?'Arraste no mapa para selecionar. Esc cancela.':selected?(selected.bounds?'Área selecionada. Escolha o destino e clique em Mover terreno.':'Todo o terreno da camada selecionado.'):'Escolha uma área ou todo o terreno da camada.';
  }
  $('terrainTransferSource').onchange=()=>{sourceId=$('terrainTransferSource').value;reset();};
  panel.addEventListener('toggle',()=>{if(panel.open&&!selected&&!selecting){sourceId=layers[active]?.id;signature='';sync();}});
  $('terrainSelectArea').onclick=()=>{reset();end();regionView.cancel();Selector.clear();selecting=true;sync();notify('Arraste sobre o terreno. Para maior precisão, selecione no modo plano.');};
  $('terrainSelectAll').onclick=()=>{reset();selected={bounds:null};sync();};
  $('terrainTransferCancel').onclick=reset;
  $('terrainTransferApply').onclick=()=>{
    if(!selected)return;
    const source=layers.find(l=>l.id===sourceId),newLayer=$('terrainTransferTarget').value==='new',target=newLayer?layer('Terreno transferido'):layers.find(l=>l.id===$('terrainTransferTarget').value);
    let checkpoint=null;
    try{
      const plan=TerrainLayerTransfer.prepare(source,target,selected.bounds,{replace:$('terrainTransferReplace').checked,includePaint:$('terrainTransferPaint').checked});
      // Reserve every required style before mutation so style IDs remain serializable.
      for(const g of plan.groups){const t=WorldSurface.child(target,g.gx,g.gy)?.terrain;if((t?.treeStyles.length||0)+g.source.terrain.treeStyles.length>65535)throw Error('O destino atingiu o limite de cores de vegetação. Escolha uma nova camada.');}
      remember();checkpoint=history.at(-1);if(newLayer){target.opacity=source.opacity;target.visible=source.visible;target.planet=structuredClone(source.planet);layers.splice(layers.indexOf(source),0,target);}
      TerrainLayerTransfer.apply(plan);active=layers.indexOf(target);Selector.clear();reset();changed();notify('Terreno movido. Estradas e objetos ficaram na camada de origem. Ctrl+Z desfaz.');
    }catch(error){if(checkpoint){history.pop();restore(checkpoint);future=[];reset();}notify(error.message);}
  };
  const stop=e=>{e.preventDefault();e.stopImmediatePropagation();};
  canvas.addEventListener('pointerdown',e=>{if(!selecting||e.button!==0)return;stop(e);if(start)return;start={sx:e.clientX,sy:e.clientY,id:e.pointerId,p:point(e)};canvas.setPointerCapture(e.pointerId);},true);
  canvas.addEventListener('pointermove',e=>{if(!selecting)return;stop(e);if(!start||start.id!==e.pointerId)return;const r=$('viewport').getBoundingClientRect();box.hidden=false;Object.assign(box.style,{left:Math.min(start.sx,e.clientX)-r.left+'px',top:Math.min(start.sy,e.clientY)-r.top+'px',width:Math.abs(start.sx-e.clientX)+'px',height:Math.abs(start.sy-e.clientY)+'px'});},true);
  canvas.addEventListener('pointerup',e=>{
    if(!selecting||start?.id!==e.pointerId)return;stop(e);const a=start,p=point(e);start=null;box.hidden=true;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    if(Math.hypot(e.clientX-a.sx,e.clientY-a.sy)<4){sync();return;}
    let bounds;
    if(worldMode()){
      const r=regionView.dragRegion({...a,worldX:a.p.x+3200,worldY:a.p.y+1650},e);if(r)bounds={x0:r.x-3200,y0:r.y-1650,x1:r.x+r.width-3200,y1:r.y+r.height-1650};
    }else if(a.p.inside&&p.inside)bounds={x0:Math.min(a.p.x,p.x),y0:Math.min(a.p.y,p.y),x1:Math.max(a.p.x,p.x),y1:Math.max(a.p.y,p.y)};
    if(bounds){selected={bounds};selecting=false;}else notify('Não foi possível selecionar essa área. Tente dentro do terreno.');
    sync();draw();
  },true);
  canvas.addEventListener('pointercancel',()=>{if(selecting)reset();},true);
  window.addEventListener('blur',()=>{if(selecting)reset();});window.addEventListener('keydown',e=>{if(e.key==='Escape')reset();});
  window.syncTerrainTransfer=sync;
  window.drawTerrainTransfer=g=>{if(!selected?.bounds)return;const b=selected.bounds,c=camera();g.save();g.strokeStyle='#79e6cf';g.lineWidth=2;g.setLineDash([6,4]);g.beginPath();let pen=false;for(let side=0;side<4;side++)for(let i=0;i<=24;i++){const t=i/24,x=side===0?b.x0+(b.x1-b.x0)*t:side===1?b.x1:side===2?b.x1-(b.x1-b.x0)*t:b.x0,y=side===0?b.y0:side===1?b.y0+(b.y1-b.y0)*t:side===2?b.y1:b.y1-(b.y1-b.y0)*t,z=Math.max(0,Terrain.sample(layers,x,y)||0)*.065,p=scene.project(x,y,z,c);if(p.visible===false){pen=false;continue;}if(pen)g.lineTo(p.x,p.y);else g.moveTo(p.x,p.y);pen=true;}g.stroke();g.restore();};
  sync();
})();
