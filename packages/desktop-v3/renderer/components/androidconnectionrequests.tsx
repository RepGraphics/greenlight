import {androidFailureLabels, androidRequestLabels, type AndroidConnectionRequest} from '../../../desktop/renderer/lib/androidconnectiondiagnostics'

export default function AndroidConnectionRequests({requests}: {requests?: AndroidConnectionRequest[]}) {
    if (!requests?.length) return null
    return <div className="v3-activity-table" tabIndex={0}>
        <table>
            <caption className="text-left font-semibold">Android connection requests</caption>
            <thead><tr>
                <th scope="col">Step</th><th scope="col">Result</th><th scope="col">Started</th><th scope="col">Duration</th>
            </tr></thead>
            <tbody>{requests.map((request,index) => <tr key={index}>
                <th scope="row">{androidRequestLabels[request.step]}</th>
                <td>{'status' in request ? 'HTTP ' + request.status : androidFailureLabels[request.failure]}</td>
                <td>{request.elapsedSeconds} s</td><td>{request.durationMs} ms</td>
            </tr>)}</tbody>
        </table>
    </div>
}
