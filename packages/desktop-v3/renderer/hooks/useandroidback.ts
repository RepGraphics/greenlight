import {useEffect} from 'react'

export default function useAndroidBack(handleBack: () => boolean) {
    useEffect(() => {
        if (process.env.NEXT_PUBLIC_BUILD_TARGET !== 'android') return

        const onBack = (event: Event) => {
            if (event.defaultPrevented) return
            const dialog = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog:modal')).at(-1)
            if (dialog) {
                // Honor cancel listeners, including dialogs waiting for a save to complete.
                if (dialog.requestClose) dialog.requestClose()
                else if (dialog.dispatchEvent(new Event('cancel', {cancelable: true}))) dialog.close()
                event.preventDefault()
            } else if (handleBack()) event.preventDefault()
        }

        window.addEventListener('greenlight:android-back', onBack)
        return () => window.removeEventListener('greenlight:android-back', onBack)
    }, [handleBack])
}
