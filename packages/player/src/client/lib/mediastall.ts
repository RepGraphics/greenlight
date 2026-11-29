type VideoProgress={id:string;bytes:number;frames?:number}
const validCounter=(value:number|undefined):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0

// Watch decoded frames first. Older browsers may only report inbound video bytes.
export class MediaStallMonitor {
    private lastProgress:number|null=null
    private previous=new Map<string,VideoProgress>()
    private lastSample:number|null=null
    private activeSince:number|null=null

    reset(){
        this.previous.clear();this.lastProgress=null;this.lastSample=null;this.activeSince=null
    }

    sample(now:number,reports:ReadonlyArray<VideoProgress>,active:boolean){
        if(!active||!Number.isFinite(now)||now<0){this.reset();return false}
        if(this.lastSample!==null&&(now<this.lastSample||now-this.lastSample>5000))this.reset()
        this.lastSample=now
        this.activeSince??=now

        const current=new Map<string,VideoProgress>()
        const hasDecodedFrames=reports.some(report=>validCounter(report.frames))
        for(const report of reports){
            const prior=this.previous.get(report.id)
            const usesFrames=validCounter(report.frames)
            if(hasDecodedFrames&&!usesFrames)continue
            const count=usesFrames?report.frames:report.bytes
            if(!validCounter(count))continue
            const previous=usesFrames?prior?.frames:prior?.bytes
            if(count>0&&(!validCounter(previous)||count>previous))this.lastProgress=now
            current.set(report.id,report)
        }
        if(current.size)this.previous=current
        return this.lastProgress!==null?now-this.lastProgress>=15000:now-this.activeSince>=20000
    }
}
