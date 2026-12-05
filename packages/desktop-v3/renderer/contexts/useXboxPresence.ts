import {useQuery} from '@tanstack/react-query'
import {useAuth} from './AuthContext'
import {useTRPCClient} from '../utils/trpc'

export default function useXboxPresence(enabled: boolean, xuid?: string) {
    const {getWebToken} = useAuth()
    const token = getWebToken()
    const client = useTRPCClient()
    return useQuery({
        queryKey: ['xbox-presence', token.uhs, xuid ?? 'me'],
        queryFn: ({signal}) => client.profile_get_presence.query({token, xuid}, {signal}),
        enabled: process.env.NEXT_PUBLIC_BUILD_TARGET === 'electron' && enabled && Boolean(token.uhs && token.token),
        staleTime: 60000,
        retry: false,
    })
}
