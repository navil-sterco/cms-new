import { Link } from '@inertiajs/react';
import type { StudioTabId } from '@/types/cms';

type PageStudioTabsProps = {
    pageId: number;
    activeTab: StudioTabId;
    showModules: boolean;
};

const tabs: { id: StudioTabId; label: string; hint: string }[] = [
    { id: 'content', label: 'Page content', hint: 'Sections & fields' },
    { id: 'settings', label: 'Settings', hint: 'Title, URL, nav' },
    { id: 'modules', label: 'Modules', hint: 'Testimonials, etc.' },
];

export default function PageStudioTabs({ pageId, activeTab, showModules }: PageStudioTabsProps) {
    const visible = showModules ? tabs : tabs.filter((t) => t.id !== 'modules');

    return (
        <ul className="nav nav-pills gap-2 mb-4 flex-wrap">
            {visible.map((tab) => (
                <li className="nav-item" key={tab.id}>
                    <Link
                        href={route('pages.sections', { page: pageId, tab: tab.id })}
                        className={`nav-link ${activeTab === tab.id ? 'active' : ''}`}
                        preserveScroll
                    >
                        <span className="d-block fw-semibold">{tab.label}</span>
                        <span className="d-block small opacity-75">{tab.hint}</span>
                    </Link>
                </li>
            ))}
        </ul>
    );
}
