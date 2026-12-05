import {useEffect, useRef, useState, type ReactNode} from 'react'
import Head from 'next/head'
import {normalizeStartupPage, startupPages} from '../../shared/startuppages'
import DeviceCompatibility from '../components/devicecompatibility'
import {ArrowLeft, AudioLines, ChevronRight, Cloud, Gamepad2, HardDrive, LayoutGrid, ListChecks, Video, Monitor, Palette} from 'lucide-react'
import ControllerBindings from '../components/controllerbindings'
import ControllerCalibration from '../components/controllercalibration'
import KeyboardBindings from '../components/keyboardbindings'
import KeyboardInputTest from '../components/keyboardinputtest'
import DashboardLayout from '../components/dashboardlayout'
import SavedStreamSetups from '../components/savedstreamsetups'
import {useAuth} from '../contexts/AuthContext'
import {useStreamPreferences} from '../contexts/StreamPreferencesContext'
import {parseSessionBitrate, sessionBitrates, sessionBitrateLabel} from '../../../desktop/renderer/lib/sessionquality'
import {parseWebDeadzone, parseWebVolume, webControllerPresets, type WebControllerPreset} from '../utils/controlleroptions'
import {
    applyPortableStreamPreferences, defaultStreamPreferences, normalizeStreamPreferences, portableStreamPreferences, preferredControllerProfile,
    streamLanguages, type StreamPreferences,
} from '../../shared/streampreferences'
import {selectWebVideoPreset, updateWebVideoFilter, webVideoPresets, webVideoSliders} from '../utils/videoappearance'
import {webRecordingBitrates, webRecordingDurations, webReplayDurations} from '../utils/webcapture'
import type {WebTouchMode} from '../utils/sessionoptions'
import {normalizeVideoUpscale,videoUpscaleLabels,videoUpscaleModes} from '../../shared/upscaling'
import {appearanceThemes,appearanceAccents} from '../../../desktop/renderer/lib/appearance'
import {assignShortcut, shortcutKeys} from '../../../desktop/renderer/lib/streamshortcuts'
import {saveWebFile} from '../utils/savefile'

const categories = [
    {id: 'streaming', label: 'Streaming', Icon: Cloud},
    {id: 'setups', label: 'Saved setups', Icon: ListChecks},
    {id: 'playback', label: 'Video & audio', Icon: AudioLines},
    {id: 'controller', label: 'Controller', Icon: Gamepad2},
    {id: 'captures', label: 'Captures', Icon: Video},
    {id: 'library', label: 'Library', Icon: LayoutGrid},
    {id: 'appearance', label: 'Appearance', Icon: Palette},
    {id: 'backup', label: 'Backup', Icon: HardDrive},
    {id: 'device', label: 'Compatibility', Icon: Monitor},
] as const
type Category = (typeof categories)[number]['id']
const android = process.env.NEXT_PUBLIC_BUILD_TARGET === 'android'
const languageNames = new Intl.DisplayNames(['en'], {type: 'language'})
const backupFormat = 'greenlight-v3-preferences'
const themeNames = {graphite:'Graphite',midnight:'Midnight',oled:'OLED',contrast:'High contrast'}
const accentNames = {green:'Teal',blue:'Blue',violet:'Violet',amber:'Amber',rose:'Rose'}
const playbackActions = [
    {id: 'controls', label: 'Toggle stream controls'},
    {id: 'mute', label: 'Toggle mute'},
    {id: 'fullscreen', label: 'Toggle fullscreen'},
    {id: 'screenshot', label: 'Take screenshot'},
] as const

function Section({title, children}: {title: string; children: ReactNode}) {
    return <section className="v3-preference-section">
        <h2>{title}</h2>
        <div className="v3-preference-rows">{children}</div>
    </section>
}

function Row({id, title, description, children}: {id?: string; title: string; description?: string; children: ReactNode}) {
    return <div className="v3-preference-row">
        <div>{id ? <label htmlFor={id}>{title}</label> : <span>{title}</span>}
            {description && <p>{description}</p>}
        </div>
        <div className="v3-preference-control">{children}</div>
    </div>
}

function Toggle({id, title, description, checked, disabled, onChange}: {
    id: string; title: string; description?: string; checked: boolean; disabled?: boolean; onChange: (value: boolean) => void
}) {
    return <Row id={id} title={title} description={description}>
        <input id={id} type="checkbox" className="v3-switch" checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)}/>
    </Row>
}

const bitrateChoices = sessionBitrates.map(cap => <option value={cap} key={cap}>{sessionBitrateLabel(cap, 'Automatic')}</option>)

export default function SettingsPage() {
    const {desktop} = useAuth()
    const {preferences, savePreferences, ready, storageAvailable} = useStreamPreferences()
    const [category, setCategory] = useState<Category | null>(android ? null : 'streaming')
    const [backupStatus, setBackupStatus] = useState('')
    const [backupError, setBackupError] = useState(false)
    const heading = useRef<HTMLHeadingElement>(null)
    const categoryTitle = android ? categories.find(item => item.id === category)?.label : undefined
    const profile = preferredControllerProfile(preferences)
    const update = (changes: Partial<StreamPreferences>) => savePreferences(previous => ({...previous, ...changes}))

    useEffect(() => {
        if (!android) return
        heading.current?.closest('main')?.scrollTo({top: 0})
        heading.current?.focus({preventScroll: true})
    }, [category])

    const exportBackup = async () => {
        const blob = new Blob([JSON.stringify({format: backupFormat, version: 1, preferences: portableStreamPreferences(preferences)}, null, 2)], {type: 'application/json'})
        setBackupStatus('')
        setBackupError(false)
        try {
            if (await saveWebFile(blob, 'streamcloud-v3-settings.json') === 'saved') setBackupStatus('Settings saved.')
        } catch {
            setBackupError(true)
            setBackupStatus('Couldn’t export settings.')
        }
    }

    async function importBackup(file: File) {
        try {
            if (file.size > 65536) throw Error('Backup is too large')
            const data = JSON.parse(await file.text())
            if (data?.format !== backupFormat || data.version !== 1 || !data.preferences
                || typeof data.preferences !== 'object' || Array.isArray(data.preferences)) throw Error('Invalid backup')
            if (!window.confirm('Replace your current StreamCloud preferences with this backup?')) return
            const imported = normalizeStreamPreferences(data.preferences)
            const saved = await savePreferences(previous => applyPortableStreamPreferences(imported, previous))
            setBackupError(!saved)
            setBackupStatus(saved ? 'Settings imported.' : 'Imported settings apply until this window closes. Local storage is unavailable.')
        } catch {
            setBackupError(true)
            setBackupStatus('Couldn’t read this file as a StreamCloud V3 settings backup.')
        }
    }

    return <DashboardLayout onAndroidBack={() => {
        if (!category) return false
        setCategory(null)
        return true
    }}>
        <Head><title>{`${categoryTitle ?? 'Settings'} · StreamCloud V3`}</title></Head>
        {categoryTitle ? <header className="v3-page-header v3-android-settings-header">
            <button type="button" className="v3-button v3-button-secondary" aria-label="Back to settings" onClick={() => setCategory(null)}>
                <ArrowLeft size={21} aria-hidden="true"/>
            </button>
            <h1 ref={heading} tabIndex={-1}>{categoryTitle}</h1>
        </header> : <header className="v3-page-header">
            <div><h1 ref={heading} tabIndex={android ? -1 : undefined}>Settings</h1><p>Preferences are saved on this device.</p></div>
        </header>}
        {!storageAvailable && <p className="v3-notice" role="status">Changes apply until this window closes. Local storage is unavailable.</p>}
        {android ? !category && <nav className="v3-android-settings-nav" aria-label="Settings categories">
            {categories.map(({id, label, Icon}) => <button key={id} type="button" onClick={() => setCategory(id)}>
                <Icon size={21} aria-hidden="true"/>
                <span>{label}</span>
                <ChevronRight size={18} aria-hidden="true"/>
            </button>)}
        </nav> : <nav className="v3-settings-nav" aria-label="Settings categories">
            {categories.map(({id, label, Icon}) => <button key={id} type="button" aria-pressed={category === id} onClick={event => {
                setCategory(id)
                event.currentTarget.closest('main')?.scrollTo({top: 0})
            }}>
                <Icon size={17} aria-hidden="true"/>{label}
            </button>)}
        </nav>}
        {category === 'streaming' && <>
            {(desktop || android) && <Section title="Startup">
                <Row id="start-page" title="Open after sign-in" description="Choose the first screen after signing in.">
                    <select id="start-page" className="v3-field" value={preferences.startPage} disabled={!ready}
                        onChange={event => void update({startPage: normalizeStartupPage(event.currentTarget.value)})}>
                        {Object.entries(startupPages).map(([id, {label}]) => <option key={id} value={id}>{label}</option>)}
                    </select>
                </Row>
            </Section>}
            <Section title="Cloud Gaming">
                <Row id="cloud-resolution" title="Resolution" description="Requested video resolution for new cloud sessions.">
                    <select id="cloud-resolution" className="v3-field" value={preferences.resolution} onChange={event => update({resolution: event.target.value === '720' ? 720 : 1080})}>
                        <option value="1080">1080p</option><option value="720">720p</option>
                    </select>
                </Row>
                <Row id="cloud-bitrate" title="Requested bitrate" description="Set a video bandwidth limit, or let Xbox choose.">
                    <select id="cloud-bitrate" className="v3-field" value={preferences.bitrate} onChange={event => {
                        const bitrate = parseSessionBitrate(event.target.value)
                        if (bitrate !== null) update({bitrate})
                    }}>{bitrateChoices}</select>
                </Row>
            </Section>
            <Section title="Remote Play">
                <Row id="remote-resolution" title="Remote Play resolution">
                    <select id="remote-resolution" className="v3-field" value={preferences.remoteResolution ?? ''} onChange={event => {
                        const value = event.target.value
                        update({remoteResolution: value === '720' ? 720 : value === '1080' ? 1080 : null})
                    }}><option value="">Same as Cloud Gaming</option><option value="1080">1080p</option><option value="720">720p</option></select>
                </Row>
                <Row id="remote-bitrate" title="Remote Play bitrate">
                    <select id="remote-bitrate" className="v3-field" value={preferences.remoteBitrate ?? ''} onChange={event => update({remoteBitrate: parseSessionBitrate(event.target.value)})}>
                        <option value="">Same as Cloud Gaming</option>{bitrateChoices}
                    </select>
                </Row>
                <Toggle id="remote-auto-reconnect" title="Automatically reconnect Remote Play" checked={preferences.remoteAutoReconnect}
                    description="Retry once after an interrupted stream that was already playing video."
                    onChange={remoteAutoReconnect => update({remoteAutoReconnect})}/>
                <Toggle id="remote-adaptive-reconnect" title="Lower bitrate during automatic reconnect"
                    description="Use a lower bitrate for the retry when recent measurements show sustained latency or jitter."
                    checked={preferences.remoteAdaptiveReconnect} disabled={!preferences.remoteAutoReconnect}
                    onChange={remoteAdaptiveReconnect => update({remoteAdaptiveReconnect})}/>
            </Section>
            <Section title="Session">
                <Row id="stream-language" title="Preferred game language" description="Requested for new sessions where Xbox and the game support it.">
                    <select id="stream-language" className="v3-field" value={preferences.gameLanguage} onChange={event => update({gameLanguage: event.target.value})}>
                        <option value="">Device language</option>
                        {streamLanguages.map(language => <option key={language} value={language}>{languageNames.of(language)}</option>)}
                    </select>
                </Row>
                <Toggle id="stream-stats" title="Show performance statistics" description="Show the connection overlay when playback starts." checked={preferences.showStats} onChange={showStats => update({showStats})}/>
                <Toggle id="stream-keep-awake" title="Keep screen awake while streaming"
                    description="Prevent the display from sleeping while a stream is playing in a visible window."
                    checked={preferences.keepScreenAwake} onChange={keepScreenAwake => update({keepScreenAwake})}/>
            </Section>
        </>}
        {category === 'setups' && <SavedStreamSetups/>}
        {category === 'playback' && <>
            <Section title="Audio">
                <Row id="playback-volume" title="Default volume">
                    <input id="playback-volume" type="range" min="0" max="100" value={Math.round(preferences.volume * 100)}
                        onChange={event => {const volume = parseWebVolume(event.target.value); if (volume !== null) update({volume})}}/>
                    <output htmlFor="playback-volume">{Math.round(preferences.volume * 100)}%</output>
                </Row>
                <Toggle id="playback-mute" title="Start muted" checked={preferences.muted} onChange={muted => update({muted})}/>
            </Section>
            <Section title="Video appearance">
                <Row id="video-upscale" title="GPU upscaling" description="Reconstructs the picture locally for up to 4K playback on a supported GPU.">
                    <select id="video-upscale" className="v3-field" value={preferences.videoUpscale} onChange={event => update({videoUpscale: normalizeVideoUpscale(event.target.value)})}>
                        {videoUpscaleModes.map(mode=><option key={mode} value={mode}>{videoUpscaleLabels[mode]}</option>)}
                    </select>
                </Row>
                <Row id="video-preset" title="Video preset" description="Applies to the picture on screen. Saved captures use the original video.">
                    <select id="video-preset" className="v3-field" value={webVideoPresets.find(({id}) => {
                        const preset = selectWebVideoPreset(id)
                        return webVideoSliders.every(({key}) => preset[key] === preferences.videoFilters[key])
                    })?.id ?? 'custom'} onChange={event => update({videoFilters: selectWebVideoPreset(event.target.value)})}>
                        <option value="custom" disabled>Custom</option>
                        {webVideoPresets.map(preset => <option key={preset.id} value={preset.id}>{preset.label}</option>)}
                    </select>
                </Row>
                {webVideoSliders.map(({key, label, min, max}) => <Row key={key} id={'picture-'+key} title={label}>
                    <input id={'picture-'+key} type="range" min={min} max={max} value={preferences.videoFilters[key]} onChange={event =>
                        update({videoFilters: updateWebVideoFilter(preferences.videoFilters, key, event.target.value)})}/>
                    <output htmlFor={'picture-'+key}>{preferences.videoFilters[key]}%</output>
                </Row>)}
            </Section>
        </>}
        {category === 'controller' && <>
            <Section title="Physical controller">
                <Row id="controller-preset" title="Controller preset" description="Changing the preset resets stick and button overrides.">
                    <select id="controller-preset" className="v3-field" value={preferences.preset} onChange={event => update({
                        preset: event.target.value as WebControllerPreset, deadzone: null, invertY: null, swapSticks: null, buttonMapping: null,
                    })}>{Object.entries(webControllerPresets).map(([id, preset]) => <option key={id} value={id}>{preset.name}</option>)}</select>
                </Row>
                <Row id="controller-deadzone" title="Stick deadzone">
                    <input id="controller-deadzone" type="range" min="0" max="50" value={Math.round(profile.v3_deadzone * 100)}
                        onChange={event => {const deadzone = parseWebDeadzone(event.target.value); if (deadzone !== null) update({deadzone})}}/>
                    <output htmlFor="controller-deadzone">{Math.round(profile.v3_deadzone * 100)}%</output>
                </Row>
                <Toggle id="controller-invert" title="Invert vertical stick axes" checked={profile.v3_invert_y} onChange={invertY => update({invertY})}/>
                <Toggle id="controller-swap" title="Swap left and right sticks" checked={profile.v3_swap_sticks} onChange={swapSticks => update({swapSticks})}/>
                <Toggle id="controller-vibration" title="Controller vibration" checked={preferences.vibration} onChange={vibration => update({vibration})}/>
                <Toggle id="controller-multi" title="Multiple local controllers" checked={preferences.multipleControllers} onChange={multipleControllers => update({multipleControllers})}/>
            </Section>
            <Section title="Input modes">
                <Toggle id="controller-paired" title="Controller connected directly to Xbox" description="Use only the controller paired with your Xbox during Remote Play." checked={preferences.consolePaired} onChange={consolePaired => update({consolePaired})}/>
                <Toggle id="controller-keyboard" title="Keyboard & mouse controller emulation" checked={preferences.keyboard} onChange={keyboard => update({keyboard})}/>
                <KeyboardBindings value={preferences.keyboardControls} onChange={keyboardControls => void update({keyboardControls})}/>
                <KeyboardInputTest bindings={preferences.keyboardControls}/>
                <Row id="controller-touch" title="Touch input">
                    <select id="controller-touch" className="v3-field" value={preferences.touch} onChange={event => update({touch: event.target.value as WebTouchMode})}>
                        <option value="off">Off</option><option value="controller">On-screen controller</option><option value="direct">Direct touch</option>
                    </select>
                </Row>
            </Section>
            <Section title="Playback shortcuts">
                {playbackActions.map(({id, label}) => <Row key={id} id={'playback-key-'+id} title={label}>
                    <select id={'playback-key-'+id} className="v3-field" value={preferences.playbackShortcuts[id]} disabled={!ready} onChange={event => {
                        const key = event.target.value
                        void savePreferences(previous => ({...previous, playbackShortcuts: assignShortcut(previous.playbackShortcuts, id, key)}))
                    }}>
                        {shortcutKeys.map(key => <option key={key} value={key}>{key || 'Unassigned'}</option>)}
                    </select>
                </Row>)}
                <p className="v3-muted px-4 pb-3 text-sm">Assigning a key moves it from its previous action. Press Escape to release mouse capture before using a shortcut.</p>
            </Section>
            <Section title="Controller tools">
                <ControllerCalibration deadzone={profile.v3_deadzone} onApply={deadzone => update({deadzone})}/>
                <ControllerBindings mapping={profile.v3_button_mapping} persistent onChange={buttonMapping => update({buttonMapping})}/>
            </Section>
        </>}
        {category === 'captures' && <>
            <Section title="Manual clips">
                <Row id="record-duration" title="Maximum clip duration" description="Large clips may stop earlier at the recorder size limit.">
                    <select id="record-duration" className="v3-field" value={preferences.clipSeconds} onChange={event => update({clipSeconds: Number(event.target.value)})}>
                        {webRecordingDurations.map(seconds => <option key={seconds} value={seconds}>{seconds / 60} min</option>)}
                    </select>
                </Row>
                <Row id="record-bitrate" title="Recording video bitrate">
                    <select id="record-bitrate" className="v3-field" value={preferences.clipBitrate} onChange={event => update({clipBitrate: Number(event.target.value)})}>
                        {webRecordingBitrates.map(bitrate => <option key={bitrate} value={bitrate}>{bitrate / 1000000} Mbps</option>)}
                    </select>
                </Row>
            </Section>
            <Section title="Instant replay">
                <Row id="replay-duration" title="Replay segment duration" description="Used when you turn on the replay buffer during a stream.">
                    <select id="replay-duration" className="v3-field" value={preferences.replaySeconds} onChange={event => update({replaySeconds: Number(event.target.value)})}>
                        {webReplayDurations.map(seconds => <option key={seconds} value={seconds}>{seconds} sec</option>)}
                    </select>
                </Row>
                <Toggle id="record-audio" title="Include game audio in captures" description="Applies to manual clips and instant replays." checked={preferences.captureAudio} onChange={captureAudio => update({captureAudio})}/>
            </Section>
        </>}
        {category === 'library' && <Section title="Cloud Gaming library">
            <Row id="library-layout" title="Game layout">
                <select id="library-layout" className="v3-field" value={preferences.libraryLayout} onChange={event => update({libraryLayout: event.target.value === 'list' ? 'list' : 'grid'})}>
                    <option value="grid">Cover grid</option><option value="list">Compact list</option>
                </select>
            </Row>
            <Toggle id="library-unavailable" title="Show games without cloud access" description="Include games your current Xbox account can’t play." checked={preferences.showUnavailable} onChange={showUnavailable => update({showUnavailable})}/>
        </Section>}
        {category === 'device' && <>
            <DeviceCompatibility/>
            {android && <Section title="Android app">
                <Row title="Connection diagnostics" description="Review and share a report about the Android client.">
                    <a href="/android/share-diagnostics" className="v3-button v3-button-secondary">Share diagnostics</a>
                </Row>
            </Section>}
        </>}
        {category === 'appearance' && <Section title="Application appearance">
            <Row id="application-theme" title="Theme">
                <select id="application-theme" className="v3-field" value={preferences.theme} onChange={event=>update({theme:event.target.value as StreamPreferences['theme']})}>
                    {appearanceThemes.map(theme=><option value={theme} key={theme}>{themeNames[theme]}</option>)}
                </select>
            </Row>
            <Row id="application-accent" title="Accent colour">
                <select id="application-accent" className="v3-field" value={preferences.accent} onChange={event=>update({accent:event.target.value as StreamPreferences['accent']})}>
                    {appearanceAccents.map(accent=><option value={accent} key={accent}>{accentNames[accent]}</option>)}
                </select>
            </Row>
        </Section>}
        {category === 'backup' && <Section title="Local preferences">
            <Row title="Export settings" description="Download a JSON backup of your device defaults.">
                <button type="button" className="v3-button v3-button-secondary" onClick={() => void exportBackup()}>Export settings</button>
            </Row>
            <Row id="preferences-import" title="Import settings" description="Load a StreamCloud V3 preferences backup from this device.">
                <input id="preferences-import" className="v3-input-file" type="file" accept=".json,application/json" onChange={event => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) void importBackup(file)
                }}/>
            </Row>
            <Row title="Restore defaults" description="Reset device-wide V3 preferences.">
                <button type="button" className="v3-button v3-button-secondary" onClick={() => {
                    if (window.confirm('Restore the StreamCloud V3 device defaults?')) {
                        void savePreferences(previous => applyPortableStreamPreferences(defaultStreamPreferences, previous))
                        setBackupError(false)
                        setBackupStatus('Defaults restored.')
                    }
                }}>Restore defaults</button>
            </Row>
            {backupStatus && <p className="v3-preference-message" role={backupError ? 'alert' : 'status'}>{backupStatus}</p>}
        </Section>}
    </DashboardLayout>
}
