export interface ModuleField {
    name: string;
    type: string;
    label: string;
    required?: boolean;
    placeholder?: string;
    is_slug?: boolean;
    default_value?: string;
    options?: string[];
}

export interface MappingGroup {
    group_label: string;
    group_name: string;
    fields: ModuleField[];
}

/** A page section as sent by ModuleEntryController@detail (available or attached to an entry). */
export interface DetailSection {
    id: number;
    name: string;
    identifier: string;
    fields_config: ModuleField[];
    mapping_config: MappingGroup[] | ModuleField[];
    mapping_enabled: boolean;
    pivot?: {
        id: number | null;
        order: number;
        section_data: string | null;
    };
}
