import { useEffect, useRef, useState } from 'react';

export const useModal = () => {
    const modalRef = useRef<HTMLDivElement>(null);
    const modalInstance = useRef<BootstrapModalInstance | null>(null);
    const [isOpen, setIsOpen] = useState(false);

    useEffect(() => {
        if (modalRef.current && typeof bootstrap !== 'undefined' && bootstrap) {
            modalInstance.current = new bootstrap.Modal(modalRef.current);

            const handleHidden = () => setIsOpen(false);
            const handleShown = () => setIsOpen(true);

            const element = modalRef.current;
            element.addEventListener('hidden.bs.modal', handleHidden);
            element.addEventListener('shown.bs.modal', handleShown);

            return () => {
                element.removeEventListener('hidden.bs.modal', handleHidden);
                element.removeEventListener('shown.bs.modal', handleShown);
                if (modalInstance.current) {
                    modalInstance.current.dispose();
                }

                // Cleanup body styles in case component unmounts while modal is open or animating
                document.body.classList.remove('modal-open');
                document.body.style.overflow = '';
                document.body.style.paddingRight = '';
                document.querySelectorAll('.modal-backdrop').forEach(el => el.remove());
            };
        }
    }, []);

    const show = () => {
        modalInstance.current?.show();
    };

    const hide = () => {
        modalInstance.current?.hide();
    };

    const toggle = () => {
        modalInstance.current?.toggle();
    };

    return { modalRef, show, hide, toggle, isOpen };
};