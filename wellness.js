// SPDX-License-Identifier: AGPL-3.0-or-later
// Scoped, opt-in companion pairing. The high-entropy one-time code never traverses
// the LAN API: a proof and an authenticated encrypted response are exchanged.
import crypto from 'node:crypto';

export const WELLNESS_PACKAGES = new Set(['com.csstechai.wellness', 'com.csstechai.wellness.treadmill']);
const ID = /^[a-z0-9_-]{1,100}$/;
const HEX = /^[a-f0-9]{64}$/;
const PURPOSE = 'family-dashboard/wellness/v1';
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const derive = (secret, purpose) => crypto.createHmac('sha256', Buffer.from(secret, 'hex')).update(PURPOSE + '/' + purpose).digest();
export const pairProof = (secret, pkg) => derive(secret, 'proof/' + pkg).toString('hex');
export function encryptPair(secret, pkg, payload) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', derive(secret, 'response/' + pkg), iv);
  cipher.setAAD(Buffer.from(PURPOSE + '/' + pkg));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return {version:1, iv:iv.toString('base64'), encrypted:encrypted.toString('base64')};
}
export function cleanRoster(people) {
  const unique = new Map();
  for (const p of people || []) {
    const id = String(p.memberId || p.id || ''), name = String(p.name || '').trim();
    if (ID.test(id) && name && name.length <= 60 && !unique.has(id)) unique.set(id, {id,name,colorHex:String(p.colorHex || '').slice(0,16)});
  }
  return [...unique.values()].slice(0,100);
}
export function setupWellness(app, {db,auth,rules,householdId,projectId,rulesSource,people,homeOnly,form,serverUrl,fetchConfig,now=Date.now}) {
  let pending = null, issuing = false;
  const root = db?.collection('households').doc(householdId);
  const roster = () => cleanRoster(people?.() || []);
  // Configuration edits restart the server. Retain records but revoke access if a
  // previously authorized member is no longer in the household roster.
  if (root && people) {
    (async()=>{
      const current=new Map(roster().map(p=>[p.id,p]));
      for (const d of (await root.collection('wellnessMembers').get()).docs) {
        const person=current.get(d.id);
        if (!person) await d.ref.set({active:false},{merge:true});
        else if (d.data().active!==false) await d.ref.set({...person,active:true},{merge:true});
      }
    })().catch(()=>{});
  }
  const ready = async () => {
    if (!root || !auth || !rules) return false;
    try {
      const source = (await rules.getFirestoreRuleset()).source || [];
      return source.length === 1 && source[0].content.trim() === rulesSource.trim();
    } catch { return false; }
  };
  const page = (body, res) => res.set('Cache-Control','no-store').type('html').send('<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Well Every Day integration</title><body><main><h1>Well Every Day integration</h1><p><a href="/setup">Back to Family Dashboard setup</a></p>'+body+'</main></body></html>');
  app.get('/setup/wellness', homeOnly, async (req,res) => {
    if (!await ready()) return page('<p>Publish the updated Family Dashboard security rules first. Check that you are not replacing custom rules you want to keep.</p><form method="post" action="/setup/rules"><button>Publish server security rules</button></form>',res);
    const members = roster();
    page('<p>Authorize only the people whose completed wellness sessions and schedule may be visible on this device. A shared treadmill is not a private sign-in.</p><form method="post" action="/setup/wellness/code"><label>App <select name="package"><option value="com.csstechai.wellness">Phone</option><option value="com.csstechai.wellness.treadmill">Treadmill</option></select></label><fieldset><legend>Authorized family members</legend>'+
      members.map(p => '<label><input type="checkbox" name="members" value="'+esc(p.id)+'"> '+esc(p.name)+'</label> ').join('')+
      '</fieldset><p>Optional: if automatic Firebase app registration fails, paste that app’s google-services.json below.</p><textarea name="config" rows="4"></textarea><p><button>Generate one-time connection code</button></p></form>',res);
  });
  app.post('/setup/wellness/code',homeOnly,form,async(req,res)=>{
    if (issuing) return res.status(409).send('A code is being created.');
    issuing=true;
    try {
    if (!await ready()) return res.status(409).send('Publish the current server rules first.');
    const pkg=String(req.body?.package||''), ids=[...new Set([req.body?.members||[]].flat().map(String))];
    const approved=roster().filter(p=>ids.includes(p.id));
    if (!WELLNESS_PACKAGES.has(pkg)||!ids.length||approved.length!==ids.length) return res.status(400).send('Pick a supported app and at least one family member.');
    pending=null;
      const firebase=await fetchConfig(pkg,String(req.body?.config||''));
      if (!firebase?.apiKey||firebase.projectId!==projectId||firebase.packageName!==pkg||!firebase.applicationId) return res.status(400).send('Firebase app configuration does not match this household and package.');
      const secret=crypto.randomBytes(32).toString('hex');
      pending={pkg,approved,firebase,secret,expires:now()+10*60*1000};
      return page('<p>Open Well Every Day → Settings → Connect Family Dashboard. Enter the server address and one-time code below. It expires in 10 minutes and is consumed once. Keep it private.</p><p>Server: <code>'+esc(serverUrl())+'</code></p><p>Code: <code>'+secret+'</code></p><p>Approved: '+approved.map(p=>esc(p.name)).join(', ')+'</p>',res);
    } catch {return res.status(503).send('Could not register the Firebase app. Add it in the existing project and paste its google-services.json on the setup page.');}
    finally {issuing=false;}
  });
  app.post('/api/pair/wellness',homeOnly,async(req,res)=>{
    res.set('Cache-Control','no-store');
    const p=pending, pkg=String(req.body?.package||''), proof=String(req.body?.proof||'');
    if (!p||now()>=p.expires||pkg!==p.pkg||!HEX.test(proof)||!crypto.timingSafeEqual(Buffer.from(proof,'hex'),Buffer.from(pairProof(p.secret,p.pkg),'hex'))) return res.status(401).json({error:'Invalid or expired pairing code'});
    // Consume synchronously before awaiting anything. A replay cannot obtain another token.
    pending=null;
    if (!await ready()) return res.status(409).json({error:'Security rules changed; generate a new code'});
    const deviceId='dev_'+crypto.randomBytes(9).toString('hex');
    const dev=root.collection('devices').doc(deviceId);
    try {
      const current=roster();
      if (p.approved.some(x=>!current.some(y=>y.id===x.id))) return res.status(409).json({error:'Family roster changed; generate a new code'});
      for(const person of p.approved) await root.collection('wellnessMembers').doc(person.id).set({...person,active:true},{merge:true});
      await dev.set({name:pkg.endsWith('.treadmill')?'Well Every Day treadmill':'Well Every Day phone',kind:pkg.endsWith('.treadmill')?'tv':'phone',integration:'wellness',members:p.approved.map(x=>x.id),pairedAt:now()});
      const token=await auth.createCustomToken(deviceId,{householdId,integration:'wellness'});
      return res.json(encryptPair(p.secret,p.pkg,{householdId,deviceId,token,firebase:p.firebase,members:p.approved}));
    } catch {await dev.delete().catch(()=>{});return res.status(503).json({error:'Pairing failed; generate a new code'});}
  });
}

// Calendar receives only explicitly shared, still-booked classes for active members.
// Titles are fixed by track; private history and other plan fields never enter the agenda.
export function wellnessEvents(rows,fmt,now=new Date()) {
  const titles={MINDFULNESS:'Meditation',TREADMILL:'Treadmill workout',MICROFORMER:'Microformer practice',STRENGTH:'Strength workout'};
  const event=[];
  for(const b of rows){
    if(!b || b.shareDashboard!==true || b.status!=='BOOKED' || !ID.test(b.memberKey||'') || !titles[b.track] ||
       !Number.isSafeInteger(b.start)||b.start<=0||!Number.isSafeInteger(b.end)||b.end<=b.start||b.end-b.start>180*60000||b.end<=now.getTime()||
       b.start>now.getTime()+90*86400000)continue;
    const start=new Date(b.start),iso=fmt.toNyIsoDate(start),wk=fmt.wkFmt.format(start).toUpperCase(),day=String(Number(iso.split('-')[2]));
    event.push({title:'Well Every Day: '+titles[b.track],location:'',description:'',startMs:b.start,endMs:b.end,
      isAllDay:false,sourceType:'wellness',isoDate:iso,monthHeader:fmt.monFullFmt.format(start).toUpperCase(),
      dayBadge:wk+' '+day,shortDate:fmt.monShortFmt.format(start).toUpperCase()+' '+day+' ('+wk+')',
      dateLabel:fmt.dateLblFmt.format(start),timeLabel:fmt.timeLblFmt.format(start),kind:'wellness',
      taskId:String(b.memberKey)+':'+String(b.id),memberKey:b.memberKey});
  }return event;
}
export function startWellnessCalendar(root,onError=()=>{}) {
  const byMember=new Map(),subscriptions=new Map();
  const stop=root.collection('wellnessMembers').onSnapshot(snap=>{
    const active=new Set(snap.docs.filter(d=>d.data().active===true).map(d=>d.id));
    for(const [id,unsub] of subscriptions)if(!active.has(id)){unsub();subscriptions.delete(id);byMember.delete(id);}
    for(const id of active)if(!subscriptions.has(id)){
      const unsub=root.collection('wellnessMembers').doc(id).collection('bookings').where('status','==','BOOKED').onSnapshot(data=>{
        byMember.set(id,data.docs.map(d=>({...d.data(),id:d.id,memberKey:id})));
      },()=>{byMember.delete(id);onError();});
      subscriptions.set(id,unsub);
    }
  },()=>{for(const unsub of subscriptions.values())unsub();subscriptions.clear();byMember.clear();onError();});
  return {rows:()=>[...byMember.values()].flat(),close:()=>{stop();for(const unsub of subscriptions.values())unsub();subscriptions.clear();byMember.clear();}};
}
