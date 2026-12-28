import { useState, useEffect, useMemo, useRef, type DragEvent, type ChangeEvent } from 'react';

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

interface UploadedStoryImage {
    img: string;
    url: string;
}

const PASSWORD_STORAGE_KEY = 'wh_look_builder_password';
const MAX_UPLOAD_WIDTH = 1080;
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const EXPORT_QUALITY = 0.82;
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function canvasToBlob(
    canvas: HTMLCanvasElement,
    mimeType: string,
    quality: number
): Promise<Blob | null> {
    return new Promise((resolve) => {
        try {
            canvas.toBlob((blob) => resolve(blob), mimeType, quality);
        } catch {
            resolve(null);
        }
    });
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const objectUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(objectUrl);
            resolve(img);
        };
        img.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error('No se pudo leer la imagen seleccionada.'));
        };
        img.src = objectUrl;
    });
}

async function optimizeStoryImage(file: File): Promise<File> {
    const img = await loadImageElement(file);
    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;

    if (!naturalWidth || !naturalHeight) {
        throw new Error('No se pudieron detectar las dimensiones de la imagen.');
    }

    const scale = naturalWidth > MAX_UPLOAD_WIDTH ? MAX_UPLOAD_WIDTH / naturalWidth : 1;
    const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
    const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
        throw new Error('No se pudo preparar la imagen en este navegador.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    let blob = await canvasToBlob(canvas, 'image/webp', EXPORT_QUALITY);
    let outMime = 'image/webp';
    let outExt = 'webp';

    if (!blob || blob.type !== 'image/webp') {
        blob = await canvasToBlob(canvas, 'image/jpeg', EXPORT_QUALITY);
        outMime = 'image/jpeg';
        outExt = 'jpg';
    }

    if (!blob) {
        throw new Error('No se pudo comprimir la imagen para subirla.');
    }

    if (blob.size > MAX_UPLOAD_BYTES) {
        throw new Error('La imagen optimizada aún supera los 4 MB permitidos.');
    }

    return new File([blob], `look-story.${outExt}`, { type: outMime });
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

    // Imagen de la historia
    const [teamPassword, setTeamPassword] = useState('');
    const [storyImage, setStoryImage] = useState<UploadedStoryImage | null>(null);
    const [isUploadingImage, setIsUploadingImage] = useState(false);
    const [isDraggingImage, setIsDraggingImage] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const passwordInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        if (typeof window !== 'undefined' && window.location?.origin) {
            setOrigin(window.location.origin);
        }
        try {
            if (typeof window !== 'undefined' && window.sessionStorage) {
                const saved = window.sessionStorage.getItem(PASSWORD_STORAGE_KEY);
                if (saved) setTeamPassword(saved);
            }
        } catch {
            // Ignorar si sessionStorage no está disponible
        }
    }, []);

    const handlePasswordChange = (value: string) => {
        setTeamPassword(value);
        if (uploadError) setUploadError(null);
        try {
            if (typeof window !== 'undefined' && window.sessionStorage) {
                if (value) {
                    window.sessionStorage.setItem(PASSWORD_STORAGE_KEY, value);
                } else {
                    window.sessionStorage.removeItem(PASSWORD_STORAGE_KEY);
                }
            }
        } catch {
            // Ignorar si sessionStorage no está disponible
        }
    };

    const handleStoryFile = async (file: File | null | undefined) => {
        if (!file || isUploadingImage) return;

        setUploadError(null);

        const cleanPassword = teamPassword.trim();
        if (!cleanPassword) {
            setUploadError('Ingresa la clave del equipo antes de subir la imagen.');
            passwordInputRef.current?.focus();
            return;
        }

        const mime = (file.type || '').toLowerCase();
        if (!ACCEPTED_TYPES.has(mime)) {
            setUploadError('Formato no permitido. Selecciona una imagen JPG, PNG o WebP.');
            return;
        }

        setIsUploadingImage(true);
        try {
            const preparedFile = await optimizeStoryImage(file);
            const formData = new FormData();
            formData.append('file', preparedFile);

            const res = await fetch('/api/look/upload-image', {
                method: 'POST',
                headers: {
                    'x-look-builder-password': cleanPassword,
                },
                body: formData,
            });

            let data: any = null;
            try {
                data = await res.json();
            } catch {
                data = null;
            }

            if (!res.ok || !data?.ok || !data?.img || !data?.url) {
                if (res.status === 401) {
                    setUploadError('Clave del equipo incorrecta. Verifícala e inténtalo de nuevo.');
                } else if (res.status === 503) {
                    setUploadError(
                        data?.error || 'La subida de imágenes no está configurada en el servidor.'
                    );
                } else if (res.status === 415 || res.status === 400) {
                    setUploadError(
                        data?.error || 'La imagen no cumple con el formato o tamaño máximo (4 MB).'
                    );
                } else {
                    setUploadError(
                        data?.error || 'No se pudo subir la imagen. Inténtalo nuevamente.'
                    );
                }
                return;
            }

            setStoryImage({ img: String(data.img), url: String(data.url) });
            setUploadError(null);
        } catch (err: any) {
            setUploadError(
                err?.message || 'Ocurrió un error al procesar o subir la imagen. Inténtalo de nuevo.'
            );
        } finally {
            setIsUploadingImage(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    };

    const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        void handleStoryFile(file);
    };

    const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        if (!isUploadingImage) setIsDraggingImage(true);
    };

    const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        setIsDraggingImage(false);
    };

    const handleDrop = (e: DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        setIsDraggingImage(false);
        if (isUploadingImage) return;
        const file = e.dataTransfer?.files?.[0];
        void handleStoryFile(file);
    };

    const removeStoryImage = () => {
        setStoryImage(null);
        setUploadError(null);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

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

        if (storyImage?.img) {
            params.set('img', storyImage.img);
        }

        if (useInstagramUtm) {
            const cleanCampaign = utmCampaign.trim() || 'look_total';
            params.set('utm_source', 'instagram');
            params.set('utm_medium', 'story');
            params.set('utm_campaign', cleanCampaign);
        }

        // Mantener las comas legibles en ?p=slug1,slug2 y barras en img=YYYY/MM/archivo
        const queryString = params.toString().replace(/%2C/gi, ',').replace(/%2F/gi, '/');
        return `${basePath}?${queryString}`;
    }, [origin, selectedSlugs, storyImage, useInstagramUtm, utmCampaign]);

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

                    {/* Imagen de la historia */}
                    <div className="lb-story-box">
                        <div className="lb-story-head">
                            <span className="lb-story-title">Imagen de la historia (opcional)</span>
                            {storyImage && (
                                <button
                                    type="button"
                                    className="lb-btn-clear"
                                    onClick={removeStoryImage}
                                >
                                    Quitar imagen
                                </button>
                            )}
                        </div>

                        <label className="lb-story-pass-label" htmlFor="look-team-password">
                            <span>Clave del equipo</span>
                            <input
                                ref={passwordInputRef}
                                id="look-team-password"
                                type="password"
                                value={teamPassword}
                                onChange={(e) => handlePasswordChange(e.target.value)}
                                placeholder="Ingresa la clave para subir la foto"
                                autoComplete="current-password"
                                className="lb-story-pass-input"
                            />
                        </label>

                        {storyImage ? (
                            <div className="lb-story-preview">
                                <div className="lb-story-preview-frame">
                                    <img
                                        src={storyImage.url}
                                        alt="Vista previa de la historia"
                                        referrerPolicy="no-referrer"
                                    />
                                </div>
                                <div className="lb-story-preview-meta">
                                    <span className="lb-story-preview-badge">Imagen lista</span>
                                    <code className="lb-story-preview-path">{storyImage.img}</code>
                                    <button
                                        type="button"
                                        className="lb-btn-remove"
                                        onClick={removeStoryImage}
                                    >
                                        Quitar imagen
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div
                                className={`lb-story-dropzone ${isDraggingImage ? 'is-dragging' : ''} ${isUploadingImage ? 'is-uploading' : ''}`}
                                onDragOver={handleDragOver}
                                onDragLeave={handleDragLeave}
                                onDrop={handleDrop}
                                onClick={() => {
                                    if (!isUploadingImage) fileInputRef.current?.click();
                                }}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                    if ((e.key === 'Enter' || e.key === ' ') && !isUploadingImage) {
                                        e.preventDefault();
                                        fileInputRef.current?.click();
                                    }
                                }}
                                aria-label="Arrastra o selecciona la foto de la historia"
                            >
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    onChange={handleFileInputChange}
                                    className="lb-story-file-input"
                                    disabled={isUploadingImage}
                                />
                                <p className="lb-story-dropzone-text">
                                    {isUploadingImage
                                        ? 'Optimizando y subiendo imagen...'
                                        : 'Arrastra la foto de la historia aquí o haz clic para seleccionarla'}
                                </p>
                                <p className="lb-story-dropzone-hint">
                                    JPG, PNG o WebP · Se optimiza automáticamente (máx. 1080px)
                                </p>
                            </div>
                        )}

                        {uploadError && (
                            <p className="lb-story-error" role="alert">
                                {uploadError}
                            </p>
                        )}
                    </div>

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
