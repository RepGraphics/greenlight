import {validSessionBitrate} from '../../desktop/renderer/lib/sessionquality'
import {normalizeStartupPage, type StartupPage} from './startuppages'
import {validateVideoFilters, type VideoFilters} from '../../desktop/renderer/lib/videofilters'
import {controllerPresets} from '../../desktop/renderer/lib/controllerprofiles'
import {validateButtonMapping} from '../../player/src/client/lib/input/mapping'
import type {WebControllerPreset} from '../renderer/utils/controlleroptions'
import type {WebTouchMode} from '../renderer/utils/sessionoptions'
import type {CloudSort} from '../renderer/utils/cloudlibrary'
import {webRecordingPreferences, webReplayDurations} from './recordingpreferences'
import {normalizeTargetSetups,type SavedTargetSetup} from './websetup'
import {normalizeConsoleAppearances,normalizeConsoleReferences,normalizeProfileAppearances,type ConsoleAppearance,type ConsoleReference,type ProfileAppearance} from './dashboardappearance'
import {normalizeVideoUpscale,type VideoUpscale} from './upscaling'
import {normalizeKeyboardController,type KeyboardController} from '../../player/src/client/lib/input/keyboardcontroller'
import {normalizeAppearance,type appearanceThemes,type appearanceAccents} from '../../desktop/renderer/lib/appearance'
import {validateShortcuts,type shortcutDefaults} from '../../desktop/renderer/lib/streamshortcuts'

export const preferencesKey = 'greenlight.v3.stream-preferences'
export const streamLanguages = [
    'ar-SA', 'cs-CZ', 'da-DK', 'de-DE', 'el-GR', 'en-GB', 'en-US', 'es-ES', 'es-MX', 'fi-FI',
    'fr-FR', 'he-IL', 'hu-HU', 'it-IT', 'ja-JP', 'ko-KR', 'nb-NO', 'nl-NL', 'pl-PL', 'pt-BR',
    'pt-PT', 'ru-RU', 'sk-SK', 'sv-SE', 'tr-TR', 'zh-CN', 'zh-TW',
] as const

export type PlaybackShortcuts = Pick<typeof shortcutDefaults, 'controls' | 'mute' | 'fullscreen' | 'screenshot'>

function normalizePlaybackShortcuts(input: unknown): PlaybackShortcuts {
    const value = input && typeof input === 'object' ? input as Partial<PlaybackShortcuts> : {}
    const {controls, mute, fullscreen, screenshot} = validateShortcuts({
        controls: value.controls, mute: value.mute, fullscreen: value.fullscreen, screenshot: value.screenshot,
    })
    return {controls, mute, fullscreen, screenshot}
}

export interface StreamPreferences {
    resolution: 720 | 1080
    bitrate: number
    showStats: boolean
    keepScreenAwake: boolean
    startPage: StartupPage
    recordSessionHistory: boolean
    multipleControllers: boolean
    keyboard: boolean
    keyboardControls: KeyboardController
    playbackShortcuts: PlaybackShortcuts
    theme: typeof appearanceThemes[number]
    accent: typeof appearanceAccents[number]
    vibration: boolean
    preset: WebControllerPreset
    deadzone: number | null
    remoteResolution: 720 | 1080 | null
    remoteBitrate: number | null
    remoteAutoReconnect: boolean
    remoteAdaptiveReconnect: boolean
    gameLanguage: string
    volume: number
    muted: boolean
    videoFilters: VideoFilters
    videoUpscale: VideoUpscale
    consolePaired: boolean
    touch: WebTouchMode
    invertY: boolean | null
    swapSticks: boolean | null
    buttonMapping: Record<string, string> | null
    clipSeconds: number
    clipBitrate: number
    replaySeconds: number
    captureAudio: boolean
    libraryLayout: 'grid' | 'list'
    librarySort: CloudSort
    showUnavailable: boolean
    friendsFilter: 'all' | 'online' | 'offline' | 'favorites'
    friendsSort: 'online' | 'name' | 'reverse' | 'favorites'
    achievementGamesFilter: 'all' | 'not-started' | 'started' | 'complete'
    achievementGamesSort: 'default' | 'name' | 'recent' | 'score' | 'completion'
    achievementsFilter: 'all' | 'unlocked' | 'locked'
    achievementsSort: 'default' | 'name' | 'points'
    targetSetups: SavedTargetSetup[]
    consoleAppearances: ConsoleAppearance[]
    consolePins: ConsoleReference[]
    lastPlayedConsoles: ConsoleReference[]
    profileAppearances: ProfileAppearance[]
}

export const defaultStreamPreferences: StreamPreferences = {
    resolution: 1080, bitrate: 0, showStats: true, keepScreenAwake: false, startPage: 'cloud', recordSessionHistory: false, multipleControllers: true,
    keyboard: false, keyboardControls: normalizeKeyboardController(null), ...normalizeAppearance(null,null), vibration: true, preset: 'standard', deadzone: null,
    playbackShortcuts: normalizePlaybackShortcuts(null),
    remoteResolution: null, remoteBitrate: null, remoteAutoReconnect: false, remoteAdaptiveReconnect: false, gameLanguage: '',
    volume: 1, muted: false, videoFilters: validateVideoFilters(null), videoUpscale: 'off',
    consolePaired: false, touch: 'off', invertY: null, swapSticks: null, buttonMapping: null,
    clipSeconds: 60, clipBitrate: 3000000, replaySeconds: 30, captureAudio: true,
    libraryLayout: 'grid', librarySort: 'az', showUnavailable: false, targetSetups: [], consoleAppearances: [], consolePins: [], lastPlayedConsoles: [], profileAppearances: [],
    friendsFilter: 'all', friendsSort: 'online',
    achievementGamesFilter: 'all', achievementGamesSort: 'default', achievementsFilter: 'all', achievementsSort: 'default',
}

export function normalizeStreamPreferences(input: unknown): StreamPreferences {
    const value = input && typeof input === 'object' ? input as Partial<StreamPreferences> : {}
    const defaults = defaultStreamPreferences
    const recording = webRecordingPreferences(value.clipSeconds, value.clipBitrate)
    const booleanOrNull = (candidate: unknown) => typeof candidate === 'boolean' ? candidate : null
    return {
        resolution: value.resolution === 720 ? 720 : defaults.resolution,
        bitrate: validSessionBitrate(value.bitrate) ? value.bitrate : defaults.bitrate,
        showStats: typeof value.showStats === 'boolean' ? value.showStats : defaults.showStats,
        keepScreenAwake: value.keepScreenAwake === true,
        startPage: normalizeStartupPage(value.startPage),
        recordSessionHistory: value.recordSessionHistory === true,
        multipleControllers: typeof value.multipleControllers === 'boolean' ? value.multipleControllers : defaults.multipleControllers,
        keyboard: typeof value.keyboard === 'boolean' ? value.keyboard : defaults.keyboard,
        keyboardControls: normalizeKeyboardController(value.keyboardControls),
        playbackShortcuts: normalizePlaybackShortcuts(value.playbackShortcuts),
        ...normalizeAppearance(value.theme,value.accent),
        vibration: typeof value.vibration === 'boolean' ? value.vibration : defaults.vibration,
        preset: value.preset && Object.prototype.hasOwnProperty.call(controllerPresets, value.preset) ? value.preset : defaults.preset,
        deadzone: typeof value.deadzone === 'number' && value.deadzone >= 0 && value.deadzone <= .5 ? value.deadzone : defaults.deadzone,
        remoteResolution: value.remoteResolution === 720 || value.remoteResolution === 1080 ? value.remoteResolution : null,
        remoteBitrate: validSessionBitrate(value.remoteBitrate) ? value.remoteBitrate : null,
        remoteAutoReconnect: value.remoteAutoReconnect === true,
        remoteAdaptiveReconnect: value.remoteAdaptiveReconnect === true,
        gameLanguage: streamLanguages.find(language => language === value.gameLanguage) ?? '',
        volume: typeof value.volume === 'number' && value.volume >= 0 && value.volume <= 1 ? value.volume : defaults.volume,
        muted: value.muted === true,
        videoFilters: validateVideoFilters(value.videoFilters),
        videoUpscale: normalizeVideoUpscale(value.videoUpscale),
        consolePaired: value.consolePaired === true,
        touch: value.touch === 'controller' || value.touch === 'direct' ? value.touch : 'off',
        invertY: booleanOrNull(value.invertY),
        swapSticks: booleanOrNull(value.swapSticks),
        buttonMapping: value.buttonMapping && typeof value.buttonMapping === 'object' && !Array.isArray(value.buttonMapping)
            ? validateButtonMapping(value.buttonMapping) : null,
        clipSeconds: recording.seconds,
        clipBitrate: recording.videoBitsPerSecond,
        replaySeconds: webReplayDurations.find(seconds => seconds === value.replaySeconds) ?? defaults.replaySeconds,
        captureAudio: value.captureAudio !== false,
        libraryLayout: value.libraryLayout === 'list' ? 'list' : 'grid',
        librarySort: value.librarySort === 'za' || value.librarySort === 'publisher' || value.librarySort === 'recent' ? value.librarySort : defaults.librarySort,
        showUnavailable: value.showUnavailable === true,
        friendsFilter: value.friendsFilter === 'online' || value.friendsFilter === 'offline' || value.friendsFilter === 'favorites' ? value.friendsFilter : defaults.friendsFilter,
        friendsSort: value.friendsSort === 'name' || value.friendsSort === 'reverse' || value.friendsSort === 'favorites' ? value.friendsSort : defaults.friendsSort,
        achievementGamesFilter: value.achievementGamesFilter === 'not-started' || value.achievementGamesFilter === 'started' || value.achievementGamesFilter === 'complete' ? value.achievementGamesFilter : defaults.achievementGamesFilter,
        achievementGamesSort: value.achievementGamesSort === 'name' || value.achievementGamesSort === 'recent' || value.achievementGamesSort === 'score' || value.achievementGamesSort === 'completion' ? value.achievementGamesSort : defaults.achievementGamesSort,
        achievementsFilter: value.achievementsFilter === 'locked' || value.achievementsFilter === 'unlocked' ? value.achievementsFilter : defaults.achievementsFilter,
        achievementsSort: value.achievementsSort === 'name' || value.achievementsSort === 'points' ? value.achievementsSort : defaults.achievementsSort,
        targetSetups: normalizeTargetSetups(value.targetSetups),
        consoleAppearances: normalizeConsoleAppearances(value.consoleAppearances),
        consolePins: normalizeConsoleReferences(value.consolePins),
        lastPlayedConsoles: normalizeConsoleReferences(value.lastPlayedConsoles, true),
        profileAppearances: normalizeProfileAppearances(value.profileAppearances),
    }
}

export function preferredControllerProfile(preferences: StreamPreferences) {
    const preset = controllerPresets[preferences.preset]
    return {
        ...preset,
        v3_deadzone: preferences.deadzone ?? preset.v3_deadzone,
        v3_invert_y: preferences.invertY ?? preset.v3_invert_y,
        v3_swap_sticks: preferences.swapSticks ?? preset.v3_swap_sticks,
        v3_button_mapping: preferences.buttonMapping ?? preset.v3_button_mapping,
    }
}

export function portableStreamPreferences(preferences: StreamPreferences) {
    const {targetSetups, consoleAppearances, consolePins, lastPlayedConsoles, profileAppearances, ...portable} = preferences
    return portable
}

export function applyPortableStreamPreferences(defaults: StreamPreferences, local: StreamPreferences): StreamPreferences {
    return {
        ...defaults,
        targetSetups: local.targetSetups,
        consoleAppearances: local.consoleAppearances,
        consolePins: local.consolePins,
        lastPlayedConsoles: local.lastPlayedConsoles,
        profileAppearances: local.profileAppearances,
    }
}

export function preferredStreamQuality(preferences: StreamPreferences, target: 'cloud' | 'home') {
    return {
        resolution: (target === 'home' ? preferences.remoteResolution : null) ?? preferences.resolution,
        bitrate: (target === 'home' ? preferences.remoteBitrate : null) ?? preferences.bitrate,
    }
}
