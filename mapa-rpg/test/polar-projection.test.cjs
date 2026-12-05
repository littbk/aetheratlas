const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
for(const file of ['../../scene.js','../renderer/scene.js']){
 const c={};vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(__dirname,file),'utf8')+';this.Scene=AtlasScene;',c);const S=c.Scene;
 test(file+' polar projection round trips both poles, partial caps and longitude seam',()=>{
  for(const r of [{x:0,y:0,width:8000,height:500},{x:0,y:3900,width:8000,height:500},{x:0,y:0,width:8000,height:2200},{x:0,y:2200,width:8000,height:2200},{x:7200,y:100,width:800,height:600},{x:0,y:3500,width:500,height:600}]){
   assert(S.polarRegion(r));
   for(let i=0;i<=20;i++)for(let j=1;j<20;j++){
    const x=r.x+r.width*i/20,y=r.y+r.height*j/20,p=S.regionPoint(x,y,r),q=S.regionWorld(...p,r),dx=Math.abs(q[0]-x);
    assert(Math.min(dx,Math.abs(8000-dx))<1e-7);assert(Math.abs(q[1]-y)<1e-7);
   }
  }
 });
 test(file+' full polar caps are round and every longitude converges at one pole',()=>{
  for(const r of [{x:0,y:0,width:8000,height:500},{x:0,y:3900,width:8000,height:500}]){
   const pole=S.regionPoint(0,r.y===0?0:4400,r);
   for(let x=0;x<=8000;x+=125){const p=S.regionPoint(x,r.y===0?500:3900,r);assert(Math.abs(Math.hypot(p[0]-pole[0],p[1]-pole[1])-500)<1e-8);assert.deepEqual(S.regionPoint(x,r.y===0?0:4400,r),pole);}
  }
 });
 test(file+' equatorial regional coordinates retain the original affine projection',()=>{
  const r={x:2100,y:1500,width:1000,height:700};assert(!S.polarRegion(r));assert.deepEqual(Array.from(S.regionPoint(2600,1850,r)),[800,550]);
 });
}
