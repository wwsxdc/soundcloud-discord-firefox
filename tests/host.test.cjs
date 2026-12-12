'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {activity,frame,decode,run}=require('../windows/host.cjs');
const {PassThrough}=require('node:stream');
const net=require('node:net');
const {once}=require('node:events');
test('only title/artist, no URLs, controls, or unexpected fields', ()=>{
  assert.deepEqual(activity({title:' Song\n ',artist:'Арт',url:'https://example.test'}),{type:2,details:'Song',state:'Арт',instance:false});
  assert.equal(activity({clear:true,title:'Song'}),null);
  assert.equal(activity({title:' '}),null);
});
test('native Message framing handles split packets and enforces size', ()=>{
  const p=new PassThrough(), output=[];
  decode(p,false,30,(_,m)=>output.push(m),()=>output.push('invalid'));
  const b=frame(undefined,{title:'abc'}); p.write(b.subarray(0,2));p.write(b.subarray(2));
  p.write(frame(undefined,{title:'a'.repeat(60)}));
  assert.deepEqual(output,[{title:'abc'},'invalid']);
});
test('mock Discord receives handshake, listening activity and clear', {timeout:3000}, async ()=>{
  const msgs=new PassThrough({objectMode:true}), input=new PassThrough();
  const server=net.createServer(s=>decode(s,true,8192,(op,m)=>{
    if (op===0) {msgs.write(m);s.write(frame(1,{evt:'READY'}));}
    else if (op===1) msgs.write(m.args.activity??{cleared:true});
  },()=>s.destroy()));
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  try {
    const get=()=>once(msgs,'data').then(([v])=>v);
    run('123456789012345678',input,()=>({host:'127.0.0.1',port:server.address().port}));
    let pending=get(); input.write(frame(undefined,{title:'Track',artist:'Artist'}));
    assert.deepEqual(await pending,{v:1,client_id:'123456789012345678'});
    assert.deepEqual(await get(),{type:2,details:'Track',state:'Artist',instance:false});
    pending=get();input.write(frame(undefined,{clear:true}));assert.deepEqual(await pending,{cleared:true});
  } finally {input.end();server.close();}
});

test('native bridge ignores extra fields, user links and missing metadata',()=>{
  assert.equal(activity({title:'https://example.net/private',artist:'Name'}),null);
  assert.equal(activity({title:'Song'}),null);
  assert.equal(activity({title:'Song',artist:'secret_token=x'}),null);
});
test('mock Discord confirms updates; identical heartbeats are deduplicated and stale presence expires',
  {timeout:3000}, async()=>{
  const input=new PassThrough(),statuses=[],updates=[];
  const cleared=new Promise((resolve,reject)=>{
    const server=net.createServer(s=>decode(s,true,8192,(op,m)=>{
      if(op===0) s.write(frame(1,{evt:'READY'}));
      if(op===1 && m.cmd==='SET_ACTIVITY'){
        updates.push(m.args.activity);
        s.write(frame(1,{cmd:'SET_ACTIVITY',nonce:m.nonce,evt:null,data:{user:'not forwarded'}}));
        if(m.args.activity===null) {server.close(); resolve();}
      }
    },()=>s.destroy()));
    server.on('error',reject);
    server.listen(0,'127.0.0.1',()=>{
      run('123456789012345678',input,()=>({host:'127.0.0.1',port:server.address().port}),
        m=>statuses.push(m),180);
      const packet=frame(undefined,{title:'Song',artist:'Artist'});
      input.write(packet); input.write(packet);
    });
  });
  try {
    await cleared;
    assert.deepEqual(statuses,[{status:'discord'},{status:'on'}]);
    assert.equal(updates.length,2);
    assert.equal(updates[1],null);
  } finally {input.end()}
});

test('Discord image rejection retries as a text-only activity',{timeout:3000}, async()=>{
  const input=new PassThrough(), updates=[], statuses=[];
  const image='https://i1.sndcdn.com/artworks-Abc123-t500x500.jpg';
  assert.equal(activity({title:'Song',artist:'Artist',artwork:image+'?x=1'}).assets,undefined);
  const server=net.createServer(s=>decode(s,true,8192,(op,m)=>{
    if(op===0) s.write(frame(1,{evt:'READY'}));
    if(op===1 && m.args.activity){
      updates.push(m.args.activity);
      s.write(frame(1,{cmd:'SET_ACTIVITY',nonce:m.nonce,evt:m.args.activity.assets?'ERROR':null}));
    }
  },()=>s.destroy()));
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  try {
    await new Promise(resolve=>{
      run('123456789012345678',input,()=>({host:'127.0.0.1',port:server.address().port}),
        m=>{statuses.push(m.status);if (m.status==='on') resolve();});
      input.write(frame(undefined,{title:'Song',artist:'Artist',artwork:image}));
    });
    assert.equal(updates[0].assets.large_image,image);
    assert.equal(updates[1].assets,undefined);
    assert.deepEqual(statuses,['discord','on']);
  } finally { input.end();server.close(); }
});
