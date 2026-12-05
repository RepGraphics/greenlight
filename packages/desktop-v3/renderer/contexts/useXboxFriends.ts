import {useQuery} from '@tanstack/react-query'
import {xboxImage} from '../../shared/xboxart'
import {useAuth} from './AuthContext'
import {useTRPCClient} from '../utils/trpc'

export type XboxFriend = {id: string; name: string; image?: string; status?: string; online: boolean; favorite: boolean}

export default function useXboxFriends() {
    const {getWebToken} = useAuth()
    const {uhs, token} = getWebToken()
    const client = useTRPCClient()
    return useQuery({
        queryKey: ['xbox-friends', uhs],
        queryFn: async ({signal}): Promise<XboxFriend[]> => {
            const response = await client.profile_get_friends.query({uhs, token}, {signal})
            if (!Array.isArray(response.data?.people)) throw Error('Friends list unavailable')
            return response.data.people.filter(friend => friend?.xuid && friend.gamertag).map(friend => ({
                id: friend.xuid, name: friend.gamertag, image: xboxImage(friend.displayPicRaw), status: friend.presenceText,
                online: friend.presenceState === 'Online', favorite: friend.isFavorite === true,
            }))
        },
        enabled: Boolean(uhs && token),
        staleTime: 60000,
        retry: false,
    })
}
