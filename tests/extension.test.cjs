'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {join}=require('node:path');
const src=name=>fs.readFileSync(join(__dirname,'..','extension',name),'utf8');
const manifest=JSON.parse(src('manifest.json'));
const id=manifest.browser_specific_settings.gecko.id;
const extensionURL=file=>'moz-extension://test/'+file;
const popup={id,url:extensionURL('popup.html')};
const tick=()=>new Promise(r=>setImmediate(r));
function event(){
  let listener;
  return {addListener(f){listener=f}, fire(...args){return listener?.(...args)}};
}
function env(){
  const tab={id:5,url:'https://soundcloud.com/you/likes',incognito:false,audible:true};
  const page={onMessage:event(),onDisconnect:event(),disconnect(){}};
  const packets=[], hosts=[];
  const native={onMessage:event(),onDisconnect:event(),disconnect(){},postMessage(m){packets.push(structuredClone(m))}};
  const runtime={id,getURL:extensionURL,onMessage:event(),connectNative(name){hosts.push(name);return native}};
  const tabs={query:async()=>[tab],get:async()=>tab,connect:(t,opts)=>{
    assert.equal(t,tab.id);
    assert.equal(opts.frameId,0);
    return page;
  }};
  let now=0,timer;
  const action={setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{}};
  vm.runInNewContext(src('background.js'),{
    browser:{runtime,tabs,action}, Date:{now:()=>now}, setInterval:f=>(timer=f),clearInterval(){}
  });
  return {page,tab,packets,hosts,native,advance(ms){now+=ms;timer?.()},tabs,
      command:(m,s=popup)=>runtime.onMessage.fire(m,s)};
}
test('permissions stay scoped to SoundCloud and a single native bridge',()=>{
  assert.equal(id,'soundcloud-discord@local.invalid');
  assert.deepEqual(manifest.host_permissions,['https://soundcloud.com/*']);
  assert.deepEqual(manifest.content_scripts[0].matches,manifest.host_permissions);
  assert.deepEqual(manifest.permissions,['nativeMessaging']);
  assert.equal(manifest.incognito,'not_allowed');
});
test('only explicit popup consent can start; refuse private and off-site tabs',async()=>{
  const e=env();
  assert.equal(e.command('start',{id,url:e.tab.url}),undefined);
  e.tab.incognito=true;
  assert.equal((await e.command('start')).sharing,false);
  e.tab.incognito=false;
  e.tab.url='https://soundcloud.com.example.org/test';
  assert.equal((await e.command('start')).sharing,false);
  assert.equal(e.hosts.length,0);
});
test('play, heartbeat, ACK, pause, muted tab, stop and late callbacks',async()=>{
  const e=env(), send=v=>e.page.onMessage.fire(v), track={title:'Песня',artist:'Автор'};
  await e.command('start');
  assert.equal(e.hosts.length,0);
  await send({...track,url:'https://soundcloud.com/secret',token:'example'});
  assert.equal((await e.command('status')).status,'discord');
  e.native.onMessage.fire({status:'on'});
  assert.equal((await e.command('status')).status,'on');
  await send(track);
  await send({clear:true});
  await send({clear:true});
  assert.equal((await e.command('status')).status,'wait');
  e.tab.mutedInfo={muted:true};
  await send(track);
  assert.deepEqual(e.packets,[track,track,{clear:true}]);
  e.tab.mutedInfo.muted=false;
  await send(track);
  await e.command('stop');
  await send(track);
  e.native.onMessage.fire({status:'on'});
  assert.equal((await e.command('status')).status,'off');
  assert.deepEqual(e.hosts,['local.soundcloud_discord']);
  assert.deepEqual(e.packets.slice(3),[track,{clear:true}]);
});
test('clear on tab loss, heartbeat expiry and host disconnection',async()=>{
  for(const reason of ['tab','timeout','host']){
    const e=env();
    await e.command('start');
    await e.page.onMessage.fire({title:'OK',artist:'DJ'});
    if(reason==='tab') e.page.onDisconnect.fire();
    if(reason==='timeout') e.advance(15000);
    if(reason==='host') e.native.onDisconnect.fire();
    assert.equal((await e.command('status')).sharing,false);
    assert.deepEqual(e.packets.at(-1),{clear:true});
  }
});
test('late audible check cannot undo a pause',async()=>{
  const e=env();
  await e.command('start');
  let resolve;
  e.tabs.get=()=>new Promise(r=>{resolve=r});
  const old=e.page.onMessage.fire({title:'First',artist:'DJ'});
  await e.page.onMessage.fire({clear:true});
  resolve(e.tab);
  await old;
  assert.deepEqual(e.packets,[]);
});
test('SoundCloud player sends only title/artist, a 5s heartbeat and clear for private or paused tracks',async()=>{
  let now=0, sample, onHide;
  const window={addEventListener(_,f){onHide=f},removeEventListener(){}};
  window.top=window;
  const location=new URL('https://soundcloud.com/you/likes');
  const player={playing:true,private:false,href:'https://soundcloud.com/demo/public-song',
     querySelector(){return {textContent:'Test song'}}};
  const document={querySelector(q){
    if(q.startsWith('.playControls__play')) return player.playing;
    if(q.startsWith('.sc-label-private')) return player.private;
    if(q.startsWith('.playbackSoundBadge__titleLink')) return player;
    if(q.startsWith('.playbackSoundBadge__lightLink')) return {textContent:'Artist'};
  }};
  const runtime={onConnect:event(),id};
  const sent=[];
  vm.runInNewContext(src('player.js'),{window,location,document,navigator:{},URL,
    performance:{now:()=>now},setInterval:f=>(sample=f),clearInterval(){sample=null},
    browser:{runtime,extension:{inIncognitoContext:false}}});
  assert.equal(sample,undefined);
  runtime.onConnect.fire({name:'soundcloud-current-tab',sender:{id},onDisconnect:event(),
     postMessage(v){sent.push(structuredClone(v))},disconnect(){}});
  now=4000;sample();
  assert.equal(sent.length,1);
  now=5000;sample();
  const valid={title:'Test song',artist:'Artist'};
  assert.deepEqual(sent,[valid,valid]);
  player.playing=false;sample();
  assert.deepEqual(sent.at(-1),{clear:true});
  player.playing=true;player.private=true;sample();
  player.private=false;player.href+='?secret_token=s-example';sample();
  player.href='https://soundcloud.com/demo/private/s-key';sample();
  player.href='https://soundcloud.com.example.org/demo/track';sample();
  assert.equal(sent.length,3);
  onHide();
  await tick();
  assert.equal(sample,null);
});
