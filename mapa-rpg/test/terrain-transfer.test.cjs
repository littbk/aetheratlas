const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function setup(){
 const c={document:{createElement:()=>({getContext:()=>({drawImage(){},clearRect(){}})})}};vm.createContext(c);
 for(const [file,name] of [['terrain.js','Terrain'],['world-surface.js','WorldSurface'],['terrain-transfer.js','TerrainLayerTransfer']])vm.runInContext(fs.readFileSync(path.join(__dirname,'../..',file),'utf8')+`\nglobalThis.${name}=${name};`,c);
 const layer=()=>({terrain:c.Terrain.create(),objects:[{kind:'text',text:'Keep'}],routes:[{kind:'path',points:[]}],structures:[],tunnels:[],c:{getContext:()=>({})},opacity:1,visible:true,locked:false});
 return{T:c.Terrain,X:c.TerrainLayerTransfer,W:c.WorldSurface,source:layer(),target:layer()};
}
test('area transfer preserves heights, textures, water, fog and remaps forest colors while leaving roads and objects',()=>{
 const {T,X,source,target}=setup(),a=source.terrain,b=target.terrain,k=50*400+50,out=k+30;
 a.coverage[k]=215;a.heights[k]=713.5;a.biomes[k]=28;a.treeStyles=[{foliage:'#778a46',trunk:'#70503b',ground:'#b3a35e'}];a.treeStyleIds[k]=1;a.treeOverlay[k]={type:29,style:1};a.treeExclusions.add(k);a.waterLevels[k]=750;a.waterColors[k]='#112233';a.fog[k]=255;
 a.coverage[out]=255;a.heights[out]=80;a.biomes[out]=1;
 b.treeStyles=[{foliage:'#ff0000',trunk:'#000000',ground:'#ffffff'}];
 const roads=source.routes,objects=source.objects,plan=X.prepare(source,target,{x0:196,y0:196,x1:212,y1:212});
 assert.equal(a.coverage[k],215);assert.equal(b.coverage[k],0);X.apply(plan);
 assert.equal(a.coverage[k],0);assert.equal(a.waterLevels[k],undefined);assert.equal(a.treeOverlay[k],undefined);assert.equal(a.fog[k],0);
 assert.equal(b.coverage[k],215);assert.equal(b.heights[k],713.5);assert.equal(b.biomes[k],28);assert.equal(b.treeStyleIds[k],2);assert.equal(b.treeOverlay[k].style,2);assert.equal(b.treeExclusions.has(k),true);assert.equal(b.waterLevels[k],750);assert.equal(b.waterColors[k],'#112233');assert.equal(b.fog[k],255);
 assert.equal(a.heights[out],80);assert.equal(source.routes,roads);assert.equal(source.objects,objects);
 const restored=T.validate(T.serialize(b));assert.equal(restored.treeStyleIds[k],2);assert.equal(restored.treeOverlay[k].type,29);
});
test('large selections cross world tile boundaries at identical coordinates',()=>{
 const {X,W,source,target}=setup(),tile=W.child(source,1,0,true),k=50*400;
 source.terrain.coverage[k+399]=255;source.terrain.heights[k+399]=100;source.terrain.biomes[k+399]=3;
 tile.terrain.coverage[k]=255;tile.terrain.heights[k]=200;tile.terrain.biomes[k]=4;
 const plan=X.prepare(source,target,{x0:1596,y0:200,x1:1608,y1:208});assert.equal(target.tiles,undefined);X.apply(plan);
 assert.equal(target.terrain.heights[k+399],100);assert.equal(W.child(target,1,0).terrain.heights[k],200);assert.equal(tile.terrain.coverage[k],0);
});
test('overlap and layer locks reject the entire operation before anything changes',()=>{
 const {X,source,target}=setup();for(const k of [0,1]){source.terrain.coverage[k]=255;source.terrain.heights[k]=77;source.terrain.biomes[k]=1;}target.terrain.coverage[1]=255;target.terrain.heights[1]=88;
 assert.throws(()=>X.prepare(source,target),/destino já tem terreno/);assert.equal(source.terrain.coverage[0],255);assert.equal(target.terrain.coverage[0],0);
 target.locked=true;assert.throws(()=>X.prepare(source,target,null,{replace:true}),/Desbloqueie/);target.locked=false;
 X.apply(X.prepare(source,target,null,{replace:true}));assert.equal(target.terrain.heights[1],77);assert.equal(source.terrain.coverage[1],0);
});
test('trees without ground can move onto existing grass without changing its height or texture',()=>{
 const {X,source,target}=setup(),a=source.terrain,b=target.terrain,k=0;a.treeStyles=[{foliage:'#778a46',trunk:'#70503b',ground:'#b3a35e'}];a.treeOverlay[k]={type:28,style:1};b.coverage[k]=255;b.heights[k]=83;b.biomes[k]=1;
 X.apply(X.prepare(source,target));assert.equal(b.heights[k],83);assert.equal(b.biomes[k],1);assert.equal(b.treeOverlay[k].type,28);assert.equal(a.treeOverlay[k],undefined);
});
