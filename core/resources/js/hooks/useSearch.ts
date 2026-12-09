import { useEffect, useRef } from 'react';
import { router } from '@inertiajs/react';
import debounce from '@/utils/debounce';

export const useDebouncedSearch = (query: string, url: string, extraParams?: Record<string, string>) => {
    // Kept in a ref so changing the extra filters does not itself re-trigger the search.
    const extraParamsRef = useRef(extraParams);
    extraParamsRef.current = extraParams;

    useEffect(() => {
        const delaySearch = debounce(() => {
            router.get(url, { search: query, ...extraParamsRef.current }, { preserveState: true, replace: true });
        }, 300);

        delaySearch();
        return () => delaySearch.cancel();
    }, [query, url]);
};
