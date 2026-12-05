import XboxApiClient from 'xbox-webapi'
import { WebToken } from '../types/webtoken'
import { TRPCError } from '@trpc/server'

export default class smartglassController {

    private provider(token:WebToken) {
        if(token.uhs === '' || token.token === '') {
            throw new TRPCError({
                code: 'UNAUTHORIZED',
                message: '(WebApi) No token or uhs provided',
            });
        }

        const apiClient = new ((XboxApiClient as any) as { default: typeof XboxApiClient }).default({
            uhs: token.uhs,
            token: token.token
        })

        return apiClient.providers['smartglass']
    }

    getConsolesList(token:WebToken) {
        return this.provider(token).getConsolesList()
    }

    wakeConsole(token:WebToken, id:string) {
        return this.provider(token).powerOn(id)
    }
}
