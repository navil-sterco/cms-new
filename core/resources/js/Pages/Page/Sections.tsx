import React, { useState, useEffect, useRef } from "react";
import { Link, router, usePage } from "@inertiajs/react";
import { ToastContainer, toast } from "react-toastify";
import { useModal } from "@/hooks/useModal";
import {
    GripVertical,
    Plus,
    Trash2,
    ChevronDown,
    ChevronUp,
    X,
    Blocks,
    Save,
    Upload,
    Image as ImageIcon,
    File,
    Boxes,
    Search,
    Type,
    Calendar,
    Hash,
    Mail,
    Palette,
    CheckSquare,
    Radio,
    FileText,
    Code,
    LayoutTemplate,
    Layers,
    Repeat,
    Braces,
    Table,
    Pencil,
} from "lucide-react";
import WisyswigEditor from "@/Components/Fields/WisyswigEditor";
import DeleteConfirmationModal from "@/Components/DeleteConfirmationModal";
import PageModulesPanel from "@/Components/Page/PageModulesPanel";
import PageSettingsForm from "@/Components/Page/PageSettingsForm";
import PageStudioTabs from "@/Components/Page/PageStudioTabs";
import useCtrlSSubmit from "@/hooks/useCtrlSSubmit";
import { useCan } from "@/hooks/useCan";
import type { SharedProps } from "@/types/shared";
import type {
    CmsPage,
    CmsTab,
    ModuleCatalogItem,
    ParentPageOption,
    SectionBuilderActiveSection,
    SectionBuilderDefinition,
    SectionBuilderRoutes,
    StudioTabId,
} from "@/types/cms";


/** Keys kept only in React state — not stored inside section_data JSON */
const SECTION_BUILDER_UI_KEYS = new Set([
    "section_id",
    "pivot_id",
    "order",
    "data",
    "mapping_items",
    "isCollapsed",
    "files",
    "mapping_files",
    "isNew",
    "dirty",
    "originalFingerprint",
]);

const pickPersistedExtrasFromParsed = (parsed) => {
    if (!parsed || typeof parsed !== "object") return {};
    const out = {};
    Object.keys(parsed).forEach((k) => {
        if (k !== "data" && k !== "mapping_items") out[k] = parsed[k];
    });
    return out;
};

const pickPersistedExtrasFromSection = (section) => {
    if (!section || typeof section !== "object") return {};
    const out = {};
    Object.keys(section).forEach((k) => {
        if (!SECTION_BUILDER_UI_KEYS.has(k)) out[k] = section[k];
    });
    return out;
};

const buildSectionDataJsonPayload = (section) => ({
    data: section.data ?? {},
    mapping_items:
        section.mapping_items &&
        typeof section.mapping_items === "object" &&
        !Array.isArray(section.mapping_items)
            ? section.mapping_items
            : {},
    ...pickPersistedExtrasFromSection(section),
});

const splitNonEmptyLines = (text) =>
    (text || "")
        .replace(/\r\n/g, "\n")
        .split("\n")
        .map((l) => l.replace(/\s+$/, ""))
        .filter((l) => l.length > 0);

const parseDelimitedLine = (line, delimiter) => {
    const cells = [];
    let cell = "";
    let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
        const char = line[index];
        if (char === '"' && line[index + 1] === '"' && quoted) {
            cell += '"';
            index += 1;
        } else if (char === '"') {
            quoted = !quoted;
        } else if (char === delimiter && !quoted) {
            cells.push(cell.trim());
            cell = "";
        } else {
            cell += char;
        }
    }
    cells.push(cell.trim());
    return cells;
};

const parseClipboardData = (text) => {
    const lines = splitNonEmptyLines(text);
    if (!lines.length) return { headers: [], rows: [] };

    const firstLineHasDelimiter = lines[0].includes("\t") || lines[0].includes(",");
    if (!firstLineHasDelimiter) {
        const pairs = lines.map((line) => line.match(/^\s*([^:]+?)\s*:\s*(.*)\s*$/));
        if (pairs.some((pair) => !pair)) return { headers: [], rows: [] };
        return {
            headers: pairs.map((pair) => pair[1].trim()),
            rows: [pairs.map((pair) => pair[2])],
        };
    }

    const delimiter = lines[0].includes("\t") ? "\t" : ",";
    const table = lines.map((line) => parseDelimitedLine(line, delimiter));
    return {
        headers: (table[0] || []).map((header) => header.trim()),
        rows: table.slice(1),
    };
};

const normalizeImportHeader = (value) =>
    String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

const cellValueFromPaste = (field, raw) => {
    if (field?.type === "checkbox") {
        const t = String(raw ?? "")
            .trim()
            .toLowerCase();
        return t === "1" || t === "true" || t === "yes";
    }
    if (field?.type === "number") {
        const n = parseFloat(String(raw ?? "").trim());
        return Number.isFinite(n) ? n : "";
    }
    if (field?.type === "link") {
        const value = String(raw ?? "").trim();
        const [text, ...urlParts] = value.split(/\s*\|\s*/);
        return urlParts.length
            ? { text, url: urlParts.join(" | ") }
            : { text: "", url: value };
    }
    return raw == null ? "" : String(raw);
};

const SectionBuilder = () => {
    const can = useCan();
    const { props } = usePage<SharedProps & {
    activeSections?: SectionBuilderActiveSection[];
    sections?: SectionBuilderDefinition[];
    page: CmsPage;
    sectionRoutes?: SectionBuilderRoutes;
    backUrl?: string;
    studioTab?: StudioTabId;
    tabs?: CmsTab[];
    parentPages?: ParentPageOption[];
    moduleCatalog?: ModuleCatalogItem[];
}>();
    const {
        activeSections = [],
        sections: availableSections = [],
        page,
        flash,
        sectionRoutes,
        backUrl,
        studioTab = "content",
        tabs = [],
        parentPages = [],
        moduleCatalog = [],
    } = props;

    const isEmbeddedEntryPage = Boolean(backUrl);
    const activeStudioTab = isEmbeddedEntryPage ? "content" : studioTab;

    const getSectionStoreRoute = () => {
        if (sectionRoutes?.store) return sectionRoutes.store;
        return route("pages.sections.store", { page: page.id });
    };

    const getSectionDestroyRoute = (pivotId) => {
        if (sectionRoutes?.destroy) {
            return route(sectionRoutes.destroy, {
                ...(sectionRoutes.destroyParams || {}),
                pivot: pivotId,
            });
        }
        return route("pages.sections.destroy", pivotId);
    };

    const [sections, setSections] = useState([]);
    const [draggedSection, setDraggedSection] = useState(null);
    /** Repeater row being dragged: scope identifies the list it belongs to. */
    const [dragRow, setDragRow] = useState<{ scope: string; from: number } | null>(null);
    const [dragOverRow, setDragOverRow] = useState<string | null>(null);
    const [showComponentPicker, setShowComponentPicker] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [filePreviews, setFilePreviews] = useState<Record<string, string>>({});
    const [isDraggable, setIsDraggable] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [searchTerm, setSearchTerm] = useState("");
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage] = useState(30);
    const [clipboardImports, setClipboardImports] = useState({});

    const { modalRef, show: showModal, hide: hideModal } = useModal();
    const searchInputRef = useRef(null);
    const [processingDelete, setProcessingDelete] = useState(false);

    const fieldTypeIcons = {
        text: <Type size={13} />,
        textarea: <FileText size={13} />,
        code: <Code size={13} />,
        number: <Hash size={13} />,
        email: <Mail size={13} />,
        url: <Mail size={13} />,
        select: <ChevronDown size={13} />,
        checkbox: <CheckSquare size={13} />,
        radio: <Radio size={13} />,
        file: <Upload size={13} />,
        image: <ImageIcon size={13} />,
        date: <Calendar size={13} />,
        color: <Palette size={13} />,
        link: <Braces size={13} />,
    };

    const isFileObject = (obj: unknown): obj is File => {
        if (!obj || typeof obj !== "object") return false;
        const candidate = obj as Partial<File>;
        return (
            typeof candidate.name === "string" &&
            typeof candidate.type === "string" &&
            typeof candidate.size === "number"
        );
    };

    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
    }, [flash]);

    useEffect(() => {
        if (activeSections && activeSections.length > 0) {
            const formatted = activeSections.map((activeSection, index) => {
                let parsedData = {};
                let mappingItemsByGroup: Record<string, Record<string, unknown>[]> = {};
                let parsed = null;
                if (activeSection.pivot?.section_data) {
                    try {
                        parsed = JSON.parse(activeSection.pivot.section_data);
                        if (parsed) {
                            parsedData = parsed.data || {};
                            mappingItemsByGroup = normalizeMappingItemsByGroup(
                                parsed.mapping_items,
                            );
                        }
                    } catch (e) {
                        parsedData = {};
                        parsed = null;
                    }
                }
                const persistExtras = pickPersistedExtrasFromParsed(parsed);
                return {
                    section_id: activeSection.id,
                    pivot_id: activeSection.pivot?.id,
                    order: activeSection.pivot?.order ?? index,
                    data: parsedData,
                    mapping_items: mappingItemsByGroup,
                    ...persistExtras,
                    isCollapsed: true,
                    files: {},
                    mapping_files: {},
                    isNew: false,
                    dirty: false,
                    originalFingerprint: createSectionFingerprint({
                        section_id: activeSection.id,
                        order: activeSection.pivot?.order ?? index,
                        data: parsedData,
                        mapping_items: mappingItemsByGroup,
                        ...persistExtras,
                    }),
                };
            });
            setSections(formatted);
            setTimeout(() => {
                const allPreviews = {};
                formatted.forEach((section, index) => {
                    Object.entries(section.data).forEach(([key, value]) => {
                        if (
                            typeof value === "string" &&
                            value &&
                            (value.match(/\.(jpg|jpeg|png|gif|svg|webp)$/i) ||
                                value.includes("assets/img/") ||
                                value.includes("assets/images/") ||
                                value.startsWith("http"))
                        ) {
                            allPreviews[`${index}_${key}`] = value;
                        }
                    });
                    Object.entries(section.mapping_items || {}).forEach(
                        ([groupName, items]) => {
                            (items || []).forEach((it, itemIndex) => {
                                Object.entries(it || {}).forEach(
                                    ([fieldName, value]) => {
                                        if (
                                            typeof value === "string" &&
                                            value &&
                                            (value.match(
                                                /\.(jpg|jpeg|png|gif|svg|webp)$/i,
                                            ) ||
                                                value.includes("assets/img/") ||
                                                value.includes(
                                                    "assets/images/",
                                                ) ||
                                                value.startsWith("http"))
                                        ) {
                                            allPreviews[
                                                `${index}_mapping_${groupName}_${itemIndex}_${fieldName}`
                                            ] = value;
                                        }
                                        if (
                                            Array.isArray(value) &&
                                            value.length > 0 &&
                                            typeof value[0] === "object" &&
                                            value[0] !== null &&
                                            !isFileObject(value[0])
                                        ) {
                                            value.forEach((nested, ni) => {
                                                Object.entries(
                                                    nested || {},
                                                ).forEach(([nf, nv]) => {
                                                    if (
                                                        typeof nv ===
                                                            "string" &&
                                                        nv &&
                                                        (nv.match(
                                                            /\.(jpg|jpeg|png|gif|svg|webp)$/i,
                                                        ) ||
                                                            nv.includes(
                                                                "assets/img/",
                                                            ) ||
                                                            nv.includes(
                                                                "assets/images/",
                                                            ) ||
                                                            nv.startsWith(
                                                                "http",
                                                            ))
                                                    ) {
                                                        allPreviews[
                                                            `${index}_mapping_${groupName}_${itemIndex}_${fieldName}_${ni}_${nf}`
                                                        ] = nv;
                                                    }
                                                });
                                            });
                                        }
                                    },
                                );
                            });
                        },
                    );
                });
                setFilePreviews(allPreviews);
            }, 100);
        } else {
            setSections([]);
        }
    }, [activeSections]);

    useEffect(() => {
        if (showComponentPicker && searchInputRef.current) {
            setTimeout(() => searchInputRef.current.focus(), 100);
        }
    }, [showComponentPicker]);

    const filteredSections = availableSections.filter(
        (section) =>
            searchTerm === "" ||
            section.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            section.identifier.toLowerCase().includes(searchTerm.toLowerCase()),
    );

    const totalPages = Math.ceil(filteredSections.length / itemsPerPage);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const paginatedSections = filteredSections.slice(
        startIndex,
        startIndex + itemsPerPage,
    );

    const isAssocObject = (obj) =>
        obj && typeof obj === "object" && !Array.isArray(obj);

    const normalizeMappingConfig = (raw) => {
        if (!Array.isArray(raw)) return [];
        if (raw[0] && isAssocObject(raw[0]) && Array.isArray(raw[0].fields)) {
            return raw.map((g) => ({
                group_label: g.group_label || "Repeatable Items",
                group_name: g.group_name || "items",
                parent_group:
                    typeof g.parent_group === "string" && g.parent_group.trim()
                        ? g.parent_group.trim()
                        : "",
                fields: Array.isArray(g.fields) ? g.fields : [],
                default_items: Array.isArray(g.default_items)
                    ? g.default_items
                    : [],
            }));
        }
        if (
            raw[0] &&
            isAssocObject(raw[0]) &&
            typeof raw[0].name === "string"
        ) {
            return [
                {
                    group_label: "Repeatable Items",
                    group_name: "items",
                    parent_group: "",
                    fields: raw,
                    default_items: [],
                },
            ];
        }
        return [];
    };

    const getChildMappingGroups = (groups, parentGroupName) =>
        (groups || []).filter(
            (g) => g.parent_group && g.parent_group === parentGroupName,
        );

    const isTopLevelMappingGroup = (g) =>
        !g.parent_group || String(g.parent_group).trim() === "";

    const normalizeMappingItemsByGroup = (
        mi: unknown,
    ): Record<string, Record<string, unknown>[]> => {
        if (Array.isArray(mi)) return { items: mi };
        if (isAssocObject(mi)) return mi as Record<string, Record<string, unknown>[]>;
        return {};
    };

    const createSectionFingerprint = (section) =>
        JSON.stringify({
            section_id: section.section_id,
            order: section.order,
            data: section.data || {},
            mapping_items: section.mapping_items || {},
            ...pickPersistedExtrasFromSection(section),
        });

    const buildEmptyMappingItem = (fields) => {
        const item = {};
        (fields || []).forEach((f) => {
            item[f.name] = f.type === "checkbox" ? false : "";
        });
        return item;
    };

    const buildSectionDefaults = (selectedSection) => {
        const data = {};
        const mapping_items = {};

        (selectedSection.fields_config || []).forEach((fc) => {
            if (fc.type === "checkbox") {
                data[fc.name] = fc.default ?? false;
            } else {
                data[fc.name] = fc.default ?? "";
            }
        });

        const groups = normalizeMappingConfig(
            selectedSection.mapping_config || [],
        );
        const makeDefaultItem = (group, defaults = {}, rowIndex = 0) => {
            const item = {};
            (group.fields || []).forEach((fc) => {
                if (Object.prototype.hasOwnProperty.call(defaults, fc.name)) {
                    item[fc.name] = defaults[fc.name];
                } else if (fc.type === "checkbox") {
                    item[fc.name] = fc.default ?? false;
                } else {
                    item[fc.name] = fc.default ?? "";
                }
            });
            // Repeaters inside this repeater: rows come from the dummy content of this row
            // (or from the nested group's own default rows for the first row).
            getChildMappingGroups(groups, group.group_name).forEach((child) => {
                const nestedDefaults = Array.isArray(defaults[child.group_name])
                    ? defaults[child.group_name]
                    : rowIndex === 0 && Array.isArray(child.default_items)
                      ? child.default_items
                      : [];
                item[child.group_name] = nestedDefaults.map((row) =>
                    makeDefaultItem(child, row),
                );
            });
            return item;
        };
        groups.filter(isTopLevelMappingGroup).forEach((group) => {
            mapping_items[group.group_name] =
                Array.isArray(group.default_items) && group.default_items.length
                    ? group.default_items.map((item, rowIndex) =>
                          makeDefaultItem(group, item, rowIndex),
                      )
                    : [makeDefaultItem(group)];
        });

        return { data, mapping_items };
    };

    const addSection = (sectionId) => {
        const selectedSection = availableSections.find(
            (s) => s.id == sectionId,
        );
        if (!selectedSection) {
            toast.error("Section not found");
            return;
        }
        const defaults = buildSectionDefaults(selectedSection);
        const newSection = {
            section_id: parseInt(sectionId),
            order: sections.length,
            data: defaults.data,
            mapping_items: defaults.mapping_items,
            isCollapsed: false,
            files: {},
            mapping_files: {},
            isNew: true,
            dirty: true,
            originalFingerprint: null,
        };
        setSections((prev) => [...prev, newSection]);
        setShowComponentPicker(false);
        setSearchTerm("");
        setCurrentPage(1);
        toast.success(`${selectedSection.name} added`);
    };

    const showDeleteModal = (sectionIndex) => {
        setDeleteTarget(sectionIndex);
        showModal();
    };

    const cancelDelete = () => {
        setDeleteTarget(null);
        hideModal();
    };

    const confirmDelete = () => {
        if (deleteTarget === null) return;
        setProcessingDelete(true);
        const section = sections[deleteTarget];
        if (section.pivot_id) {
            router.get(getSectionDestroyRoute(section.pivot_id), {}, {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => {
                    removeSectionFromState(deleteTarget);
                    toast.success("Deleted");
                    hideModal();
                    setDeleteTarget(null);
                },
                onError: () => toast.error("Error deleting section"),
                onFinish: () => setProcessingDelete(false),
            });
        } else {
            removeSectionFromState(deleteTarget);
            toast.success("Removed");
            setProcessingDelete(false);
            hideModal();
            setDeleteTarget(null);
        }
    };

    const removeSectionFromState = (index) => {
        const updated = sections
            .filter((_, i) => i !== index)
            .map((s, i) => ({ ...s, order: i }));
        setSections(updated);
        const newPreviews = { ...filePreviews };
        Object.keys(filePreviews).forEach((k) => {
            if (k.startsWith(`${index}_`)) delete newPreviews[k];
        });
        setFilePreviews(newPreviews);
    };

    const updateSectionData = (si, fn, val) => {
        setSections((prev) =>
            prev.map((s, i) =>
                i !== si
                    ? s
                    : {
                          ...s,
                          data: { ...s.data, [fn]: val },
                          dirty: true,
                      },
            ),
        );
    };

    const updateMappingItem = (si, groupName, ii, fn, val) => {
        setSections((prev) =>
            prev.map((s, i) => {
                if (i !== si) return s;
                const groupItems = s.mapping_items?.[groupName] ?? [];
                return {
                    ...s,
                    mapping_items: {
                        ...s.mapping_items,
                        [groupName]: groupItems.map((item, j) =>
                            j !== ii ? item : { ...item, [fn]: val },
                        ),
                    },
                    dirty: true,
                };
            }),
        );
    };

    const importClipboardData = (sectionIndex, rawText, groupName) => {
        const selectedSection = getSelectedSection(sections[sectionIndex]?.section_id);
        if (!selectedSection || !rawText?.trim()) return;

        const { headers, rows } = parseClipboardData(rawText);
        if (!headers.length || !rows.length) {
            toast.error("Paste a table with a header row, or enter one Field: Value pair per line.");
            return;
        }

        const findColumn = (field) => {
            const names = [normalizeImportHeader(field.name), normalizeImportHeader(field.label)];
            return headers.findIndex((header) => names.includes(normalizeImportHeader(header)));
        };
        const regularFields = selectedSection.fields_config || [];
        const regularColumns = regularFields
            .map((field) => ({ field, column: findColumn(field) }))
            .filter(({ column }) => column >= 0);
        const groups = normalizeMappingConfig(selectedSection.mapping_config || []);
        const group = groups.find((candidate) => candidate.group_name === groupName);
        const mappingColumns = group
            ? (group.fields || [])
                .map((field) => ({ field, column: findColumn(field) }))
                .filter(({ column }) => column >= 0)
            : [];

        if (!regularColumns.length && !mappingColumns.length) {
            toast.error("No pasted column matched a field name or label in this section.");
            return;
        }

        const importedData = {};
        if (regularColumns.length) {
            regularColumns.forEach(({ field, column }) => {
                importedData[field.name] = cellValueFromPaste(field, rows[0]?.[column] ?? "");
            });
        }

        const importedItems = mappingColumns.length
            ? rows.map((row) => {
                const item = buildEmptyMappingItem(group.fields || []);
                mappingColumns.forEach(({ field, column }) => {
                    item[field.name] = cellValueFromPaste(field, row[column] ?? "");
                });
                return item;
            })
            : null;

        setSections((previous) => previous.map((section, index) => {
            if (index !== sectionIndex) return section;
            return {
                ...section,
                data: { ...section.data, ...importedData },
                mapping_items: importedItems
                    ? { ...section.mapping_items, [groupName]: importedItems }
                    : section.mapping_items,
                dirty: true,
            };
        }));

        const messageParts = [];
        if (regularColumns.length) messageParts.push(`${regularColumns.length} page field${regularColumns.length === 1 ? "" : "s"}`);
        if (importedItems) messageParts.push(`${importedItems.length} ${group.group_label || "repeatable"} item${importedItems.length === 1 ? "" : "s"}`);
        toast.success(`Imported ${messageParts.join(" and ")}.`);
    };

    const updateNestedMappingItem = (
        si,
        parentGroup,
        parentIndex,
        nestedGroup,
        nestedIndex,
        fn,
        val,
    ) => {
        setSections((prev) =>
            prev.map((s, i) => {
                if (i !== si) return s;
                const parentItems = s.mapping_items?.[parentGroup] ?? [];
                return {
                    ...s,
                    mapping_items: {
                        ...s.mapping_items,
                        [parentGroup]: parentItems.map((row, j) => {
                            if (j !== parentIndex) return row;
                            const nestedItems = Array.isArray(row[nestedGroup])
                                ? row[nestedGroup]
                                : [];
                            return {
                                ...row,
                                [nestedGroup]: nestedItems.map((cell, k) =>
                                    k !== nestedIndex
                                        ? cell
                                        : { ...cell, [fn]: val },
                                ),
                            };
                        }),
                    },
                    dirty: true,
                };
            }),
        );
    };

    const addMappingItem = (si, groupName) => {
        const ns = [...sections];
        if (!ns[si]) return;
        const sel = getSelectedSection(ns[si].section_id);
        const groups = normalizeMappingConfig(sel?.mapping_config || []);
        const group =
            groups.find((g) => g.group_name === groupName) || groups[0];
        if (!group) return;
        const newItem = buildEmptyMappingItem(group.fields || []);
        getChildMappingGroups(groups, groupName).forEach((cg) => {
            newItem[cg.group_name] = [];
        });
        if (!ns[si].mapping_items) ns[si].mapping_items = {};
        if (!ns[si].mapping_items[groupName])
            ns[si].mapping_items[groupName] = [];
        ns[si].mapping_items[groupName].push(newItem);
        ns[si].dirty = true;
        setSections(ns);
    };

    const addNestedMappingItem = (
        si,
        parentGroup,
        parentIndex,
        nestedGroupName,
    ) => {
        const ns = [...sections];
        if (!ns[si]) return;
        const sel = getSelectedSection(ns[si].section_id);
        const groups = normalizeMappingConfig(sel?.mapping_config || []);
        const child = groups.find(
            (g) =>
                g.group_name === nestedGroupName &&
                g.parent_group === parentGroup,
        );
        if (!child) return;
        const newNested = buildEmptyMappingItem(child.fields || []);
        if (!ns[si].mapping_items?.[parentGroup]?.[parentIndex]) return;
        const row = ns[si].mapping_items[parentGroup][parentIndex];
        if (!Array.isArray(row[nestedGroupName])) row[nestedGroupName] = [];
        row[nestedGroupName].push(newNested);
        ns[si].dirty = true;
        setSections(ns);
    };

    const removeNestedMappingItem = (
        si,
        parentGroup,
        parentIndex,
        nestedGroup,
        nestedIndex,
    ) => {
        const ns = [...sections];
        if (!ns[si]?.mapping_items?.[parentGroup]?.[parentIndex]?.[nestedGroup])
            return;
        ns[si].mapping_items[parentGroup][parentIndex][nestedGroup].splice(
            nestedIndex,
            1,
        );
        if (ns[si].mapping_files?.[parentGroup]?.[parentIndex]?.[nestedGroup]) {
            delete ns[si].mapping_files[parentGroup][parentIndex][nestedGroup][
                nestedIndex
            ];
        }
        const pkPrefix = `${si}_mapping_${parentGroup}_${parentIndex}_${nestedGroup}_${nestedIndex}`;
        setFilePreviews((prev) => {
            const np = { ...prev };
            Object.keys(np).forEach((k) => {
                if (k.startsWith(pkPrefix)) {
                    if (np[k]?.startsWith("blob:")) URL.revokeObjectURL(np[k]);
                    delete np[k];
                }
            });
            return np;
        });
        ns[si].dirty = true;
        setSections(ns);
    };

    const reorderList = <T,>(list: T[], from: number, to: number): T[] => {
        const copy = [...list];
        const [moved] = copy.splice(from, 1);
        copy.splice(to, 0, moved);
        return copy;
    };

    /** old index -> new index after moving one row. */
    const buildIndexMap = (length: number, from: number, to: number) => {
        const order = reorderList([...Array(length).keys()], from, to);
        const map: Record<number, number> = {};
        order.forEach((oldIndex, newIndex) => {
            map[oldIndex] = newIndex;
        });
        return map;
    };

    /** Preview keys look like `${prefix}${rowIndex}_...`; renumber them after a reorder. */
    const remapPreviewKeys = (prefix: string, map: Record<number, number>) => {
        setFilePreviews((prev) => {
            const next: Record<string, string> = {};
            Object.entries(prev).forEach(([key, url]) => {
                const match = key.startsWith(prefix) ? key.slice(prefix.length).match(/^(\d+)(_.*)$/) : null;
                if (match && map[Number(match[1])] !== undefined) {
                    next[`${prefix}${map[Number(match[1])]}${match[2]}`] = url;
                } else {
                    next[key] = url;
                }
            });
            return next;
        });
    };

    const remapFileIndexes = (files: Record<string, unknown> | undefined, map: Record<number, number>) => {
        if (!files) return files;
        const next: Record<string, unknown> = {};
        Object.entries(files).forEach(([index, value]) => {
            next[String(map[Number(index)] ?? index)] = value;
        });
        return next;
    };

    const moveMappingItem = (si: number, groupName: string, from: number, to: number) => {
        const length = sections[si]?.mapping_items?.[groupName]?.length ?? 0;
        if (from === to || from < 0 || to < 0 || from >= length || to >= length) return;
        const map = buildIndexMap(length, from, to);
        setSections((prev) =>
            prev.map((s, i) => {
                if (i !== si) return s;
                return {
                    ...s,
                    mapping_items: {
                        ...s.mapping_items,
                        [groupName]: reorderList(s.mapping_items[groupName], from, to),
                    },
                    mapping_files: s.mapping_files?.[groupName]
                        ? { ...s.mapping_files, [groupName]: remapFileIndexes(s.mapping_files[groupName], map) }
                        : s.mapping_files,
                    dirty: true,
                };
            }),
        );
        remapPreviewKeys(`${si}_mapping_${groupName}_`, map);
    };

    const moveNestedMappingItem = (
        si: number,
        parentGroup: string,
        parentIndex: number,
        nestedGroup: string,
        from: number,
        to: number,
    ) => {
        const length = sections[si]?.mapping_items?.[parentGroup]?.[parentIndex]?.[nestedGroup]?.length ?? 0;
        if (from === to || from < 0 || to < 0 || from >= length || to >= length) return;
        const map = buildIndexMap(length, from, to);
        setSections((prev) =>
            prev.map((s, i) => {
                if (i !== si) return s;
                const parentItems = s.mapping_items[parentGroup].map((row, j) =>
                    j !== parentIndex ? row : { ...row, [nestedGroup]: reorderList(row[nestedGroup], from, to) },
                );
                const parentFiles = s.mapping_files?.[parentGroup]?.[parentIndex];
                const nextFiles =
                    parentFiles?.[nestedGroup]
                        ? {
                              ...s.mapping_files,
                              [parentGroup]: {
                                  ...s.mapping_files[parentGroup],
                                  [parentIndex]: {
                                      ...parentFiles,
                                      [nestedGroup]: remapFileIndexes(parentFiles[nestedGroup], map),
                                  },
                              },
                          }
                        : s.mapping_files;
                return {
                    ...s,
                    mapping_items: { ...s.mapping_items, [parentGroup]: parentItems },
                    mapping_files: nextFiles,
                    dirty: true,
                };
            }),
        );
        remapPreviewKeys(`${si}_mapping_${parentGroup}_${parentIndex}_${nestedGroup}_`, map);
    };

    /** Props that make a repeater row a drop target for rows of the same list. */
    const rowDropProps = (scope: string, index: number, onMove: (from: number, to: number) => void) => ({
        onDragOver: (e: React.DragEvent) => {
            if (dragRow?.scope !== scope) return;
            e.preventDefault();
            e.stopPropagation();
            setDragOverRow(`${scope}|${index}`);
        },
        onDrop: (e: React.DragEvent) => {
            if (dragRow?.scope !== scope) return;
            e.preventDefault();
            e.stopPropagation();
            onMove(dragRow.from, index);
            setDragRow(null);
            setDragOverRow(null);
        },
        style:
            dragRow?.scope === scope && dragOverRow === `${scope}|${index}` && dragRow.from !== index
                ? { outline: "2px dashed #696cff", outlineOffset: 2 }
                : undefined,
    });

    /** Grip that starts dragging a repeater row (the row itself is not draggable, so inputs stay usable). */
    const rowDragHandle = (scope: string, index: number) => (
        <span
            draggable
            title="Drag to reorder"
            className="sb-drag-grip"
            style={{ cursor: "grab", display: "inline-flex", marginRight: 6 }}
            onClick={(e) => e.stopPropagation()}
            onDragStart={(e) => {
                e.stopPropagation();
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", scope);
                setDragRow({ scope, from: index });
            }}
            onDragEnd={() => {
                setDragRow(null);
                setDragOverRow(null);
            }}
        >
            <GripVertical size={14} />
        </span>
    );

    const removeMappingItem = (si, groupName, ii) => {
        const ns = [...sections];
        if (!ns[si]?.mapping_items?.[groupName]) return;

        setFilePreviews((prev) => {
            const np = { ...prev };
            const keysToUpdate = [];

            Object.keys(np).forEach((k) => {
                const pkPrefix = `${si}_mapping_${groupName}_`;
                if (k.startsWith(pkPrefix)) {
                    const afterPrefix = k.substring(pkPrefix.length);
                    const itemIdxStr = afterPrefix.split("_")[0];
                    const itemIdx = parseInt(itemIdxStr);

                    if (itemIdx === ii) {
                        if (np[k]?.startsWith("blob:"))
                            URL.revokeObjectURL(np[k]);
                        delete np[k];
                    } else if (itemIdx > ii) {
                        keysToUpdate.push({
                            oldKey: k,
                            oldIdx: itemIdx,
                            newIdx: itemIdx - 1,
                        });
                    }
                }
            });

            keysToUpdate.forEach(({ oldKey, oldIdx, newIdx }) => {
                const newKey = oldKey.replace(
                    `_mapping_${groupName}_${oldIdx}_`,
                    `_mapping_${groupName}_${newIdx}_`,
                );
                np[newKey] = np[oldKey];
                delete np[oldKey];
            });

            return np;
        });

        ns[si].mapping_items[groupName].splice(ii, 1);
        if (ns[si].mapping_files?.[groupName]) {
            const oldFiles = ns[si].mapping_files[groupName];
            const newFiles = {};
            let newIdx = 0;

            Object.keys(oldFiles)
                .map(Number)
                .sort((a, b) => a - b)
                .forEach((oldIdx) => {
                    if (oldIdx !== ii) {
                        newFiles[newIdx] = oldFiles[oldIdx];
                        newIdx++;
                    }
                });

            ns[si].mapping_files[groupName] = newFiles;
        }

        ns[si].dirty = true;
        setSections(ns);
    };

    /** @param {null|{ groupName: string, itemIndex: number, nestedGroup?: string|null, nestedItemIndex?: number|null }} mapCtx */
    const handleFileUpload = (
        si,
        fn,
        file,
        isMapping = false,
        mapCtx = null,
    ) => {
        const ns = [...sections];
        if (!ns[si]) return;
        if (
            isMapping &&
            mapCtx?.groupName != null &&
            mapCtx.itemIndex != null
        ) {
            const { groupName, itemIndex, nestedGroup, nestedItemIndex } =
                mapCtx;
            if (!ns[si].mapping_files) ns[si].mapping_files = {};
            if (!ns[si].mapping_files[groupName])
                ns[si].mapping_files[groupName] = {};
            if (!ns[si].mapping_files[groupName][itemIndex])
                ns[si].mapping_files[groupName][itemIndex] = {};
            if (nestedGroup != null && nestedItemIndex != null) {
                if (!ns[si].mapping_files[groupName][itemIndex][nestedGroup])
                    ns[si].mapping_files[groupName][itemIndex][nestedGroup] =
                        {};
                if (
                    !ns[si].mapping_files[groupName][itemIndex][nestedGroup][
                        nestedItemIndex
                    ]
                ) {
                    ns[si].mapping_files[groupName][itemIndex][nestedGroup][
                        nestedItemIndex
                    ] = {};
                }
                ns[si].mapping_files[groupName][itemIndex][nestedGroup][
                    nestedItemIndex
                ][fn] = file;
                if (!ns[si].mapping_items?.[groupName]?.[itemIndex]) {
                    ns[si].dirty = true;
                    setSections(ns);
                    return;
                }
                if (
                    !Array.isArray(
                        ns[si].mapping_items[groupName][itemIndex][nestedGroup],
                    )
                ) {
                    ns[si].mapping_items[groupName][itemIndex][nestedGroup] =
                        [];
                }
                if (
                    !ns[si].mapping_items[groupName][itemIndex][nestedGroup][
                        nestedItemIndex
                    ]
                ) {
                    ns[si].mapping_items[groupName][itemIndex][nestedGroup][
                        nestedItemIndex
                    ] = {};
                }
                ns[si].mapping_items[groupName][itemIndex][nestedGroup][
                    nestedItemIndex
                ][fn] = file.name;
            } else {
                ns[si].mapping_files[groupName][itemIndex][fn] = file;
                if (!ns[si].mapping_items) ns[si].mapping_items = {};
                if (!ns[si].mapping_items[groupName])
                    ns[si].mapping_items[groupName] = [];
                if (!ns[si].mapping_items[groupName][itemIndex])
                    ns[si].mapping_items[groupName][itemIndex] = {};
                ns[si].mapping_items[groupName][itemIndex][fn] = file.name;
            }
        } else {
            ns[si].files[fn] = file;
            ns[si].data[fn] = file.name;
        }
        if (file.type.startsWith("image/")) {
            const previewUrl = URL.createObjectURL(file);
            const pk =
                isMapping &&
                mapCtx?.groupName != null &&
                mapCtx.itemIndex != null
                    ? mapCtx.nestedGroup != null &&
                      mapCtx.nestedItemIndex != null
                        ? `${si}_mapping_${mapCtx.groupName}_${mapCtx.itemIndex}_${mapCtx.nestedGroup}_${mapCtx.nestedItemIndex}_${fn}`
                        : `${si}_mapping_${mapCtx.groupName}_${mapCtx.itemIndex}_${fn}`
                    : `${si}_${fn}`;
            setFilePreviews((prev) => ({ ...prev, [pk]: previewUrl }));
        }
        ns[si].dirty = true;
        setSections(ns);
    };

    /** @param {null|{ groupName: string, itemIndex: number, nestedGroup?: string|null, nestedItemIndex?: number|null }} mapCtx */
    const removeFile = (si, fn, isMapping = false, mapCtx = null) => {
        const ns = [...sections];
        if (!ns[si]) return;
        if (
            isMapping &&
            mapCtx?.groupName != null &&
            mapCtx.itemIndex != null
        ) {
            const { groupName, itemIndex, nestedGroup, nestedItemIndex } =
                mapCtx;
            if (nestedGroup != null && nestedItemIndex != null) {
                if (
                    ns[si].mapping_files?.[groupName]?.[itemIndex]?.[
                        nestedGroup
                    ]?.[nestedItemIndex]
                ) {
                    delete ns[si].mapping_files[groupName][itemIndex][
                        nestedGroup
                    ][nestedItemIndex][fn];
                }
                if (
                    ns[si].mapping_items?.[groupName]?.[itemIndex]?.[
                        nestedGroup
                    ]?.[nestedItemIndex]
                ) {
                    ns[si].mapping_items[groupName][itemIndex][nestedGroup][
                        nestedItemIndex
                    ][fn] = "";
                }
            } else {
                if (ns[si].mapping_files?.[groupName]?.[itemIndex])
                    delete ns[si].mapping_files[groupName][itemIndex][fn];
                if (ns[si].mapping_items?.[groupName]?.[itemIndex])
                    ns[si].mapping_items[groupName][itemIndex][fn] = "";
            }
        } else {
            delete ns[si].files[fn];
            ns[si].data[fn] = "";
        }
        const pk =
            isMapping && mapCtx?.groupName != null && mapCtx.itemIndex != null
                ? mapCtx.nestedGroup != null && mapCtx.nestedItemIndex != null
                    ? `${si}_mapping_${mapCtx.groupName}_${mapCtx.itemIndex}_${mapCtx.nestedGroup}_${mapCtx.nestedItemIndex}_${fn}`
                    : `${si}_mapping_${mapCtx.groupName}_${mapCtx.itemIndex}_${fn}`
                : `${si}_${fn}`;
        setFilePreviews((prev) => {
            if (prev[pk]?.startsWith("blob:")) URL.revokeObjectURL(prev[pk]);
            const np = { ...prev };
            delete np[pk];
            return np;
        });
        ns[si].dirty = true;
        setSections(ns);
    };

    const toggleSectionCollapse = (index) => {
        const ns = [...sections];
        if (!ns[index]) return;
        ns[index].isCollapsed = !ns[index].isCollapsed;
        setSections(ns);
    };

    const handleSectionDragStart = (e, index) => {
        if (!isDraggable) return;
        setDraggedSection(index);
        e.dataTransfer.effectAllowed = "move";
    };
    const handleSectionDragOver = (e) => {
        if (!isDraggable) return;
        e.preventDefault();
    };
    const handleSectionDrop = (e, dropIndex) => {
        if (!isDraggable || draggedSection === null) return;
        e.preventDefault();
        const ns = [...sections];
        const [removed] = ns.splice(draggedSection, 1);
        ns.splice(dropIndex, 0, removed);
        setSections(
            ns.map((s, i) => ({
                ...s,
                order: i,
                dirty: s.order !== i ? true : s.dirty,
            })),
        );
        setDraggedSection(null);
    };

    const getSelectedSection = (id) =>
        availableSections.find((s) => s.id == id);

    /** When isMapping, `mapCtx` is { groupName, itemIndex, nestedGroup?, nestedItemIndex? } */
    const renderFieldInput = (
        field,
        value,
        onChange,
        placeholder,
        required,
        si,
        fn,
        isMapping = false,
        mapCtx = null,
    ) => {
        const groupName = isMapping ? mapCtx?.groupName || "items" : null;
        const itemIndex = isMapping ? (mapCtx?.itemIndex ?? null) : null;
        const nestedGroup = isMapping ? (mapCtx?.nestedGroup ?? null) : null;
        const nestedItemIndex = isMapping
            ? (mapCtx?.nestedItemIndex ?? null)
            : null;
        const pk = isMapping
            ? nestedGroup != null && nestedItemIndex != null
                ? `${si}_mapping_${groupName}_${itemIndex}_${nestedGroup}_${nestedItemIndex}_${fn}`
                : `${si}_mapping_${groupName}_${itemIndex}_${fn}`
            : `${si}_${fn}`;
        const nestedFileLeaf =
            isMapping && nestedGroup != null && nestedItemIndex != null
                ? sections[si]?.mapping_files?.[groupName]?.[itemIndex]?.[
                      nestedGroup
                  ]?.[nestedItemIndex]?.[fn]
                : null;
        const hasFile = isMapping
            ? nestedFileLeaf ||
              (!nestedGroup &&
                  sections[si]?.mapping_files?.[groupName]?.[itemIndex]?.[
                      fn
                  ]) ||
              filePreviews[pk]
            : sections[si]?.files?.[fn] || filePreviews[pk];
        const fileValue = isMapping
            ? nestedGroup != null && nestedItemIndex != null
                ? nestedFileLeaf
                : sections[si]?.mapping_files?.[groupName]?.[itemIndex]?.[fn]
            : sections[si]?.files?.[fn];
        const fileMapCtx =
            isMapping && groupName != null && itemIndex != null
                ? { groupName, itemIndex, nestedGroup, nestedItemIndex }
                : null;

        switch (field.type) {
            case "link": {
                const linkValue =
                    value && typeof value === "object" ? value : {};
                const updateLink = (key, nextValue) =>
                    onChange({ ...linkValue, [key]: nextValue });

                return (
                    <div className="sb-link-fields">
                        <input
                            type="text"
                            className="sb-input"
                            value={linkValue.text || ""}
                            onChange={(e) => updateLink("text", e.target.value)}
                            required={required}
                            placeholder="Link text"
                        />
                        <input
                            type="text"
                            className="sb-input"
                            value={linkValue.url || ""}
                            onChange={(e) => updateLink("url", e.target.value)}
                            required={required}
                            placeholder="https://example.com"
                        />
                    </div>
                );
            }
            case "code":
                return (
                    <div className="sb-code-wrap">
                        <WisyswigEditor
                            value={value || ""}
                            onChange={onChange}
                            language={field.language || "html"}
                            height="400px"
                        />
                    </div>
                );
            case "textarea":
                return (
                    <textarea
                        className="sb-input"
                        value={value || ""}
                        onChange={(e) => onChange(e.target.value)}
                        rows={4}
                        required={required}
                        placeholder={placeholder}
                        style={{ resize: "vertical", minHeight: 80 }}
                    />
                );
            case "select":
                return (
                    <select
                        className="sb-input"
                        value={value || ""}
                        onChange={(e) => onChange(e.target.value)}
                        required={required}
                    >
                        <option value="">Choose an option…</option>
                        {field.options?.map((opt, i) => (
                            <option key={i} value={opt.value || opt}>
                                {opt.label || opt}
                            </option>
                        ))}
                    </select>
                );
            case "checkbox":
                return (
                    <label className="sb-checkbox-label">
                        <input
                            type="checkbox"
                            className="sb-checkbox"
                            checked={value || false}
                            onChange={(e) => onChange(e.target.checked)}
                            required={required}
                        />
                        <span className="sb-checkbox-box" />
                        <span className="sb-checkbox-text">{field.label}</span>
                    </label>
                );
            case "radio":
                return (
                    <div className="sb-radio-group">
                        {field.options?.map((opt, i) => (
                            <label key={i} className="sb-radio-label">
                                <input
                                    type="radio"
                                    className="sb-radio"
                                    name={`${si}_${fn}${isMapping ? `_m_${groupName}_${itemIndex}${nestedGroup != null ? `_n_${nestedGroup}_${nestedItemIndex}` : ""}` : ""}`}
                                    value={opt.value || opt}
                                    checked={value === (opt.value || opt)}
                                    onChange={(e) => onChange(e.target.value)}
                                    required={required}
                                />
                                <span className="sb-radio-dot" />
                                <span>{opt.label || opt}</span>
                            </label>
                        ))}
                    </div>
                );
            case "color":
                return (
                    <div className="sb-color-wrap">
                        <input
                            type="color"
                            className="sb-color-swatch"
                            value={value || "#3b82f6"}
                            onChange={(e) => onChange(e.target.value)}
                        />
                        <input
                            type="text"
                            className="sb-input"
                            value={value || "#3b82f6"}
                            onChange={(e) => onChange(e.target.value)}
                            placeholder={placeholder}
                        />
                    </div>
                );
            case "image":
                return (
                    <div>
                        {hasFile && (
                            <div className="sb-file-preview">
                                <div className="sb-file-preview-info">
                                    {fileValue ? (
                                        fileValue.type.startsWith("image/") ? (
                                            <ImageIcon size={14} />
                                        ) : (
                                            <File size={14} />
                                        )
                                    ) : (
                                        <ImageIcon size={14} />
                                    )}
                                    <span>
                                        {fileValue
                                            ? fileValue.name
                                            : "Existing file"}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className="sb-btn-icon-danger"
                                    onClick={() =>
                                        removeFile(
                                            si,
                                            fn,
                                            isMapping,
                                            fileMapCtx,
                                        )
                                    }
                                >
                                    <Trash2 size={12} />
                                </button>
                                {filePreviews[pk] && (
                                    <div className="sb-file-thumb">
                                        <img
                                            src={filePreviews[pk]}
                                            alt="Preview"
                                            onError={(e) =>
                                                (e.currentTarget.style.display =
                                                    "none")
                                            }
                                        />
                                    </div>
                                )}
                            </div>
                        )}
                        <label
                            className="sb-file-input-label"
                            htmlFor={`file-${si}-${fn}${isMapping ? `-m-${groupName}-${itemIndex}${nestedGroup != null ? `-n-${nestedGroup}-${nestedItemIndex}` : ""}` : ""}`}
                        >
                            <Upload size={14} />
                            <span>
                                {hasFile ? "Replace file" : "Choose file"}
                            </span>
                            <input
                                type="file"
                                id={`file-${si}-${fn}${isMapping ? `-m-${groupName}-${itemIndex}${nestedGroup != null ? `-n-${nestedGroup}-${nestedItemIndex}` : ""}` : ""}`}
                                accept={
                                    field.accept ||
                                    "image/png,image/jpeg,image/jpg,image/gif,image/svg+xml,image/webp"
                                }
                                onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f)
                                        handleFileUpload(
                                            si,
                                            fn,
                                            f,
                                            isMapping,
                                            fileMapCtx,
                                        );
                                }}
                                style={{ display: "none" }}
                            />
                        </label>
                        <p className="sb-file-hint">
                            JPG, PNG, GIF, SVG, WebP — max 3 MB
                        </p>
                    </div>
                );
            case "file":
                return (
                    <div>
                        {hasFile && (
                            <div className="sb-file-preview">
                                <div className="sb-file-preview-info">
                                    {fileValue ? (
                                        fileValue.type.startsWith("image/") ? (
                                            <ImageIcon size={14} />
                                        ) : (
                                            <File size={14} />
                                        )
                                    ) : (
                                        <ImageIcon size={14} />
                                    )}
                                    <span>
                                        {fileValue
                                            ? fileValue.name
                                            : "Existing file"}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className="sb-btn-icon-danger"
                                    onClick={() =>
                                        removeFile(
                                            si,
                                            fn,
                                            isMapping,
                                            fileMapCtx,
                                        )
                                    }
                                >
                                    <Trash2 size={12} />
                                </button>
                                {filePreviews[pk] && (
                                    <div className="sb-file-thumb">
                                        <img
                                            src={filePreviews[pk]}
                                            alt="Preview"
                                            onError={(e) =>
                                                (e.currentTarget.style.display =
                                                    "none")
                                            }
                                        />
                                    </div>
                                )}
                            </div>
                        )}
                        <label
                            className="sb-file-input-label"
                            htmlFor={`file-${si}-${fn}${isMapping ? `-m-${groupName}-${itemIndex}${nestedGroup != null ? `-n-${nestedGroup}-${nestedItemIndex}` : ""}` : ""}`}
                        >
                            <Upload size={14} />
                            <span>
                                {hasFile ? "Replace file" : "Choose file"}
                            </span>
                            <input
                                type="file"
                                id={`file-${si}-${fn}${isMapping ? `-m-${groupName}-${itemIndex}${nestedGroup != null ? `-n-${nestedGroup}-${nestedItemIndex}` : ""}` : ""}`}
                                accept={
                                    field.accept ||
                                    "image/png,image/jpeg,image/jpg,image/gif,image/svg+xml,image/webp,video/mp4,video/quicktime,video/x-msvideo,application/pdf,.pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.doc,.docx"
                                }
                                onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f)
                                        handleFileUpload(
                                            si,
                                            fn,
                                            f,
                                            isMapping,
                                            fileMapCtx,
                                        );
                                }}
                                style={{ display: "none" }}
                            />
                        </label>
                        <p className="sb-file-hint">
                            Images, video, PDF, Word — max 3 MB
                        </p>
                    </div>
                );
            default:
                return (
                    <input
                        type={field.type}
                        className="sb-input"
                        value={value || ""}
                        onChange={(e) => onChange(e.target.value)}
                        required={required}
                        placeholder={placeholder}
                    />
                );
        }
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!page?.id) {
            toast.error("Page not found");
            return;
        }
        const changedSections = sections.filter((section) => {
            if (!section.section_id) return false;
            if (section.isNew || section.dirty) return true;
            if (section.files && Object.keys(section.files).length > 0)
                return true;
            if (
                section.mapping_files &&
                Object.keys(section.mapping_files).length > 0
            )
                return true;
            if (!section.originalFingerprint) return true;
            return (
                section.originalFingerprint !==
                createSectionFingerprint(section)
            );
        });
        const hasOrderChange = sections.some((s) => {
            if (!s.originalFingerprint || !s.section_id) return false;
            try {
                const fp = JSON.parse(s.originalFingerprint);
                return (fp.order ?? 0) !== (s.order ?? 0);
            } catch {
                return false;
            }
        });
        const sectionsToSave = hasOrderChange
            ? sections.filter((s) => s.section_id)
            : changedSections;
        if (sectionsToSave.length === 0) {
            toast.info("No changes to save");
            return;
        }
        setIsSaving(true);
        const formData = new FormData();
        formData.append("page_id", String(page.id));
        sectionsToSave.forEach((section, index) => {
            if (!section.section_id) return;
            formData.append(
                `sections[${index}][section_id]`,
                section.section_id,
            );
            if (section.pivot_id)
                formData.append(
                    `sections[${index}][pivot_id]`,
                    section.pivot_id,
                );
            formData.append(`sections[${index}][order]`, section.order);
            formData.append(
                `sections[${index}][section_data]`,
                JSON.stringify(buildSectionDataJsonPayload(section)),
            );
            if (section.files)
                Object.entries(section.files).forEach(([fn, file]) => {
                    if (isFileObject(file))
                        formData.append(
                            `sections[${index}][files][${fn}]`,
                            file,
                        );
                });
            if (section.mapping_files) {
                const appendMappingFileLeaves = (branch, pathParts) => {
                    if (!branch || typeof branch !== "object") return;
                    Object.entries(branch).forEach(([k, val]) => {
                        if (isFileObject(val)) {
                            const tail = [...pathParts, k]
                                .map((p) => `[${p}]`)
                                .join("");
                            formData.append(
                                `sections[${index}][mapping_files]${tail}`,
                                val,
                            );
                        } else if (Array.isArray(val)) {
                            val.forEach((entry, i) => {
                                if (entry && typeof entry === "object")
                                    appendMappingFileLeaves(entry, [
                                        ...pathParts,
                                        k,
                                        String(i),
                                    ]);
                            });
                        } else if (val && typeof val === "object") {
                            appendMappingFileLeaves(val, [...pathParts, k]);
                        }
                    });
                };
                appendMappingFileLeaves(section.mapping_files, []);
            }
        });
        router.post(getSectionStoreRoute(), formData, {
            preserveScroll: true,
            preserveState: false,
            onSuccess: () => {
                setIsSaving(false);
            },
            onError: (errors) => {
                setIsSaving(false);
                toast.error(
                    "Error saving: " + (errors.message || "Unknown error"),
                );
            },
        });
    };

    useCtrlSSubmit(handleSubmit, !isSaving);

    useEffect(() => {
        return () => {
            Object.values(filePreviews).forEach((url) => {
                if (url.startsWith("blob:")) URL.revokeObjectURL(url);
            });
        };
    }, [filePreviews]);

    return (
        <>
            <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=DM+Mono:wght@400;500&display=swap');
        .sb-bulk { margin-bottom: 14px; border: 1px solid var(--sb-border, #e5e7eb); border-radius: 8px; background: var(--sb-surface-2, #f9fafb); padding: 0 10px 10px; }
        .sb-bulk > summary { cursor: pointer; list-style: none; font-size: 0.82rem; font-weight: 600; color: var(--sb-text, #374151); padding: 8px 0; display: flex; align-items: center; gap: 6px; user-select: none; }
        .sb-bulk > summary::-webkit-details-marker { display: none; }
        .sb-bulk-hint { font-size: 0.72rem; color: var(--sb-text-subtle, #6b7280); margin: 0 0 8px; line-height: 1.45; }
        .sb-bulk-textarea { width: 100%; min-height: 100px; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 0.72rem; padding: 8px; border-radius: 6px; border: 1px solid var(--sb-border, #e5e7eb); resize: vertical; box-sizing: border-box; }
        .sb-bulk-textarea.sb-bulk-json { min-height: 180px; }
        .sb-bulk-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
      `}</style>

            {/* Delete modal */}
            <DeleteConfirmationModal
                modalRef={modalRef}
                title="Confirm Deletion"
                message="Are you sure you want to delete this section?"
                itemName={
                    deleteTarget !== null
                        ? getSelectedSection(sections[deleteTarget]?.section_id)
                              ?.name
                        : null
                }
                onConfirm={confirmDelete}
                onCancel={cancelDelete}
                processing={processingDelete}
            />

            <ToastContainer
                position="top-right"
                autoClose={3000}
                hideProgressBar
                newestOnTop
                closeOnClick
            />

            <div className="sb-wrap">
                {/* Page Header */}
                <div className="sb-page-header">
                    <div>
                        {backUrl && (
                            <Link
                                href={backUrl}
                                className="btn btn-sm btn-outline-secondary mb-2"
                            >
                                ← Back to entry detail
                            </Link>
                        )}
                        <h1 className="text-muted mb-1">
                            {page?.title || "Untitled Page"}
                        </h1>
                        <p className="text-muted mb-0 flex items-center">
                            Slug:&nbsp;
                            <span>{page?.slug || "untitled-page"}</span>
                        </p>
                    </div>
                    <button
                        className="sb-drag-toggle"
                        onClick={() => setIsDraggable(!isDraggable)}
                    >
                        <GripVertical size={14} />
                        Drag & Drop
                        <span
                            className={`sb-toggle-pill ${isDraggable ? "on" : ""}`}
                        />
                    </button>
                </div>

                {/* Stats */}
                {!isEmbeddedEntryPage && (
                    <>
                        <PageStudioTabs
                            pageId={page.id}
                            activeTab={activeStudioTab}
                            showModules={page?.page_type !== "cms"}
                        />
                        {activeStudioTab === "settings" && (
                            <PageSettingsForm
                                page={page}
                                tabs={tabs}
                                parentPages={parentPages}
                            />
                        )}
                        {activeStudioTab === "modules" && (
                            <PageModulesPanel
                                page={page}
                                moduleCatalog={moduleCatalog}
                            />
                        )}
                    </>
                )}

                {(isEmbeddedEntryPage || activeStudioTab === "content") && (
                <>
                <div className="sb-stats">
                    <span className="sb-stats-badge">
                        {sections.length}{" "}
                        {sections.length === 1 ? "section" : "sections"}
                    </span>
                    <span>on this page</span>
                </div>

                <form onSubmit={handleSubmit}>
                    {/* Section Cards */}
                    {sections.map((section, sIndex) => {
                        const selectedSection = getSelectedSection(
                            section.section_id,
                        );
                        const fields = selectedSection?.fields_config || [];
                        const hasMapping =
                            selectedSection?.mapping_enabled &&
                            selectedSection?.mapping_config;
                        const importGroups = hasMapping
                            ? normalizeMappingConfig(selectedSection.mapping_config || []).filter(isTopLevelMappingGroup)
                            : [];
                        const importConfig = clipboardImports[sIndex] || {
                            text: "",
                            groupName: importGroups[0]?.group_name || "",
                        };

                        return (
                            <div
                                key={sIndex}
                                className={`sb-section-card ${section.isCollapsed ? "sb-collapsed" : ""} ${draggedSection === sIndex ? "sb-dragging" : ""}`}
                                draggable={isDraggable}
                                onDragStart={(e) =>
                                    handleSectionDragStart(e, sIndex)
                                }
                                onDragOver={handleSectionDragOver}
                                onDrop={(e) => handleSectionDrop(e, sIndex)}
                            >
                                <div
                                    className="sb-section-header"
                                    onClick={() =>
                                        toggleSectionCollapse(sIndex)
                                    }
                                >
                                    <div className="sb-section-header-left">
                                        {isDraggable && (
                                            <GripVertical
                                                size={15}
                                                className="sb-drag-grip"
                                                onClick={(e) =>
                                                    e.stopPropagation()
                                                }
                                            />
                                        )}
                                        <span
                                            className="sb-collapse-btn"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                toggleSectionCollapse(sIndex);
                                            }}
                                        >
                                            {section.isCollapsed ? (
                                                <ChevronDown size={15} />
                                            ) : (
                                                <ChevronUp size={15} />
                                            )}
                                        </span>
                                        <div className="sb-section-icon">
                                            <LayoutTemplate size={14} />
                                        </div>
                                        <span className="sb-section-name">
                                            {selectedSection?.name ||
                                                "Unknown Section"}
                                        </span>
                                        <div className="sb-badges">
                                            <span className="sb-badge sb-badge-num">
                                                #{sIndex + 1}
                                            </span>
                                            {hasMapping && (
                                                <span className="sb-badge sb-badge-repeat">
                                                    <Repeat
                                                        size={9}
                                                        style={{
                                                            verticalAlign:
                                                                "middle",
                                                            marginRight: 2,
                                                        }}
                                                    />
                                                    Repeatable
                                                </span>
                                            )}
                                            {section.pivot_id && (
                                                <span className="sb-badge sb-badge-saved">
                                                    Saved
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                        {can("edit-page-section") && selectedSection && (
                                            <a
                                                href={route("page-sections.edit", selectedSection.id)}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="sb-btn-delete"
                                                style={{ textDecoration: "none" }}
                                                title="Edit this section's fields (opens in a new tab). Reload this page afterwards to see the changes."
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                <Pencil size={14} />
                                            </a>
                                        )}
                                        <button
                                            type="button"
                                            className="sb-btn-delete"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                showDeleteModal(sIndex);
                                            }}
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>

                                {!section.isCollapsed && selectedSection && (
                                    <div className="sb-section-body">
                                        <details className="sb-bulk">
                                            <summary><Table size={14} /> Import from Google Docs, Excel, or Sheets</summary>
                                            <p className="sb-bulk-hint">
                                                Copy a table and paste it below. Use field names or labels as the first-row headers (for example, <code>heading</code> and <code>description</code>). Repeatable rows replace the selected group. Plain text also works as one <code>Label: Value</code> pair per line.
                                            </p>
                                            {importGroups.length > 0 && (
                                                <div className="mb-2">
                                                    <label className="sb-bulk-hint" htmlFor={`import-group-${sIndex}`}>Repeatable group for pasted rows</label>
                                                    <select
                                                        id={`import-group-${sIndex}`}
                                                        className="sb-input"
                                                        value={importConfig.groupName}
                                                        onChange={(event) => setClipboardImports((previous) => ({
                                                            ...previous,
                                                            [sIndex]: { ...importConfig, groupName: event.target.value },
                                                        }))}
                                                    >
                                                        {importGroups.map((group) => (
                                                            <option key={group.group_name} value={group.group_name}>{group.group_label}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                            )}
                                            <textarea
                                                className="sb-bulk-textarea"
                                                value={importConfig.text}
                                                onChange={(event) => setClipboardImports((previous) => ({
                                                    ...previous,
                                                    [sIndex]: { ...importConfig, text: event.target.value },
                                                }))}
                                                placeholder={"heading\tdescription\nOur values\tWe build lasting products"}
                                                aria-label="Paste Google Docs or spreadsheet content"
                                            />
                                            <div className="sb-bulk-actions">
                                                <button
                                                    type="button"
                                                    className="sb-btn-primary sb-btn-sm"
                                                    onClick={() => importClipboardData(sIndex, importConfig.text, importConfig.groupName)}
                                                    disabled={!importConfig.text.trim()}
                                                >
                                                    <Table size={13} /> Import pasted data
                                                </button>
                                            </div>
                                        </details>
                                        <div className="sb-fields-grid">
                                            {fields.length > 0 ? (
                                                fields.map((field, fIndex) => {
                                                    const fieldName =
                                                        field.name;
                                                    const currentValue =
                                                        section.data[
                                                            fieldName
                                                        ] || "";
                                                    const isFullWidth =
                                                        field.type === "code" ||
                                                        field.type ===
                                                            "textarea";
                                                    return (
                                                        <div
                                                            key={fIndex}
                                                            className={`sb-field-group ${isFullWidth ? "sb-field-full" : ""}`}
                                                        >
                                                            <label className="sb-label">
                                                                {fieldTypeIcons[
                                                                    field.type
                                                                ] || (
                                                                    <Type
                                                                        size={
                                                                            13
                                                                        }
                                                                    />
                                                                )}
                                                                {field.label}
                                                                {field.required && (
                                                                    <span className="sb-required">
                                                                        *
                                                                    </span>
                                                                )}
                                                            </label>
                                                            {renderFieldInput(
                                                                field,
                                                                currentValue,
                                                                (v) =>
                                                                    updateSectionData(
                                                                        sIndex,
                                                                        fieldName,
                                                                        v,
                                                                    ),
                                                                field.placeholder ||
                                                                    `Enter ${field.label.toLowerCase()}`,
                                                                field.required,
                                                                sIndex,
                                                                fieldName,
                                                            )}
                                                        </div>
                                                    );
                                                })
                                            ) : (
                                                <div className="sb-empty-fields">
                                                    <Boxes
                                                        size={22}
                                                        style={{
                                                            color: "var(--sb-text-subtle)",
                                                            marginBottom: 8,
                                                        }}
                                                    />
                                                    <p
                                                        style={{
                                                            margin: 0,
                                                            color: "var(--sb-text-subtle)",
                                                            fontSize: "0.8rem",
                                                        }}
                                                    >
                                                        Static section — no
                                                        configurable fields.
                                                    </p>
                                                </div>
                                            )}

                                            {hasMapping &&
                                                selectedSection.mapping_config && (
                                                    <>
                                                        {normalizeMappingConfig(
                                                            selectedSection.mapping_config ||
                                                                [],
                                                        )
                                                            .filter(
                                                                isTopLevelMappingGroup,
                                                            )
                                                            .map((group) => {
                                                                const groupName =
                                                                    group.group_name ||
                                                                    "items";
                                                                const items =
                                                                    section
                                                                        .mapping_items?.[
                                                                        groupName
                                                                    ] || [];
                                                                const mappingGroupsAll =
                                                                    normalizeMappingConfig(
                                                                        selectedSection.mapping_config ||
                                                                            [],
                                                                    );
                                                                return (
                                                                    <div
                                                                        key={
                                                                            groupName
                                                                        }
                                                                        className="sb-mapping-section"
                                                                    >
                                                                        <div className="sb-mapping-header">
                                                                            <div>
                                                                                <p className="sb-mapping-title">
                                                                                    <Boxes
                                                                                        size={
                                                                                            15
                                                                                        }
                                                                                    />
                                                                                    {group.group_label ||
                                                                                        "Repeatable Items"}
                                                                                    <span className="sb-badge sb-badge-num">
                                                                                        {
                                                                                            items.length
                                                                                        }
                                                                                    </span>
                                                                                </p>
                                                                                <p className="sb-mapping-hint">
                                                                                    Use{" "}
                                                                                    {
                                                                                        "{item.field_name}"
                                                                                    }{" "}
                                                                                    inside{" "}
                                                                                    <code>
                                                                                        {
                                                                                            "<!-- START REPEATABLE "
                                                                                        }
                                                                                        {
                                                                                            groupName
                                                                                        }
                                                                                        {
                                                                                            " -->"
                                                                                        }
                                                                                    </code>
                                                                                </p>
                                                                            </div>
                                                                            <button
                                                                                type="button"
                                                                                className="sb-btn-primary sb-btn-sm"
                                                                                onClick={() =>
                                                                                    addMappingItem(
                                                                                        sIndex,
                                                                                        groupName,
                                                                                    )
                                                                                }
                                                                            >
                                                                                <Plus
                                                                                    size={
                                                                                        13
                                                                                    }
                                                                                />{" "}
                                                                                Add
                                                                                Item
                                                                            </button>
                                                                        </div>

                                                                        {items.length ===
                                                                        0 ? (
                                                                            <div
                                                                                className="sb-empty-fields"
                                                                                style={{
                                                                                    marginTop: 4,
                                                                                }}
                                                                            >
                                                                                <p
                                                                                    style={{
                                                                                        margin: 0,
                                                                                        fontSize:
                                                                                            "0.8rem",
                                                                                    }}
                                                                                >
                                                                                    No
                                                                                    items
                                                                                    yet
                                                                                    —
                                                                                    click
                                                                                    "Add
                                                                                    Item"
                                                                                    to
                                                                                    begin.
                                                                                </p>
                                                                            </div>
                                                                        ) : (
                                                                            items.map(
                                                                                (
                                                                                    item,
                                                                                    itemIndex,
                                                                                ) => (
                                                                                    <div
                                                                                        key={itemIndex}
                                                                                        className="sb-mapping-item"
                                                                                        {...rowDropProps(`${sIndex}|${groupName}`, itemIndex, (from, to) => moveMappingItem(sIndex, groupName, from, to))}
                                                                                    >
                                                                                        <div className="sb-mapping-item-header">
                                                                                            <span className="sb-mapping-item-title">
                                                                                        {rowDragHandle(`${sIndex}|${groupName}`, itemIndex)}
                                                                                                <Repeat
                                                                                                    size={
                                                                                                        12
                                                                                                    }
                                                                                                />{" "}
                                                                                                Item{" "}
                                                                                                {itemIndex +
                                                                                                    1}
                                                                                                <span className="sb-badge sb-badge-num">
                                                                                                    #
                                                                                                    {itemIndex +
                                                                                                        1}
                                                                                                </span>
                                                                                            </span>
                                                                                            <button
                                                                                                type="button"
                                                                                                className="sb-btn-icon-danger"
                                                                                                onClick={() =>
                                                                                                    removeMappingItem(
                                                                                                        sIndex,
                                                                                                        groupName,
                                                                                                        itemIndex,
                                                                                                    )
                                                                                                }
                                                                                            >
                                                                                                <Trash2
                                                                                                    size={
                                                                                                        12
                                                                                                    }
                                                                                                />
                                                                                            </button>
                                                                                        </div>
                                                                                        <div className="sb-mapping-item-body">
                                                                                            <div className="sb-fields-grid">
                                                                                                {(
                                                                                                    group.fields ||
                                                                                                    []
                                                                                                ).map(
                                                                                                    (
                                                                                                        field,
                                                                                                        fi,
                                                                                                    ) => (
                                                                                                        <div
                                                                                                            key={
                                                                                                                fi
                                                                                                            }
                                                                                                            className={`sb-field-group ${field.type === "code" ? "sb-field-full" : ""}`}
                                                                                                        >
                                                                                                            <label className="sb-label">
                                                                                                                {fieldTypeIcons[
                                                                                                                    field
                                                                                                                        .type
                                                                                                                ] || (
                                                                                                                    <Type
                                                                                                                        size={
                                                                                                                            13
                                                                                                                        }
                                                                                                                    />
                                                                                                                )}
                                                                                                                {
                                                                                                                    field.label
                                                                                                                }
                                                                                                                {field.required && (
                                                                                                                    <span className="sb-required">
                                                                                                                        *
                                                                                                                    </span>
                                                                                                                )}
                                                                                                            </label>
                                                                                                            {renderFieldInput(
                                                                                                                field,
                                                                                                                item?.[
                                                                                                                    field
                                                                                                                        .name
                                                                                                                ] ||
                                                                                                                    "",
                                                                                                                (
                                                                                                                    v,
                                                                                                                ) =>
                                                                                                                    updateMappingItem(
                                                                                                                        sIndex,
                                                                                                                        groupName,
                                                                                                                        itemIndex,
                                                                                                                        field.name,
                                                                                                                        v,
                                                                                                                    ),
                                                                                                                field.placeholder ||
                                                                                                                    `Enter ${field.label.toLowerCase()}`,
                                                                                                                field.required,
                                                                                                                sIndex,
                                                                                                                field.name,
                                                                                                                true,
                                                                                                                {
                                                                                                                    groupName,
                                                                                                                    itemIndex,
                                                                                                                },
                                                                                                            )}
                                                                                                        </div>
                                                                                                    ),
                                                                                                )}
                                                                                            </div>
                                                                                            {getChildMappingGroups(
                                                                                                mappingGroupsAll,
                                                                                                groupName,
                                                                                            ).map(
                                                                                                (
                                                                                                    child,
                                                                                                ) => {
                                                                                                    const nestedName =
                                                                                                        child.group_name ||
                                                                                                        "items";
                                                                                                    const nestedItems =
                                                                                                        Array.isArray(
                                                                                                            item?.[
                                                                                                                nestedName
                                                                                                            ],
                                                                                                        )
                                                                                                            ? item[
                                                                                                                  nestedName
                                                                                                              ]
                                                                                                            : [];
                                                                                                    return (
                                                                                                        <div
                                                                                                            key={
                                                                                                                nestedName
                                                                                                            }
                                                                                                            className="sb-mapping-nested"
                                                                                                            style={{
                                                                                                                marginTop: 12,
                                                                                                                paddingLeft: 12,
                                                                                                                borderLeft:
                                                                                                                    "2px solid var(--sb-border, #e5e7eb)",
                                                                                                            }}
                                                                                                        >
                                                                                                            <div
                                                                                                                className="sb-mapping-header"
                                                                                                                style={{
                                                                                                                    marginBottom: 8,
                                                                                                                }}
                                                                                                            >
                                                                                                                <div>
                                                                                                                    <p
                                                                                                                        className="sb-mapping-title"
                                                                                                                        style={{
                                                                                                                            fontSize:
                                                                                                                                "0.85rem",
                                                                                                                        }}
                                                                                                                    >
                                                                                                                        <Layers
                                                                                                                            size={
                                                                                                                                14
                                                                                                                            }
                                                                                                                        />
                                                                                                                        {child.group_label ||
                                                                                                                            nestedName}
                                                                                                                        <span className="sb-badge sb-badge-num">
                                                                                                                            {
                                                                                                                                nestedItems.length
                                                                                                                            }
                                                                                                                        </span>
                                                                                                                    </p>
                                                                                                                    <p
                                                                                                                        className="sb-mapping-hint"
                                                                                                                        style={{
                                                                                                                            fontSize:
                                                                                                                                "0.75rem",
                                                                                                                        }}
                                                                                                                    >
                                                                                                                        Inside
                                                                                                                        this
                                                                                                                        row:{" "}
                                                                                                                        <code>
                                                                                                                            {
                                                                                                                                "<!-- START REPEATABLE "
                                                                                                                            }
                                                                                                                            {
                                                                                                                                nestedName
                                                                                                                            }
                                                                                                                            {
                                                                                                                                " -->"
                                                                                                                            }
                                                                                                                        </code>
                                                                                                                    </p>
                                                                                                                </div>
                                                                                                                <button
                                                                                                                    type="button"
                                                                                                                    className="sb-btn-primary sb-btn-sm"
                                                                                                                    onClick={() =>
                                                                                                                        addNestedMappingItem(
                                                                                                                            sIndex,
                                                                                                                            groupName,
                                                                                                                            itemIndex,
                                                                                                                            nestedName,
                                                                                                                        )
                                                                                                                    }
                                                                                                                >
                                                                                                                    <Plus
                                                                                                                        size={
                                                                                                                            13
                                                                                                                        }
                                                                                                                    />{" "}
                                                                                                                    Add
                                                                                                                    item
                                                                                                                </button>
                                                                                                            </div>
                                                                                                            {nestedItems.length ===
                                                                                                            0 ? (
                                                                                                                <p
                                                                                                                    style={{
                                                                                                                        margin: 0,
                                                                                                                        fontSize:
                                                                                                                            "0.8rem",
                                                                                                                        color: "var(--sb-text-subtle)",
                                                                                                                    }}
                                                                                                                >
                                                                                                                    No items yet. Add an item to this list.
                                                                                                                </p>
                                                                                                            ) : (
                                                                                                                nestedItems.map(
                                                                                                                    (
                                                                                                                        nItem,
                                                                                                                        ni,
                                                                                                                    ) => (
                                                                                                                        <div
                                                                                                                            key={ni}
                                                                                                                            className="sb-mapping-item"
                                                                                                                            {...(() => {
                                                                                                                                const drop = rowDropProps(`${sIndex}|${groupName}|${itemIndex}|${nestedName}`, ni, (from, to) => moveNestedMappingItem(sIndex, groupName, itemIndex, nestedName, from, to));
                                                                                                                                return { ...drop, style: { marginTop: 8, ...drop.style } };
                                                                                                                            })()}
                                                                                                                        >
                                                                                                                            <div className="sb-mapping-item-header">
                                                                                                                                <span className="sb-mapping-item-title">
                                                                                                                            {rowDragHandle(`${sIndex}|${groupName}|${itemIndex}|${nestedName}`, ni)}
                                                                                                                                    <Repeat
                                                                                                                                        size={
                                                                                                                                            12
                                                                                                                                        }
                                                                                                                                    />{" "}
                                                                                                                                    Item{" "}
                                                                                                                                    {ni +
                                                                                                                                        1}
                                                                                                                                </span>
                                                                                                                                <button
                                                                                                                                    type="button"
                                                                                                                                    className="sb-btn-icon-danger"
                                                                                                                                    onClick={() =>
                                                                                                                                        removeNestedMappingItem(
                                                                                                                                            sIndex,
                                                                                                                                            groupName,
                                                                                                                                            itemIndex,
                                                                                                                                            nestedName,
                                                                                                                                            ni,
                                                                                                                                        )
                                                                                                                                    }
                                                                                                                                >
                                                                                                                                    <Trash2
                                                                                                                                        size={
                                                                                                                                            12
                                                                                                                                        }
                                                                                                                                    />
                                                                                                                                </button>
                                                                                                                            </div>
                                                                                                                            <div className="sb-mapping-item-body">
                                                                                                                                <div className="sb-fields-grid">
                                                                                                                                    {(
                                                                                                                                        child.fields ||
                                                                                                                                        []
                                                                                                                                    ).map(
                                                                                                                                        (
                                                                                                                                            field,
                                                                                                                                            fi2,
                                                                                                                                        ) => (
                                                                                                                                            <div
                                                                                                                                                key={
                                                                                                                                                    fi2
                                                                                                                                                }
                                                                                                                                                className={`sb-field-group ${field.type === "code" ? "sb-field-full" : ""}`}
                                                                                                                                            >
                                                                                                                                                <label className="sb-label">
                                                                                                                                                    {fieldTypeIcons[
                                                                                                                                                        field
                                                                                                                                                            .type
                                                                                                                                                    ] || (
                                                                                                                                                        <Type
                                                                                                                                                            size={
                                                                                                                                                                13
                                                                                                                                                            }
                                                                                                                                                        />
                                                                                                                                                    )}
                                                                                                                                                    {
                                                                                                                                                        field.label
                                                                                                                                                    }
                                                                                                                                                    {field.required && (
                                                                                                                                                        <span className="sb-required">
                                                                                                                                                            *
                                                                                                                                                        </span>
                                                                                                                                                    )}
                                                                                                                                                </label>
                                                                                                                                                {renderFieldInput(
                                                                                                                                                    field,
                                                                                                                                                    nItem?.[
                                                                                                                                                        field
                                                                                                                                                            .name
                                                                                                                                                    ] ||
                                                                                                                                                        "",
                                                                                                                                                    (
                                                                                                                                                        v,
                                                                                                                                                    ) =>
                                                                                                                                                        updateNestedMappingItem(
                                                                                                                                                            sIndex,
                                                                                                                                                            groupName,
                                                                                                                                                            itemIndex,
                                                                                                                                                            nestedName,
                                                                                                                                                            ni,
                                                                                                                                                            field.name,
                                                                                                                                                            v,
                                                                                                                                                        ),
                                                                                                                                                    field.placeholder ||
                                                                                                                                                        `Enter ${field.label.toLowerCase()}`,
                                                                                                                                                    field.required,
                                                                                                                                                    sIndex,
                                                                                                                                                    field.name,
                                                                                                                                                    true,
                                                                                                                                                    {
                                                                                                                                                        groupName,
                                                                                                                                                        itemIndex,
                                                                                                                                                        nestedGroup:
                                                                                                                                                            nestedName,
                                                                                                                                                        nestedItemIndex:
                                                                                                                                                            ni,
                                                                                                                                                    },
                                                                                                                                                )}
                                                                                                                                            </div>
                                                                                                                                        ),
                                                                                                                                    )}
                                                                                                                                </div>
                                                                                                                            </div>
                                                                                                                        </div>
                                                                                                                    ),
                                                                                                                )
                                                                                                            )}
                                                                                                        </div>
                                                                                                    );
                                                                                                },
                                                                                            )}
                                                                                        </div>
                                                                                    </div>
                                                                                ),
                                                                            )
                                                                        )}
                                                                    </div>
                                                                );
                                                            })}
                                                    </>
                                                )}
                                        </div>
                                    </div>
                                )}

                                {!section.isCollapsed && !selectedSection && (
                                    <div className="sb-section-body">
                                        <div className="sb-warn">
                                            Section template not found. Please
                                            select a valid section.
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {/* Component Picker */}
                    {(showComponentPicker || sections.length === 0) && (
                        <div className="sb-picker">
                            <div className="sb-picker-head">
                                <div className="sb-picker-head-row">
                                    <h6 className="sb-picker-title">
                                        <Blocks size={16} /> Section Library
                                        <span className="sb-badge sb-badge-num">
                                            {availableSections.length}
                                        </span>
                                    </h6>
                                    {sections.length > 0 && (
                                        <button
                                            type="button"
                                            className="sb-btn-ghost"
                                            onClick={() =>
                                                setShowComponentPicker(false)
                                            }
                                        >
                                            <X size={16} />
                                        </button>
                                    )}
                                </div>
                                <div className="sb-search-wrap">
                                    <Search
                                        size={14}
                                        className="sb-search-icon"
                                    />
                                    <input
                                        ref={searchInputRef}
                                        type="text"
                                        className="sb-search-input"
                                        placeholder="Search by name or identifier…"
                                        value={searchTerm}
                                        onChange={(e) => {
                                            setSearchTerm(e.target.value);
                                            setCurrentPage(1);
                                        }}
                                    />
                                    {searchTerm && (
                                        <button
                                            type="button"
                                            className="sb-search-clear"
                                            onClick={() => {
                                                setSearchTerm("");
                                                searchInputRef.current?.focus();
                                            }}
                                        >
                                            <X size={13} />
                                        </button>
                                    )}
                                </div>
                                <p className="sb-picker-meta">
                                    Showing {filteredSections.length} of{" "}
                                    {availableSections.length} sections
                                </p>
                            </div>

                            <div className="sb-picker-body">
                                {filteredSections.length === 0 ? (
                                    <div className="sb-picker-empty">
                                        <div className="sb-picker-empty-icon">
                                            <Blocks size={36} />
                                        </div>
                                        <p
                                            style={{
                                                fontWeight: 600,
                                                marginBottom: 4,
                                            }}
                                        >
                                            No sections found
                                        </p>
                                        <p
                                            style={{
                                                fontSize: "0.8rem",
                                                color: "var(--sb-text-subtle)",
                                                marginBottom: 12,
                                            }}
                                        >
                                            {searchTerm
                                                ? `Nothing matches "${searchTerm}"`
                                                : "No sections available"}
                                        </p>
                                        {searchTerm && (
                                            <button
                                                type="button"
                                                className="sb-btn-outline sb-btn-sm"
                                                onClick={() =>
                                                    setSearchTerm("")
                                                }
                                            >
                                                Clear search
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    <>
                                        <p className="sb-picker-prompt">
                                            {sections.length === 0
                                                ? "Pick your first section to get started"
                                                : "Choose a section to add"}
                                        </p>
                                        <div className="sb-comp-grid">
                                            {paginatedSections.map(
                                                (section) => (
                                                    <button
                                                        key={section.id}
                                                        type="button"
                                                        className="sb-comp-btn"
                                                        onClick={() =>
                                                            addSection(
                                                                section.id,
                                                            )
                                                        }
                                                        title={`${section.name} (${section.identifier})`}
                                                    >
                                                        <div className="sb-comp-icon">
                                                            <LayoutTemplate
                                                                size={22}
                                                            />
                                                        </div>
                                                        <div className="sb-comp-name">
                                                            {section.name}
                                                        </div>
                                                        <div className="sb-comp-id">
                                                            {section.identifier}
                                                        </div>
                                                        <span
                                                            className={`sb-comp-tag ${section.mapping_enabled ? "sb-comp-tag-repeat" : "sb-comp-tag-regular"}`}
                                                        >
                                                            {section.mapping_enabled
                                                                ? "Repeatable"
                                                                : "Regular"}
                                                        </span>
                                                    </button>
                                                ),
                                            )}
                                        </div>

                                        {totalPages > 1 && (
                                            <>
                                                <div className="sb-pagination">
                                                    <button
                                                        className="sb-page-btn"
                                                        onClick={() =>
                                                            setCurrentPage(
                                                                (p) => p - 1,
                                                            )
                                                        }
                                                        disabled={
                                                            currentPage === 1
                                                        }
                                                    >
                                                        ‹ Prev
                                                    </button>
                                                    {Array.from(
                                                        {
                                                            length: Math.min(
                                                                5,
                                                                totalPages,
                                                            ),
                                                        },
                                                        (_, i) => {
                                                            let pn;
                                                            if (totalPages <= 5)
                                                                pn = i + 1;
                                                            else if (
                                                                currentPage <= 3
                                                            )
                                                                pn = i + 1;
                                                            else if (
                                                                currentPage >=
                                                                totalPages - 2
                                                            )
                                                                pn =
                                                                    totalPages -
                                                                    4 +
                                                                    i;
                                                            else
                                                                pn =
                                                                    currentPage -
                                                                    2 +
                                                                    i;
                                                            return (
                                                                <button
                                                                    key={pn}
                                                                    className={`sb-page-btn ${currentPage === pn ? "active" : ""}`}
                                                                    onClick={() =>
                                                                        setCurrentPage(
                                                                            pn,
                                                                        )
                                                                    }
                                                                >
                                                                    {pn}
                                                                </button>
                                                            );
                                                        },
                                                    )}
                                                    <button
                                                        className="sb-page-btn"
                                                        onClick={() =>
                                                            setCurrentPage(
                                                                (p) => p + 1,
                                                            )
                                                        }
                                                        disabled={
                                                            currentPage ===
                                                            totalPages
                                                        }
                                                    >
                                                        Next ›
                                                    </button>
                                                </div>
                                                <p className="sb-pagination-meta">
                                                    Page {currentPage} of{" "}
                                                    {totalPages} ·{" "}
                                                    {startIndex + 1}–
                                                    {Math.min(
                                                        startIndex +
                                                            itemsPerPage,
                                                        filteredSections.length,
                                                    )}{" "}
                                                    of {filteredSections.length}
                                                </p>
                                            </>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Add More */}
                    {sections.length > 0 && !showComponentPicker && (
                        <div className="sb-add-section-row">
                            <button
                                type="button"
                                className="sb-btn-add"
                                onClick={() => setShowComponentPicker(true)}
                            >
                                <Plus size={15} /> Add another section
                            </button>
                        </div>
                    )}

                    {/* Save */}
                    {sections.length > 0 && (
                        <div className="sb-save-bar">
                            <button
                                type="submit"
                                className="sb-btn-primary"
                                disabled={isSaving}
                            >
                                {isSaving ? (
                                    <>
                                        <div className="sb-spinner" /> Saving…
                                    </>
                                ) : (
                                    <>
                                        <Save size={14} /> Save changes
                                    </>
                                )}
                            </button>
                        </div>
                    )}
                </form>
                </>
                )}
            </div>
        </>
    );
};

export default SectionBuilder;
