export interface DebouncedFunction<Args extends unknown[]> {
    (...args: Args): void;
    cancel: () => void;
}

export default function debounce<Args extends unknown[]>(
    fn: (...args: Args) => void,
    wait = 300,
): DebouncedFunction<Args> {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const debounced = ((...args: Args) => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => fn(...args), wait);
    }) as DebouncedFunction<Args>;

    debounced.cancel = () => {
        if (timer) clearTimeout(timer);
        timer = undefined;
    };

    return debounced;
}
