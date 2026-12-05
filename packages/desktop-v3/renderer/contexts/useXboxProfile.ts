import {useQuery} from '@tanstack/react-query'
import {xboxImage} from '../../shared/xboxart'
import {useAuth} from './AuthContext'
import {useTRPCClient, type RouterOutputs} from '../utils/trpc'

function readProfile(response: RouterOutputs['profile_get_current']) {
    const account = response.data?.profileUsers?.[0]
    const settings = Array.isArray(account?.settings) ? account.settings : []
    const value = (key: string) => {
        const setting = settings.find(item => item?.id === key)?.value
        return typeof setting === 'string' ? setting.trim() : undefined
    }
    const name = value('Gamertag') || value('GameDisplayName')
    const xuid = String(account?.id ?? '')
    if (!name || !/^\d{1,20}$/.test(xuid)) throw Error('Xbox profile unavailable')
    const score = value('Gamerscore')
    return {
        xuid,
        name: name.slice(0, 80),
        avatar: xboxImage(value('GameDisplayPicRaw')),
        gamerscore: score && /^\d{1,10}$/.test(score) ? Number(score) : undefined,
    }
}

export default function useXboxProfile() {
    const {getWebToken} = useAuth()
    const credentials = getWebToken()
    const client = useTRPCClient()
    const signedIn = Boolean(credentials.uhs && credentials.token)
    const profile = useQuery({
        queryKey: ['xbox-profile', credentials.uhs],
        queryFn: async ({signal}) => readProfile(await client.profile_get_current.query(credentials, {signal})),
        enabled: signedIn,
        staleTime: 60000,
        retry: false,
    })
    return {credentials, signedIn, profile}
}
