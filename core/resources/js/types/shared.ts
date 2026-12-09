export interface AuthUser {
    id: number;
    name: string;
    email: string;
    profile?: string | null;
}

export interface SidebarModule {
    id: number;
    name: string;
    slug: string;
}

export interface FlashMessages {
    success?: string | null;
    error?: string | null;
}

/** Props shared with every page by App\Http\Middleware\HandleInertiaRequests. */
export interface SharedProps {
    auth: {
        user: AuthUser;
        permissions: string[];
    };
    appName: string;
    appLogo: string;
    appUrl?: string;
    webUrl?: string;
    tinyMceApiKey?: string;
    modulesForSidebar: SidebarModule[];
    flash?: FlashMessages;
    errors: Record<string, string>;
    searchTerm?: string;
    /** Required so SharedProps satisfies Inertia's PageProps constraint in usePage<SharedProps & {...}>(). */
    [key: string]: unknown;
}

export interface PaginationLink {
    url: string | null;
    label: string;
    active: boolean;
}

export interface Paginated<T> {
    data: T[];
    links: PaginationLink[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from: number | null;
    to: number | null;
}
