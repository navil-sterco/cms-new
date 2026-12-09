<?php
namespace App\Http\Controllers\Admin;

use Inertia\Inertia;
use App\Models\Module;
use App\Models\ModuleEntry;
use App\Models\Page;
use App\Models\PageSection;
use App\Models\Tab;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use App\Http\Controllers\Controller;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;


class SectionBuilderController extends Controller
{
    public function __construct()
    {
        $this->middleware('permission:view-section')->only(['sections']);
        $this->middleware('permission:create-section')->only(['storeSections']);
        $this->middleware('permission:delete-section')->only(['destroySection']);
        $this->middleware('permission:edit-page')->only(['updatePageSettings', 'syncModuleEntries']);
    }

    public function sections(Request $request, $pageId)
    {
        $page = Page::findOrFail($pageId);
        $page->load(['sections' => function ($query) {
            $query->orderBy('order');
        }]);

        $activeSections = $page->sections->map(function ($section) {
            $section->fields_config = $section->fields_config ?? [];
            $section->mapping_config = $section->mapping_config ?? [];
            $section->mapping_enabled = $section->mapping_enabled ?? false;
            return $section;
        });

        $sections = PageSection::active()->get(['id', 'name', 'identifier', 'fields_config', 'mapping_config', 'mapping_enabled']);

        return Inertia::render('Page/Sections', array_merge(
            [
                'page' => $page,
                'activeSections' => $activeSections,
                'sections' => $sections,
                'studioTab' => $request->query('tab', 'content'),
            ],
            $this->studioContext($page)
        ));
    }

    public function updatePageSettings(Request $request, Page $page)
    {
        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'slug' => [
                'nullable',
                'string',
                'max:255',
                'regex:/^(https?:\/\/[a-z0-9.-]+(?::\d+)?(?:\/.*)?|#[a-z0-9_-]+|\/?[a-z0-9_-]+(?:\/[a-z0-9_-]+)*(?:#[a-z0-9_-]+)?)$/i',
            ],
            'page_type' => 'required|in:cms,modular',
            'display_location' => 'nullable|array',
            'display_location.*' => 'in:header,footer,quick-links,sidebar',
            'is_published' => 'boolean',
            'target_blank' => 'boolean',
            'tab_id' => 'nullable|exists:tabs,id',
            'display_order' => 'integer',
            'parent_page_id' => 'nullable|exists:pages,id',
            'overwrite_url' => 'nullable|url|max:255',
        ]);

        if (!empty($validated['parent_page_id'])) {
            $parentPage = Page::query()
                ->where('id', '!=', $page->id)
                ->find($validated['parent_page_id']);

            if (!$parentPage) {
                return back()
                    ->withErrors(['parent_page_id' => 'Selected parent page is invalid.'])
                    ->withInput();
            }

            $validated['tab_id'] = null;
        }

        if (empty($validated['slug'])) {
            $validated['slug'] = Str::slug($validated['title']);
        }

        if (Page::where('slug', $validated['slug'])->where('id', '!=', $page->id)->exists()) {
            return back()
                ->withErrors(['slug' => 'The slug already exists. Please choose a unique slug.'])
                ->withInput();
        }

        $page->update([
            'title' => $validated['title'],
            'slug' => $validated['slug'],
            'page_type' => $validated['page_type'],
            'display_location' => $validated['display_location'] ?? [],
            'is_published' => $validated['is_published'] ?? true,
            'target_blank' => $validated['target_blank'] ?? false,
            'overwrite_url' => $validated['overwrite_url'] ?? null,
            'tab_id' => $validated['tab_id'] ?? null,
            'display_order' => $validated['display_order'] ?? 1000,
            'parent_page_id' => $validated['parent_page_id'] ?? null,
        ]);

        return redirect()
            ->route('pages.sections', ['page' => $page->id, 'tab' => 'settings'])
            ->with('success', 'Page settings saved.');
    }

    public function syncModuleEntries(Request $request, Page $page)
    {
        $validated = $request->validate([
            'module_id' => 'required|exists:modules,id',
            'entry_ids' => 'present|array',
            'entry_ids.*' => 'integer|exists:module_entries,id',
        ]);

        $moduleId = (int) $validated['module_id'];
        $desiredIds = collect($validated['entry_ids'])
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values();

        $validEntryIds = ModuleEntry::query()
            ->where('module_id', $moduleId)
            ->whereIn('id', $desiredIds)
            ->pluck('id');

        $currentIds = $page->moduleEntries()
            ->where('module_id', $moduleId)
            ->pluck('module_entries.id');

        foreach ($currentIds as $entryId) {
            if (!$validEntryIds->contains($entryId)) {
                ModuleEntry::find($entryId)?->pages()->detach($page->id);
            }
        }

        foreach ($validEntryIds as $entryId) {
            ModuleEntry::find($entryId)?->pages()->syncWithoutDetaching([$page->id]);
        }

        return redirect()
            ->route('pages.sections', ['page' => $page->id, 'tab' => 'modules'])
            ->with('success', 'Module items for this page were updated.');
    }

    /**
     * @return array<string, mixed>
     */
    private function studioContext(Page $page): array
    {
        $page->load([
            'moduleEntries' => function ($query) {
                $query->select('module_entries.id', 'module_entries.module_id', 'module_entries.slug', 'module_entries.data', 'module_entries.is_published');
            },
        ]);

        $modules = Module::active()->orderBy('name')->get(['id', 'name', 'slug', 'fields_config']);

        $moduleCatalog = $modules->map(function (Module $module) use ($page) {
            $attachedIds = $page->moduleEntries
                ->where('module_id', $module->id)
                ->pluck('id')
                ->values()
                ->all();

            $entries = ModuleEntry::query()
                ->where('module_id', $module->id)
                ->orderByDesc('id')
                ->limit(250)
                ->get(['id', 'slug', 'data', 'is_published']);

            return [
                'id' => $module->id,
                'name' => $module->name,
                'slug' => $module->slug,
                'attached_entry_ids' => $attachedIds,
                'entries' => $entries->map(fn (ModuleEntry $entry) => [
                    'id' => $entry->id,
                    'slug' => $entry->slug,
                    'label' => $this->entryDisplayLabel($entry, $module->fields_config ?? []),
                    'is_published' => (bool) $entry->is_published,
                ])->values(),
            ];
        })->values();

        return [
            'tabs' => Tab::orderBy('display_order')->get(),
            'parentPages' => Page::where('id', '!=', $page->id)
                ->orderBy('title')
                ->get(['id', 'title', 'slug', 'page_type']),
            'moduleCatalog' => $moduleCatalog,
        ];
    }

    /**
     * @param  array<int, array<string, mixed>>  $fieldsConfig
     */
    private function entryDisplayLabel(ModuleEntry $entry, array $fieldsConfig): string
    {
        $data = is_array($entry->data) ? $entry->data : [];

        foreach ($fieldsConfig as $field) {
            $name = $field['name'] ?? null;
            $type = $field['type'] ?? 'text';
            if (!$name || in_array($type, ['file', 'image', 'code', 'textarea'], true)) {
                continue;
            }
            $value = $data[$name] ?? null;
            if (is_string($value) && trim($value) !== '') {
                return trim($value);
            }
        }

        return $entry->slug ?: ('Entry #' . $entry->id);
    }

    public function storeSections(Request $request, $pageId)
    {
        $page = Page::findOrFail($pageId);
        
        $request->validate([
            'sections' => 'required|array|min:1',
            'sections.*.section_id' => 'required|exists:page_sections,id',
            'sections.*.pivot_id' => 'nullable|integer',
            'sections.*.order' => 'required|integer',
            'sections.*.section_data' => 'required|string',
            'sections.*.files' => 'sometimes|array',
            'sections.*.mapping_files' => 'sometimes|array',
            'sections.*.files.*' => 'file|mimes:jpg,jpeg,png,gif,svg,webp,mp4,avi,mov,ico,pdf,doc,docx|max:25000',
        ]);

        try {
            foreach ($request->sections as $index => $sectionData) {
                $parsedData = json_decode($sectionData['section_data'], true);
                
                if (isset($sectionData['files'])) {
                    foreach ($sectionData['files'] as $fieldName => $file) {
                        if ($file instanceof \Illuminate\Http\UploadedFile) {
                            $filePath = $this->uploadFile($file, $page->id);
                            $parsedData['data'][$fieldName] = $filePath;
                        }
                    }
                }
                
                if (isset($sectionData['mapping_files'])) {
                    $this->validateNestedMappingFiles($sectionData['mapping_files']);

                    $mf = $sectionData['mapping_files'];
                    $keys = is_array($mf) ? array_keys($mf) : [];
                    $isLegacy = !empty($keys) && is_numeric($keys[0]);

                    if ($isLegacy) {
                        foreach ($mf as $itemIndex => $itemFiles) {
                            foreach (($itemFiles ?? []) as $fieldName => $file) {
                                if ($file instanceof \Illuminate\Http\UploadedFile) {
                                    $filePath = $this->uploadFile($file, $page->id);
                                    if (!isset($parsedData['mapping_items']) || !is_array($parsedData['mapping_items'])) {
                                        $parsedData['mapping_items'] = [];
                                    }
                                    $parsedData['mapping_items'][$itemIndex][$fieldName] = $filePath;
                                }
                            }
                        }
                    } else {
                        foreach (($mf ?? []) as $groupName => $itemsByIndex) {
                            if (!is_array($itemsByIndex)) {
                                continue;
                            }
                            foreach ($itemsByIndex as $itemIndex => $itemFiles) {
                                $this->mergeGroupedMappingItemFiles($parsedData, (string) $groupName, $itemIndex, $itemFiles, $page->id);
                            }
                        }
                    }
                }

                if (!empty($sectionData['pivot_id'])) {
                    DB::table('page_section')
                        ->where('id', $sectionData['pivot_id'])
                        ->where('page_id', $page->id)
                        ->update([
                            'page_section_id' => $sectionData['section_id'],
                            'order' => $sectionData['order'],
                            'section_data' => json_encode($parsedData),
                        ]);
                } else {
                    $page->sections()->attach($sectionData['section_id'], [
                        'order' => $sectionData['order'],
                        'section_data' => json_encode($parsedData),
                    ]);
                }
            }

            return redirect()->back()->with('success', 'Sections saved successfully!');
            
        } catch (\Exception $e) {
            \Log::error('Error saving sections: ' . $e->getMessage(), [
                'trace' => $e->getTraceAsString()
            ]);
            return redirect()->back()->with('error', 'Error saving sections: ' . $e->getMessage());
        }
    }

    /**
     * Merge uploaded files for one parent mapping row (supports nested repeater file fields).
     *
     * @param  array<string, mixed>  $parsedData
     * @param  array<string, mixed>|\Illuminate\Http\UploadedFile|null  $itemFiles
     */
    private function mergeGroupedMappingItemFiles(array &$parsedData, string $groupName, $itemIndex, $itemFiles, int $pageId): void
    {
        if (!is_array($itemFiles)) {
            return;
        }

        if (!isset($parsedData['mapping_items']) || !is_array($parsedData['mapping_items'])) {
            $parsedData['mapping_items'] = [];
        }
        if (!isset($parsedData['mapping_items'][$groupName]) || !is_array($parsedData['mapping_items'][$groupName])) {
            $parsedData['mapping_items'][$groupName] = [];
        }
        if (!isset($parsedData['mapping_items'][$groupName][$itemIndex]) || !is_array($parsedData['mapping_items'][$groupName][$itemIndex])) {
            $parsedData['mapping_items'][$groupName][$itemIndex] = [];
        }

        foreach ($itemFiles as $fieldName => $value) {
            if ($value instanceof \Illuminate\Http\UploadedFile) {
                $parsedData['mapping_items'][$groupName][$itemIndex][$fieldName] = $this->uploadFile($value, $pageId);

                continue;
            }
            if (!is_array($value)) {
                continue;
            }
            foreach ($value as $nestedIndex => $nestedFiles) {
                if (!is_array($nestedFiles)) {
                    continue;
                }
                foreach ($nestedFiles as $nestedField => $maybeFile) {
                    if (!$maybeFile instanceof \Illuminate\Http\UploadedFile) {
                        continue;
                    }
                    if (!isset($parsedData['mapping_items'][$groupName][$itemIndex][$fieldName]) || !is_array($parsedData['mapping_items'][$groupName][$itemIndex][$fieldName])) {
                        $parsedData['mapping_items'][$groupName][$itemIndex][$fieldName] = [];
                    }
                    if (!isset($parsedData['mapping_items'][$groupName][$itemIndex][$fieldName][$nestedIndex]) || !is_array($parsedData['mapping_items'][$groupName][$itemIndex][$fieldName][$nestedIndex])) {
                        $parsedData['mapping_items'][$groupName][$itemIndex][$fieldName][$nestedIndex] = [];
                    }
                    $parsedData['mapping_items'][$groupName][$itemIndex][$fieldName][$nestedIndex][$nestedField] = $this->uploadFile($maybeFile, $pageId);
                }
            }
        }
    }

    private function uploadFile($file, $pageId)
    {
        $extension = $file->getClientOriginalExtension();
        $filename = 'section_' . time() . '_' . uniqid() . '.' . $extension;
        
        $folder = 'assets/img/pages/' . $pageId . '/';
        $path = public_path($folder);
        
        if (!File::exists($path)) {
            File::makeDirectory($path, 0755, true);
        }
        
        $file->move($path, $filename);
        
        return asset($folder . $filename);
    }

    /**
     * Validate nested mapping files recursively.
     *
     * @param mixed $mappingFiles
     */
    private function validateNestedMappingFiles($mappingFiles): void
    {
        $leafFiles = [];
        $this->collectUploadedFiles($mappingFiles, $leafFiles);

        foreach ($leafFiles as $file) {
            Validator::make(
                ['file' => $file],
                ['file' => 'file|mimes:jpg,jpeg,png,gif,svg,webp,mp4,avi,mov,ico,pdf,doc,docx|max:25000']
            )->validate();
        }
    }

    /**
     * @param mixed $node
     * @param array<int, \Illuminate\Http\UploadedFile> $leafFiles
     */
    private function collectUploadedFiles($node, array &$leafFiles): void
    {
        if ($node instanceof \Illuminate\Http\UploadedFile) {
            $leafFiles[] = $node;
            return;
        }

        if (!is_array($node)) {
            return;
        }

        foreach ($node as $value) {
            $this->collectUploadedFiles($value, $leafFiles);
        }
    }

    public function destroySection($id)
    {
        DB::table('page_section')->where('id', $id)->delete();
        return back()->with('success', 'Section deleted successfully!');
    }
}