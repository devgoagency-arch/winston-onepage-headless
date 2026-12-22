import { useState, useEffect, useMemo } from 'react';

export interface CatalogItem {
    id: number;
    name: string;
    slug: string;
    sku: string;
    categories: string[];
    image: string;
    stock_status: string;
}

interface Props {
    products: CatalogItem[];
}

function normalizeText(value: string): string {
    return String(value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

export default function LookBuilder({ products }: Props) {
    const [query, setQuery] = useState('');
    const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
    const [useInstagramUtm, setUseInstagramUtm] = useState(false);
    const [utmCampaign, setUtmCampaign] = useState('look_total');
    const [origin, setOrigin] = useState('https://www.winstonandharrystore.com');
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (typeof window !== 'undefined' && window.location?.origin) {
            setOrigin(window.location.origin);
        }
    }, []);

    const productBySlug = useMemo(() => {
        const map = new Map<string, CatalogItem>();
        for (const p of products) {
            map.set(p.slug, p);
        }
        return map;
    }, [products]);

    const selectedSet = useMemo(() => new Set(selectedSlugs), [selectedSlugs]);

    const selectedProducts = useMemo(() => {
        return selectedSlugs
            .map((slug) => productBySlug.get(slug))
            .filter((p): p is CatalogItem => Boolean(p));
    }, [selectedSlugs, productBySlug]);

    const filteredProducts = useMemo(() => {
        const q = normalizeText(query);
        if (!q) return products.slice(0, 60);

        const terms = q.split(/\s+/).filter(Boolean);
        return products
            .filter((p) => {
                const haystack = normalizeText(
                    `${p.name} ${p.slug} ${p.sku} ${p.id} ${p.categories.join(' ')}`
                );
                return terms.every((term) => haystack.includes(term));
            })
            .slice(0, 80);
    }, [products, query]);

    const generatedUrl = useMemo(() => {
        const basePath = `${origin}/look`;
        if (selectedSlugs.length === 0) return '';

        const params = new URLSearchParams();
        params.set('p', selectedSlugs.join(','));

        if (useInstagramUtm) {
            const cleanCampaign = utmCampaign.trim() || 'look_total';
            params.set('utm_source', 'instagram');
            params.set('utm_medium', 'story');
            params.set('utm_campaign', cleanCampaign);
        }

        // Mantener las comas legibles en ?p=slug1,slug2
        const queryString = params.toString().replace(/%2C/gi, ',');
        return `${basePath}?${queryString}`;
    }, [origin, selectedSlugs, useInstagramUtm, utmCampaign]);

    const addProduct = (slug: string) => {
        setSelectedSlugs((prev) => (prev.includes(slug) ? prev : [...prev, slug]));
    };

    const removeProduct = (slug: string) => {
        setSelectedSlugs((prev) => prev.filter((s) => s !== slug));
    };

    const moveProduct = (index: number, direction: -1 | 1) => {
        setSelectedSlugs((prev) => {
            const target = index + direction;
            if (target < 0 || target >= prev.length) return prev;
            const next = [...prev];
            const [item] = next.splice(index, 1);
            next.splice(target, 0, item);
            return next;
        });
    };

    const clearAll = () => {
        setSelectedSlugs([]);
    };

    const handleCopy = async () => {
        if (!generatedUrl) return;

        let success = false;
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(generatedUrl);
                success = true;
            }
        } catch {
            success = false;
        }

        if (!success) {
            try {
                const textarea = document.createElement('textarea');
                textarea.value = generatedUrl;
                textarea.setAttribute('readonly', '');
                textarea.style.position = 'fixed';
                textarea.style.top = '-9999px';
                textarea.style.left = '-9999px';
                document.body.appendChild(textarea);
                textarea.select();
                success = document.execCommand('copy');
                document.body.removeChild(textarea);
            } catch {
                success = false;
            }
        }

        if (success) {
            setCopied(true);
            setTimeout(() => setCopied(false), 2200);
        }
    };

    return (
        <div className="lb-wrapper">
            <div className="lb-grid">
                {/* Columna izquierda: Buscador de catálogo */}
                <div className="lb-panel lb-catalog-panel">
                    <div className="lb-panel-head">
                        <h2 className="lb-panel-title">Catálogo ({products.length})</h2>
                        <input
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Buscar por nombre, categoría, ref/SKU, slug o ID..."
                            className="lb-search-input"
                            aria-label="Buscar productos"
                        />
                        <p className="lb-helper-text">
                            {query.trim()
                                ? `Mostrando ${filteredProducts.length} coincidencias`
                                : `Mostrando primeros ${filteredProducts.length} productos. Escribe para filtrar.`}
                        </p>
                    </div>

                    <div className="lb-catalog-list">
                        {filteredProducts.length === 0 ? (
                            <div className="lb-empty-list">
                                No hay productos que coincidan con "{query}".
                            </div>
                        ) : (
                            filteredProducts.map((product) => {
                                const isAdded = selectedSet.has(product.slug);
                                return (
                                    <div key={product.id} className="lb-catalog-item">
                                        <div className="lb-thumb">
                                            {product.image ? (
                                                <img
                                                    src={product.image}
                                                    alt={product.name}
                                                    loading="lazy"
                                                    referrerPolicy="no-referrer"
                                                />
                                            ) : (
                                                <div className="lb-thumb-placeholder">—</div>
                                            )}
                                        </div>
                                        <div className="lb-item-info">
                                            <div className="lb-item-name">{product.name}</div>
                                            <div className="lb-item-meta">
                                                <span>Slug: {product.slug}</span>
                                                {product.sku && <span> · Ref: {product.sku}</span>}
                                                <span> · ID: {product.id}</span>
                                            </div>
                                            {product.categories.length > 0 && (
                                                <div className="lb-item-cats">
                                                    {product.categories.slice(0, 3).join(', ')}
                                                </div>
                                            )}
                                        </div>
                                        <button
                                            type="button"
                                            className={`lb-btn-add ${isAdded ? 'is-added' : ''}`}
                                            onClick={() =>
                                                isAdded
                                                    ? removeProduct(product.slug)
                                                    : addProduct(product.slug)
                                            }
                                        >
                                            {isAdded ? 'Añadido ✓' : '+ Añadir'}
                                        </button>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* Columna derecha: Look seleccionado y generador de enlace */}
                <div className="lb-panel lb-builder-panel">
                    <div className="lb-panel-head lb-selected-head">
                        <h2 className="lb-panel-title">
                            Productos en el look ({selectedProducts.length})
                        </h2>
                        {selectedProducts.length > 0 && (
                            <button type="button" className="lb-btn-clear" onClick={clearAll}>
                                Limpiar todo
                            </button>
                        )}
                    </div>

                    {selectedProducts.length === 0 ? (
                        <div className="lb-empty-selected">
                            Selecciona productos del catálogo para armar tu Look total.
                        </div>
                    ) : (
                        <ul className="lb-selected-list">
                            {selectedProducts.map((product, idx) => (
                                <li key={product.id} className="lb-selected-item">
                                    <span className="lb-order-badge">{idx + 1}</span>
                                    <div className="lb-thumb lb-thumb-sm">
                                        {product.image ? (
                                            <img
                                                src={product.image}
                                                alt={product.name}
                                                loading="lazy"
                                                referrerPolicy="no-referrer"
                                            />
                                        ) : (
                                            <div className="lb-thumb-placeholder">—</div>
                                        )}
                                    </div>
                                    <div className="lb-item-info">
                                        <div className="lb-item-name">{product.name}</div>
                                        <div className="lb-item-meta">
                                            {product.slug}
                                            {product.sku ? ` · Ref: ${product.sku}` : ''}
                                        </div>
                                    </div>
                                    <div className="lb-item-actions">
                                        <button
                                            type="button"
                                            className="lb-btn-icon"
                                            onClick={() => moveProduct(idx, -1)}
                                            disabled={idx === 0}
                                            title="Subir"
                                            aria-label={`Subir ${product.name}`}
                                        >
                                            ↑
                                        </button>
                                        <button
                                            type="button"
                                            className="lb-btn-icon"
                                            onClick={() => moveProduct(idx, 1)}
                                            disabled={idx === selectedProducts.length - 1}
                                            title="Bajar"
                                            aria-label={`Bajar ${product.name}`}
                                        >
                                            ↓
                                        </button>
                                        <button
                                            type="button"
                                            className="lb-btn-remove"
                                            onClick={() => removeProduct(product.slug)}
                                            title="Quitar"
                                            aria-label={`Quitar ${product.name}`}
                                        >
                                            Quitar
                                        </button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}

                    {/* Opciones UTM */}
                    <div className="lb-utm-box">
                        <label className="lb-utm-toggle">
                            <input
                                type="checkbox"
                                checked={useInstagramUtm}
                                onChange={(e) => setUseInstagramUtm(e.target.checked)}
                            />
                            <span>Agregar UTM de Instagram Stories</span>
                        </label>
                        {useInstagramUtm && (
                            <div className="lb-utm-fields">
                                <div className="lb-utm-fixed">
                                    <code>utm_source=instagram</code> · <code>utm_medium=story</code>
                                </div>
                                <label className="lb-utm-campaign-label">
                                    <span>utm_campaign</span>
                                    <input
                                        type="text"
                                        value={utmCampaign}
                                        onChange={(e) => setUtmCampaign(e.target.value)}
                                        placeholder="look_total"
                                        className="lb-utm-input"
                                    />
                                </label>
                            </div>
                        )}
                    </div>

                    {/* URL resultante y botones */}
                    <div className="lb-result-box">
                        <label className="lb-result-label" htmlFor="look-result-url">
                            Enlace resultante
                        </label>
                        <input
                            id="look-result-url"
                            type="text"
                            readOnly
                            value={generatedUrl}
                            placeholder="Añade al menos un producto para generar el enlace..."
                            className="lb-result-input"
                            onFocus={(e) => e.currentTarget.select()}
                        />
                        <div className="lb-result-actions">
                            <button
                                type="button"
                                className={`lb-btn-primary ${copied ? 'is-copied' : ''}`}
                                onClick={handleCopy}
                                disabled={!generatedUrl}
                            >
                                {copied ? '¡Enlace copiado!' : 'Copiar enlace'}
                            </button>
                            {generatedUrl ? (
                                <a
                                    href={generatedUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="lb-btn-secondary"
                                >
                                    Abrir vista previa
                                </a>
                            ) : (
                                <span className="lb-btn-secondary is-disabled">
                                    Abrir vista previa
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
