import '../css/app.css';

import type { ComponentType, ReactNode } from 'react';
import { createInertiaApp } from '@inertiajs/react';
import { resolvePageComponent } from 'laravel-vite-plugin/inertia-helpers';
import { createRoot } from 'react-dom/client';
import Layout from './Layouts/Layout';

type PageComponent = ComponentType<Record<string, unknown>> & {
    layout?: (page: ReactNode) => ReactNode;
};

const appName = import.meta.env.VITE_APP_NAME || 'Laravel';

createInertiaApp({
    title: (title) => `${title} - ${appName}`,
    resolve: (name) =>
        resolvePageComponent<{ default: PageComponent }>(
            `./Pages/${name}.tsx`,
            import.meta.glob<{ default: PageComponent }>('./Pages/**/*.tsx'),
        ).then((page) => {
            if (page.default.layout === undefined) {
                page.default.layout = (children) => <Layout>{children}</Layout>;
            }
            return page;
        }),
    setup({ el, App, props }) {
        const root = createRoot(el);
        root.render(<App {...props} />);
    },
    progress: {
        color: '#4B5563',
    },
});
