import type {RouterOutputs} from '../utils/trpc'

const stateLabels = {online: 'Online on Xbox', away: 'Away on Xbox', offline: 'Offline on Xbox'}

export default function XboxPresence({presence}: {presence: RouterOutputs['profile_get_presence']}) {
    return <div className="v3-xbox-presence">
        <p className="v3-xbox-presence-state" data-state={presence.state}>{stateLabels[presence.state]}</p>
        {presence.title && <p className="v3-xbox-presence-title">{presence.title}</p>}
        {presence.activity && presence.activity !== presence.title && <p className="v3-muted">{presence.activity}</p>}
    </div>
}
