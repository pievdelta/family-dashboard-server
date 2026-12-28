import assert from 'node:assert/strict';
import { setupAllergyExport } from '../allergy-export.js';

const users = () => [
  { id:'a', name:'Alex <A>', allergies:'Milk, Kiwi', safeFoods:'Rice, Chicken', privateField:'never include' },
  { id:'b', name:'Other', role:'PARENT' }
];
const app = {
  get(path, guard, handler) { this.view = handler; },
  post(path, guard, form, handler) { this.send = handler; }
};
setupAllergyExport(app, { users, port:3000 });
function call(body, ip='127.0.0.1', hostname='127.0.0.1', origin='http://' + hostname) {
  const req = { hostname, socket:{remoteAddress:ip}, protocol:'http', body,
    get: key => key === 'origin' ? origin : hostname, is: () => true };
  const res = { code:200, status(code){ this.code=code;return this; }, sendStatus(code){this.code=code;},
    attachment(){return this;}, type(){return this;}, send(data){this.data=data;} };
  (body ? app.send : app.view)(req,res);
  return res;
}
const lan = body => call(body,'192.168.1.8','192.168.1.4');
const selection = {id:'a',action:'download'};
assert.match(call().data,/Alex &#60;A&#62;/);
assert.doesNotMatch(lan().data,/Alex/);
assert.equal(lan(selection).code,403);
assert.equal(call(selection,'127.0.0.1','foreign.example').code,403);
assert.equal(call(selection,'127.0.0.1','localhost','https://foreign.example').code,403);
assert.equal(call({...selection,id:['a','missing']}).code,400);
assert.equal(call({...selection,id:[]}).code,400);
const party = JSON.parse(call(selection).data);
assert.deepEqual(party.people,[{id:'a',name:'Alex <A>',role:'kid',allergies:['Milk','Kiwi'],favoriteFoods:['Rice','Chicken']}]);
assert.equal(party.source,'io.loux.familydashboard');
assert.equal(party.format,1);
const share = () => call({...selection,action:'share'}).data.match(/<strong>(\d{12})<\/strong>/)[1];
const code = share();
assert.equal(lan({code:'wrong'}).code,403);
assert.deepEqual(JSON.parse(lan({code}).data).people,party.people);
assert.equal(lan({code}).code,403);
const locked = share();
for(let i=0;i<5;i++) assert.equal(lan({code:'wrong'}).code,403);
assert.equal(lan({code:locked}).code,403);
const expired = share();
const now = Date.now;
try {
  Date.now = () => now()+121000;
  assert.equal(lan({code:expired}).code,403);
} finally { Date.now = now; }
console.log('Party export selection, LAN restrictions, handoff and expiry passed');
