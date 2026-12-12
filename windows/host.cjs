'use strict';
const net = require('node:net');
const {randomUUID} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {publicArtwork} = require('../extension/artwork.js');
const frame = (header, obj) => {
  const b = Buffer.from(JSON.stringify(obj));
  const h = Buffer.alloc(header === undefined ? 4 : 8);
  if (header !== undefined) h.writeUInt32LE(header);
  h.writeUInt32LE(b.length, h.length - 4);
  return Buffer.concat([h,b]);
};
const decode = (stream, rpc, max, receive, invalid) => {
  let left = Buffer.alloc(0);
  stream.on('data', chunk => {
    left = Buffer.concat([left,chunk]);
    const header = rpc ? 8 : 4;
    while (left.length >= header) {
      const n = left.readUInt32LE(header-4);
      if (n > max) { invalid(); return; }
      if (left.length < header+n) return;
      const code = rpc ? left.readUInt32LE(0) : undefined;
      let obj;
      try { obj=JSON.parse(left.toString('utf8',header,header+n)); }
      catch { invalid(); return; }
      left=left.subarray(header+n);
      receive(code,obj);
    }
  });
};
const clean = value => {
  if (typeof value !== 'string' || /https?:\/\/|secret[_-]?token\s*=/i.test(value)) return '';
  return [...value.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '').trim()].slice(0,100).join('');
};
const activity = v => {
  const details = clean(v?.title);
  const state = clean(v?.artist);
  const artwork = publicArtwork(v?.artwork);
  return details && state && v.clear !== true ? {type:2, details, state, instance:false,
    ...(artwork ? {assets:{large_image:artwork}} : {})} : null;
};

// The extension receives only a short connection status. Never return or log Discord account data.
function run(id, input=process.stdin, socketAt=i=>'\\\\?\\pipe\\discord-ipc-'+i,
             notify=()=>{}, ttl=14000) {
  let sock, ready=false, sent, desired=null, validUntil=0, attempt=0, stopping=false;
  let pendingNonce, status, withoutArtwork;
  const report = next => {
    if (status !== next && desired && !stopping) {
      status = next;
      notify({status: next});
    }
  };
  const sync = () => {
    const fullKey=JSON.stringify(desired);
    const outgoing=desired?.assets && withoutArtwork===fullKey
      ? Object.fromEntries(Object.entries(desired).filter(([field])=>field!=='assets')) : desired;
    const key=JSON.stringify(outgoing);
    if (!ready || sent===key || !sock?.writable) return;
    sent=key;
    pendingNonce=randomUUID();
    sock.write(frame(1,{cmd:'SET_ACTIVITY',args:{pid:process.pid,activity:outgoing},nonce:pendingNonce}));
  };
  const connect = () => {
    if (stopping || sock || !desired) return;
    const s = net.createConnection(socketAt(attempt++%10));
    sock=s;
    s.on('error',()=>s.destroy());
    s.on('close',()=>{
      if (sock!==s) return;
      if (ready) report('discord');
      sock=null; ready=false; sent=undefined; pendingNonce=undefined;
    });
    s.setTimeout(3000,()=>s.destroy());
    s.on('connect',()=>s.write(frame(0,{v:1,client_id:id})));
    decode(s,true,1024*1024,(code,m)=>{
      if (sock!==s || stopping) return;
      if (code===3) s.write(frame(4,m));
      if (code===2) { if (!ready) report('rejected'); s.destroy(); }
      if (code!==1) return;
      if (m?.evt==='READY') { ready=true; s.setTimeout(0); sync(); }
      if (m?.cmd==='SET_ACTIVITY' && pendingNonce && m.nonce===pendingNonce) {
        if (m.evt==='ERROR' && desired?.assets && withoutArtwork!==JSON.stringify(desired)) {
          withoutArtwork=JSON.stringify(desired); sync(); return;
        }
        report(m.evt==='ERROR' ? 'rejected' : 'on');
      }
    },()=>s.destroy());
  };
  const stop = () => {
    if (stopping) return;
    stopping=true; desired=null; sync();
    clearInterval(timer); input.pause();
    if (sock) { const s=sock; s.end(); const force=setTimeout(()=>s.destroy(),400); force.unref(); }
  };
  const timer = setInterval(()=>{
    if (desired && Date.now()>validUntil) { desired=null; status=undefined; sync(); }
    connect();
  },350);
  decode(input,false,8192,(_,msg)=>{
    if (stopping) return;
    const next=activity(msg);
    if (JSON.stringify(desired)!==JSON.stringify(next)) {
      desired=next; withoutArtwork=undefined;
      if (!next) status=undefined;
      else report('discord');
    }
    validUntil=Date.now()+ttl;
    connect(); sync();
  },stop);
  input.on('end',stop); input.on('error',stop);
}
if (require.main===module) {
  try {
    const id=readFileSync(join(__dirname,'app-id.txt'),'utf8').trim();
    if (!/^\d{17,20}$/.test(id)) throw Error('Invalid public Application ID');
    // When Firefox closes its pipe there is no further status to deliver.
    process.stdout.on('error',()=>process.exit(0));
    run(id,process.stdin,undefined,msg=>process.stdout.write(frame(undefined,msg)));
  } catch(e) { process.stderr.write(e.message+'\n'); process.exitCode=1; }
}
module.exports={activity, frame, decode, run};
