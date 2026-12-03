import AuthController from './controller/auth.js';
import ProfileController from './controller/profile.js';
import SmartglassController from './controller/smartglass.js';
import { createPlatformRouter } from './router.js';

export { router, publicProcedure, createCallerFactory } from './router.js';

const auth = new AuthController();
export const appRouter = createPlatformRouter({
    auth: {
        startMsalAuth: () => auth.startMsalAuth(),
        verifyDeviceCode: deviceCode => auth.verifyDeviceCode(deviceCode),
        refreshUserToken: token => auth.refreshUserToken(token),
        getStreamingTokens: token => auth.getStreamingTokens(token),
        getWebToken: token => auth.getWebToken(token),
    },
    profile: new ProfileController(),
    smartglass: new SmartglassController(),
});

export default appRouter;
