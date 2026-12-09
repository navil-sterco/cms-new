<?php

// Run with: php tests/cms_nested_repeaters.php
require __DIR__ . '/../vendor/autoload.php';

use App\Models\ModuleEntry;
use App\Models\Page;
use App\Services\CmsHtmlAiService;
use App\Services\CmsHtmlParser;
use App\Services\CmsPlaceholderTemplateParser;

function expectSame($expected, $actual, string $message): void
{
    if ($expected !== $actual) {
        throw new RuntimeException($message . "\nExpected: " . json_encode($expected) . "\nActual: " . json_encode($actual));
    }
}

$parser = new CmsHtmlParser();
$html = '<ul data-repeatable="lists"><li data-repeatable="fruits">Apples</li><li>Bananas</li><li>Oranges</li></ul>'
    . '<ul><li>Pears</li><li>Grapes</li></ul>'
    . '<ul><li>Mangoes</li></ul>'
    . '<ul></ul>';
$result = $parser->generate($html);
$expected = [
    ['fruits' => [['item' => 'Apples'], ['item' => 'Bananas'], ['item' => 'Oranges']]],
    ['fruits' => [['item' => 'Pears'], ['item' => 'Grapes']]],
    ['fruits' => [['item' => 'Mangoes']]],
    ['fruits' => []],
];
expectSame([], $result['mapping_config'][0]['fields'], 'A structural parent remains editable.');
expectSame('lists', $result['mapping_config'][1]['parent_group'], 'Child repeaters retain their parent.');
expectSame($expected, $result['defaults']['mapping_items']['lists'], 'Each UL preserves its own LI defaults.');
expectSame([], $result['fields_config'], 'Repeater values do not leak into regular fields.');
expectSame([], $result['warnings'], 'Valid nested lists produce no warnings.');

foreach ([Page::class, ModuleEntry::class] as $modelClass) {
    $method = new ReflectionMethod($modelClass, 'renderRepeatableGroups');
    $rendered = $method->invoke(new $modelClass(), $result['template'], $result['defaults']['mapping_items']);
    expectSame(preg_replace('/ data-repeatable="[^"]+"/', '', $html), $rendered, $modelClass . ' renders all four lists and every item.');
    $edited = $result['defaults']['mapping_items'];
    $edited['lists'][1]['fruits'][] = ['item' => 'Peaches'];
    $edited['lists'][0]['fruits'] = [];
    $rendered = $method->invoke(new $modelClass(), $result['template'], $edited);
    expectSame('<ul></ul><ul><li>Pears</li><li>Grapes</li><li>Peaches</li></ul><ul><li>Mangoes</li></ul><ul></ul>', $rendered, 'Editing one child list does not change another.');
}

$independent = $parser->generate('<ul><li data-repeatable="fruit">Apples</li><li>Bananas</li></ul><ol><li data-repeatable="colors">Red</li><li>Blue</li></ol>');
expectSame(['fruit', 'colors'], array_keys($independent['defaults']['mapping_items']), 'Independent repeaters stay separate.');
expectSame([['item' => 'Red'], ['item' => 'Blue']], $independent['defaults']['mapping_items']['colors'], 'Ordered lists preserve all defaults.');

$cards = $parser->generate('<article data-repeatable="cards"><h2 data-text="title">Fruit</h2><ul><li data-repeatable="items">Apple</li><li>Orange</li></ul></article><article><h2>Colors</h2><ul><li>Red</li><li>Blue</li></ul></article>');
expectSame([
    ['title' => 'Fruit', 'items' => [['item' => 'Apple'], ['item' => 'Orange']]],
    ['title' => 'Colors', 'items' => [['item' => 'Red'], ['item' => 'Blue']]],
], $cards['defaults']['mapping_items']['cards'], 'Parent fields and child defaults coexist.');

$ai = new CmsHtmlAiService($parser, new CmsPlaceholderTemplateParser());
$fallback = new ReflectionMethod($ai, 'heuristicAnnotate');
$rawHtml = preg_replace('/ data-repeatable="[^"]+"/', '', $html);
$annotated = $fallback->invoke($ai, $rawHtml);
$offline = $parser->generate($annotated);
$offlineRows = array_values($offline['defaults']['mapping_items'])[0];
expectSame([3, 2, 1, 0], array_map(fn ($row) => count(array_values($row)[0]), $offlineRows), 'Offline list detection preserves each row and its items.');
expectSame($expected, $ai->convert($html)['defaults']['mapping_items']['lists'], 'Annotated HTML converts without an API request.');

echo "CMS nested repeater checks passed.\n";
