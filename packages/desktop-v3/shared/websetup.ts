import {snapshotProfile,type ControllerProfile} from '../../desktop/renderer/lib/controllerprofiles'
import {validSessionBitrate} from '../../desktop/renderer/lib/sessionquality'
import {validateVideoFilters,type VideoFilters} from '../../desktop/renderer/lib/videofilters'
import type {WebTouchMode} from '../renderer/utils/sessionoptions'
import {normalizeVideoUpscale,type VideoUpscale} from './upscaling'
import {normalizeKeyboardController,type KeyboardController} from '../../player/src/client/lib/input/keyboardcontroller'

export type WebSetupMode='home'|'cloud'
export type WebSetupPreferences={
    resolution:720|1080;bitrate:number;profile:ControllerProfile;vibration:boolean;
    touch:WebTouchMode;keyboard:boolean;keyboardControls?:KeyboardController;multipleControllers:boolean;consolePaired:boolean;
    volume:number;showStats:boolean;filters:VideoFilters;videoUpscale?:VideoUpscale
}
export type SavedTargetSetup={type:WebSetupMode;id:string;name?:string;setup:WebSetupPreferences}
const targetLimit=100

export function snapshotWebSetup(mode:WebSetupMode,input:unknown):WebSetupPreferences{
    const v=(input&&typeof input==='object'&&!Array.isArray(input)?input:{}) as Partial<WebSetupPreferences>
    const consolePaired=mode==='home'&&v.consolePaired===true
    return {
        resolution:v.resolution===720?720:1080,
        bitrate:validSessionBitrate(v.bitrate)?v.bitrate:0,
        profile:snapshotProfile('Custom',v.profile&&typeof v.profile==='object'?v.profile:{}),
        vibration:v.vibration!==false,
        touch:!consolePaired&&(v.touch==='controller'||v.touch==='direct')?v.touch:'off',
        keyboard:!consolePaired&&v.keyboard===true,
        ...(v.keyboardControls!==undefined?{keyboardControls:normalizeKeyboardController(v.keyboardControls)}:{}),
        multipleControllers:v.multipleControllers!==false,
        consolePaired,
        volume:typeof v.volume==='number'&&Number.isFinite(v.volume)?Math.min(1,Math.max(0,v.volume)):1,
        showStats:v.showStats!==false,
        filters:validateVideoFilters(v.filters),
        ...(v.videoUpscale!==undefined?{videoUpscale:normalizeVideoUpscale(v.videoUpscale)}:{}),
    }
}

export function normalizeTargetSetups(value:unknown):SavedTargetSetup[]{
    if(!Array.isArray(value))return []
    const entries:SavedTargetSetup[]=[]
    for(const raw of value.slice(0,targetLimit)){
        if(!raw||(raw.type!=='home'&&raw.type!=='cloud')||typeof raw.id!=='string'||!raw.id.trim()||raw.id.length>160
            ||!raw.setup||typeof raw.setup!=='object'||Array.isArray(raw.setup))continue
        if(findTargetSetup(entries,raw.type,raw.id))continue
        const name=typeof raw.name==='string'?raw.name.trim().slice(0,128).trimEnd():''
        entries.push({type:raw.type,id:raw.id,...(name?{name}:{}),setup:snapshotWebSetup(raw.type,raw.setup)})
    }
    return entries
}

export function findTargetSetup(entries:SavedTargetSetup[],type:WebSetupMode,id:string){
    return entries.find(entry=>entry.type===type&&entry.id===id)?.setup
}

export function updateTargetSetup(entries:SavedTargetSetup[],type:WebSetupMode,id:string,setup:WebSetupPreferences|null,name?:string){
    const remaining=entries.filter(entry=>entry.type!==type||entry.id!==id)
    return normalizeTargetSetups(setup?[{type,id,name,setup},...remaining]:remaining)
}
