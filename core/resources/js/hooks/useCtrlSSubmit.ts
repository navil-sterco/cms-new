import { useEffect } from 'react';

const useCtrlSSubmit = (
onSubmit: ((event?: React.FormEvent | Event) => void) | undefined, enabled = true) => {
    useEffect(() => {
        if (!enabled || typeof onSubmit !== 'function') {
            return;
        }

        const onKeyDown = (event: KeyboardEvent) => {
            const isMac = navigator.platform.toUpperCase().includes('MAC');
            const ctrlKey = isMac ? event.metaKey : event.ctrlKey;

            if (ctrlKey && event.key.toLowerCase() === 's') {
                event.preventDefault();
                onSubmit(event);
            }
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [onSubmit, enabled]);
};

export default useCtrlSSubmit;
