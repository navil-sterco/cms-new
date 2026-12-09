import { useForm } from '@inertiajs/react';

type MappingData = Record<string, number[]>;
type RouteParams = number | string | Array<number | string>;

export const useMapping = (
    entity: { id: number | string } | null | undefined,
    initialMappings: MappingData = {},
    routeParams: RouteParams | null = null,
) => {
    const { data, setData, post, processing, errors, reset } = useForm<MappingData>(initialMappings);
    const params = routeParams ?? entity?.id;

    const toggleItem = (id: number, field: string) => {
        const ids = data[field] || [];
        setData(field, ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]);
    };

    const toggleAll = (items: Array<{ id: number }>, field: string) => {
        const allIds = items.map((item) => item.id);
        const currentIds = data[field] || [];
        setData(field, currentIds.length === allIds.length ? [] : allIds);
    };

    const handleSubmit =
        (routeName: string, entityIdOrParams?: RouteParams, options: Record<string, unknown> = {}) =>
        (e: React.FormEvent) => {
            e.preventDefault();
            const targetParams = entityIdOrParams ?? params;
            post(route(routeName, targetParams), {
                preserveScroll: true,
                ...options,
            });
        };

    return {
        data,
        setData,
        processing,
        errors,
        reset,
        toggleItem,
        toggleAll,
        handleSubmit,
    };
};
