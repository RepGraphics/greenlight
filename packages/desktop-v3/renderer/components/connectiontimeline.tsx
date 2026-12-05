import {connectionStageLabels,type ConnectionEvent} from '../../../desktop/renderer/lib/connectiontimeline'

export default function ConnectionTimeline({events, previous = false}: {events: ConnectionEvent[]; previous?: boolean}) {
    if (!events.length) return null
    return <div className="v3-connection-timeline">
        <h3>{previous ? 'Previous attempt timeline' : 'Connection timeline'}</h3>
        <ol aria-label="Connection steps and elapsed time">
            {events.map(({stage, elapsedSeconds}, index) => <li key={index} data-failed={stage === 'failed'}>
                <span>{connectionStageLabels[stage]}</span>
                <span className="v3-muted">{elapsedSeconds.toFixed(1)} s</span>
            </li>)}
        </ol>
    </div>
}
