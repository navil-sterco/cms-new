import { useForm } from '@inertiajs/react';
import useCtrlSSubmit from '@/hooks/useCtrlSSubmit';
import type { CmsPage, CmsTab, ParentPageOption } from '@/types/cms';

const displayLocationOptions = [
    { value: 'header', label: 'Header' },
    { value: 'footer', label: 'Footer' },
    { value: 'quick-links', label: 'Quick Links' },
    { value: 'sidebar', label: 'Sidebar' },
] as const;

const normalizeDisplayLocation = (value: CmsPage['display_location']): string[] => {
    if (Array.isArray(value)) return value;
    if (!value) return [];
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed : [value];
        } catch {
            return [value];
        }
    }
    return [];
};

type PageSettingsFormProps = {
    page: CmsPage;
    tabs: CmsTab[];
    parentPages: ParentPageOption[];
};

export default function PageSettingsForm({ page, tabs, parentPages }: PageSettingsFormProps) {
    const { data, setData, put, errors, processing } = useForm({
        title: page.title || '',
        slug: page.slug || '',
        overwrite_url: page.overwrite_url || '',
        page_type: page.page_type || 'modular',
        display_location: normalizeDisplayLocation(page.display_location),
        is_published: page.is_published ?? true,
        target_blank: page.target_blank ?? false,
        tab_id: page.tab_id || '',
        display_order: page.display_order ?? 1000,
        parent_page_id: page.parent_page_id || '',
    });

    const hasParentPage = Boolean(data.parent_page_id);

    const toggleDisplayLocation = (value: string) => {
        setData((prev) => {
            const exists = prev.display_location.includes(value);
            return {
                ...prev,
                display_location: exists
                    ? prev.display_location.filter((v) => v !== value)
                    : [...prev.display_location, value],
            };
        });
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        put(route('pages.studio-settings', page.id));
    };

    useCtrlSSubmit(handleSubmit, !processing);

    return (
        <div className="card border-0 shadow-sm mb-4">
            <div className="card-body">
                <div className="alert alert-light border mb-4">
                    <strong>Page settings</strong>
                    <p className="mb-0 small text-muted">
                        Set the title, URL, navigation, and publish state here. Switch to <em>Page content</em> to edit sections without leaving this screen.
                    </p>
                </div>

                <form onSubmit={handleSubmit}>
                    <div className="row">
                        <div className="mb-3 col-md-6">
                            <label className="form-label">
                                Page title <span className="text-danger">*</span>
                            </label>
                            <input
                                type="text"
                                className="form-control"
                                value={data.title}
                                onChange={(e) => setData('title', e.target.value)}
                                placeholder="About us"
                            />
                            {errors.title && <div className="text-danger small">{errors.title}</div>}
                        </div>

                        <div className="mb-3 col-md-6">
                            <label className="form-label">URL slug</label>
                            <input
                                type="text"
                                className="form-control"
                                value={data.slug}
                                onChange={(e) => setData('slug', e.target.value)}
                                placeholder="about-us"
                            />
                            {errors.slug && <div className="text-danger small">{errors.slug}</div>}
                            <div className="form-text">Leave empty to generate from the title.</div>
                        </div>

                        <div className="mb-3 col-md-6">
                            <label className="form-label">Page type</label>
                            <select
                                className="form-select"
                                value={data.page_type}
                                onChange={(e) => setData('page_type', e.target.value as CmsPage['page_type'])}
                            >
                                <option value="modular">Modular (sections + modules)</option>
                                <option value="cms">CMS sections only</option>
                            </select>
                        </div>

                        <div className="mb-3 col-md-6">
                            <label className="form-label">Parent page</label>
                            <select
                                className="form-select"
                                value={data.parent_page_id}
                                onChange={(e) => {
                                    const selectedId = e.target.value;
                                    setData((prev) => ({
                                        ...prev,
                                        parent_page_id: selectedId,
                                        tab_id: selectedId ? '' : prev.tab_id,
                                    }));
                                }}
                            >
                                <option value="">No parent</option>
                                {parentPages.map((item) => (
                                    <option key={item.id} value={item.id}>
                                        {item.title} ({item.slug})
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="mb-3 col-md-6">
                            <label className="form-label">Tab group</label>
                            <select
                                className="form-select"
                                value={data.tab_id}
                                onChange={(e) => setData('tab_id', e.target.value)}
                                disabled={hasParentPage}
                            >
                                <option value="">No tab</option>
                                {tabs.map((tab) => (
                                    <option key={tab.id} value={tab.id}>
                                        {tab.heading}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="mb-3 col-md-6">
                            <label className="form-label">Redirect URL (optional)</label>
                            <input
                                type="url"
                                className="form-control"
                                value={data.overwrite_url}
                                onChange={(e) => setData('overwrite_url', e.target.value)}
                                placeholder="https://…"
                            />
                        </div>

                        <div className="mb-3 col-md-8">
                            <label className="form-label">Show in navigation</label>
                            <div className="border d-flex flex-wrap gap-3 p-2 rounded">
                                {displayLocationOptions.map((option) => (
                                    <div className="form-check" key={option.value}>
                                        <input
                                            type="checkbox"
                                            className="form-check-input"
                                            id={`studio-loc-${option.value}`}
                                            checked={data.display_location.includes(option.value)}
                                            onChange={() => toggleDisplayLocation(option.value)}
                                        />
                                        <label className="form-check-label" htmlFor={`studio-loc-${option.value}`}>
                                            {option.label}
                                        </label>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="mb-3 col-md-4">
                            <label className="form-label">Display order</label>
                            <input
                                type="number"
                                className="form-control"
                                value={data.display_order}
                                onChange={(e) => setData('display_order', Number(e.target.value))}
                            />
                        </div>

                        <div className="mb-3 col-md-6">
                            <div className="form-check form-switch">
                                <input
                                    type="checkbox"
                                    className="form-check-input"
                                    checked={data.is_published}
                                    onChange={(e) => setData('is_published', e.target.checked)}
                                    role="switch"
                                />
                                <label className="form-check-label">Published</label>
                            </div>
                        </div>

                        <div className="mb-3 col-md-6">
                            <div className="form-check form-switch">
                                <input
                                    type="checkbox"
                                    className="form-check-input"
                                    checked={data.target_blank}
                                    onChange={(e) => setData('target_blank', e.target.checked)}
                                    role="switch"
                                />
                                <label className="form-check-label">Open links in new tab</label>
                            </div>
                        </div>
                    </div>

                    <button type="submit" className="btn btn-primary" disabled={processing}>
                        {processing ? 'Saving…' : 'Save page settings'}
                    </button>
                </form>
            </div>
        </div>
    );
}
