import type {KeyboardAction} from '../../../player/src/client/lib/input/keyboardcontroller'

const labels: Partial<Record<KeyboardAction, string>> = {
    LeftShoulder: 'LB', RightShoulder: 'RB', LeftTrigger: 'LT', RightTrigger: 'RT',
    LeftThumb: 'Left stick click', RightThumb: 'Right stick click', Nexus: 'Xbox guide',
    DPadUp: 'D-pad up', DPadDown: 'D-pad down', DPadLeft: 'D-pad left', DPadRight: 'D-pad right',
    LeftUp: 'Left stick up', LeftDown: 'Left stick down', LeftLeft: 'Left stick left', LeftRight: 'Left stick right',
    RightUp: 'Right stick up', RightDown: 'Right stick down', RightLeft: 'Right stick left', RightRight: 'Right stick right',
}

export const keyboardActionLabel = (action: KeyboardAction) => labels[action] ?? action
