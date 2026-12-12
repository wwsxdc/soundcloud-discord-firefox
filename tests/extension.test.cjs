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
  vm.runInNewContext(src('artwork.js') + '\n' + src('background.js'),{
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
test('SoundCloud player sends metadata, valid cover, heartbeat and clears private or paused tracks',async()=>{
  let now=0, sample, onHide;
  const window={addEventListener(_,f){onHide=f},removeEventListener(){}};
  window.top=window;
  const location=new URL('https://soundcloud.com/you/likes');
  const player={playing:true,private:false,href:'https://soundcloud.com/demo/public-song',
     querySelector(){return {textContent:'Test song'}},
     closest(){return {querySelector:()=>({currentSrc:this.artwork})}}};
  const document={querySelector(q){
    if(q.startsWith('.playControls__play')) return player.playing;
    if(q.startsWith('.sc-label-private')) return player.private;
    if(q.startsWith('.playbackSoundBadge__titleLink')) return player;
    if(q.startsWith('.playbackSoundBadge__lightLink')) return {textContent:'Artist'};
  }};
  const runtime={onConnect:event(),id};
  const sent=[];
  vm.runInNewContext(src('artwork.js') + '\n' + src('player.js'),{window,location,document,navigator:{},URL,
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
  player.artwork='https://i1.sndcdn.com/artworks-public-t500x500.jpg';sample();
  assert.deepEqual(sent.at(-1),{...valid,artwork:player.artwork});
  player.playing=false;sample();
  assert.deepEqual(sent.at(-1),{clear:true});
  player.playing=true;player.private=true;sample();
  player.private=false;player.href+='?secret_token=s-example';sample();
  player.href='https://soundcloud.com/demo/private/s-key';sample();
  player.href='https://soundcloud.com.example.org/demo/track';sample();
  assert.equal(sent.length,4);
  onHide();
  await tick();
  assert.equal(sample,null);
});

test('only public cover artwork is forwarded; missing or signed artwork is omitted',async()=>{
  const e=env();
  await e.command('start');
  const t={title:'Song',artist:'Artist'}, artwork='https://i1.sndcdn.com/artworks-Abc123-t500x500.jpg';
  await e.page.onMessage.fire({...t,artwork});
  await e.page.onMessage.fire({...t,artwork:artwork+'?secret_token=outside'});
  await e.page.onMessage.fire({...t,artwork:'https://i1.sndcdn.com.evil.example/artworks-x.jpg'});
  assert.deepEqual(e.packets,[{...t,artwork},{...t},{...t}]);
});

test('SoundCloud inline art, matched Media Session, stale cover, unavailable art, and text fallback',()=>{
  const track={title:'New song',artist:'Artist'};
  const art='https://i1.sndcdn.com/artworks-123-demo-large.jpg';
  let sample,inline=true;
  const window={addEventListener(){},removeEventListener(){}};
  window.top=window;
  const link={
    href:'https://soundcloud.com/artist/new-song',
    querySelector(){return {textContent:track.title}},
    closest(){return {querySelector:s=>inline && s==='.playbackSoundBadge__avatar .sc-artwork'
      ? {style:{backgroundImage:'url("'+art+'")'}} : null}}
  };
  const runtime={onConnect:event(),id};
  const media={...track,artwork:[{src:art}]};
  const document={querySelector(q){
    if(q.startsWith('.playControls__play')) return true;
    if(q.startsWith('.playbackSoundBadge__titleLink')) return link;
    if(q.startsWith('.playbackSoundBadge__lightLink')) return {textContent:track.artist};
  }};
  const sent=[];
  vm.runInNewContext(src('artwork.js')+'\n'+src('player.js'),{
    window,location:new URL('https://soundcloud.com/'),document,URL,
    navigator:{mediaSession:{metadata:media}},performance:{now:()=>0},
    browser:{runtime,extension:{inIncognitoContext:false}},setInterval:f=>(sample=f),clearInterval(){}
  });
  media.title='Earlier song';
  runtime.onConnect.fire({name:'soundcloud-current-tab',sender:{id},onDisconnect:event(),
    postMessage:m=>sent.push(structuredClone(m))});
  assert.deepEqual(sent.at(-1),{...track,artwork:art});
  inline=false;sample();
  assert.deepEqual(sent.at(-1),track);
  media.title=track.title;sample();
  assert.deepEqual(sent.at(-1),{...track,artwork:art});
  Object.defineProperty(media,'artwork',{get(){throw Error('Unavailable')}});
  sample();
  assert.deepEqual(sent.at(-1),track);
});
test('popup discloses cover URL, and only valid bare HTTPS artwork URLs can reach Discord',()=>{
  assert.match(src('_locales/ru/messages.json'),/ссылка на обложку/);
  assert.match(src('_locales/en/messages.json'),/cover image URL/);
  const {publicArtwork}=require('../extension/artwork.js');
  const art='https://i1.sndcdn.com/artworks-xyz-t500x500.jpg';
  assert.equal(publicArtwork(art),art);
  for(const bad of [art+'?secret_token=x',art+'#key',art.replace('https','http'),
      art.replace('i1.','other.'),art.replace('i1.','alice@i1.'),art.replace('artworks-','avatars-'),
      'data:image/png;base64,NA==','file:///cover.jpg',null,42]){
    assert.equal(publicArtwork(bad),'');
  }
});

test('release permissions, identity, locale parity and disclosure cover both builds',()=>{
  const gecko=manifest.browser_specific_settings.gecko;
  assert.equal(gecko.id,'soundcloud-discord@local.invalid');
  assert.equal(gecko.strict_min_version,'142.0');
  assert.deepEqual(gecko.data_collection_permissions.required,['websiteContent','websiteActivity']);
  assert.deepEqual(manifest.background.scripts,['artwork.js','background.js']);
  assert.deepEqual(manifest.content_scripts[0].js,['artwork.js','player.js']);
  assert.equal(manifest.content_scripts[0].all_frames,false);
  assert.equal(manifest.default_locale,'en');
  const native=fs.readFileSync(join(__dirname,'..','windows','register.ps1'),'utf8');
  assert.ok(native.includes("@('"+gecko.id+"')"));
  const catalog=lang=>JSON.parse(src('_locales/'+lang+'/messages.json'));
  assert.deepEqual(Object.keys(catalog('en')).sort(),Object.keys(catalog('ru')).sort());
  for(const lang of ['en','ru']){
    const dict=catalog(lang);
    for(const entry of src('popup.html').matchAll(/data-message="(\w+)"/g)) assert.ok(dict[entry[1]].message);
    for(const key of ['start','stop','off','connecting','wait','on','discord','rejected','host','reload','unavailable','unreachable']) {
      assert.ok(dict[key].message);
    }
    assert.ok(dict.addonDescription.message.length<=132);
    assert.ok(dict.privacy.message.includes('Discord'));
    assert.ok(dict.needsHelper.message.includes('Windows'));
  }
});
test('popup honors Stop during a pending poll; stale status cannot reactivate it',async()=>{
  const dict=JSON.parse(src('_locales/en/messages.json'));
  const elements={'#status':{},'#toggle':{dataset:{},addEventListener(_,fn){this.clicked=fn}}};
  const commandLog=[];
  let poll,done;
  const browser={i18n:{getMessage:key=>dict[key].message},runtime:{sendMessage(cmd){
    commandLog.push(cmd);
    if(commandLog.length===2) return new Promise(resolve=>{done=resolve});
    return Promise.resolve({sharing:cmd!=='stop',available:true,status:cmd==='stop'?'off':'on'});
  }}};
  const document={documentElement:{},querySelectorAll:()=>[],querySelector:s=>elements[s]};
  vm.runInNewContext(src('popup.js'),{document,browser,setInterval:f=>{poll=f}});
  await tick();
  const old=poll();
  await elements['#toggle'].clicked();
  done({sharing:true,available:true,status:'on'});
  await old;
  assert.deepEqual(commandLog,['status','status','stop']);
  assert.equal(elements['#toggle'].textContent,'Share on Discord');
  assert.equal(elements['#toggle'].disabled,false);
  assert.equal(elements['#status'].textContent,dict.off.message);
});
