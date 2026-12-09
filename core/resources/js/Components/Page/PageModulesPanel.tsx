import { Link, router } from '@inertiajs/react';
import { useMemo, useState } from 'react';
import type { CmsPage, ModuleCatalogItem } from '@/types/cms';

type PageModulesPanelProps = {
    page: CmsPage;
    moduleCatalog: ModuleCatalogItem[];
};

export default function PageModulesPanel({ page, moduleCatalog }: PageModulesPanelProps) {
    const [activeModuleId, setActiveModuleId] = useState<number | null>(
        moduleCatalog[0]?.id ?? null,
    );

    const activeModule = useMemo(
        () => moduleCatalog.find((m) => m.id === activeModuleId) ?? null,
        [moduleCatalog, activeModuleId],
    );

    const [selectedEntryIds, setSelectedEntryIds] = useState<number[]>(
        activeModule?.attached_entry_ids ?? [],
    );
    const [saving, setSaving] = useState(false);

    const selectModule = (moduleId: number) => {
        setActiveModuleId(moduleId);
        const mod = moduleCatalog.find((m) => m.id === moduleId);
        setSelectedEntryIds(mod?.attached_entry_ids ?? []);
    };

    const toggleEntry = (entryId: number) => {
        setSelectedEntryIds((prev) =>
            prev.includes(entryId) ? prev.filter((id) => id !== entryId) : [...prev, entryId],
        );
    };

    const saveModule = (e: React.FormEvent) => {
        e.preventDefault();
        if (!activeModule) return;
        setSaving(true);
        router.put(
            route('pages.studio-modules', page.id),
            {
                module_id: activeModule.id,
                entry_ids: selectedEntryIds,
            },
            {
                preserveScroll: true,
                onFinish: () => setSaving(false),
            },
        );
    };

    if (!moduleCatalog.length) {
        return (
            <div className="alert alert-info">
                No modules are configured yet.{' '}
                <Link href={route('modules.index')} className="alert-link">
                    Create a module
                </Link>{' '}
                (for example Testimonials), add entries, then attach them to this page here.
            </div>
        );
    }

    return (
        <div className="card border-0 shadow-sm mb-4">
            <div className="card-body">
                <div className="alert alert-light border mb-3">
                    <strong>Modules on this page</strong>
                    <p className="mb-0 small text-muted">
                        Choose which items (e.g. testimonials) appear on <em>this page only</em>. The same module can be used on many pages with different selections. Manage all entries under Elements in the sidebar.
                    </p>
                </div>

                <div className="row g-3">
                    <div className="col-md-4">
                        <div className="list-group">
                            {moduleCatalog.map((mod) => (
                                <button
                                    key={mod.id}
                                    type="button"
                                    className={`list-group-item list-group-item-action d-flex justify-content-between align-items-center ${
                                        mod.id === activeModuleId ? 'active' : ''
                                    }`}
                                    onClick={() => selectModule(mod.id)}
                                >
                                    <span>{mod.name}</span>
                                    <span className="badge bg-secondary rounded-pill">
                                        {mod.attached_entry_ids.length}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="col-md-8">
                        {activeModule && (
                            <form onSubmit={saveModule}>
                                <div className="d-flex justify-content-between align-items-center mb-2">
                                    <h6 className="mb-0">{activeModule.name}</h6>
                                    <Link
                                        href={route('modules.entries.index', {
                                            module: activeModule.id,
                                            page_id: page.id,
                                        })}
                                        className="btn btn-sm btn-outline-primary"
                                    >
                                        Manage all entries
                                    </Link>
                                </div>

                                <div className="border rounded p-2 mb-3" style={{ maxHeight: 360, overflowY: 'auto' }}>
                                    {activeModule.entries.length === 0 ? (
                                        <p className="text-muted small mb-0 p-2">
                                            No entries yet.{' '}
                                            <Link
                                                href={route('modules.entries.create', activeModule.id)}
                                                className="text-primary"
                                            >
                                                Add {activeModule.name}
                                            </Link>
                                        </p>
                                    ) : (
                                        activeModule.entries.map((entry) => (
                                            <label
                                                key={entry.id}
                                                className="d-flex align-items-center gap-2 py-2 px-2 border-bottom cursor-pointer"
                                            >
                                                <input
                                                    type="checkbox"
                                                    className="form-check-input mt-0"
                                                    checked={selectedEntryIds.includes(entry.id)}
                                                    onChange={() => toggleEntry(entry.id)}
                                                />
                                                <span className="flex-grow-1">{entry.label}</span>
                                                {!entry.is_published && (
                                                    <span className="badge bg-label-secondary">Draft</span>
                                                )}
                                            </label>
                                        ))
                                    )}
                                </div>

                                <button type="submit" className="btn btn-primary" disabled={saving}>
                                    {saving ? 'Saving…' : `Save ${activeModule.name} for this page`}
                                </button>
                            </form>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
