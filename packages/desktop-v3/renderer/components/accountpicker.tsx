import {useEffect, useRef, useState} from 'react'
import Head from 'next/head'
import {Gamepad2, Plus, Settings2, Trash2} from 'lucide-react'
import DashboardInput from '../../../desktop/renderer/components/ui/dashboardinput'
import {useAuth} from '../contexts/AuthContext'
import type {XboxAccount} from '../../shared/desktopcontracts'
import Brand from './brand'
import ArtworkImage from './artworkimage'

export function AccountAvatar({account, name, lazy}: {account?: XboxAccount | null; name: string; lazy?: boolean}) {
    return <span className="v3-account-icon" aria-hidden="true">
        {Array.from(name)[0]?.toLocaleUpperCase()}
        {account?.avatar && <ArtworkImage key={account.avatar} source={account.avatar} lazy={lazy}/>}
    </span>
}

export default function AccountPicker({onAdd}: {onAdd: () => void}) {
    const {savedAccounts, recentAccountId, canSaveAccounts, openAccount, removeAccount, logout} = useAuth()
    const [pending, setPending] = useState<{id: string; opening: boolean} | null>(null)
    const [error, setError] = useState('')
    const [removeTarget, setRemoveTarget] = useState<XboxAccount | null>(null)
    const [manageError, setManageError] = useState('')
    const revision = useRef(0)
    const scope = useRef<HTMLElement>(null)
    const rail = useRef<HTMLDivElement>(null)
    const lastTile = useRef<HTMLButtonElement>(null)
    const cancelButton = useRef<HTMLButtonElement>(null)
    const manager = useRef<HTMLDialogElement>(null)
    const manageButton = useRef<HTMLButtonElement>(null)
    const keepAccount = useRef<HTMLButtonElement>(null)
    const lastRemovalTarget = useRef('')
    useEffect(() => () => {revision.current++}, [])
    useEffect(() => {
        if (pending?.opening) cancelButton.current?.focus()
        else if (!pending && !manager.current?.open) {
            const target = lastTile.current
            if (target?.isConnected && !target.disabled) target.focus()
            else {
                const initial = rail.current?.querySelector<HTMLButtonElement>('button[data-last-used="true"]:enabled')
                    ?? rail.current?.querySelector<HTMLButtonElement>('button:enabled')
                initial?.focus()
            }
        }
    }, [pending])
    useEffect(() => {
        if (!manager.current?.open || pending) return
        if (removeTarget) keepAccount.current?.focus()
        else {
            const buttons = Array.from(manager.current.querySelectorAll<HTMLButtonElement>('[data-remove-account]'))
            const target = buttons.find(button => button.dataset.removeAccount === lastRemovalTarget.current) ?? buttons[0]
            target?.focus()
        }
    }, [pending, removeTarget])

    async function open(account: XboxAccount) {
        const attempt = ++revision.current
        setPending({id: account.id, opening: true})
        setError('')
        try {
            await openAccount(account.id)
        } catch {
            if (attempt === revision.current) {
                setError('Couldn’t open '+account.name+'. Try again, or sign in through Add account to reconnect this profile.')
            }
        } finally {
            if (attempt === revision.current) setPending(null)
        }
    }

    async function remove(account: XboxAccount) {
        const attempt = ++revision.current
        setPending({id: account.id, opening: false})
        setManageError('')
        try {
            await removeAccount(account.id)
            if (attempt === revision.current) setRemoveTarget(null)
        } catch {
            if (attempt === revision.current) setManageError('Couldn’t remove '+account.name+'. Try again.')
        } finally {
            if (attempt === revision.current) setPending(null)
        }
    }

    function cancel() {
        revision.current++
        logout()
        setPending(null)
    }

    const opening = pending?.opening ? savedAccounts.find(account => account.id === pending.id) : undefined
    return <main className="v3-account-picker" aria-labelledby="v3-picker-title" ref={scope} onKeyDown={event => {
        if (pending?.opening && event.key === 'Escape') {event.preventDefault();cancel()}
    }}>
        <Head><title>Xbox accounts · StreamCloud V3</title></Head>
        <DashboardInput enabled scope={scope} onBack={pending?.opening ? cancel : undefined}/>
        <div className="v3-picker-inner">
            <Brand showVersion={false}/>
            <div className="v3-picker-content">
                <header className="v3-picker-header">
                    <h1 id="v3-picker-title">Choose an Xbox account</h1>
                </header>
                {!canSaveAccounts && <p className="v3-notice" role="status">Saved accounts are temporarily unavailable. You can sign in with Microsoft for this session.</p>}
                {error && <p className="v3-notice" role="alert">{error}</p>}
                <div ref={rail} className="v3-account-grid" role="group" aria-label="Saved Xbox accounts" aria-busy={pending?.opening || undefined}>
                    {savedAccounts.map(account => <button type="button" className="v3-account-select" key={account.id}
                        data-opening={opening?.id === account.id} data-last-used={recentAccountId === account.id} disabled={pending !== null || !canSaveAccounts}
                        onClick={event => {lastTile.current = event.currentTarget; void open(account)}}>
                        <AccountAvatar account={account} name={account.name}/>
                        <span className="v3-account-tile-name" title={account.name}>{account.name}</span>
                    </button>)}
                    <button type="button" className="v3-account-select v3-account-add" disabled={pending !== null} onClick={onAdd}>
                        <span className="v3-account-add-art" aria-hidden="true"><Plus size={32}/></span>
                        <span className="v3-account-tile-name">Add account</span>
                    </button>
                </div>
                <div className="v3-picker-actions">
                    {opening ? <>
                        <p className="v3-picker-progress" role="status"><span className="auth-spinner" aria-hidden="true"/> Opening {opening.name}…</p>
                        <button type="button" className="v3-button v3-button-secondary" ref={cancelButton} onClick={cancel}>Cancel</button>
                    </> : <>
                        <button type="button" className="v3-button v3-button-secondary" ref={manageButton} disabled={pending !== null} onClick={() => {
                            setManageError(''); manager.current?.showModal()
                        }}>
                            <Settings2 size={17} aria-hidden="true"/> Manage accounts
                        </button>
                        <p className="v3-picker-controls"><Gamepad2 size={18} aria-hidden="true"/> <span><kbd>D-pad</kbd> or <kbd>arrows</kbd> Move</span><span><kbd>A</kbd> or <kbd>Enter</kbd> Select</span></p>
                    </>}
                </div>
            </div>
        </div>
        <dialog className="v3-account-manager" ref={manager} aria-labelledby="v3-manage-title" onClose={event => {
            if (event.currentTarget.open) return
            setRemoveTarget(null)
            manageButton.current?.focus()
        }}>
            <header>
                <h2 id="v3-manage-title">{removeTarget ? 'Remove Xbox account?' : 'Manage accounts'}</h2>
                <button type="button" className="v3-button v3-button-secondary" onClick={() => manager.current?.close()}>Close</button>
            </header>
            {manageError && <p className="v3-notice" role="alert">{manageError}</p>}
            {removeTarget ? <>
                <p>Remove <strong>{removeTarget.name}</strong>, its saved sign-in and its Cloud Gaming lists from this device.</p>
                <div className="v3-actions">
                    <button ref={keepAccount} type="button" className="v3-button v3-button-secondary" disabled={pending !== null} onClick={() => {setManageError(''); setRemoveTarget(null)}}>Keep account</button>
                    <button type="button" className="v3-button v3-account-remove-confirm" disabled={pending !== null} onClick={() => void remove(removeTarget)}>{pending ? 'Removing…' : 'Remove from this device'}</button>
                </div>
            </> : <ul className="v3-account-manager-list">
                {savedAccounts.map(account => <li key={account.id}>
                    <AccountAvatar account={account} name={account.name} lazy/>
                    <span>{account.name}</span>
                    <button type="button" className="v3-button v3-button-secondary" aria-label={'Remove '+account.name} data-remove-account={account.id}
                        disabled={pending !== null} onClick={() => {lastRemovalTarget.current = account.id; setRemoveTarget(account)}}>
                        <Trash2 size={16} aria-hidden="true"/> Remove
                    </button>
                </li>)}
            </ul>}
        </dialog>
    </main>
}
