import {useEffect, useRef, useState} from 'react'
import Head from 'next/head'
import {Download, Film, Image as ImageIcon, Images, ListChecks, Search, Trash2, X} from 'lucide-react'
import {
    captureLimitBytes, captureLimitCount, captureName, deleteCapture, deleteCaptures, filterCaptures,
    getCapture, listCaptures, renameCapture, visibleCaptureSelection, type Capture, type CaptureInfo, type CaptureSort,
} from '../../../desktop/renderer/lib/capturelibrary'
import {recordingLimitBytes} from '../../../desktop/renderer/lib/streamrecording'
import DashboardLayout from '../components/dashboardlayout'
import {useAuth} from '../contexts/AuthContext'
import {saveWebFile} from '../utils/savefile'
import {resizeLocalArtwork} from '../utils/localart'

const secondary='v3-button v3-button-secondary'
const dateFormat=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'})
const storageSize=(bytes:number)=>bytes>=1048576?(bytes/1048576).toFixed(1)+' MiB':Math.ceil(bytes/1024)+' KiB'

function CaptureThumbnail({id, kind}: Pick<CaptureInfo, 'id' | 'kind'>) {
    const thumbnail = useRef<HTMLSpanElement>(null)
    const [source, setSource] = useState<string>()
    const Icon = kind === 'screenshot' ? ImageIcon : Film

    useEffect(() => {
        if (kind !== 'screenshot' || !thumbnail.current) return
        let cancelled = false
        const load = async () => {
            try {
                const capture = await getCapture(id)
                if (cancelled || capture?.kind !== 'screenshot' || capture.blob.type !== 'image/png') return
                const image = await resizeLocalArtwork(capture.blob, 224, 126, 56000)
                if (!cancelled) setSource(image)
            } catch {
                // Keep the screenshot icon when the stored image cannot be decoded.
            }
        }
        let observer: IntersectionObserver | undefined
        if (typeof IntersectionObserver === 'undefined') {
            void load()
        } else {
            observer = new IntersectionObserver(entries => {
                if (!entries.some(entry => entry.isIntersecting)) return
                observer?.disconnect()
                void load()
            }, {rootMargin: '160px'})
            observer.observe(thumbnail.current)
        }
        return () => {
            cancelled = true
            observer?.disconnect()
        }
    }, [id, kind])

    return <span ref={thumbnail} className="v3-capture-thumbnail" aria-hidden="true">
        {source ? <img src={source} alt="" decoding="async" onError={() => setSource(undefined)}/> : <Icon size={22}/>}
    </span>
}

function CaptureDialog({capture,onClose,onRename,onDelete}:{capture:Capture;onClose:()=>void;onRename:(name:string)=>void;onDelete:()=>void}){
    const dialog=useRef<HTMLDialogElement>(null)
    const pending=useRef(false)
    const mounted=useRef(false)
    const [url,setUrl]=useState('')
    const [busy,setBusy]=useState(false)
    const [edit,setEdit]=useState<'rename'|'delete'|null>(null)
    const [draft,setDraft]=useState(capture.name)
    const [error,setError]=useState('')
    useEffect(()=>{
        mounted.current=true
        const element=dialog.current
        const mediaUrl=URL.createObjectURL(capture.blob)
        setUrl(mediaUrl)
        element?.showModal()
        return()=>{
            mounted.current=false
            if(element?.open)element.close()
            URL.revokeObjectURL(mediaUrl)
        }
    },[capture.blob])

    const apply=async()=>{
        if(pending.current||!edit)return
        const name=edit==='rename'?captureName(draft,capture.kind):null
        if(edit==='rename'&&!name){setError('Enter a valid file name up to 80 characters.');return}
        pending.current=true
        setBusy(true)
        setError('')
        try{
            if(edit==='delete'){
                await deleteCapture(capture.id)
                if(mounted.current)onDelete()
            }else if(name){
                await renameCapture(capture.id,name)
                if(mounted.current){onRename(name);setEdit(null)}
            }
        }catch{
            if(mounted.current)setError(edit==='delete'?'StreamCloud couldn’t delete this capture.':'StreamCloud couldn’t rename this capture.')
        }finally{
            pending.current=false
            if(mounted.current)setBusy(false)
        }
    }
    const close=()=>{if(!pending.current)onClose()}
    return <dialog ref={dialog} className="v3-capture-dialog" aria-labelledby="capture-title" onCancel={event=>{event.preventDefault();close()}}>
        <header className="v3-activity-heading">
            <div><h2 id="capture-title">{capture.name}</h2><p>{capture.kind==='screenshot'?'Screenshot':'Clip'} · {dateFormat.format(capture.createdAt)} · {storageSize(capture.size)}</p></div>
            <button type="button" className={`${secondary} v3-icon-button`} aria-label="Close capture" disabled={busy} onClick={close}><X size={20} aria-hidden="true"/></button>
        </header>
        {url&&<div className="v3-capture-dialog-media">
            {capture.kind==='screenshot'?<img src={url} alt="Game screenshot"/>:<video src={url} controls playsInline preload="metadata" aria-label="Game clip"/>}
        </div>}
        <div className="v3-actions">
            <button type="button" className="v3-button v3-button-primary" disabled={busy} onClick={async()=>{
                if(pending.current)return
                pending.current=true
                setBusy(true)
                setError('')
                try{await saveWebFile(capture.blob,capture.name)}
                catch{if(mounted.current)setError('StreamCloud couldn’t save this capture.')}
                finally{pending.current=false;if(mounted.current)setBusy(false)}
            }}><Download size={16} aria-hidden="true"/> Download</button>
            <button type="button" className={secondary} disabled={busy} onClick={()=>{setEdit('rename');setDraft(capture.name);setError('')}}>Rename</button>
            <button type="button" className={secondary} disabled={busy} onClick={()=>{setEdit('delete');setError('')}}>Delete</button>
        </div>
        {edit==='rename'&&<form className="v3-capture-edit" onSubmit={event=>{event.preventDefault();void apply()}}>
            <div className="v3-setting"><label htmlFor="capture-file-name">File name</label><input id="capture-file-name" className="v3-field" value={draft} maxLength={85} disabled={busy} onChange={event=>setDraft(event.target.value)}/></div>
            <div className="v3-actions"><button type="submit" className="v3-button v3-button-primary" disabled={busy}>Save name</button><button type="button" className={secondary} disabled={busy} onClick={()=>{setEdit(null);setError('')}}>Cancel</button></div>
        </form>}
        {edit==='delete'&&<div className="v3-capture-edit">
            <p>Delete this capture from the library?</p>
            <div className="v3-actions"><button type="button" className={secondary} disabled={busy} onClick={()=>void apply()}>Delete capture</button><button type="button" className={secondary} disabled={busy} onClick={()=>{setEdit(null);setError('')}}>Cancel</button></div>
        </div>}
        {error&&<p role="alert">{error}</p>}
    </dialog>
}

export default function CapturesPage(){
    const {desktop}=useAuth()
    const [entries,setEntries]=useState<CaptureInfo[]>([])
    const [loading,setLoading]=useState(true)
    const [opening,setOpening]=useState(false)
    const [error,setError]=useState('')
    const [kind,setKind]=useState('all')
    const [query,setQuery]=useState('')
    const [sort,setSort]=useState<CaptureSort>('newest')
    const [selected,setSelected]=useState<Capture|null>(null)
    const [selection,setSelection]=useState<Set<string>|null>(null)
    const [deleting,setDeleting]=useState(false)
    const [deleteError,setDeleteError]=useState(false)
    const [deletedCount,setDeletedCount]=useState(0)
    const [exporting,setExporting]=useState(false)
    const [exportProgress,setExportProgress]=useState<{saved:number;total:number}|'folder-error'|null>(null)
    const mounted=useRef(false)
    const openingCapture=useRef(false)
    const deletingSelection=useRef(false)
    const exportingSelection=useRef(false)
    const confirmation=useRef<HTMLDialogElement>(null)
    const cancelDelete=useRef<HTMLButtonElement>(null)
    const title=useRef<HTMLHeadingElement>(null)

    const load=async()=>{
        setLoading(true)
        setError('')
        try{
            const saved=await listCaptures()
            if(mounted.current)setEntries(saved)
        }catch{
            if(mounted.current)setError('StreamCloud couldn’t open the capture library.')
        }finally{if(mounted.current)setLoading(false)}
    }
    useEffect(()=>{
        mounted.current=true
        void load()
        return()=>{mounted.current=false}
    },[])

    const open=async(id:string)=>{
        if(openingCapture.current)return
        openingCapture.current=true
        setOpening(true)
        setError('')
        try{
            const capture=await getCapture(id)
            if(!capture)throw new Error('Missing capture')
            if(mounted.current)setSelected(capture)
        }catch{
            if(mounted.current)setError('StreamCloud couldn’t open that capture. Refresh the library and try again.')
        }finally{
            openingCapture.current=false
            if(mounted.current)setOpening(false)
        }
    }

    const visible=filterCaptures(entries,kind,query,sort)
    const storageUsed=entries.reduce((total,item)=>total+item.size,0)
    const chosen=selection?visibleCaptureSelection(visible,selection):[]
    const selectionSize=chosen.reduce((total,item)=>total+item.size,0)
    const selectionBusy=deleting||exporting
    const clearSelection=()=>setSelection(previous=>previous?new Set():null)
    const askToDelete=()=>{
        if(!chosen.length||deletingSelection.current||exportingSelection.current)return
        setDeleteError(false)
        setDeletedCount(0)
        confirmation.current?.showModal()
        cancelDelete.current?.focus()
    }
    const removeSelected=async()=>{
        if(deletingSelection.current||exportingSelection.current||!confirmation.current?.open||!chosen.length)return
        const ids=new Set(chosen.map(item=>item.id))
        deletingSelection.current=true
        setDeleting(true);setDeleteError(false);setError('')
        try{
            await deleteCaptures([...ids])
            if(!mounted.current)return
            setEntries(current=>current.filter(item=>!ids.has(item.id)))
            clearSelection()
            setDeletedCount(ids.size)
            confirmation.current?.close()
            title.current?.focus({preventScroll:true})
        }catch{
            if(mounted.current){
                if(confirmation.current?.open)setDeleteError(true)
                else setError('StreamCloud couldn’t delete the selected captures.')
            }
        }finally{
            deletingSelection.current=false
            if(mounted.current)setDeleting(false)
        }
    }
    const exportSelected=async()=>{
        const exporter=window.greenlightDesktop?.captureExport
        if(!exporter||!chosen.length||exportingSelection.current||deletingSelection.current)return
        exportingSelection.current=true
        setExporting(true);setExportProgress(null);setDeletedCount(0);setError('')
        let exportId:string|null=null
        let saved=0
        const total=chosen.length
        try{
            exportId=await exporter.choose(total)
            if(!exportId||!mounted.current)return
            setExportProgress({saved,total})
            for(const item of chosen){
                if(!mounted.current)break
                try{
                    const capture=await getCapture(item.id)
                    if(!capture||capture.blob.size>recordingLimitBytes||!mounted.current)continue
                    const bytes=new Uint8Array(await capture.blob.arrayBuffer())
                    if(!mounted.current)break
                    await exporter.write(exportId,{name:capture.name,kind:capture.kind,bytes})
                    saved++
                }catch{
                    // Keep exporting the remaining selected captures after a file fails.
                }
                if(mounted.current)setExportProgress({saved,total})
            }
        }catch{
            if(mounted.current)setExportProgress('folder-error')
        }finally{
            if(exportId)await exporter.close(exportId).catch(()=>{})
            exportingSelection.current=false
            if(mounted.current)setExporting(false)
        }
    }
    return <DashboardLayout>
        <Head><title>Captures · StreamCloud V3</title></Head>
        <header className="v3-page-header">
            <div><h1 ref={title} tabIndex={-1}>Captures</h1><p>Screenshots and clips saved on this device.</p></div>
            {(entries.length>0||selection)&&<button type="button" className={secondary} disabled={loading||opening||selectionBusy} onClick={()=>{
                setSelection(previous=>previous?null:new Set());setDeletedCount(0);setExportProgress(null)
            }}><ListChecks size={17} aria-hidden="true"/>{selection?'Done selecting':'Select captures'}</button>}
        </header>
        {loading?<p className="v3-muted" role="status">Loading captures…</p>:<>
            {error&&<div className="v3-panel v3-settings-panel v3-section-spacing"><p role="alert">{error}</p><button type="button" className={secondary} onClick={()=>void load()}>Refresh captures</button></div>}
            {deletedCount>0&&<p className="v3-notice v3-section-spacing" role="status">Deleted {deletedCount} {deletedCount===1?'capture':'captures'}.</p>}
            {exportProgress==='folder-error'&&<p className="v3-notice v3-section-spacing" role="alert">Couldn’t open the export folder. Choose a folder again.</p>}
            {exportProgress&&exportProgress!=='folder-error'&&<p className="v3-notice v3-section-spacing" role={!exporting&&exportProgress.saved<exportProgress.total?'alert':'status'}>
                {exporting?`Exporting captures · ${exportProgress.saved} of ${exportProgress.total} saved`:`Exported ${exportProgress.saved} of ${exportProgress.total} captures.`}
            </p>}
            {entries.length>0&&<section className="v3-panel v3-settings-panel" aria-label="Capture library filters">
                <p className="v3-muted">{entries.length} / {captureLimitCount} captures · {storageSize(storageUsed)} / {storageSize(captureLimitBytes)} used</p>
                <div className="v3-filters">
                    <label className="v3-search"><Search size={17} aria-hidden="true"/><input type="search" className="v3-field" aria-label="Search captures" placeholder="Search captures" value={query} maxLength={80} disabled={selectionBusy} onChange={event=>{setQuery(event.target.value);clearSelection()}}/></label>
                    <select className="v3-field" aria-label="Capture type" value={kind} disabled={selectionBusy} onChange={event=>{setKind(event.target.value);clearSelection()}}><option value="all">All captures</option><option value="screenshot">Screenshots</option><option value="clip">Clips</option></select>
                    <select className="v3-field" aria-label="Sort captures" value={sort} disabled={selectionBusy} onChange={event=>setSort(event.target.value as CaptureSort)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="largest">Largest first</option><option value="name">File name</option></select>
                </div>
                {selection&&<div className="v3-actions" role="group" aria-label="Capture selection">
                    <button type="button" className={secondary} disabled={selectionBusy||!visible.length||chosen.length===visible.length}
                        onClick={()=>setSelection(new Set(visible.map(item=>item.id)))}>Select shown</button>
                    <button type="button" className={secondary} disabled={selectionBusy||!chosen.length} onClick={clearSelection}>Clear selection</button>
                    {desktop&&<button type="button" className={secondary} disabled={selectionBusy||!chosen.length} onClick={()=>void exportSelected()}>
                        <Download size={16} aria-hidden="true"/> Export selected
                    </button>}
                    <button type="button" className={secondary} disabled={selectionBusy||!chosen.length} onClick={askToDelete}><Trash2 size={16} aria-hidden="true"/> Delete selected</button>
                    <p className="v3-muted" role="status">{chosen.length} selected{chosen.length>0&&' · '+storageSize(selectionSize)}</p>
                </div>}
            </section>}
            {visible.length>0?<ul className="v3-capture-list v3-section-spacing" aria-label="Saved captures" aria-busy={opening||selectionBusy}>
                {visible.map(item=>{
                    const description=<span className="v3-capture-item-text"><strong>{item.name}</strong><small>{item.kind==='screenshot'?'Screenshot':'Clip'} · {dateFormat.format(item.createdAt)} · {storageSize(item.size)}</small></span>
                    return <li key={item.id} className="v3-capture-item v3-panel" data-selected={selection?.has(item.id)}>
                        <CaptureThumbnail id={item.id} kind={item.kind}/>
                        {selection ? <label className="v3-capture-trigger v3-capture-selection">
                            <input type="checkbox" checked={selection.has(item.id)} disabled={selectionBusy} aria-label={'Select '+item.name} onChange={event=>{
                                const checked=event.target.checked
                                setSelection(previous=>{
                                    if(!previous)return previous
                                    const next=new Set(previous)
                                    if(checked)next.add(item.id)
                                    else next.delete(item.id)
                                    return next
                                })
                            }}/>{description}</label>
                        : <button type="button" className="v3-capture-trigger" disabled={opening} aria-label={'Preview '+item.name} onClick={()=>void open(item.id)}>{description}</button>}
                    </li>
                })}
            </ul>:!error&&<section className="v3-panel v3-empty v3-section-spacing"><Images size={30} aria-hidden="true"/>
                <h2>{entries.length?'No matching captures':'No saved captures'}</h2>
                <p>{entries.length?'Try another search or capture type.':'Use Save to library from the stream’s Captures controls.'}</p>
            </section>}
        </>}
        <dialog ref={confirmation} className="v3-capture-dialog v3-capture-batch-dialog" aria-labelledby="delete-selected-captures"
            onCancel={event=>{if(deletingSelection.current)event.preventDefault()}}>
            <h2 id="delete-selected-captures">Delete {chosen.length} {chosen.length===1?'capture':'captures'}?</h2>
            <div className="v3-actions">
                <button ref={cancelDelete} type="button" className={secondary} disabled={deleting} onClick={()=>confirmation.current?.close()}>Cancel</button>
                <button type="button" className={secondary} disabled={deleting||!chosen.length} onClick={()=>void removeSelected()}>Delete captures</button>
            </div>
            {deleting&&<p role="status">Deleting captures…</p>}
            {deleteError&&<p role="alert">StreamCloud couldn’t delete the selected captures. Try again.</p>}
        </dialog>
        {selected&&<CaptureDialog capture={selected} onClose={()=>setSelected(null)}
            onRename={name=>{
                setEntries(current=>current.map(entry=>entry.id===selected.id?{...entry,name}:entry))
                setSelected({...selected,name})
            }}
            onDelete={()=>{
                setEntries(current=>current.filter(entry=>entry.id!==selected.id))
                setSelected(null)
            }}/>}
    </DashboardLayout>
}
