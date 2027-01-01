// Test registration scope, one-time proof, and authenticated response with fictional data.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { setupWellness, pairProof, cleanRoster, wellnessEvents } from '../wellness.js';
const routes=new Map(), writes=new Map(), claims=[];
const app={get:(p,...h)=>routes.set('GET '+p,h.at(-1)),post:(p,...h)=>routes.set('POST '+p,h.at(-1))};
const ref = p => ({collection:n=>ref(p+'/'+n),doc:n=>ref(p+'/'+n),set:async v=>writes.set(p,v),delete:async()=>writes.delete(p)});
let published='rules v1', time=0;
setupWellness(app,{db:{collection:n=>ref(n)},auth:{createCustomToken:async (uid,c)=>{claims.push(c);return 'test-token';}},rules:{getFirestoreRuleset:async()=>({source:[{content:published}]})},householdId:'fictional-family',projectId:'test-project',rulesSource:'rules v1',people:()=>[{id:'alex',name:'Alex'},{id:'mira',name:'Mira'}],homeOnly:()=>{},form:()=>{},serverUrl:()=>'http://192.168.0.50:3000',now:()=>time,fetchConfig:async (pkg)=>({apiKey:'test-key',applicationId:'test-app',packageName:pkg,projectId:'test-project'})});
async function call(method,path,body={}) {
  const out={code:200,value:null},res={status:n=>{out.code=n;return res},set:()=>res,type:()=>res,send:v=>{out.value=v;return res},json:v=>{out.value=v;return res}};
  await routes.get(method+' '+path)({body},res);return out;
}
const pkg='com.csstechai.wellness.treadmill';
assert.equal(cleanRoster([{id:'x',name:'X'},{id:'x',name:'Duplicate'},{id:'../x',name:'Bad'}]).length,1);
assert.equal((await call('POST','/setup/wellness/code',{package:'unauthorized',members:'alex'})).code,400);
assert.equal((await call('POST','/setup/wellness/code',{package:pkg,members:'not-member'})).code,400);
published='old';assert.equal((await call('POST','/setup/wellness/code',{package:pkg,members:'alex'})).code,409);published='rules v1';
const code=(await call('POST','/setup/wellness/code',{package:pkg,members:'alex'})).value.match(/<code>([a-f0-9]{64})<\/code>/)[1];
assert.equal((await call('POST','/api/pair/wellness',{package:pkg,proof:'0'.repeat(64)})).code,401);
assert.equal((await call('POST','/api/pair/wellness',{package:'com.csstechai.wellness',proof:pairProof(code,pkg)})).code,401);
const result=await call('POST','/api/pair/wellness',{package:pkg,proof:pairProof(code,pkg)});
assert.equal(result.code,200);
assert.ok(!JSON.stringify(result.value).includes('test-token'));
const key=crypto.createHmac('sha256',Buffer.from(code,'hex')).update('family-dashboard/wellness/v1/response/'+pkg).digest();
const enc=Buffer.from(result.value.encrypted,'base64'), decipher=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(result.value.iv,'base64'));
decipher.setAAD(Buffer.from('family-dashboard/wellness/v1/'+pkg));decipher.setAuthTag(enc.subarray(-16));
const payload=JSON.parse(Buffer.concat([decipher.update(enc.subarray(0,-16)),decipher.final()]));
assert.equal(payload.token,'test-token');assert.deepEqual(payload.members.map(x=>x.id),['alex']);
assert.deepEqual(claims,[{householdId:'fictional-family',integration:'wellness'}]);
assert.deepEqual(writes.get('households/fictional-family/devices/'+payload.deviceId).members,['alex']);
assert.equal((await call('POST','/api/pair/wellness',{package:pkg,proof:pairProof(code,pkg)})).code,401);
const expired=(await call('POST','/setup/wellness/code',{package:pkg,members:'mira'})).value.match(/<code>([a-f0-9]{64})<\/code>/)[1];
time+=600000;assert.equal((await call('POST','/api/pair/wellness',{package:pkg,proof:pairProof(expired,pkg)})).code,401);
console.log('Wellness pairing scope, authenticated response, expiry, replay, and rules gate passed.');

const fmt={toNyIsoDate:d=>d.toISOString().slice(0,10),wkFmt:new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone:'UTC'}),monShortFmt:new Intl.DateTimeFormat('en-US',{month:'short',timeZone:'UTC'}),monFullFmt:new Intl.DateTimeFormat('en-US',{month:'long',timeZone:'UTC'}),dateLblFmt:new Intl.DateTimeFormat('en-US',{day:'numeric',month:'short',timeZone:'UTC'}),timeLblFmt:new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone:'UTC'})};
const b={id:'b1',memberKey:'alex',track:'STRENGTH',shareDashboard:true,status:'BOOKED',start:1730000000000,end:1730000600000};
const events=wellnessEvents([b,{...b,id:'private',shareDashboard:false},{...b,id:'cancelled',status:'CANCELED'}],fmt,new Date(1729999999000));
assert.equal(events.length,1);assert.equal(events[0].endMs,b.end);assert.equal(events[0].memberKey,'alex');assert.equal(events[0].title,'Well Every Day: Strength workout');
console.log('Calendar explicitly shared booking filter passed.');
