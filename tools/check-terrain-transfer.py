"""Real Chrome regression: move terrain between layers on Aeon RPG, including undo and raster paint."""
import json, subprocess, tempfile, time, urllib.request, sys, base64
from pathlib import Path
import websocket

root = Path(__file__).resolve().parents[1]
profile = Path(tempfile.mkdtemp(prefix='atlas-coordinates-'))
chrome_args = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe', '--headless',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run',
    '--no-default-browser-check', '--allow-file-access-from-files',
    '--remote-debugging-port=0', '--remote-allow-origins=http://localhost',
    f'--user-data-dir={profile}', 'about:blank'
]
if '--hardware' in sys.argv:
    chrome_args=[arg for arg in chrome_args if arg not in ['--use-angle=swiftshader','--enable-unsafe-swiftshader']]
proc = subprocess.Popen(chrome_args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
ws = None
seq = 0
errors = []

def call(method, params=None):
    global seq
    seq += 1
    ws.send(json.dumps({'id': seq, 'method': method, 'params': params or {}}))
    while True:
        reply = json.loads(ws.recv())
        if reply.get('method') == 'Runtime.exceptionThrown':
            errors.append(reply['params']['exceptionDetails'])
        if reply.get('id') == seq:
            if 'error' in reply:
                raise RuntimeError(reply['error'])
            return reply.get('result', {})

def js(expression):
    reply = call('Runtime.evaluate', {'expression': expression, 'returnByValue': True, 'awaitPromise': True})
    if 'exceptionDetails' in reply:
        raise RuntimeError(reply['exceptionDetails'])
    return reply.get('result', {}).get('value')

def check(expression, label):
    result = js(expression)
    assert result, (label, result)
    print('PASS', label, flush=True)

def mouse(kind, p, buttons=0):
    call('Input.dispatchMouseEvent', {'type': kind, 'x': p['x'], 'y': p['y'],
        'button': 'left', 'buttons': buttons, 'clickCount': 1})

try:
    for _ in range(100):
        try:
            port=(profile/'DevToolsActivePort').read_text().splitlines()[0]
            pages=json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json',timeout=2));page=next(p for p in pages if p['type']=='page');break
        except (OSError,StopIteration):time.sleep(.1)
    ws=websocket.create_connection(page['webSocketDebuggerUrl'],origin='http://localhost',timeout=90)
    call('Page.enable');call('Runtime.enable')
    call('Emulation.setDeviceMetricsOverride',{'width':1440,'height':900,'deviceScaleFactor':1,'mobile':False})
    for entry in ['index.html','public/index.html']:
        call('Page.navigate',{'url':(root/entry).as_uri()})
        for _ in range(150):
            if js("document.readyState==='complete'&&typeof sessionRestoring!=='undefined'&&!sessionRestoring"):break
            time.sleep(.2)
        js("window.openTestProject=$('file').onchange;$('file').onchange=null;dirty=false")
        doc=call('DOM.getDocument');node=call('DOM.querySelector',{'nodeId':doc['root']['nodeId'],'selector':'#file'})['nodeId']
        call('DOM.setFileInputFiles',{'nodeId':node,'files':[str(root/'Aeon RPG.json')]})
        check("openTestProject({target:$('file'),fromDrive:true,discardConfirmed:true})",entry+' Aeon RPG imports')
        js('end();window.polarOriginalLayers=layers;window.polarOriginalTerrain=layers[0].terrain;')
        js("window.transferIndex=layers.findIndex(l=>l.name==='Estrada');active=transferIndex;window.transferSource=layers[active];window.transferId=transferSource.id;window.transferCount=layers.length;window.transferRoads=JSON.stringify(transferSource.routes);window.transferObjects=JSON.stringify(transferSource.objects);window.transferGroups=[{gx:0,gy:0,terrain:Terrain.copy(transferSource.terrain)},...(transferSource.tiles||[]).map(t=>({gx:t.gx,gy:t.gy,terrain:Terrain.copy(t.terrain)}))];window.sameTransferTerrain=(layer)=>transferGroups.every(g=>{const t=WorldSurface.child(layer,g.gx,g.gy)?.terrain;return !t?g.terrain.coverage.every(v=>v===0):['heights','coverage','biomes'].every(key=>g.terrain[key].every((v,k)=>key==='coverage'?v===t[key][k]:!g.terrain.coverage[k]||v===t[key][k]));});$('terrainTransferPanel').open=true;")
        js("$('terrainTransferSource').value=transferId;$('terrainTransferSource').onchange();$('terrainTransferTarget').value='new';$('terrainSelectAll').click();$('terrainTransferApply').click();")
        check("layers.length===transferCount+1&&active===transferIndex&&sameTransferTerrain(layers[active])&&JSON.stringify(transferSource.routes)===transferRoads&&JSON.stringify(transferSource.objects)===transferObjects&&transferSource.terrain.coverage.every(v=>v===0)&&history.length===1&&scene.gl.getError()===0",entry+' whole roads-layer terrain moves below roads with exact heightfields and one undo')
        js('undo()')
        check('layers.length===transferCount&&sameTransferTerrain(layers.find(l=>l.id===transferId))',entry+' undo restores all transferred terrain and removes new layer')
        js('undo(true)')
        check('layers.length===transferCount+1&&sameTransferTerrain(layers[active])',entry+' redo restores complete transfer')
        js("undo();active=layers.findIndex(l=>l.id===transferId);window.partialBefore=layers[active].terrain.coverage.slice();var k=layers[active].terrain.coverage.findIndex((v,i)=>v>0&&i>1200&&i<108000&&layers[active].terrain.coverage[i-1]&&layers[active].terrain.coverage[i+1]&&layers[active].terrain.coverage[i-400]&&layers[active].terrain.coverage[i+400]);window.transferCenter={x:k%400*4+2,y:Math.floor(k/400)*4+2};enterFlatRegion({x:transferCenter.x+3200-100,y:transferCenter.y+1650-80,width:200,height:160});$('terrainTransferSource').value=transferId;$('terrainTransferSource').onchange();$('terrainSelectArea').click();")
        points=js("(()=>{const r=canvas.getBoundingClientRect(),c=camera(),x=transferCenter.x,y=transferCenter.y,z=Math.max(0,Terrain.sample(layers,x,y)||0)*.065,p=scene.project(x,y,z,c);return {a:{x:r.left+p.x-35,y:r.top+p.y-35},b:{x:r.left+p.x+35,y:r.top+p.y+35}};})()")
        mouse('mousePressed',points['a'],1);mouse('mouseMoved',points['b'],1);mouse('mouseReleased',points['b'])
        check("!$('terrainTransferApply').disabled&&!down&&!pointers.size",entry+' actual rectangle selects terrain without starting a paint stroke')
        js("$('terrainTransferTarget').value='new';$('terrainTransferApply').click()")
        check("(()=>{const source=layers.find(l=>l.id===transferId),dest=layers[active];return dest.id!==transferId&&dest.terrain.coverage.some(v=>v>0)&&source.terrain.coverage.some(v=>v>0)&&source.terrain.coverage.some((v,k)=>v!==partialBefore[k])&&JSON.stringify(source.routes)===transferRoads&&scene.gl.getError()===0;})()",entry+' selected area moves while remaining island terrain and roads stay in place')
        js('undo()')
        check('sameTransferTerrain(layers.find(l=>l.id===transferId))',entry+' partial transfer undo restores every original cell')
        js("leaveFlatRegion();end();layers=[layer('Pinturas'),layer('Destino')];active=0;layers[0].planet.enabled=false;layers[1].planet.enabled=false;var transferPaint=ink(layers[0]).getContext('2d');transferPaint.fillStyle='#ff0000';transferPaint.fillRect(100,100,80,80);layers[0].c.getContext('2d').fillStyle='#0000ff';layers[0].c.getContext('2d').fillRect(200,100,80,80);textureDirty=true;render();$('terrainTransferSource').value=layers[0].id;$('terrainTransferSource').onchange();$('terrainTransferTarget').value=layers[1].id;$('terrainTransferPaint').checked=true;$('terrainSelectAll').click();$('terrainTransferApply').click();")
        check("layers[1].ink.getContext('2d').getImageData(120,120,1,1).data[0]===255&&layers[0].ink.getContext('2d').getImageData(120,120,1,1).data[3]===0&&layers[1].c.getContext('2d').getImageData(220,120,1,1).data[2]===255",entry+' optional raster paint moves exactly and clears the source')
        js('undo()')
        check("layers[0].ink.getContext('2d').getImageData(120,120,1,1).data[0]===255&&!layers[1].ink",entry+' undo restores free paint and images')
        (root/'terrain-transfer-preview.png').write_bytes(base64.b64decode(call('Page.captureScreenshot',{'format':'png'})['data']))
        js('dirty=false')
    assert not errors,errors
finally:
    if ws:ws.close()
    proc.terminate()
