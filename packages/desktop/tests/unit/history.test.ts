import {test} from 'node:test'
import assert from 'node:assert/strict'
import {makeSessionRecord,filterHistory,historyTotals,historyCsv,readSessionHistory,addSession,clearSessionHistory} from '../../renderer/lib/sessionhistory'
const first=makeSessionRecord(1000,2000,62000,'home','ended',[],'classic')
const second=makeSessionRecord(2000,3000,33000,'cloud','failed',[])
test('the session date filter includes the cutoff and can be combined with other filters',()=>{
    assert.deepEqual(filterHistory([first,second],'all','all','all',2000),[second])
    assert.deepEqual(filterHistory([first,second],'home','all','all',2000),[])
    assert.deepEqual(filterHistory([first,second],'cloud','v3','failed',2000),[second])
})
test('session history filters engine, outcome and streaming type together',()=>{assert.deepEqual(filterHistory([first,second],'home','classic','ended'),[first]);assert.deepEqual(filterHistory([first,second],'home','v3','all'),[]);assert.deepEqual(historyTotals([first,second]),{count:2,durationSeconds:90,ended:1,failed:1,interrupted:0})})
test('CSV contains only allowed aggregate fields and UTC timestamps',()=>{const csv=historyCsv([first]);assert.ok(csv.includes('1970-01-01T00:00:01.000Z,classic,home,ended,60,,,,'));assert.equal(csv.split('\r\n').length,3)})
test('local history migrates V3 records and bounds stored entries',()=>{const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');const storage=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value),removeItem:(key:string)=>storage.delete(key)}});try{storage.set('greenlight.v3.session-history',JSON.stringify([{...first,engine:undefined,token:'secret'},{...second,startedAt:1e99}]));const records=readSessionHistory();assert.equal(records.length,1);assert.equal(records[0].engine,'v3');assert.equal('token' in records[0],false);for(let i=0;i<110;i++)addSession(first);assert.equal(readSessionHistory().length,100);assert.equal(clearSessionHistory(),true);assert.equal(readSessionHistory().length,0)}finally{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete (globalThis as any).localStorage}})
