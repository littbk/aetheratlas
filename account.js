import {upload} from '@vercel/blob/client';
const $=id=>document.getElementById(id);
let user=null,mapId='',mapPublished=false,busy=false,config={};
window.atlasAccountContext=()=>user&&mapId?{owner:user.id,mapId}:null;
const api=async(url,options)=>{const r=await fetch(url,{cache:'no-store',credentials:'same-origin',...options}),data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||'Não foi possível concluir.');return data;};
const bar=document.createElement('div');bar.className='account-bar';bar.innerHTML='<button id="googleLogin">Entrar com Google</button><button id="cloudMaps" hidden>Meus mapas</button><button id="updatePlayers" class="update-players-button" type="button" hidden aria-label="Atualizar mapa dos jogadores" title="Publique este mapa para poder atualizar os jogadores"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="2.5"/><path d="M3.5 17c.5-3 2-4.5 4.5-4.5s4 1.5 4.5 4.5"/><path d="M15 5a7 7 0 0 1 5 7"/><path d="m17 12 3 2 2-3"/><path d="M20 17a7 7 0 0 1-5 2"/></svg></button><button id="cloudSave" hidden>Salvar na conta</button><button id="googleLogout" hidden>Sair</button><span id="accountName"></span>';
document.querySelector('header').after(bar);if(document.getElementById('defaultMapBtn'))$('cloudMaps').before(document.getElementById('defaultMapBtn'));
const dialog=document.createElement('dialog');dialog.className='cloud-dialog';dialog.innerHTML='<div class="cloud-heading"><h2>Meus mapas</h2><button data-close aria-label="Fechar">×</button></div><p>Seus projetos são privados. Publique um mapa para criar um link para os jogadores; ao atualizar, o link permanece o mesmo.</p><p class="cloud-status" role="status"></p><div class="cloud-list"></div>';document.body.append(dialog);dialog.querySelector('[data-close]').onclick=()=>dialog.close();
const status=text=>{dialog.querySelector('.cloud-status').textContent=text;};
async function syncBoundCloudMap(){
 if(!user)return;
 const restored=window.atlasSessionCloud;
 if(!mapId&&restored?.owner===user.id&&typeof restored.mapId==='string')mapId=restored.mapId;
 if(!mapId){mapPublished=false;return;}
 try{const {maps}=await api('/api/worlds');const found=maps.find(map=>map.id===mapId);mapPublished=!!found?.published;}catch{}
}
async function refreshAccountConfig(){
 config=await api('/api/account');
 user=config.user||null;
 if(!user){mapId='';mapPublished=false;}
 return config;
}
function renderSession(){
 window.dispatchEvent(new Event('atlas-default-change'));
 $('googleLogin').hidden=!!user;
 for(const id of ['cloudMaps','cloudSave','googleLogout','updatePlayers'])$(id).hidden=!user;
 $('updatePlayers').disabled=!user||!mapId||!mapPublished||busy;
 $('updatePlayers').title=mapPublished?'Atualizar o mapa dos jogadores sem trocar o link':'Publique este mapa para poder atualizar os jogadores';
 if($('publishPlayers'))$('publishPlayers').title=user&&mapId&&mapPublished?'Atualizar o mapa dos jogadores sem trocar o link':'Publicar neste site e criar um link /play para os jogadores';
 $('accountName').textContent=user?user.name:'Projetos locais · entre para salvar e publicar';
}
$('googleLogin').onclick=async()=>{
 if(busy)return;
 if(!config.configured){try{await refreshAccountConfig();}catch{}}
 if(!config.configured){notify('O login Google ainda precisa ser configurado pelo responsável do site.');return;}
 const popup=window.open('/api/auth/login?popup=1','atlas-google-login','width=520,height=680');
 if(!popup){location.href='/api/auth/login';return;}
 let settled=false,channel=null;
 const completeLogin=async()=>{
  if(settled)return;
  try{
   const data=await refreshAccountConfig();
   if(!data.user)return false;
   settled=true;cleanup();
   await syncBoundCloudMap();
   renderSession();
   window.atlasSyncSession?.();
   notify('Conta Google conectada. Seu projeto continua aberto.');
   return true;
  }catch{return false;}
 };
 const connected=async e=>{if(e.origin!==location.origin||e.source!==popup)return;if(e.data?.type==='atlas-login-ready')await completeLogin();else if(e.data?.type==='atlas-login-cancelled'){settled=true;cleanup();notify('Login com Google cancelado.');}};
 const onChannel=async e=>{if(e.data?.type==='atlas-login-ready')await completeLogin();else if(e.data?.type==='atlas-login-cancelled'){settled=true;cleanup();notify('Login com Google cancelado.');}};
 const onStorage=async e=>{if(e.key==='aether-atlas-auth-event')await completeLogin();};
 if(typeof BroadcastChannel!=='undefined'){try{channel=new BroadcastChannel('aether-atlas-auth');channel.onmessage=onChannel;}catch{}}
 const timer=setInterval(async()=>{if(!popup.closed)return;cleanup();if(!settled){settled=true;await completeLogin();}},500);
 const cleanup=()=>{clearInterval(timer);window.removeEventListener('message',connected);window.removeEventListener('storage',onStorage);if(channel){try{channel.close();}catch{}}};
 window.addEventListener('message',connected);window.addEventListener('storage',onStorage);
};
$('googleLogout').onclick=async()=>{try{await api('/api/account/logout',{method:'POST'});user=null;mapId='';mapPublished=false;renderSession();window.atlasSyncSession?.();notify('Você saiu da conta.');}catch(e){notify(e.message);}};
async function saveCloud(publish=false,updatePublished=false,targetId=''){
 if(busy)return false;
 if(!user){notify('Entre com o Google para salvar e publicar seus mapas.');return false;}
 if(!config.storageConfigured){try{await refreshAccountConfig();}catch{}}
 if(!config.storageConfigured){notify('O armazenamento do site ainda precisa ser configurado.');return false;}
 const id=targetId||mapId||crypto.randomUUID();
 if(updatePublished&&!id){notify('Publique este mapa antes de atualizar os jogadores.');return false;}
 end();busy=true;$('cloudSave').disabled=true;$('publishPlayers').disabled=true;renderSession();
 try{
  const generation=driveGeneration,revision=driveRevision,owner=user.id,title=$('title').value,project=projectData(),blob=new Blob([JSON.stringify(project)],{type:'application/json'});
  if(blob.size>80*1024*1024)throw Error('O mapa deve ter até 80 MB.');
  const path=`atlas/users/${user.id}/projects/${id}/${crypto.randomUUID()}.json`;
  notify(updatePublished?'Atualizando mapa dos jogadores…':publish?'Publicando mapa para os jogadores…':'Salvando na sua conta…');
  await upload(path,blob,{access:'private',handleUploadUrl:'/api/cloud-upload',clientPayload:id,contentType:'application/json',multipart:blob.size>4*1024*1024});
  const {map}=await api('/api/world?id='+id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectPath:path,title,publish,updatePublished})});
  if(generation!==driveGeneration||user?.id!==owner){notify('O mapa anterior foi salvo na conta. O projeto atual foi preservado.');return true;}
  mapId=id;mapPublished=map.published;renderSession();
  window.atlasSyncSession?.();
  dirty=driveRevision!==revision;
  $('saved').textContent=dirty?'Novas alterações não salvas':updatePublished?'Mapa dos jogadores atualizado':publish?'Publicado para jogadores':'Salvo na sua conta';
  notify(updatePublished?'Mapa dos jogadores atualizado! O link continua o mesmo.':publish?'Publicado! Copie o link em Meus mapas.':'Projeto salvo na sua conta.');
  if(publish){await showLibrary();}
  return true;
 }catch(e){notify(e.message);return false;}finally{busy=false;$('cloudSave').disabled=false;$('publishPlayers').disabled=false;renderSession();}
}
async function showLibrary(){
 if(!user)return;if(!dialog.open)dialog.showModal();status('Carregando…');const list=dialog.querySelector('.cloud-list');list.replaceChildren();
 try{const {maps}=await api('/api/worlds');status(maps.length?'':'Você ainda não salvou mapas na sua conta.');
 for(const map of maps){const row=document.createElement('article'),title=document.createElement('strong'),note=document.createElement('small');title.textContent=map.title+(map.id===mapId?' (Em edição)':'');note.textContent=map.published?'Publicado para jogadores':'Privado';row.append(title,note);
 const button=(label,action)=>{const b=document.createElement('button');b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await action();}catch(e){status(e.message);}finally{b.disabled=false;}};row.append(b);};
 button('Editar',async()=>{if(dirty&&!confirm('Abrir este mapa e descartar as alterações atuais?'))return;const data=await api('/api/world?id='+map.id);const opened=await $('file').onchange({target:{files:[new File([JSON.stringify(data)],map.title+'.json',{type:'application/json'})],value:''},discardConfirmed:true});if(opened){mapId=map.id;mapPublished=map.published;renderSession();detachDriveProject();dirty=false;dialog.close();window.atlasSyncSession?.();$('saved').textContent='Aberto da sua conta';}});
 button(map.published?'Atualizar este link com mapa aberto':'Salvar mapa aberto aqui',async()=>{const ok=await saveCloud(false,map.published,map.id);if(ok)await showLibrary();});
 if(map.shareUrl){const link=new URL(map.shareUrl,location.origin).href;button('Copiar link',async()=>{await navigator.clipboard.writeText(link);status('Link copiado. Envie aos jogadores.');});const a=document.createElement('a');a.href=link;a.target='_blank';a.rel='noopener';a.textContent='Visualizar';row.append(a);button('Retirar publicação',async()=>{await api('/api/world?id='+map.id,{method:'DELETE'});if(mapId===map.id){mapPublished=false;renderSession();}await showLibrary();});}
 else{button('Publicar este mapa',async()=>{const data=await api('/api/world?id='+map.id);const blob=new Blob([JSON.stringify(data)],{type:'application/json'});const path=`atlas/users/${user.id}/projects/${map.id}/${crypto.randomUUID()}.json`;await upload(path,blob,{access:'private',handleUploadUrl:'/api/cloud-upload',clientPayload:map.id,contentType:'application/json',multipart:blob.size>4*1024*1024});await api('/api/world?id='+map.id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectPath:path,title:map.title,publish:true,updatePublished:false})});if(mapId===map.id){mapPublished=true;renderSession();}await showLibrary();});}
 list.append(row);}
 }catch(e){status(e.message);}
}
$('cloudSave').onclick=()=>saveCloud();$('cloudMaps').onclick=showLibrary;$('publishPlayers').onclick=()=>user&&mapId&&mapPublished?saveCloud(false,true):saveCloud(true);$('updatePlayers').onclick=()=>saveCloud(false,true);
// Opening a local file or creating a new world must not overwrite an earlier cloud map.
const localOpen=$('file').onchange;$('file').onchange=async e=>{const result=await localOpen(e);if(result){mapId='';mapPublished=false;renderSession();}return result;};
const newWorld=$('new').onclick;$('new').onclick=async e=>{const generation=driveGeneration;await newWorld(e);if(driveGeneration!==generation){mapId='';mapPublished=false;renderSession();}};
refreshAccountConfig().then(async()=>{await window.atlasSessionReady;await syncBoundCloudMap();renderSession();const params=new URLSearchParams(location.search);if(params.get('login')==='ok'&&user){notify('Bem-vindo, '+user.name+'. Seus mapas ficam na sua conta.');params.delete('login');const next=params.toString();history.replaceState(null,'',location.pathname+(next?'?'+next:''));}}).catch(()=>{renderSession();});
