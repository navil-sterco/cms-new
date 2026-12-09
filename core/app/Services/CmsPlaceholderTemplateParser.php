<?php

namespace App\Services;

use DOMDocument;
use DOMElement;
use DOMXPath;

/**
 * Builds fields_config / mapping_config from HTML that already uses
 * {field_name} and <!-- START REPEATABLE group --> markers (no data-* attributes).
 */
class CmsPlaceholderTemplateParser
{
    public function supports(string $html): bool
    {
        $html = trim($html);

        return (bool) preg_match('/\{[a-z][a-z0-9_.]*\}/i', $html)
            || (bool) preg_match('/<!--\s*START\s+REPEATABLE\s+[a-z0-9_]+\s*-->/i', $html);
    }

    /**
     * @return array<string, mixed>
     */
    public function generate(string $html): array
    {
        $html = trim($html);
        $warnings = [];

        $template = $this->normalizeRepeatableComments($html);
        $fields = [];
        $defaults = ['data' => [], 'mapping_items' => []];
        $mappingConfig = [];

        $this->extractScalarFields($template, $fields, $defaults['data']);

        if (preg_match_all(
            '/<!--\s*START\s+REPEATABLE\s+([a-zA-Z0-9_]+)\s*-->(.*?)<!--\s*END\s+REPEATABLE\s+\1\s*-->/is',
            $template,
            $matches,
            PREG_SET_ORDER
        )) {
            foreach ($matches as $match) {
                $groupName = $this->normalizeName($match[1]);
                $blockHtml = trim($match[2]);
                $groupFields = $this->extractItemFieldsFromBlock($blockHtml);
                $defaultItems = $this->buildDefaultItemsForGroup($blockHtml, $groupFields, $template, $groupName, $warnings);

                $normalizedBlock = $this->normalizeRepeatableComments(
                    '<!-- START REPEATABLE ' . $groupName . ' -->' . $blockHtml . '<!-- END REPEATABLE ' . $groupName . ' -->'
                );

                $mappingConfig[] = [
                    'group_label' => $this->labelFromName($groupName),
                    'group_name' => $groupName,
                    'parent_group' => null,
                    'fields' => $groupFields,
                    'default_items' => $defaultItems,
                ];
                $defaults['mapping_items'][$groupName] = $defaultItems;

                $template = str_replace($match[0], $normalizedBlock, $template);
                $template = $this->stripArticlesAfterRepeatableEnd($template, $groupName, $warnings);
            }
        }

        return [
            'template' => trim($template),
            'fields_config' => array_values($fields),
            'mapping_config' => array_values($mappingConfig),
            'defaults' => $defaults,
            'warnings' => $warnings,
        ];
    }

    private function normalizeRepeatableComments(string $html): string
    {
        return preg_replace_callback(
            '/<!--\s*(START|END)\s+REPEATABLE\s+([a-zA-Z0-9_]+)\s*-->/i',
            fn ($m) => '<!-- ' . strtoupper($m[1]) . ' REPEATABLE ' . $this->normalizeName($m[2]) . ' -->',
            $html
        ) ?? $html;
    }

    /**
     * @param  array<int, array<string, mixed>>  $fields
     * @param  array<string, mixed>  $defaults
     */
    private function extractScalarFields(string $html, array &$fields, array &$defaults): void
    {
        if (!preg_match_all('/\{([a-z][a-z0-9_]*)\}/i', $html, $matches)) {
            return;
        }

        $seen = [];
        foreach ($matches[1] as $name) {
            $name = $this->normalizeName($name);
            if ($name === '' || isset($seen[$name])) {
                continue;
            }
            if (str_starts_with($name, 'item')) {
                continue;
            }
            $seen[$name] = true;
            $type = $this->inferFieldType($name);
            $fields[] = [
                'name' => $name,
                'type' => $type,
                'label' => $this->labelFromName($name),
                'required' => false,
                'placeholder' => '',
            ];
            $defaults[$name] = $type === 'link' ? ['text' => '', 'url' => ''] : '';
        }
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function extractItemFieldsFromBlock(string $blockHtml): array
    {
        $linkBases = [];
        if (preg_match_all('/\{item\.([a-z0-9_]+)\.(url|text)\}/i', $blockHtml, $linkMatches, PREG_SET_ORDER)) {
            foreach ($linkMatches as $linkMatch) {
                $linkBases[$this->normalizeName($linkMatch[1])] = true;
            }
        }

        $fields = [];
        $seen = [];

        if (preg_match_all('/\{item\.([a-z0-9_]+)\}/i', $blockHtml, $simpleMatches)) {
            foreach ($simpleMatches[1] as $rawName) {
                $name = $this->normalizeName($rawName);
                if ($name === '' || isset($linkBases[$name]) || isset($seen[$name])) {
                    continue;
                }
                $seen[$name] = true;
                $fields[] = $this->mappingFieldDef($name);
            }
        }

        foreach (array_keys($linkBases) as $linkName) {
            if (isset($seen[$linkName])) {
                continue;
            }
            $seen[$linkName] = true;
            $fields[] = $this->mappingFieldDef($linkName, 'link');
        }

        return $fields;
    }

    /**
     * @param  array<int, array<string, mixed>>  $groupFields
     * @return list<array<string, mixed>>
     */
    private function buildDefaultItemsForGroup(
        string $blockHtml,
        array $groupFields,
        string $fullTemplate,
        string $groupName,
        array &$warnings
    ): array {
        $items = [];

        $fromTemplate = $this->scrapeStructuredBlock($blockHtml, $groupFields);
        if ($this->itemHasContent($fromTemplate)) {
            $items[] = $fromTemplate;
        } elseif (!$this->blockIsPlaceholderOnly($blockHtml)) {
            $items[] = $fromTemplate;
        }

        $extras = $this->collectSiblingArticlesAfterRepeatable($fullTemplate, $groupName, $groupFields);
        foreach ($extras as $extra) {
            $items[] = $extra;
        }

        if ($items === [] && $this->blockIsPlaceholderOnly($blockHtml) && $extras !== []) {
            $items = $extras;
        }

        if ($items === [] && $groupFields !== []) {
            $items[] = $this->emptyItem($groupFields);
        }

        return array_values($items);
    }

    /**
     * @param  array<int, array<string, mixed>>  $groupFields
     * @return array<string, mixed>
     */
    private function scrapeStructuredBlock(string $html, array $groupFields): array
    {
        $item = $this->emptyItem($groupFields);
        $dom = $this->loadDomFragment($html);
        if (!$dom) {
            return $item;
        }

        $xpath = new DOMXPath($dom);
        $root = $dom->documentElement;
        if (!$root instanceof DOMElement) {
            return $item;
        }

        $article = $xpath->query('.//article', $root)->item(0);
        $context = $article instanceof DOMElement ? $article : $root;

        foreach ($groupFields as $field) {
            $name = $field['name'];
            $type = $field['type'];
            $item[$name] = $this->scrapeFieldValue($context, $name, $type, $xpath);
        }

        return $item;
    }

    /**
     * @param  array<int, array<string, mixed>>  $groupFields
     * @return list<array<string, mixed>>
     */
    private function collectSiblingArticlesAfterRepeatable(string $html, string $groupName, array $groupFields): array
    {
        if (!preg_match_all('/<article[\s\S]*?<\/article>/i', $html, $allArticles)) {
            return [];
        }

        if (!preg_match(
            '/<!--\s*START\s+REPEATABLE\s+' . preg_quote($groupName, '/') . '\s*-->[\s\S]*?<!--\s*END\s+REPEATABLE\s+' . preg_quote($groupName, '/') . '\s*-->/i',
            $html,
            $blockMatch,
            PREG_OFFSET_CAPTURE
        )) {
            return [];
        }

        $afterBlockOffset = $blockMatch[0][1] + strlen($blockMatch[0][0]);
        $afterBlock = substr($html, $afterBlockOffset);

        $items = [];
        foreach ($allArticles[0] as $articleHtml) {
            if (!str_contains($afterBlock, $articleHtml)) {
                continue;
            }
            $dom = $this->loadDomFragment($articleHtml);
            if (!$dom || !$dom->documentElement instanceof DOMElement) {
                continue;
            }
            $xpath = new DOMXPath($dom);
            $row = $this->emptyItem($groupFields);
            foreach ($groupFields as $field) {
                $row[$field['name']] = $this->scrapeFieldValue(
                    $dom->documentElement,
                    $field['name'],
                    $field['type'],
                    $xpath
                );
            }
            if ($this->itemHasContent($row)) {
                $items[] = $row;
            }
        }

        return $items;
    }

    private function stripArticlesAfterRepeatableEnd(string $template, string $groupName, array &$warnings): string
    {
        $endMarker = '<!-- END REPEATABLE ' . $groupName . ' -->';
        $pos = stripos($template, $endMarker);
        if ($pos === false) {
            return $template;
        }

        $before = substr($template, 0, $pos + strlen($endMarker));
        $after = substr($template, $pos + strlen($endMarker));
        $stripped = preg_replace('/^\s*(?:<article[\s\S]*?<\/article>\s*)+/i', '', $after);
        if ($stripped !== $after) {
            $count = preg_match_all('/<article[\s>]/i', $after) - preg_match_all('/<article[\s>]/i', $stripped);
            if ($count > 0) {
                $warnings[] = sprintf(
                    'Moved %d extra <article> block(s) after "%s" into default list items (only one template row is kept).',
                    $count,
                    $groupName
                );
            }
        }

        return $before . ($stripped ?? $after);
    }

    private function scrapeFieldValue(DOMElement $context, string $name, string $type, DOMXPath $xpath): mixed
    {
        if ($type === 'image') {
            $img = $xpath->query('.//img', $context)->item(0);
            if ($img instanceof DOMElement) {
                $src = trim($img->getAttribute('src'));
                if ($src !== '' && !str_contains($src, '{')) {
                    return $src;
                }
            }

            return '';
        }

        if ($type === 'link') {
            $anchor = $xpath->query('.//a', $context)->item(0);
            if ($anchor instanceof DOMElement) {
                $url = trim($anchor->getAttribute('href'));
                $text = trim($anchor->textContent);
                if (!str_contains($url, '{') && !str_contains($text, '{')) {
                    return ['text' => $text, 'url' => $url];
                }
            }

            return ['text' => '', 'url' => ''];
        }

        if (str_contains($name, 'title')) {
            $node = $xpath->query('.//h1|.//h2|.//h3|.//h4', $context)->item(0);
            if ($node instanceof DOMElement) {
                $text = trim($node->textContent);
                return str_contains($text, '{') ? '' : $text;
            }
        }

        if (str_contains($name, 'excerpt') || str_contains($name, 'description') || str_contains($name, 'summary')) {
            foreach ($xpath->query('.//p', $context) as $p) {
                if (!$p instanceof DOMElement) {
                    continue;
                }
                $text = trim($p->textContent);
                if ($text !== '' && !str_contains($text, '{')) {
                    return $text;
                }
            }
        }

        return '';
    }

    private function blockIsPlaceholderOnly(string $blockHtml): bool
    {
        return !preg_match('/\{item\.[^}]+\}/', $blockHtml)
            ? false
            : !preg_match('/>(?![^<]*\{)[^<{]+</', $blockHtml);
    }

    /**
     * @param  array<string, mixed>  $item
     */
    private function itemHasContent(array $item): bool
    {
        foreach ($item as $value) {
            if (is_array($value)) {
                if (trim((string) ($value['text'] ?? '')) !== '' || trim((string) ($value['url'] ?? '')) !== '') {
                    return true;
                }
            } elseif (trim((string) $value) !== '') {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  array<int, array<string, mixed>>  $groupFields
     * @return array<string, mixed>
     */
    private function emptyItem(array $groupFields): array
    {
        $item = [];
        foreach ($groupFields as $field) {
            $item[$field['name']] = ($field['type'] ?? '') === 'link' ? ['text' => '', 'url' => ''] : '';
        }

        return $item;
    }

    private function mappingFieldDef(string $name, ?string $forcedType = null): array
    {
        $type = $forcedType ?? $this->inferFieldType($name);

        return [
            'name' => $name,
            'type' => $type,
            'label' => $this->labelFromName($name),
            'required' => false,
            'placeholder' => '',
        ];
    }

    private function inferFieldType(string $name): string
    {
        if (str_contains($name, 'image') || str_contains($name, 'photo') || str_contains($name, 'thumbnail')) {
            return 'image';
        }
        if (str_contains($name, 'link') || str_contains($name, 'url') && !str_contains($name, 'image')) {
            return 'link';
        }
        if (str_contains($name, 'description') || str_contains($name, 'excerpt') || str_contains($name, 'summary') || str_contains($name, 'body')) {
            return 'textarea';
        }

        return 'text';
    }

    private function loadDomFragment(string $html): ?DOMDocument
    {
        $dom = new DOMDocument('1.0', 'UTF-8');
        libxml_use_internal_errors(true);
        $loaded = $dom->loadHTML(
            '<?xml encoding="utf-8"?>' . $html,
            LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD
        );
        libxml_clear_errors();

        return $loaded ? $dom : null;
    }

    private function labelFromName(string $name): string
    {
        $label = preg_replace('/[_\-]+/', ' ', $name);

        return ucwords(trim($label ?? $name));
    }

    private function normalizeName(string $name): string
    {
        $name = trim($name);
        $name = preg_replace('/[^a-zA-Z0-9_]/', '_', $name);
        $name = preg_replace('/_+/', '_', $name);

        return strtolower(trim($name ?? '', '_'));
    }
}
