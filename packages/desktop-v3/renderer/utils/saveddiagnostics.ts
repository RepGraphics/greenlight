import {parseDiagnostics} from '../../../desktop/renderer/lib/diagnosticsimport'
import type {webDiagnosticReport} from './webdiagnostics'

const prefix='greenlight.v3.saved-diagnostic.'
export const savedDiagnosticLimit=5
type DiagnosticStorage=Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>
type SavedDiagnostic={id:string;savedAt:number;report:ReturnType<typeof parseDiagnostics>}

function entries(storage:DiagnosticStorage):SavedDiagnostic[]{
    const reports:SavedDiagnostic[]=[]
    for(let index=0;index<storage.length;index++){
        const key=storage.key(index)
        if(!key?.startsWith(prefix))continue
        try{
            const value=JSON.parse(storage.getItem(key)??'null')
            if(!Number.isSafeInteger(value?.savedAt)||value.savedAt<0||value.savedAt>8.64e15||typeof value.report!=='string')continue
            reports.push({id:key.slice(prefix.length),savedAt:value.savedAt,report:parseDiagnostics(value.report)})
        }catch{
            // A corrupt record should not hide the other reports.
        }
    }
    return reports.sort((a,b)=>b.savedAt-a.savedAt||b.id.localeCompare(a.id))
}

export function readSavedDiagnostics(storage:DiagnosticStorage=localStorage){
    return entries(storage).slice(0,savedDiagnosticLimit)
}

export function saveDiagnosticReport(report:ReturnType<typeof webDiagnosticReport>,storage:DiagnosticStorage=localStorage){
    const id=crypto.randomUUID()
    storage.setItem(prefix+id,JSON.stringify({savedAt:Date.now(),report:JSON.stringify(report)}))
    for(const old of entries(storage).slice(savedDiagnosticLimit))storage.removeItem(prefix+old.id)
}

export function removeSavedDiagnostic(id:string,storage:DiagnosticStorage=localStorage){
    storage.removeItem(prefix+id)
}
