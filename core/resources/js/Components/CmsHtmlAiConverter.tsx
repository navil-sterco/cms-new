import { useState } from 'react';
import axios, { isAxiosError } from 'axios';

interface ConversionResult {
    warnings?: string[];
    template?: string;
    fields_config?: unknown[];
    mapping_config?: unknown[];
    [key: string]: unknown;
}

interface CmsHtmlAiConverterProps {
    html: string;
    hasExistingConfig?: boolean;
    onConverted: (result: ConversionResult) => void;
}

export default function CmsHtmlAiConverter({ html, hasExistingConfig, onConverted }: CmsHtmlAiConverterProps) {
    const [processing, setProcessing] = useState(false);
    const [error, setError] = useState('');
    const [showGuide, setShowGuide] = useState(false);

    const convert = async () => {
        if (!html?.trim()) {
            setError('Paste HTML into the template editor first.');
            return;
        }
        if (hasExistingConfig && !window.confirm('This will replace the current field and repeatable configuration. Continue?')) {
            return;
        }

        setProcessing(true);
        setError('');
        try {
            const csrfToken = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content;
            if (!csrfToken) {
                throw new Error('CSRF token is missing. Refresh the page and try again.');
            }

            const { data: result } = await axios.post<ConversionResult>(route('page-sections.ai-convert-html'), { html }, {
                headers: {
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': csrfToken,
                },
                withCredentials: true,
                withXSRFToken: true,
            });

            onConverted(result);
            if (result.warnings?.length) {
                setError('');
                window.setTimeout(() => {
                    alert(`Converted successfully.\n\n${result.warnings.join('\n')}`);
                }, 0);
            }
        } catch (conversionError) {
            const status = isAxiosError(conversionError) ? conversionError.response?.status : undefined;
            const serverMessage = isAxiosError(conversionError) ? conversionError.response?.data?.message : undefined;
            const message = conversionError instanceof Error ? conversionError.message : undefined;
            setError(status === 419
                ? 'Your session token expired. Refresh this page, then try again.'
                : serverMessage || message || 'HTML conversion failed.');
        } finally {
            setProcessing(false);
        }
    };

    return (
        <div className="border rounded p-3 bg-light">
            <div className="d-flex flex-wrap align-items-center gap-2">
                <button
                    type="button"
                    className="btn btn-success btn-sm"
                    onClick={convert}
                    disabled={processing || !html?.trim()}
                >
                    <i className={`bx ${processing ? 'bx-loader-alt bx-spin' : 'bx-magic-wand'} me-1`} />
                    {processing ? 'Analyzing HTML…' : 'Generate fields from HTML'}
                </button>
                <button
                    type="button"
                    className="btn btn-link btn-sm text-decoration-none p-0"
                    onClick={() => setShowGuide((v) => !v)}
                >
                    {showGuide ? 'Hide tips' : 'How this works'}
                </button>
            </div>
            <p className="small text-muted mb-2 mt-2">
                Uses Gemini for raw HTML, or instantly reads templates that already use {'{field_name}'} and {'<!-- START REPEATABLE -->'} markers. Extra duplicate rows (e.g. several {'<article>'} blocks) are merged into list defaults.
            </p>
            {showGuide && (
                <ul className="small text-muted mb-2 ps-3">
                    <li>Paste front-end HTML (from Blade or a design export).</li>
                    <li>Click convert, then check generated fields and repeatables.</li>
                    <li>Multiple lists can have an outer repeater and an inner item repeater. All existing list items become defaults, with an Add item control inside each list.</li>
                    <li>Set friendly labels; editors only fill forms, not code.</li>
                    <li>Add <code>GEMINI_API_KEY</code> in the server <code>.env</code> if conversion is unavailable.</li>
                </ul>
            )}
            {error && <div className="small text-danger mt-1">{error}</div>}
        </div>
    );
}
