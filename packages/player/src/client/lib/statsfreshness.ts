import {networkStatsFresh} from '../metrics'

const validTime=(time:number)=>Number.isFinite(time)&&time>=0
const recoveryDeadline=15000

export function statsExpired(now:number,lastStatsAt:number,connectedAt:number):boolean {
    if(!validTime(now)||!validTime(connectedAt)||connectedAt>now)return false
    const last=validTime(lastStatsAt)&&lastStatsAt<=now?lastStatsAt:connectedAt
    return now-Math.max(last,connectedAt)>=recoveryDeadline
}

export function videoStatsFresh(now:number,lastStatsAt:number,lastVideoStatsAt:number){
    return lastVideoStatsAt===lastStatsAt&&networkStatsFresh(lastVideoStatsAt,now)
}

export class VisibleVideoWatchdog{
    private visibleSince:number|null=null

    reset(){this.visibleSince=null}

    sample(now:number,connected:boolean,visible:boolean,lastStatsAt:number,lastVideoStatsAt:number,mediaStalled:boolean):'stats'|'media'|undefined{
        if(!connected||!visible||!validTime(now)){this.reset();return}
        if(this.visibleSince===null||now<this.visibleSince)this.visibleSince=now
        const since=this.visibleSince
        if(statsExpired(now,lastStatsAt,since))return 'stats'
        if(statsExpired(now,lastVideoStatsAt,since)||(mediaStalled&&now-since>=recoveryDeadline))return 'media'
    }
}
