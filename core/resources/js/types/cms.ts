export type CmsTab = {
    id: number;
    heading: string;
    subheading?: string | null;
    display_order?: number;
};

export type CmsPage = {
    id: number;
    title: string;
    slug: string;
    page_type: 'cms' | 'modular';
    display_location?: string[] | string | null;
    is_published?: boolean;
    target_blank?: boolean;
    tab_id?: number | string | null;
    display_order?: number;
    parent_page_id?: number | string | null;
    overwrite_url?: string | null;
};

export type ParentPageOption = {
    id: number;
    title: string;
    slug: string;
    page_type: string;
};

type ModuleCatalogEntry = {
    id: number;
    slug: string;
    label: string;
    is_published: boolean;
};

export type ModuleCatalogItem = {
    id: number;
    name: string;
    slug: string;
    attached_entry_ids: number[];
    entries: ModuleCatalogEntry[];
};

export type StudioTabId = 'content' | 'settings' | 'modules';

export type SectionFieldConfig = {
    name: string;
    type: string;
    label: string;
    required?: boolean;
    placeholder?: string;
    options?: string[];
};

export type SectionFieldDraft = {
    name: string;
    type: string;
    label: string;
    required: boolean;
    placeholder: string;
    options: string;
};

export type SectionFieldErrors = {
    label?: string;
    name?: string;
    options?: string;
};

export type SectionGroupErrors = {
    group_label?: string;
    group_name?: string;
};

export type SectionMappingGroup = {
    group_label: string;
    group_name: string;
    parent_group?: string;
    fields: SectionFieldConfig[];
    default_items?: unknown[];
};

export type SectionBuilderPivot = {
    id: number;
    order?: number | null;
    section_data?: string | null;
};

export type SectionBuilderDefinition = {
    id: number;
    name: string;
    identifier?: string;
    fields_config?: SectionFieldConfig[] | null;
    mapping_config?: SectionMappingGroup[] | SectionFieldConfig[] | null;
    mapping_enabled?: boolean;
};

export type SectionBuilderActiveSection = SectionBuilderDefinition & {
    pivot?: SectionBuilderPivot | null;
};

export type SectionBuilderRoutes = {
    store?: string;
    destroy?: string;
    destroyParams?: Record<string, string | number>;
};
