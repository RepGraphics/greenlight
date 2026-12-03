import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readSavedDiagnostics,removeSavedDiagnostic,saveDiagnosticReport,savedDiagnosticLimit} from '../../../desktop-v3/renderer/utils/saveddiagnostics'
import {webDiagnosticReport} from '../../../desktop-v3/renderer/utils/webdiagnostics'

function storageFixture(){
    const values=new Map<string,string>()
    return {
        get length(){return values.size},
        key:(index:number)=>Array.from(values.keys())[index]??null,
        getItem:(key:string)=>values.get(key)??null,
        setItem:(key:string,value:string)=>{values.set(key,value)},
        removeItem:(key:string)=>{values.delete(key)},
    }
}

test('saved diagnostics keep the latest five reports and remove only the chosen report',t=>{
    let timestamp=0
    t.mock.method(Date,'now',()=>++timestamp)
    const storage=storageFixture()
    storage.setItem('other-preferences','keep')
    for(let index=0;index<savedDiagnosticLimit+2;index++){
        saveDiagnosticReport(webDiagnosticReport([],'home','Failed','start-busy'),storage)
    }
    const reports=readSavedDiagnostics(storage)
    assert.deepEqual(reports.map(item=>item.savedAt),[7,6,5,4,3])
    assert.equal(storage.length,savedDiagnosticLimit+1)
    assert.equal(reports[0].report.attempts[0].reason,'start-busy')
    removeSavedDiagnostic(reports[0].id,storage)
    assert.deepEqual(readSavedDiagnostics(storage).map(item=>item.savedAt),[6,5,4,3])
    assert.equal(storage.getItem('other-preferences'),'keep')
})

test('a corrupt saved report does not prevent opening other reports',()=>{
    const storage=storageFixture()
    saveDiagnosticReport(webDiagnosticReport([],'cloud','Connected','',[],undefined,{resolution:720,bitrate:0,trigger:'start'}),storage)
    storage.setItem('greenlight.v3.saved-diagnostic.bad','invalid JSON')
    storage.setItem('greenlight.v3.saved-diagnostic.invalid-report',JSON.stringify({savedAt:1,report:'{}'}))
    const reports=readSavedDiagnostics(storage)
    assert.equal(reports.length,1)
    assert.deepEqual(reports[0].report.attempts[0].request,{resolution:720,bitrate:0,trigger:'start'})
})

test('a failed write retains existing reports',()=>{
    const storage=storageFixture()
    const report=webDiagnosticReport([],'home','Failed','start-unconfirmed')
    saveDiagnosticReport(report,storage)
    const before=readSavedDiagnostics(storage)
    storage.setItem=()=>{throw Error('Storage unavailable')}
    assert.throws(()=>saveDiagnosticReport(report,storage),/Storage unavailable/)
    assert.deepEqual(readSavedDiagnostics(storage),before)
})
