declare global {
    interface ZiggyRouter {
        current: (name?: string, params?: unknown) => boolean | string | undefined;
    }

    function route(): ZiggyRouter;
    function route(name: string, params?: Record<string, unknown> | number | string | Array<number | string>): string;

    /** Global defined by public/assets/js/main.js (Sneat template). */
    function Main(): void;

    /** Optional dashboard widget initialiser; only called when defined. */
    function dashboardAnalitics(): void;

    interface BootstrapModalInstance {
        show: () => void;
        hide: () => void;
        toggle: () => void;
        dispose: () => void;
    }

    const bootstrap: {
        Modal: (new (element: Element) => BootstrapModalInstance) & {
            getInstance: (element: Element) => BootstrapModalInstance | null;
        };
    } | undefined;

    interface Window {
        bootstrap?: typeof bootstrap;
    }
}

export {};
