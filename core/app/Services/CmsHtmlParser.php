<?php

namespace App\Services;

use DOMDocument;
use DOMElement;
use DOMXPath;

class CmsHtmlParser
{
    private const ATTRIBUTE_TYPE_MAP = [
        'data-text' => 'text',
        'data-textarea' => 'textarea',
        'data-image' => 'image',
        'data-number' => 'number',
        'data-email' => 'email',
        'data-date' => 'date',
        'data-url' => 'url',
        'data-select' => 'select',
        'data-checkbox' => 'checkbox',
        'data-code' => 'code',
        'data-link' => 'link',
    ];

    private const REPEATABLE_ATTRIBUTE = 'data-repeatable';

    public function containsCmsAttributes(string $html): bool
    {
        return (bool) preg_match('/\bdata-(?:text|textarea|image|number|email|date|url|select|checkbox|code|link|repeatable)=/i', $html);
    }

    /** Deepest repeater nesting the page form can edit (repeater inside repeater). */
    private const MAX_NESTING_LEVELS = 2;

    public function generate(string $html): array
    {
        $html = trim($html);

        $dom = new DOMDocument('1.0', 'UTF-8');
        libxml_use_internal_errors(true);

        $wrapperId = 'cms-html-parser-root';
        $htmlToLoad = '<div id="' . $wrapperId . '">' . $html . '</div>';
        $dom->loadHTML('<?xml encoding="utf-8"?>' . $htmlToLoad, LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD);
        libxml_clear_errors();

        $xpath = new DOMXPath($dom);
        $root = $dom->getElementById($wrapperId);
        if (!$root) {
            return [
                'template' => $html,
                'fields_config' => [],
                'mapping_config' => [],
                'defaults' => ['data' => [], 'mapping_items' => []],
                'warnings' => ['Unable to parse HTML wrapper'],
            ];
        }

        $defaults = ['data' => [], 'mapping_items' => []];
        $fields = [];
        $warnings = [];

        // Describe and read each complete row before replacing any content with placeholders.
        $groups = [];
        $topLevelNodes = $xpath->query('//*[@data-repeatable and not(ancestor::*[@data-repeatable])]');
        foreach ($topLevelNodes as $node) {
            if (!$node instanceof DOMElement || !$this->isInside($node, $root)) {
                continue;
            }
            $spec = $this->describeRepeater($node, null, 1, $warnings);
            if ($spec !== null) {
                $this->compileRepeater($node, $spec, $groups, $warnings);
            }
        }
        $mappingConfig = array_values($groups);
        foreach ($mappingConfig as $group) {
            if ($group['parent_group'] === null) {
                $defaults['mapping_items'][$group['group_name']] = $group['default_items'];
            }
        }

        $this->collectFieldsFromNode($root, false, $fields, $defaults['data'], $warnings);

        $this->dedupeFieldDefaults($fields, $defaults['data'], $warnings);

        return [
            'template' => $this->getInnerHtml($root),
            'fields_config' => array_values($fields),
            'mapping_config' => $mappingConfig,
            'defaults' => $defaults,
            'warnings' => $warnings,
        ];
    }

    /** Capture the schema and element paths from the original, unmodified HTML. */
    private function describeRepeater(DOMElement $node, ?string $parent, int $depth, array &$warnings): ?array
    {
        $name = $this->normalizeName($node->getAttribute(self::REPEATABLE_ATTRIBUTE));
        if ($name === '') {
            $warnings[] = 'Repeatable group found without a name.';
            return null;
        }
        if ($depth > self::MAX_NESTING_LEVELS) {
            $warnings[] = sprintf(
                'Repeater "%s" is nested %d levels deep; the page form supports %d levels.',
                $name,
                $depth,
                self::MAX_NESTING_LEVELS
            );
        }

        $clone = $node->cloneNode(true);
        if (!$this->hasCmsFieldAttribute($clone) && trim($this->directTextContent($clone)) !== '') {
            $clone->setAttribute('data-text', 'item');
            $node->setAttribute('data-text', 'item');
        }
        $fields = $values = $paths = [];
        $this->collectFieldsFromNode($clone, true, $fields, $values, $warnings, true, $clone, $paths);
        $children = [];
        $walk = function (DOMElement $element) use (&$walk, &$children, $node, $name, $depth, &$warnings) {
            foreach ($element->childNodes as $child) {
                if (!$child instanceof DOMElement) {
                    continue;
                }
                if ($child->hasAttribute(self::REPEATABLE_ATTRIBUTE)) {
                    $spec = $this->describeRepeater($child, $name, $depth + 1, $warnings);
                    if ($spec !== null) {
                        $children[] = ['path' => $this->relativePath($child, $node), 'spec' => $spec];
                    }
                } else {
                    $walk($child);
                }
            }
        };
        $walk($node);

        $tag = strtolower($node->tagName);

        return compact('name', 'parent', 'fields', 'paths', 'children', 'tag');
    }

    /** Read a list using the first annotated row as its schema, including child lists per row. */
    private function readRepeaterRows(DOMElement $first, array $spec): array
    {
        $rows = [];
        $nodes = [];
        for ($node = $first; $node instanceof DOMElement; $node = $next) {
            if (strtolower($node->tagName) !== $spec['tag']
                || ($node !== $first && ($node->hasAttribute(self::REPEATABLE_ATTRIBUTE) || $this->hasCmsFieldAttribute($node)))) {
                break;
            }
            $row = [];
            foreach ($spec['fields'] as $field) {
                $info = $spec['paths'][$field['name']];
                $element = $this->resolvePath($node, $info['path']);
                if ($element === null || strtolower($element->tagName) !== $info['tag']) {
                    break 2;
                }
                $row[$field['name']] = $this->normalizeDefaultValue(
                    $info['type'], $this->extractDefaultValue($element, $info['type'], $field['name'])
                );
            }
            foreach ($spec['children'] as $child) {
                $element = $this->resolvePath($node, $child['path']);
                $row[$child['spec']['name']] = $element === null
                    ? [] : $this->readRepeaterRows($element, $child['spec'])[0];
            }
            $rows[] = $row;
            $nodes[] = $node;
            $next = $node->nextSibling;
            while ($next instanceof \DOMText && trim($next->textContent) === '') {
                $next = $next->nextSibling;
            }
        }

        return [$rows, $nodes];
    }

    private function compileRepeater(DOMElement $node, array $spec, array &$groups, array &$warnings): void
    {
        [$rows, $rowNodes] = $this->readRepeaterRows($node, $spec);
        $name = $spec['name'];
        if (isset($groups[$name])) {
            $warnings[] = sprintf('Repeatable group "%s" is used more than once; all copies share the same items.', $name);
        } else {
            // Structural parents (such as a UL containing LI repeaters) need no scalar fields.
            $groups[$name] = [
                'group_label' => $this->labelFromName($name),
                'group_name' => $name,
                'parent_group' => $spec['parent'],
                'fields' => $spec['fields'],
                'default_items' => $rows,
            ];
        }
        $fields = $values = [];
        $this->collectFieldsFromNode($node, true, $fields, $values, $warnings, true, $node);
        // Resolve paths together because compiling a child removes its dummy siblings.
        $children = array_map(fn ($child) => [$this->resolvePath($node, $child['path']), $child['spec']], $spec['children']);
        foreach ($children as [$childNode, $childSpec]) {
            if ($childNode !== null) {
                $this->compileRepeater($childNode, $childSpec, $groups, $warnings);
            }
        }
        $node->removeAttribute(self::REPEATABLE_ATTRIBUTE);
        $dom = $node->ownerDocument;
        $node->parentNode->insertBefore($dom->createComment('START REPEATABLE ' . $name), $node);
        $node->parentNode->insertBefore($dom->createComment('END REPEATABLE ' . $name), $node->nextSibling);
        foreach (array_slice($rowNodes, 1) as $sibling) {
            $sibling->parentNode?->removeChild($sibling);
        }
    }

    private function isInside(DOMElement $node, DOMElement $root): bool
    {
        for ($parent = $node->parentNode; $parent !== null; $parent = $parent->parentNode) {
            if ($parent === $root) {
                return true;
            }
        }

        return false;
    }

    /** @param list<int> $path */
    private function resolvePath(DOMElement $from, array $path): ?DOMElement
    {
        $current = $from;
        foreach ($path as $index) {
            $children = [];
            foreach ($current->childNodes as $child) {
                if ($child instanceof DOMElement) {
                    $children[] = $child;
                }
            }
            if (!isset($children[$index])) {
                return null;
            }
            $current = $children[$index];
        }

        return $current;
    }

    /** @return list<int> element-child indexes from $groupRoot down to $node */
    private function relativePath(DOMElement $node, DOMElement $groupRoot): array
    {
        $path = [];
        for ($current = $node; $current !== $groupRoot && $current->parentNode instanceof DOMElement; $current = $current->parentNode) {
            $index = 0;
            for ($previous = $current->previousSibling; $previous !== null; $previous = $previous->previousSibling) {
                if ($previous instanceof DOMElement) {
                    $index++;
                }
            }
            array_unshift($path, $index);
        }

        return $path;
    }

    /**
     * @param  array<int, array<string, mixed>>  $fields
     * @param  array<string, mixed>  $defaults
     * @param  array<string, array{type: string, path: list<int>, tag: string}>|null  $fieldPaths  filled for repeatable groups
     */
    private function collectFieldsFromNode(
        DOMElement $node,
        bool $itemContext,
        array &$fields,
        array &$defaults,
        array &$warnings,
        bool $isGroupRoot = false,
        ?DOMElement $groupRoot = null,
        ?array &$fieldPaths = null
    ): void {
        // A repeatable group nested inside this one is collected on its own.
        if ($node->hasAttribute(self::REPEATABLE_ATTRIBUTE) && !$isGroupRoot) {
            return;
        }

        foreach (self::ATTRIBUTE_TYPE_MAP as $attribute => $type) {
            if (!$node->hasAttribute($attribute)) {
                continue;
            }

            $fieldName = trim($node->getAttribute($attribute));
            if ($fieldName === '') {
                $warnings[] = sprintf('Field found with empty name on element <%s>.', $node->tagName);
                continue;
            }

            $fieldName = $this->normalizeName($fieldName);
            $label = $this->labelFromName($fieldName);
            $defaultValue = $this->extractDefaultValue($node, $type, $fieldName);
            $fieldConfig = [
                'name' => $fieldName,
                'type' => $type,
                'label' => $label,
                'required' => false,
                'placeholder' => '',
            ];

            if ($type === 'select') {
                $fieldConfig['options'] = $this->extractSelectOptions($node);
            }

            if ($defaultValue !== null || $type === 'link') {
                $fieldConfig['default'] = $defaultValue;
            }

            $existingIndex = $this->findFieldIndex($fields, $fieldName);
            if ($existingIndex !== null) {
                if ($fields[$existingIndex]['type'] !== $type) {
                    $warnings[] = sprintf('Multiple field declarations found for "%s" with different types.', $fieldName);
                }
            } else {
                $fields[] = $fieldConfig;
                if ($fieldPaths !== null && $groupRoot !== null) {
                    $fieldPaths[$fieldName] = [
                        'type' => $type,
                        'path' => $this->relativePath($node, $groupRoot),
                        'tag' => strtolower($node->tagName),
                    ];
                }
            }

            if (!array_key_exists($fieldName, $defaults)) {
                $defaults[$fieldName] = $this->normalizeDefaultValue($type, $defaultValue);
            }

            $this->hydrateTemplateNode($node, $type, $fieldName, $itemContext);
            $node->removeAttribute($attribute);
            break;
        }

        foreach ($node->childNodes as $child) {
            if (!$child instanceof DOMElement) {
                continue;
            }

            $this->collectFieldsFromNode($child, $itemContext, $fields, $defaults, $warnings, false, $groupRoot, $fieldPaths);
        }
    }

    private function hasCmsFieldAttribute(DOMElement $node): bool
    {
        foreach (self::ATTRIBUTE_TYPE_MAP as $attribute => $unused) {
            if ($node->hasAttribute($attribute)) {
                return true;
            }
        }

        return false;
    }

    private function directTextContent(DOMElement $node): string
    {
        $text = '';
        foreach ($node->childNodes as $child) {
            if ($child->nodeType === XML_TEXT_NODE) {
                $text .= $child->nodeValue;
            }
        }

        return preg_replace('/\s+/u', ' ', trim($text));
    }

    private function extractDefaultValue(DOMElement $node, string $type, string $fieldName)
    {
        switch ($type) {
            case 'image':
                return $node->getAttribute('src') ?: null;
            case 'select':
                return $this->extractSelectDefault($node);
            case 'checkbox':
                if (strtolower($node->getAttribute('type')) === 'checkbox') {
                    return $node->hasAttribute('checked') ? true : false;
                }
                return false;
            case 'number':
            case 'email':
            case 'date':
            case 'url':
                $value = trim($this->normalizedTextContent($node));
                if ($value === '') {
                    $value = $node->getAttribute('value');
                }
                return $value !== '' ? $value : null;
            case 'link':
                return [
                    'text' => trim($this->normalizedTextContent($node)),
                    'url' => $node->getAttribute('href') ?: null,
                ];
            case 'code':
                return $this->getInnerHtml($node);
            case 'textarea':
            case 'text':
            default:
                return trim($this->normalizedTextContent($node)) !== '' ? trim($this->normalizedTextContent($node)) : null;
        }
    }

    private function extractSelectOptions(DOMElement $node): array
    {
        $options = [];
        foreach ($node->childNodes as $child) {
            if (!($child instanceof DOMElement) || strtolower($child->tagName) !== 'option') {
                continue;
            }
            $value = $child->getAttribute('value');
            if ($value === '') {
                $value = trim($child->textContent);
            }
            $options[] = [
                'label' => trim($child->textContent),
                'value' => $value,
            ];
        }
        return $options;
    }

    private function extractSelectDefault(DOMElement $node)
    {
        foreach ($node->childNodes as $child) {
            if (!($child instanceof DOMElement) || strtolower($child->tagName) !== 'option') {
                continue;
            }
            if ($child->hasAttribute('selected')) {
                $value = $child->getAttribute('value');
                return $value !== '' ? $value : trim($child->textContent);
            }
        }

        foreach ($node->childNodes as $child) {
            if (!($child instanceof DOMElement) || strtolower($child->tagName) !== 'option') {
                continue;
            }
            $value = $child->getAttribute('value');
            if ($value !== '') {
                return $value;
            }
            return trim($child->textContent);
        }

        return null;
    }

    private function normalizeDefaultValue(string $type, $value)
    {
        if ($type === 'checkbox') {
            return (bool) $value;
        }

        if ($type === 'link') {
            return [
                'text' => isset($value['text']) ? (string) $value['text'] : '',
                'url' => isset($value['url']) ? (string) $value['url'] : '',
            ];
        }

        if ($value === null) {
            return $type === 'checkbox' ? false : '';
        }

        return $value;
    }

    private function hydrateTemplateNode(DOMElement $node, string $type, string $fieldName, bool $itemContext = false): void
    {
        $placeholderKey = $itemContext ? 'item.' . $fieldName : $fieldName;
        $placeholder = '{' . ($type === 'link' ? $placeholderKey . '.text' : $placeholderKey) . '}';

        switch ($type) {
            case 'image':
                $node->setAttribute('src', '{' . $placeholderKey . '}');
                return;
            case 'select':
                // Keep markup as-is but remove the data attribute.
                return;
            case 'checkbox':
                $node->setAttribute('checked', '{' . $placeholderKey . '}');
                return;
            case 'link':
                $node->setAttribute('href', '{' . $placeholderKey . '.url}');
                while ($node->firstChild) {
                    $node->removeChild($node->firstChild);
                }
                $node->appendChild($node->ownerDocument->createTextNode('{' . $placeholderKey . '.text}'));
                return;
            case 'code':
            case 'textarea':
            case 'text':
            case 'number':
            case 'email':
            case 'date':
            case 'url':
                $this->setNodeInnerHtml($node, '{' . $placeholderKey . '}');
                return;
            default:
                while ($node->firstChild) {
                    $node->removeChild($node->firstChild);
                }
                $node->appendChild($node->ownerDocument->createTextNode('{' . $placeholderKey . '}'));
                return;
        }
    }

    private function getInnerHtml(DOMElement $element): string
    {
        $html = '';
        foreach ($element->childNodes as $child) {
            $html .= $element->ownerDocument->saveHTML($child);
        }
        $html = str_replace(['%7B', '%7b', '%7D', '%7d'], ['{', '{', '}', '}'], $html);
        return $html;
    }

    private function setNodeInnerHtml(DOMElement $element, string $html): void
    {
        while ($element->firstChild) {
            $element->removeChild($element->firstChild);
        }
        $fragment = $element->ownerDocument->createDocumentFragment();
        $fragment->appendXML($html);
        $element->appendChild($fragment);
    }

    private function labelFromName(string $name): string
    {
        $label = preg_replace('/[_\-]+/', ' ', $name);
        return ucwords(trim($label));
    }

    private function normalizeName(string $name): string
    {
        $name = trim($name);
        $name = preg_replace('/[^a-zA-Z0-9_]/', '_', $name);
        $name = preg_replace('/_+/', '_', $name);
        $name = strtolower(trim($name, '_'));
        return $name;
    }

    private function findFieldIndex(array $fields, string $fieldName): ?int
    {
        foreach ($fields as $index => $field) {
            if (($field['name'] ?? '') === $fieldName) {
                return $index;
            }
        }
        return null;
    }

    private function normalizedTextContent(DOMElement $node): string
    {
        $text = trim($node->textContent);
        if ($text === '') {
            return '';
        }
        return preg_replace('/\s+/u', ' ', $text);
    }

    private function dedupeFieldDefaults(array $fields, array &$defaults, array &$warnings): void
    {
        foreach ($fields as $field) {
            $name = $field['name'];
            if (!array_key_exists($name, $defaults)) {
                continue;
            }
            if ($field['type'] === 'link' && is_array($field['default'] ?? null)) {
                $defaults[$name] = $field['default'];
            }
        }
    }
}
