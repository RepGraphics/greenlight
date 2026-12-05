import {
    availableUpscaleMode,
    normalizeVideoUpscale,
    standardVideoUpscaleModes,
    videoUpscaleLabels,
    videoUpscaleModes,
    type VideoUpscale,
} from '../../shared/upscaling'

export default function UpscalingSelect({id, value, onChange}: {
    id?: string
    value: VideoUpscale
    onChange: (value: VideoUpscale) => void
}) {
    const desktop = process.env.NEXT_PUBLIC_BUILD_TARGET === 'electron'
    const modes = desktop ? videoUpscaleModes : standardVideoUpscaleModes
    return <select id={id} className="v3-field" value={availableUpscaleMode(value, desktop)}
        onChange={event => onChange(normalizeVideoUpscale(event.target.value))}>
        {modes.map(mode => <option key={mode} value={mode}>{videoUpscaleLabels[mode]}</option>)}
    </select>
}
