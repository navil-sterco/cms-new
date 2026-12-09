import { useState } from 'react';
import type { ReactNode } from 'react';
import { useForm } from '@inertiajs/react';
import { useModal } from './useModal';

type DeleteTarget = { id: number | string; name?: ReactNode; [key: string]: unknown };

export const useDeleteConfirmation = (deleteRouteName: string) => {
    const [itemToDelete, setItemToDelete] = useState<DeleteTarget | null>(null);
    const { get: destroy, processing } = useForm({});
    const { modalRef, show, hide } = useModal();

    const confirmDelete = (id: number | string, additionalData: Record<string, unknown> = {}) => {
        setItemToDelete({ id, ...additionalData });
        show();
    };

    const handleDelete = () => {
        if (!itemToDelete?.id) return;

        destroy(route(deleteRouteName, itemToDelete.id), {
            onSuccess: () => {
                hide();
                setItemToDelete(null);
            },
        });
    };

    const cancelDelete = () => {
        hide();
        setItemToDelete(null);
    };

    return {
        modalRef,
        itemToDelete,
        processing,
        confirmDelete,
        handleDelete,
        cancelDelete,
    };
};
