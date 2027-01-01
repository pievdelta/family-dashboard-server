// Run against an isolated Firestore emulator, never a real Firebase project.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,collection,getDoc,getDocs,setDoc,updateDoc,deleteDoc,serverTimestamp} from 'firebase/firestore';
const projectId='demo-wellness';
const env=await initializeTestEnvironment({projectId,firestore:{rules:readFileSync(process.env.WELL_RULES,'utf8')}});
try {
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async context=>{
   const db=context.firestore();
   for(const [p,d] of Object.entries({
     'households/family':{name:'Test household'},
     'households/family/devices/core':{name:'Core'},
     'households/family/devices/phone':{name:'Phone',integration:'wellness',members:['alex']},
     'households/family/devices/console':{name:'Console',integration:'wellness',members:['alex','mira']},
     'households/family/wellnessMembers/alex':{id:'alex',name:'Alex',active:true},
     'households/family/wellnessMembers/mira':{id:'mira',name:'Mira',active:true},
     'households/family/chores/example':{title:'Test'},
     'households/another/wellnessMembers/alex':{id:'alex',name:'Other',active:true},
   })) await setDoc(doc(db,p),d);
 });
 const core=env.authenticatedContext('core',{householdId:'family'}).firestore();
 const phone=env.authenticatedContext('phone',{householdId:'family',integration:'wellness'}).firestore();
 const treadmill=env.authenticatedContext('console',{householdId:'family',integration:'wellness'}).firestore();
 const wrong=env.authenticatedContext('phone',{householdId:'family'}).firestore();
 const anonymous=env.unauthenticatedContext().firestore();
 const base='households/family/wellnessMembers/';
 const session={id:'session-a',person:'fd:alex',track:'MINDFULNESS',energy:'GENTLE',equipment:'BODYWEIGHT',minutes:10,bell:0,sound:'SILENCE',voice:false,practice:'TIMER',at:1730000000000,day:'2024-10-27',syncedAt:serverTimestamp()};
 await assertSucceeds(getDoc(doc(core,'households/family/chores/example')));
 await assertFails(getDoc(doc(phone,'households/family/chores/example')));
 await assertFails(getDoc(doc(wrong,'households/family/chores/example')));
 await assertFails(getDoc(doc(phone,'households/family/config/dashboard')));
 await assertFails(getDocs(collection(phone,'households/family/devices')));
 await assertFails(getDoc(doc(phone,'households/another/wellnessMembers/alex')));
 await assertFails(getDoc(doc(anonymous,base+'alex')));
 await assertFails(getDoc(doc(core,base+'alex')));
 await assertSucceeds(getDoc(doc(phone,base+'alex')));
 await assertFails(getDoc(doc(phone,base+'mira')));
 await assertSucceeds(getDoc(doc(treadmill,base+'mira')));
 await assertFails(setDoc(doc(phone,base+'mira/sessions/session-a'),{...session,person:'fd:mira'}));
 await assertSucceeds(setDoc(doc(phone,base+'alex/sessions/session-a'),session));
 for(const tone of ['HZ_174','HZ_285','HZ_396','HZ_417','HZ_432','HZ_528','HZ_639','HZ_741','HZ_852','HZ_963']) await assertSucceeds(setDoc(doc(phone,base+'alex/sessions/'+tone),{...session,id:tone,sound:tone}));
 await assertFails(setDoc(doc(phone,base+'alex/sessions/bad-tone'),{...session,id:'bad-tone',sound:'HZ_999999'}));
 const snap=await assertSucceeds(getDoc(doc(treadmill,base+'alex/sessions/session-a')));
 assert.equal(snap.data().minutes,10);
 await assertSucceeds(getDocs(collection(treadmill,base+'alex/sessions')));
 await assertFails(updateDoc(doc(treadmill,base+'alex/sessions/session-a'),{minutes:99}));
 await assertFails(deleteDoc(doc(treadmill,base+'alex/sessions/session-a')));
 await assertFails(setDoc(doc(phone,base+'alex/sessions/invalid'),{...session,id:'invalid',minutes:999}));
 const booking={id:'booking-a',person:'fd:alex',track:'STRENGTH',energy:'GENTLE',equipment:'BODYWEIGHT',minutes:10,bell:0,sound:'SILENCE',voice:false,practice:'TIMER',start:1730000000000,end:1730000600000,status:'BOOKED',shareDashboard:true,syncedAt:serverTimestamp()};
 const bookingDoc=base+'alex/bookings/booking-a';
 await assertSucceeds(setDoc(doc(phone,bookingDoc),booking));
 await assertSucceeds(getDoc(doc(treadmill,bookingDoc)));
 await assertFails(getDoc(doc(core,bookingDoc)));
 await assertFails(updateDoc(doc(treadmill,bookingDoc),{end:1730000700000,syncedAt:serverTimestamp()}));
 await assertFails(updateDoc(doc(treadmill,bookingDoc),{shareDashboard:false,syncedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(doc(treadmill,bookingDoc),{status:'MISSED',syncedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(doc(phone,bookingDoc),{status:'COMPLETED',syncedAt:serverTimestamp()}));
 await assertFails(updateDoc(doc(treadmill,bookingDoc),{status:'BOOKED',syncedAt:serverTimestamp()}));
 await assertFails(deleteDoc(doc(treadmill,bookingDoc)));
 await env.withSecurityRulesDisabled(async c=>updateDoc(doc(c.firestore(),base+'mira'),{active:false}));
 await assertFails(getDoc(doc(treadmill,base+'mira')));
 await assertSucceeds(deleteDoc(doc(core,'households/family/devices/phone')));
 await assertFails(getDoc(doc(phone,base+'alex/sessions/session-a')));
 console.log('Live Firestore rules: scoped reads, valid create, immutable session, cross-household denial, revocation passed');
} finally {await env.cleanup();}
