import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { getOptimizedUrl, getImageSrcSet } from '../utils/image';
import { addToCart } from '../store/cart';
import { getLiveStock, type LiveVariation } from '../utils/liveStock';
import { useArmaSaving } from '../lib/armaSaving';

// Elimina sufijos de miniaturas de WordPress (ej: -150x150) para cargar la imagen original
function getOriginalImageUrl(url: string): string {
    if (!url) return '';
    return url.replace(/-\d+x\d+(?=\.(jpg|jpeg|png|webp|gif)$)/i, '');
}

interface Product {
    id: number;
    name: string;
    slug: string;
    permalink: string;
    prices: {
        price: string;
        regular_price: string;
        sale_price: string;
        price_range: any;
        currency_code: string;
        currency_symbol: string;
        currency_minor_unit: number;
        currency_prefix: string;
    };
    images: {
        id?: number;
        src: string;
        alt: string;
        name?: string;
    }[];
    attributes: {
        id: number;
        name: string;
        terms: { id: number; name: string; slug: string }[];
    }[];
    variations?: {
        id: number;
        attributes: { name: string; value?: string; option?: string; id?: string }[];
        stock_status?: string;
    }[];
    variation_images_map?: Record<string, any[]>;
    type?: string;
    variation_ids?: number[];
    on_sale?: boolean;
    featured?: boolean;
    stock_status?: string;
    categories?: { id: number; name: string; slug: string }[];
}

interface Props {
    product: Product;
    isSelected?: boolean;
    onSelectionToggle?: (id: number) => void;
    onVariationChange?: (id: number, color: string | null, size: string | null, variationId?: number | null) => void;
    initialColor?: string | null;
    initialSize?: string | null;
    selectedTalla?: string | null;
}

export default function ProductCard({ product, isSelected, onSelectionToggle, onVariationChange, initialColor, initialSize, selectedTalla }: Props) {
    const [isFavorite, setIsFavorite] = useState(false);
    const [selectedColor, setSelectedColor] = useState<string | null>(initialColor || null);
    const [hoveredColor, setHoveredColor] = useState<string | null>(null);
    const [isCardHovered, setIsCardHovered] = useState(false);
    const [failedSyntheticColors, setFailedSyntheticColors] = useState<string[]>([]);
    const [selectedSize, setSelectedSize] = useState<string | null>(initialSize || null);
    const [quickOpen, setQuickOpen] = useState(false);
    const [quickSize, setQuickSize] = useState<string | null>(null);
    const [quickAdded, setQuickAdded] = useState(false);
    // En pantallas táctiles el "añadir rápido" se abre como hoja inferior (bottom sheet)
    const [isTouch, setIsTouch] = useState(false);
    useEffect(() => {
        try {
            const mq = window.matchMedia('(hover: none)');
            setIsTouch(mq.matches);
            const onChange = (e: MediaQueryListEvent) => setIsTouch(e.matches);
            mq.addEventListener?.('change', onChange);
            return () => mq.removeEventListener?.('change', onChange);
        } catch (e) { }
    }, []);

    const sheetOpen = isTouch && quickOpen;
    useEffect(() => {
        if (!sheetOpen) return;
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setQuickOpen(false); };
        window.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = prevOverflow;
            window.removeEventListener('keydown', onKey);
        };
    }, [sheetOpen]);

    // undefined = cargando, null = falló (usar JSON estático), array = stock en vivo
    const [liveStock, setLiveStock] = useState<LiveVariation[] | null | undefined>(undefined);

    useEffect(() => {
        if (product.type !== 'variable' || onSelectionToggle) return;
        let active = true;
        setLiveStock(undefined);
        getLiveStock(product.id).then(v => { if (active) setLiveStock(v); });
        return () => { active = false; };
    }, [product.id, product.type, onSelectionToggle]);

    // Update state when initial props change
    useEffect(() => {
        if (initialColor && initialColor !== selectedColor) {
            setSelectedColor(initialColor);
        }
    }, [initialColor]);

    useEffect(() => {
        if (initialSize && initialSize !== selectedSize) {
            setSelectedSize(initialSize);
        }
    }, [initialSize]);

    // Estado para datos enriquecidos (variaciones) cargados bajo demanda
    const [enrichedProduct, setEnrichedProduct] = useState<any>(null);
    const [isFetchingVariations, setIsFetchingVariations] = useState(false);

    // Efecto para cargar variaciones BAJO DEMANDA (cuando el usuario hace hover o interactúa)
    useEffect(() => {
        // Solo cargar si es variable, no tenemos datos aún, y hay interacción (hover o tap en selector)
        if (product.type !== 'variable' || enrichedProduct || isFetchingVariations) return;
        if (!isCardHovered && !selectedColor && !selectedSize && !quickOpen) return;

        const fetchFullProduct = async () => {
            setIsFetchingVariations(true);
            try {
                // Cargamos desde el JSON estático pre-generado
                const res = await fetch(`/data/products/${product.slug}.json`);
                if (res.ok) {
                    const fullData = await res.json();
                    if (fullData && fullData.prices) {
                        setEnrichedProduct(fullData);
                    }
                }
            } catch (e) { } finally {
                setIsFetchingVariations(false);
            }
        };

        fetchFullProduct();
    }, [product.slug, product.type, isCardHovered, selectedColor, selectedSize, enrichedProduct, isFetchingVariations, quickOpen]);



    // Precargar imágenes de las variaciones solo cuando el usuario haga hover en la tarjeta entera
    // Esto evita descargar decenas de imágenes en simultáneo al abrir la página
    useEffect(() => {
        if (!product.variation_images_map || !isCardHovered) return;
        
        Object.values(product.variation_images_map).forEach((images: any) => {
            if (images?.[0]?.src) {
                const img = new Image();
                img.src = images[0].src;
            }
        });
    }, [product.variation_images_map, isCardHovered]);

    // Reset state when product changes
    useEffect(() => {
        setFailedSyntheticColors([]);
        setSelectedColor(null);
        setSelectedSize(null);
        setHoveredColor(null);
        setIsCardHovered(false);
    }, [product.id]);

    useEffect(() => {
        const favorites = JSON.parse(localStorage.getItem('wh_favorites') || '[]');
        setIsFavorite(favorites.some((fav: any) => fav.id === product.id));
    }, [product.id]);

    // Función de normalización para comparar slugs/nombres de forma robusta
    const normalizeAttr = (str: any): string => {
        if (!str) return '';
        const s = String(str);
        return s.toLowerCase()
            .trim()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "") // Quitar acentos
            .replace(/\s+/g, '')             // Quitar espacios
            .replace(/[^a-z0-9]/g, '');      // Quitar todo lo no alfanumérico
    };

    // Calcular el ID de la variación actual basándose en los datos enriquecidos o los originales
    const currentVariationId = useMemo(() => {
        const currentVariations = enrichedProduct?.variations || product.variations;
        if (!currentVariations || currentVariations.length === 0) return null;
        if (!selectedColor && !selectedSize) return null;

        const targetColor = normalizeAttr(selectedColor || '');
        const targetSize = normalizeAttr(selectedSize || '');

        const found = currentVariations.find((v: any) => {
            if (!v || !v.attributes) return false;

            const vColor = v.attributes.find((a: any) => {
                const name = String(a.name || '').toLowerCase();
                const id = String(a.id || '').toLowerCase();
                return name.includes('color') || id.includes('color') || name.includes('selecciona-el-color');
            });

            const vSize = v.attributes.find((a: any) => {
                const name = String(a.name || '').toLowerCase();
                const id = String(a.id || '').toLowerCase();
                return name.includes('talla') || id.includes('talla') ||
                    name.includes('size') || id.includes('size') ||
                    name.includes('tamano') || name.includes('tamaño') ||
                    name.includes('numero') || name.includes('nmero') ||
                    name.includes('selecciona-una-talla');
            });

            const vColorRaw = vColor?.value || vColor?.option || '';
            const vSizeRaw = vSize?.value || vSize?.option || '';

            const colorValue = normalizeAttr(vColorRaw);
            const sizeValue = normalizeAttr(vSizeRaw);

            const matchesColor = !selectedColor || colorValue === targetColor || vColorRaw === '';
            const matchesSize = !selectedSize || sizeValue === targetSize || vSizeRaw === '';

            return matchesColor && matchesSize;
        });

        return found ? found.id : null;
    }, [enrichedProduct, product.variations, selectedColor, selectedSize]);

    useEffect(() => {
        if (onVariationChange) {
            onVariationChange(product.id, selectedColor, selectedSize, currentVariationId);
        }
    }, [selectedColor, selectedSize, product.id, onVariationChange, currentVariationId]);

    const toggleFavorite = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const favorites = JSON.parse(localStorage.getItem('wh_favorites') || '[]');
        let newFavorites;
        if (isFavorite) {
            newFavorites = favorites.filter((fav: any) => fav.id !== product.id);
        } else {
            newFavorites = [...favorites, product];
        }
        localStorage.setItem('wh_favorites', JSON.stringify(newFavorites));
        setIsFavorite(!isFavorite);
        window.dispatchEvent(new Event('storage'));
    };

    // Color Logic
    const colorAttribute = product.attributes?.find(attr =>
        attr.name.toLowerCase().includes('color') || attr.name === 'Pa_selecciona-el-color'
    );

    const sizeAttribute = product.attributes?.find(attr =>
        attr.name.toLowerCase().includes('talla') || attr.name === 'Pa_selecciona-una-talla'
    );

    const activeColor = hoveredColor || selectedColor;

    const colorSynonyms = useMemo(() => {
        if (!activeColor) return [];
        const colorLower = normalizeAttr(activeColor);
        const synonyms: Record<string, string[]> = {
            'negro': ['black', 'dark'],
            'blanco': ['white', 'light'],
            'azul': ['blue', 'navy', 'celeste', 'ocean'],
            'rojo': ['red'],
            'cafe': ['brown', 'marron', 'marrón', 'coffee', 'tan', 'camel', 'tabaco', 'tabac', 'cognac', 'chocolate'],
            'miel': ['tan', 'honey', 'camel', 'arena', 'sand'],
            'verde': ['green', 'oliva', 'olive'],
            'gris': ['grey', 'gray', 'plata', 'silver'],
            'vino': ['vinotinto', 'burgundy', 'wine', 'rojo', 'granate'],
            'vinotinto': ['vino', 'burgundy', 'wine', 'rojo', 'granate'],
            'beige': ['arena', 'sand', 'cream', 'crema', 'hueso'],
            'camel': ['tan', 'miel', 'cafe', 'brown', 'cognac'],
            'piel': ['cuero', 'leather', 'tan']
        };
        const results = new Set([colorLower]);
        if (synonyms[colorLower]) synonyms[colorLower].forEach(s => results.add(s));
        return Array.from(results).filter(s => s.length > 2);
    }, [activeColor]);

    const displayImages = useMemo(() => {
        const currentProduct = enrichedProduct || product;
        const active = hoveredColor || selectedColor;
        if (!active) return currentProduct.images;

        const colorSlug = active.toLowerCase().trim();
        const colorTerm = colorAttribute?.terms.find(t => t.slug === active);
        const colorName = colorTerm?.name.toLowerCase().trim() || "";

        // --- 1. Obtener imágenes de la Variación (API) ---
        let varImages: any[] = [];
        if (currentProduct.variation_images_map) {
            const colorSlugNormalized = normalizeAttr(active);
            // Primero match exacto
            let matchedKey = Object.keys(currentProduct.variation_images_map).find(key => normalizeAttr(key) === colorSlugNormalized);

            // Fallback match parcial si no hay exacto
            if (!matchedKey) {
                matchedKey = Object.keys(currentProduct.variation_images_map).find(
                    key => {
                        const k = normalizeAttr(key);
                        return (colorSlugNormalized === 'vinotinto' && k === 'vino') ||
                            (colorSlugNormalized === 'vino' && k === 'vinotinto') ||
                            (colorSlugNormalized.length > 3 && k.includes(colorSlugNormalized));
                    }
                );
            }

            if (matchedKey && currentProduct.variation_images_map[matchedKey]) {
                varImages = currentProduct.variation_images_map[matchedKey];
            }
        }

        const isMatch = (text: string, target: string) => {
            if (!target || target.length < 3) return false;
            const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = new RegExp(`(^|[-_\\s/])${escaped}([-_\\s.]|$)`, 'i');
            return regex.test(text);
        };

        const allColorTerms = colorAttribute?.terms.map(t => ({
            slug: t.slug,
            name: t.name
        })) || [];

        const galleryMatches = currentProduct.images.filter((img: { src: string; alt: string; name?: string }) => {
            const src = (img.src || "").toLowerCase();
            const alt = (img.alt || "").toLowerCase();
            const name = (img.name || "").toLowerCase();

            const selectedMatches = isMatch(src, colorSlug) || isMatch(alt, colorSlug) ||
                (colorName && (isMatch(src, colorName) || isMatch(alt, colorName))) ||
                colorSynonyms.some(s => isMatch(src, s) || isMatch(alt, s));

            if (!selectedMatches) return false;

            const hasBetterMatch = allColorTerms.some(term => {
                if (term.slug === active) return false;
                const termMatches = isMatch(src, term.slug) || isMatch(alt, term.slug) ||
                    (term.name && (isMatch(src, term.name) || isMatch(alt, term.name)));

                if (termMatches) {
                    return term.slug.length > colorSlug.length || (term.name && term.name.length > colorName.length);
                }
                return false;
            });

            return !hasBetterMatch;
        });

        // Combinar y de-duplicar
        const combined = [...varImages];
        galleryMatches.forEach((img: { src: string; alt: string; name?: string }) => {
            if (!combined.some(c => c.src === img.src)) combined.push(img);
        });

        if (combined.length > 0) return combined;

        // --- 3. Fallback: Predicción Sintética (Mejorada) ---
        if (currentProduct.images.length > 0 && colorAttribute && !failedSyntheticColors.includes(active)) {
            const baseImg = currentProduct.images[0];
            const baseSrc = baseImg.src;

            const getSynonyms = (c: string) => {
                const s = normalizeAttr(c);
                const dict: Record<string, string[]> = {
                    'negro': ['black', 'dark'],
                    'blanco': ['white', 'light'],
                    'azul': ['blue', 'navy', 'celeste', 'ocean'],
                    'rojo': ['red'],
                    'cafe': ['brown', 'marron', 'marrón', 'coffee', 'tan', 'camel', 'tabaco', 'tabac', 'cognac', 'chocolate'],
                    'miel': ['tan', 'honey', 'camel', 'arena', 'sand'],
                    'verde': ['green', 'oliva', 'olive'],
                    'gris': ['grey', 'gray', 'plata', 'silver'],
                    'vino': ['vinotinto', 'burgundy', 'wine', 'rojo', 'granate'],
                    'vinotinto': ['vino', 'burgundy', 'wine', 'rojo', 'granate'],
                    'beige': ['arena', 'sand', 'cream', 'crema', 'hueso'],
                    'camel': ['tan', 'miel', 'cafe', 'brown', 'cognac'],
                    'piel': ['cuero', 'leather', 'tan']
                };
                return [s, ...(dict[s] || [])].filter(x => x.length > 2);
            };

            // Detectar qué color tiene la imagen base buscando en TODAS las fotos si es necesario
            let colorInUrl = colorAttribute.terms.find((t: any) => {
                const targetSyns = getSynonyms(t.slug);
                const targetNames = getSynonyms(t.name);
                const s = baseSrc.toLowerCase();
                return targetSyns.some(syn => s.includes(`-${syn}`)) ||
                    targetSyns.some(syn => s.includes(`_${syn}`)) ||
                    targetSyns.some(syn => s.includes(syn)) ||
                    targetNames.some(syn => s.includes(`-${syn}`)) ||
                    targetNames.some(syn => s.includes(syn));
            });

            if (!colorInUrl) {
                for (const img of currentProduct.images) {
                    const found = colorAttribute.terms.find((t: any) => {
                        const targetSyns = getSynonyms(t.slug);
                        const targetNames = getSynonyms(t.name);
                        const s = img.src.toLowerCase();
                        return targetSyns.some(syn => s.includes(`-${syn}`)) ||
                            targetSyns.some(syn => s.includes(`_${syn}`)) ||
                            targetSyns.some(syn => s.includes(syn)) ||
                            targetNames.some(syn => s.includes(`-${syn}`)) ||
                            targetNames.some(syn => s.includes(syn));
                    });
                    if (found) {
                        colorInUrl = found;
                        break;
                    }
                }
            }

            if (colorInUrl) {
                if (colorInUrl.slug === active) {
                    return currentProduct.images.filter((img: { src: string }) => {
                        const targetSyns = getSynonyms(colorInUrl!.slug);
                        const s = img.src.toLowerCase();
                        return targetSyns.some(syn => s.includes(syn)) || s.includes(colorInUrl!.name.toLowerCase());
                    });
                }

                const targetSyns = getSynonyms(colorInUrl.slug);
                const targetNames = getSynonyms(colorInUrl.name);
                let match = null;
                for (const syn of [...targetSyns, ...targetNames]) {
                    const m = baseSrc.match(new RegExp(`[-_]${syn}`, 'i')) || baseSrc.match(new RegExp(syn, 'i'));
                    if (m) { match = m; break; }
                }

                if (match) {
                    const matchedText = match[0];
                    const cleanMatchedText = matchedText.replace(/^[-_]/, '');
                    const isCapitalized = cleanMatchedText[0] && cleanMatchedText[0] === cleanMatchedText[0].toUpperCase();

                    let replacementCore = active;
                    if (active === 'vinotinto' && cleanMatchedText.toLowerCase() === 'vino') {
                        replacementCore = isCapitalized ? 'Vino' : 'vino';
                    } else if (isCapitalized) {
                        replacementCore = active.charAt(0).toUpperCase() + active.slice(1).toLowerCase();
                    }

                    const replacement = matchedText.replace(cleanMatchedText, replacementCore);

                    try {
                        const regex = new RegExp(matchedText, 'g');
                        // Intentar predecir TODA la galería
                        const syntheticGallery = currentProduct.images.map((img: { src: string; alt: string; id?: number }) => {
                            const newSrc = img.src.replace(regex, replacement);
                            if (newSrc !== img.src) {
                                return { ...img, isSynthetic: true, src: newSrc, id: img.id ? -999 - img.id : -999 };
                            }
                            return null;
                        }).filter((img: any): img is any => img !== null);

                        if (syntheticGallery.length > 0) return syntheticGallery;

                        const newSrc = baseSrc.replace(regex, replacement);
                        if (newSrc !== baseSrc) return [{ ...baseImg, isSynthetic: true, src: newSrc, id: -999 }];
                    } catch (e) { }
                }
            }
        }

        return [currentProduct.images[0]];
    }, [selectedColor, hoveredColor, product, enrichedProduct, colorAttribute, failedSyntheticColors, colorSynonyms]);

    const mainImage = displayImages[0] || product.images[0];
    const hoverImageRaw = displayImages[1];

    const guessedHoverSrc = useMemo(() => {
        if (!mainImage?.src) return null;

        const src = mainImage.src;
        // Caso 1: Patrón oficial Winstonandharry (Cambiar -1 por -2)
        const patternWith1 = /([-_])1(.*?)(?=\.[a-z0-9.]+$)/i;
        if (src.match(patternWith1)) {
            return src.replace(patternWith1, '$12$2');
        }

        // Caso 2: Intento a ciegas si no hay -1, añadimos -2 (ej: zapato.jpg -> zapato-2.jpg)
        const extensionPattern = /(?=\.[a-z0-9.]+$)/i;
        return src.replace(extensionPattern, '-2');
    }, [mainImage]);

    const [isHoverImageValid, setIsHoverImageValid] = useState(true);
    const [hoverImageSrc, setHoverImageSrc] = useState<string | null>(null);

    // Prioridad de hover: 
    // 1. Segunda imagen del set actual (ej: variantes predichas)
    // 2. Imagen predicha (-2) de la principal actual
    const baseHoverSrc = (displayImages.length > 1 ? displayImages[1].src : null) || guessedHoverSrc;
    const effectiveHoverSrc = hoverImageSrc || baseHoverSrc;

    useEffect(() => {
        setIsHoverImageValid(true);
        setHoverImageSrc(baseHoverSrc);
    }, [baseHoverSrc, activeColor]);

    // El hover funciona si hay una imagen src válida
    // Si displayImages[1] existe, lo usamos directamente
    // Si no, usamos guessedHoverSrc que predice la URL -2
    // Desactivamos el efecto de hover secundario si el usuario está tocando un punto de color
    const isHoverActive = isCardHovered && !!effectiveHoverSrc && !hoveredColor;

    // Precio y oferta salen del listado (datos vigentes); el JSON guardado solo aporta variaciones e imágenes.
    const priceData = product.prices;
    const currencyMinorUnit = priceData.currency_minor_unit || 0;

    const regularPrice = Number(priceData.regular_price || 0);
    const price = Number(priceData.price || 0);

    // Solo es oferta si hay un descuento real en los precios mostrados (evita "OFERTA" sin porcentaje
    // ni precio tachado igual al actual cuando el flag on_sale llega sin precios de oferta).
    const isSale = regularPrice > price && price > 0;

    const renderRegularPrice = regularPrice / (10 ** currencyMinorUnit);
    const renderPrice = price / (10 ** currencyMinorUnit);
    // Etiqueta de Arma tu Black: 15 % con el carrito vacío; con productos en el carrito, cuánto ahorra al sumarlo.
    const armaSaving = useArmaSaving(renderPrice, product.slug, product.name, product.tags);
    const currencySymbol = priceData.currency_prefix || priceData.currency_symbol;

    const isEscalera = (product.slug || '').toLowerCase().includes('escalera')
                     || (product.name || '').toLowerCase().includes('escalera');
    // Entra a Arma tu Black: sin descuento propio. La chapa solo se ve con la campaña activa (CSS en GlobalBanner).
    const isArmaEligible = !isSale && !product.on_sale && !isEscalera;

    // Agregar rápido: tallas del color activo con su stock
    const isSizeAttr = (a: any) => {
        const n = String(a?.name || '').toLowerCase();
        return n.includes('talla') || n.includes('size') || n.includes('numero');
    };
    const isColorAttr = (a: any) => String(a?.name || '').toLowerCase().includes('color');
    const attrVal = (a: any) => normalizeAttr(a?.value || a?.option || '');

    // Convierte nombres en vivo ("Café", "45") al slug del término para reutilizar la misma lógica
    const toTermSlug = (value: string | null, attr: any) => {
        if (!value) return '';
        const n = normalizeAttr(value);
        const term = attr?.terms.find((t: any) => normalizeAttr(t.name) === n || normalizeAttr(t.slug) === n);
        return term?.slug || value;
    };

    const quickVariations: any[] = useMemo(() => {
        if (Array.isArray(liveStock)) {
            return liveStock.map(v => ({
                id: v.id,
                stock_status: 'instock',
                attributes: [
                    ...(v.color ? [{ name: 'Selecciona el Color', value: toTermSlug(v.color, colorAttribute) }] : []),
                    ...(v.size ? [{ name: 'Selecciona una Talla', value: toTermSlug(v.size, sizeAttribute) }] : []),
                ],
            }));
        }
        return enrichedProduct?.variations || [];
    }, [liveStock, enrichedProduct, colorAttribute, sizeAttribute]);
    const quickReady = Array.isArray(liveStock) || !!enrichedProduct;
    const quickColor = useMemo(() => {
        if (activeColor) return activeColor;
        if (!colorAttribute) return null;
        const withStock = colorAttribute.terms.find(t => quickVariations.some(v =>
            v.stock_status === 'instock' && v.attributes?.some((a: any) => isColorAttr(a) && attrVal(a) === normalizeAttr(t.slug))
        ));
        return (withStock || colorAttribute.terms[0])?.slug || null;
    }, [activeColor, colorAttribute, quickVariations]);

    const quickSizes = useMemo(() => {
        if (!sizeAttribute) return [];
        return sizeAttribute.terms.map(term => {
            const matches = quickVariations.filter(v => {
                const s = v.attributes?.find(isSizeAttr);
                const c = v.attributes?.find(isColorAttr);
                const sizeOk = !s || attrVal(s) === normalizeAttr(term.slug);
                const colorOk = !quickColor || !c || !attrVal(c) || attrVal(c) === normalizeAttr(quickColor);
                return sizeOk && colorOk;
            });
            // El catálogo omite las variaciones agotadas: talla sin variación = agotada
            return {
                slug: term.slug,
                name: term.name,
                inStock: matches.some(v => v.stock_status === 'instock')
            };
        });
    }, [sizeAttribute, quickVariations, quickColor]);

    const visibleQuickSizes = quickSizes;
    const hasStockInColor = quickSizes.some(s => s.inStock);
    const showQuickAdd = product.type === 'variable' && !!sizeAttribute && !onSelectionToggle;
    const quickColorName = colorAttribute?.terms.find(t => t.slug === quickColor)?.name;
    const quickColorTerms = useMemo(() => {
        if (!colorAttribute) return [];
        if (quickVariations.length === 0) return colorAttribute.terms;
        const filtered = colorAttribute.terms.filter(t => quickVariations.some(v =>
            v.attributes?.some((a: any) => isColorAttr(a) && attrVal(a) === normalizeAttr(t.slug))
        ));
        return filtered.length > 0 ? filtered : colorAttribute.terms;
    }, [colorAttribute, quickVariations]);

    // Si la foto principal es de un color agotado (o solo queda un color con stock), la tarjeta pasa al color disponible:
    // así la foto, los puntos y el texto "Elige tu talla · color" coinciden.
    useEffect(() => {
        if (!quickReady || quickVariations.length === 0 || selectedColor || hoveredColor || quickColorTerms.length === 0) return;
        const mainSrc = normalizeAttr(((enrichedProduct || product).images?.[0]?.src || '').split('/').pop() || '');
        const mainColor = [...(colorAttribute?.terms || [])]
            .filter((t: any) => mainSrc.includes(normalizeAttr(t.slug)) || mainSrc.includes(normalizeAttr(t.name)))
            .sort((x: any, y: any) => y.slug.length - x.slug.length)[0];
        const mainOutOfStock = !!mainColor && !quickColorTerms.some((t: any) => t.slug === mainColor.slug);
        if (quickColorTerms.length === 1 || mainOutOfStock) setSelectedColor(quickColorTerms[0].slug);
    }, [quickReady, quickVariations, quickColorTerms, selectedColor, hoveredColor, enrichedProduct, colorAttribute]);

    // Si cambia el color y la talla elegida ya no está disponible, se limpia
    useEffect(() => {
        if (quickSize && !quickSizes.some(s => s.slug === quickSize && s.inStock)) setQuickSize(null);
    }, [quickColor, quickSizes]);

    const handleQuickAdd = () => {
        if (!quickReady || !quickSize) return;
        const base: any = enrichedProduct || product;
        const cartProduct = { ...base, prices: product.prices, on_sale: product.on_sale, tags: product.tags || base.tags, variations: quickVariations };
        addToCart(cartProduct, 1, quickColor, quickSize, mainImage?.src || product.images[0]?.src || ''); // abre el carrito lateral

        const price = Number(base.prices?.price || 0) / (10 ** (base.prices?.currency_minor_unit || 0));
        try {
            (window as any).dataLayer = (window as any).dataLayer || [];
            (window as any).dataLayer.push({ ecommerce: null });
            (window as any).dataLayer.push({
                event: 'add_to_cart',
                ecommerce: {
                    currency: 'COP',
                    value: price,
                    items: [{ item_id: String(base.id), item_name: base.name, price, quantity: 1, item_variant: [quickColor, quickSize].filter(Boolean).join(' / ') }]
                }
            });
        } catch (e) { }

        if (isTouch) {
            // En la hoja cerramos de inmediato para que se vea el carrito lateral
            setQuickSize(null);
            setQuickOpen(false);
            return;
        }

        setQuickAdded(true);
        setTimeout(() => {
            setQuickAdded(false);
            setQuickSize(null);
            setQuickOpen(false);
        }, 1200);
    };

    const buildProductHref = (color?: string | null, talla?: string | null) => {
        const params = new URLSearchParams();
        if (color) params.set('color', color);
        if (talla) params.set('talla', talla);
        const qs = params.toString();
        return `/productos/${product.slug}${qs ? `?${qs}` : ''}`;
    };

    return (
        <div
            className="product-card"
            onMouseEnter={() => setIsCardHovered(true)}
            onMouseLeave={() => setIsCardHovered(false)}
        >
            <div className="card-content">
                <a href={buildProductHref(selectedColor, selectedTalla)} className="image-link">
                    <div className={`product-image ${isHoverActive ? 'hover-active' : ''}`}>
                        <div className="badges-container">
                            {(() => {
                                if (!product.date_created) return null;
                                const created = new Date(product.date_created);
                                const now = new Date();
                                const days = (now.getTime() - created.getTime()) / (1000 * 60 * 60 * 24);
                                if (days <= 60) {
                                    return (
                                        <div className="badge new-badge">
                                            NUEVO
                                        </div>
                                    );
                                }
                                return null;
                            })()}
                            {isSale && (
                                <div className="badge discount-badge">
                                    {(() => {
                                        const discount = (renderRegularPrice > renderPrice)
                                            ? Math.round(((renderRegularPrice - renderPrice) / renderRegularPrice) * 100)
                                            : 0;

                                        return discount > 0 ? `-${discount}%` : 'OFERTA';
                                    })()}
                                </div>
                            )}
                            {product.featured && (
                                <div className="badge hot-badge">
                                    HOT
                                </div>
                            )}
                        </div>
                        
                        {isEscalera && (
                            <div className="promo-2x1-badge">
                                2x1
                            </div>
                        )}

                        <picture className="primary-image">
                            <img
                                key={mainImage?.src}
                                src={getOptimizedUrl(getOriginalImageUrl(mainImage?.src || ''), { width: 600 })}
                                srcSet={getImageSrcSet(getOriginalImageUrl(mainImage?.src || ''), [400, 600, 800])}
                                sizes={mainImage?.sizes || "(max-width: 768px) 50vw, 33vw"}
                                alt={mainImage?.alt || product.name}
                                className="fade-in reveal-on-scroll is-visible"
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                    const target = e.target as HTMLImageElement;
                                    target.onerror = null;

                                    let currentSrc = target.getAttribute('src') || '';

                                    // Si falló el optimizado, intentar con el original
                                    if (currentSrc.includes('/_image')) {
                                        target.src = mainImage?.src || '';
                                        target.removeAttribute('srcset');
                                        return;
                                    }

                                    // 1. Intentar quitar .webp (case insensitive)
                                    if (currentSrc.toLowerCase().endsWith('.webp')) {
                                        currentSrc = currentSrc.replace(/\.webp$/i, '');
                                        target.src = currentSrc;
                                        return;
                                    }

                                    // 2. Limpiar sufijo de edición -e123...
                                    const cleanSrc = currentSrc.replace(/-e\d+(?=\.(jpg|jpeg|png))/i, '');

                                    if (cleanSrc !== target.src) {
                                        target.src = cleanSrc;
                                    } else if ((mainImage as any)?.isSynthetic && activeColor) {
                                        // Si la predicción falló totalmente, bloqueamos ese color para este producto
                                        setFailedSyntheticColors(prev => [...prev, activeColor]);
                                        // Y forzamos el regreso a la imagen original inmediatamente
                                        target.src = product.images[0]?.src || '';
                                    } else {
                                        // Fallback final
                                        target.src = 'https://via.placeholder.com/300x400?text=Zapato';
                                    }
                                }}
                            />
                        </picture>

                        {effectiveHoverSrc && (
                            <picture className="hover-image">
                                <img
                                    src={getOptimizedUrl(getOriginalImageUrl(effectiveHoverSrc || ''), { width: 600 })}
                                    srcSet={getImageSrcSet(getOriginalImageUrl(effectiveHoverSrc || ''), [400, 600])}
                                    sizes={hoverImageRaw?.sizes || "(max-width: 768px) 50vw, 33vw"}
                                    alt={hoverImageRaw?.alt || product.name}
                                    className="reveal-on-scroll is-visible"
                                    loading="lazy"
                                    decoding="async"
                                    referrerPolicy="no-referrer"
                                    onError={(e) => {
                                        const target = e.target as HTMLImageElement;
                                        const currentSrc = target.getAttribute('src') || '';

                                        // Si falló el optimizado, intentar con el original
                                        if (currentSrc.includes('/_image')) {
                                            target.src = effectiveHoverSrc || '';
                                            target.removeAttribute('srcset');
                                            return;
                                        }

                                        // Si falla con .webp, intentar sin .webp
                                        if (currentSrc.toLowerCase().endsWith('.webp')) {
                                            const srcWithoutWebp = currentSrc.replace(/\.webp$/i, '');
                                            target.src = srcWithoutWebp;
                                        } else if (guessedHoverSrc && effectiveHoverSrc !== guessedHoverSrc) {
                                            // Si es la imagen de variation y falla, intentar con guessedHoverSrc
                                            setHoverImageSrc(guessedHoverSrc);
                                        } else {
                                            setIsHoverImageValid(false);
                                        }
                                    }}
                                />
                            </picture>
                        )}
                        <button
                            className={`favorite-btn ${isFavorite ? 'active' : ''}`}
                            onClick={toggleFavorite}
                            aria-label={isFavorite ? "Eliminar de favoritos" : "Agregar a favoritos"}
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill={isFavorite ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                            </svg>
                        </button>

                        {colorAttribute && (
                            <div className="card-colors-overlay">
                                {(() => {
                                    const currentVariations = enrichedProduct?.variations || product.variations;

                                    // SSG: Mostramos los puntitos inmediatamente usando colorAttribute.terms
                                    // (disponible en el catalog JSON sin fetch adicional).
                                    // Si enrichedProduct carga después, refinamos la lista a variaciones reales.
                                    let termsToDisplay = colorAttribute.terms;
                                    if (currentVariations && currentVariations.length > 0) {
                                        const filtered = colorAttribute.terms.filter(term =>
                                            currentVariations.some((v: any) =>
                                                v.attributes.some((a: any) =>
                                                    (a.name.toLowerCase().includes('color') || a.name === 'Pa_selecciona-el-color') &&
                                                    (a.value || a.option || '').toLowerCase() === term.slug.toLowerCase()
                                                )
                                            )
                                        );
                                        // Solo usamos el filtro si encontró variaciones reales (evita quedarse sin puntos)
                                        if (filtered.length > 0) termsToDisplay = filtered;
                                    }

                                    // No mostrar si no hay términos de color
                                    if (termsToDisplay.length === 0) return null;

                                    return termsToDisplay.map((term: any) => (
                                        <button
                                            key={term.id}
                                            type="button"
                                            className={`color-swatch-btn ${selectedColor === term.slug ? 'active' : ''}`}
                                            onClick={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                setSelectedColor(term.slug);
                                                setHoveredColor(null);
                                            }}
                                            onMouseEnter={() => setHoveredColor(term.slug)}
                                            onMouseLeave={() => setHoveredColor(null)}
                                            title={term.name}
                                        >
                                            <span
                                                className="color-circle"
                                                style={{ backgroundColor: getColorCode(term.slug) }}
                                            />
                                        </button>
                                    ));
                                })()}
                            </div>
                        )}
                    </div>
                </a>

                {showQuickAdd && (
                    <div className={`quick-add-layer ${quickOpen ? 'open' : ''}`}>
                        <button
                            type="button"
                            className="quick-add-toggle"
                            aria-label={quickOpen ? 'Cerrar agregar rápido' : 'Agregar rápido'}
                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setQuickOpen(!quickOpen); }}
                        >
                            {quickOpen && !isTouch ? '×' : '+'}
                        </button>
                        <div className="quick-add-panel">
                            <div className="quick-add-head">
                                <p className="quick-add-title">
                                    Elige tu talla{quickColorName ? <span> · {quickColorName}</span> : null}
                                </p>
                                {quickColorTerms.length >= 1 && (
                                    <div className="quick-add-colors">
                                        {quickColorTerms.map((term: any) => (
                                            <button
                                                key={term.id}
                                                type="button"
                                                className={`color-swatch-btn ${quickColor === term.slug ? 'active' : ''}`}
                                                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSelectedColor(term.slug); setHoveredColor(null); }}
                                                onMouseEnter={() => setHoveredColor(term.slug)}
                                                onMouseLeave={() => setHoveredColor(null)}
                                                title={term.name}
                                                aria-label={`Color ${term.name}`}
                                            >
                                                <span className="color-circle" style={{ backgroundColor: getColorCode(term.slug) }} />
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                            {!quickReady ? (
                                <p className="quick-add-loading">Cargando tallas…</p>
                            ) : !hasStockInColor ? (
                                <p className="quick-add-loading">Agotado en este color</p>
                            ) : (
                                <>
                                    <div className="quick-add-sizes">
                                        {visibleQuickSizes.map(s => (
                                            <button
                                                key={s.slug}
                                                type="button"
                                                className={`quick-size ${quickSize === s.slug ? 'selected' : ''} ${s.inStock ? '' : 'sold-out'}`}
                                                disabled={!s.inStock}
                                                aria-pressed={quickSize === s.slug}
                                                aria-label={s.inStock ? `Talla ${s.name}` : `Talla ${s.name} agotada`}
                                                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setQuickSize(s.slug); }}
                                            >
                                                {s.name}
                                            </button>
                                        ))}
                                    </div>
                                    <div className="quick-add-actions">
                                        <a href={buildProductHref(quickColor, quickSize || selectedTalla)} className="quick-add-details">
                                            Ver detalles
                                        </a>
                                        <button
                                            type="button"
                                            className={`quick-add-btn ${quickSize ? 'ready' : ''} ${quickAdded ? 'added' : ''}`}
                                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleQuickAdd(); }}
                                        >
                                            {quickAdded ? 'Añadido ✓' : <>Añadir<span className="qa-long"> al carrito</span></>}
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                )}

                {showQuickAdd && sheetOpen && typeof document !== 'undefined' && createPortal(
                    <div className="qa-sheet-backdrop" onClick={() => setQuickOpen(false)}>
                        <div
                            className="qa-sheet"
                            role="dialog"
                            aria-modal="true"
                            aria-label={`Elige tu talla: ${product.name}`}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="qa-sheet-head">
                                <p className="qa-sheet-title">Elige tu talla</p>
                                <button type="button" className="qa-sheet-close" aria-label="Cerrar" onClick={() => setQuickOpen(false)}>
                                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                                </button>
                            </div>
                            <p className="qa-sheet-product">
                                {product.name}{quickColorName ? ` · ${quickColorName}` : ''} · {currencySymbol}{new Intl.NumberFormat('es-CO').format(renderPrice)}
                            </p>

                            {quickColorTerms.length > 1 && (
                                <div className="qa-sheet-colors">
                                    {quickColorTerms.map((term: any) => (
                                        <button
                                            key={term.id}
                                            type="button"
                                            className={`qa-sheet-color ${quickColor === term.slug ? 'active' : ''}`}
                                            onClick={() => { setSelectedColor(term.slug); setHoveredColor(null); }}
                                            aria-label={`Color ${term.name}`}
                                            aria-pressed={quickColor === term.slug}
                                        >
                                            <span style={{ backgroundColor: getColorCode(term.slug) }} />
                                        </button>
                                    ))}
                                </div>
                            )}

                            {!quickReady ? (
                                <p className="qa-sheet-msg">Cargando tallas…</p>
                            ) : !hasStockInColor ? (
                                <p className="qa-sheet-msg">Agotado en este color</p>
                            ) : (
                                <div className="qa-sheet-sizes">
                                    {visibleQuickSizes.map(s => (
                                        <button
                                            key={s.slug}
                                            type="button"
                                            className={`qa-sheet-size ${quickSize === s.slug ? 'selected' : ''} ${s.inStock ? '' : 'sold-out'}`}
                                            disabled={!s.inStock}
                                            aria-pressed={quickSize === s.slug}
                                            aria-label={s.inStock ? `Talla ${s.name}` : `Talla ${s.name} agotada`}
                                            onClick={() => setQuickSize(s.slug)}
                                        >
                                            {s.name}
                                        </button>
                                    ))}
                                </div>
                            )}

                            <button
                                type="button"
                                className={`qa-sheet-add ${quickSize ? 'ready' : ''}`}
                                onClick={handleQuickAdd}
                            >
                                Añadir al carrito
                            </button>
                            <a href={buildProductHref(quickColor, quickSize || selectedTalla)} className="qa-sheet-details">
                                Ver detalles del producto
                            </a>
                        </div>
                    </div>,
                    document.body
                )}

                {onSelectionToggle && (
                    <div
                        className={`selection-overlay ${isSelected ? 'selected' : ''}`}
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onSelectionToggle(product.id);
                        }}
                    >
                        <div className="check-button">
                            {isSelected ? (
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="20 6 9 17 4 12" />
                                </svg>
                            ) : null}
                        </div>
                    </div>
                )}

                <div className="product-info">
                    <div className="info-top-row">
                        <h3>
                            <a href={buildProductHref(selectedColor, selectedTalla)}>{product.name}</a>
                        </h3>
                    </div>

                    {/* NUEVOS SELECTORES PARA BUNDLES / LOOK DE LA SEMANA */}
                    {onSelectionToggle && (
                        <div className="card-bundle-selectors">
                            {colorAttribute && (
                                <div className="bundle-selector-field">
                                    <select
                                        value={selectedColor || ''}
                                        onChange={(e) => setSelectedColor(e.target.value)}
                                        className="variation-select"
                                        aria-label="Selecciona el color"
                                    >
                                        <option value="">Color</option>
                                        {(() => {
                                            const currentVariations = enrichedProduct?.variations || product.variations;
                                            let termsToDisplay = colorAttribute.terms;
                                            if (product.type === 'variable' && currentVariations && currentVariations.length > 0) {
                                                termsToDisplay = colorAttribute.terms.filter(term =>
                                                    currentVariations.some((v: any) =>
                                                        v.attributes.some((a: any) =>
                                                            (a.name.toLowerCase().includes('color') || a.name === 'Pa_selecciona-el-color') &&
                                                            (a.value || a.option || '').toLowerCase() === term.slug.toLowerCase()
                                                        )
                                                    )
                                                );
                                            }
                                            return termsToDisplay.map(term => (
                                                <option key={term.id} value={term.slug}>{term.name}</option>
                                            ));
                                        })()}
                                    </select>
                                </div>
                            )}

                            {sizeAttribute && (
                                <div className="bundle-selector-field">
                                    <select
                                        value={selectedSize || ''}
                                        onChange={(e) => setSelectedSize(e.target.value)}
                                        className="variation-select"
                                        aria-label="Selecciona la talla"
                                    >
                                        <option value="">Talla</option>
                                        {(() => {
                                            const currentVariations = enrichedProduct?.variations || product.variations;
                                            let termsToDisplay = sizeAttribute.terms;
                                            if (product.type === 'variable' && currentVariations && currentVariations.length > 0) {
                                                termsToDisplay = sizeAttribute.terms.filter(term =>
                                                    currentVariations.some((v: any) =>
                                                        v.attributes.some((a: any) =>
                                                            (a.name.toLowerCase().includes('talla') || a.name === 'Pa_selecciona-una-talla') &&
                                                            (a.value || a.option || '').toLowerCase() === term.slug.toLowerCase()
                                                        )
                                                    )
                                                );
                                            }
                                            return termsToDisplay.map(term => (
                                                <option key={term.id} value={term.slug}>{term.name}</option>
                                            ));
                                        })()}
                                    </select>
                                </div>
                            )}
                        </div>
                    )}

                    <div className="price">
                        {isSale ? (
                            <div className="price-wrapper">
                                <span className="old-price">
                                    {currencySymbol}{new Intl.NumberFormat('es-CO').format(renderRegularPrice)}
                                </span>
                                <span className="sale-price highlight">
                                    {currencySymbol}{new Intl.NumberFormat('es-CO').format(renderPrice)}
                                </span>
                            </div>
                        ) : (
                            <span className="current-price">
                                {currencySymbol}{new Intl.NumberFormat('es-CO').format(renderPrice)}
                            </span>
                        )}
                        {isArmaEligible && (
                            // Debajo del precio y no sobre la foto: en el celular tapaba el producto.
                            <span className="black-chip black-chip-info">
                                {onSelectionToggle
                                    ? '🖤 ARMA TU BLACK'
                                    : armaSaving.inCart === 0
                                    ? '🖤 ARMA TU BLACK · 15 % OFF'
                                    : armaSaving.saving > 0
                                        ? `🖤 SÚMALO Y AHORRAS $${new Intl.NumberFormat('es-CO').format(armaSaving.saving)}`
                                        : '🖤 ARMA TU BLACK'}
                            </span>
                        )}
                        {isArmaEligible && !onSelectionToggle && armaSaving.inCart === 0 && armaSaving.saving > 0 && (
                            <span className="black-price-note">
                                {currencySymbol}{new Intl.NumberFormat('es-CO').format(renderPrice - armaSaving.saving)} con Arma tu Black
                            </span>
                        )}
                    </div>
                </div>
            </div>

            <style>{`
        .product-card {
          background: #fff;
          display: flex;
          flex-direction: column;
          width: 100%;
          min-width: 0;
          position: relative;
        }

        .product-image {
          position: relative;
          width: 100%;
          aspect-ratio: 1 / 1;
          overflow: hidden;
          background-color: #f6f6f6;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .product-image img {
          display: block;
          width: 100%;
          height: 100%;
          object-fit: cover;
          transition: transform 0.8s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.4s ease;
        }

        .hover-image {
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            opacity: 0;
            transition: opacity 0.8s cubic-bezier(0.4, 0, 0.2, 1);
            z-index: 1;
        }

        .favorite-btn {
            position: absolute;
            top: 10px;
            right: 10px;
            background: none;
            border: none;
            cursor: pointer;
            z-index: 10;
            transition: all 0.2s ease;
            color: var(--color-green);
            padding: 0;
        }

        .favorite-btn:hover { transform: scale(1.1); color: #d62828; }
        .favorite-btn.active { color: #d62828; }

        .badges-container {
            position: absolute;
            top: 10px;
            left: 10px;
            z-index: 10;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }

        .badge {
            font-size: 0.65rem;
            font-weight: 700;
            padding: 4px 8px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            border-radius: 1px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
            color: #fff;
            width: fit-content;
        }

        .hot-badge {
            background-color: #E63946; /* Hot red badge */
        }
        .new-badge {
            background-color: #000; /* Black for new products */
            color: #FFF;
        }
        .discount-badge {
            background-color: #A98B68; /* Sandy gold discount badge */
        }

        .promo-2x1-badge {
            position: absolute;
            top: 10px;
            right: 45px;
            background-color: rgba(255, 255, 255, 0.95);
            color: #111;
            border: 1px solid rgba(0, 0, 0, 0.1);
            font-size: 0.65rem;
            font-weight: 700;
            padding: 4px 8px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            border-radius: 1px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.05);
            z-index: 10;
        }

        .product-card:hover .product-image img { transform: scale(1.05); }
        .product-image.hover-active .hover-image { opacity: 1; }
        .product-image.hover-active .primary-image img { opacity: 0; } 
        /* Si no hay hover activo (cargando o error), la principal se queda */

        .product-info { 
            padding: 10px 0.5rem; 
        }

        .info-top-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 0.3rem;
        }
        
        .product-info h3 { 
           margin: 0;
           line-height: 1;
        }

        .product-info h3 a {
          font-family: var(--font-products); 
          font-size: 0.85rem; 
          font-weight: 300; 
          color: #121212; 
          text-decoration: none;
          letter-spacing: 0.5px;
          text-transform: uppercase;
        }

        .price { 
            margin-top: 5px;
        }

        .price-wrapper {
            display: flex;
            align-items: center;
            gap: 10px;
        }

        .old-price { 
            text-decoration: line-through; 
            color: #b5b5b5; 
            font-size: 0.8rem;
            font-weight: 300;
        }

        .sale-price.highlight { 
            color: #A98B68; 
            font-weight: 600; 
            font-size: 0.95rem;
        }

        .current-price {
            color: #666666;
            font-weight: 500;
            font-size: 0.9rem;
        }

        .card-colors-overlay {
            position: absolute;
            bottom: 12px;
            right: 12px;
            display: flex;
            gap: 6px;
            align-items: center;
            z-index: 15;
            background: transparent;
            padding: 5px 10px;
            border-radius: 30px;
            transition: all 0.3s ease;
        }

        .card-bundle-selectors {
            display: flex;
            gap: 5px;
            margin: 8px 0;
            padding: 0;
        }

        .bundle-selector-field {
            flex: 1;
        }

        .bundle-selector-field select {
            width: 100%;
            padding: 4px 6px;
            font-size: 0.7rem;
            border: 1px solid #e0e0e0;
            border-radius: 2px;
            font-family: var(--font-paragraphs);
            background: #fff;
            color: #333;
            cursor: pointer;
            outline: none;
        }

        .bundle-selector-field select:focus {
            border-color: var(--color-beige);
        }

        .product-card:hover .card-colors-overlay {
            background: rgba(255, 255, 255, 0.0);
            border-color: #fff;
        }

        .color-swatch-btn {
            background: none;
            border: none;
            padding: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: transform 0.2s ease;
            position: relative;
            width: 15px;
            height: 15px;
        }

        .color-circle {
            width: 14px;
            height: 14px;
            border-radius: 50%;
            border: 1.5px solid #fff;
            display: block;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }

        .color-swatch-btn:hover .color-circle { transform: scale(1.15); }
        
        .color-swatch-btn.active::after {
            content: '';
            position: absolute;
            top: -3px;
            left: -3px;
            right: -3px;
            bottom: -3px;
            border: 1.5px solid #121212;
            border-radius: 50%;
        }
        
        .color-swatch-btn.active .color-circle {
            border-color: #fff;
            box-shadow: 0 0 0 1px #fff;
        }

        .selection-overlay {
            position: absolute;
            top: 10px;
            left: 10px;
            z-index: 20;
            cursor: pointer;
        }

        .check-button {
            width: 24px;
            height: 24px;
            background: #fff;
            border: 1.5px solid #121212;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
            color: #fff;
        }

        .selection-overlay.selected .check-button {
            background: #155338;
            border-color: #155338;
        }

        .check-button svg {
            width: 14px;
            height: 14px;
        }

        .selection-overlay:hover .check-button {
            transform: scale(1.1);
        }

        .card-content { position: relative; }

        .quick-add-layer {
            position: absolute;
            top: 0; left: 0; right: 0;
            aspect-ratio: 1 / 1;
            pointer-events: none;
            z-index: 16;
        }

        .quick-add-panel {
            position: absolute;
            left: 8px; right: 8px; bottom: 8px;
            background: rgba(255, 255, 255, 0.96);
            padding: 8px 10px 10px;
            opacity: 0;
            transform: translateY(6px);
            transition: opacity 0.2s ease, transform 0.2s ease;
            pointer-events: none;
        }

        .quick-add-layer.open .quick-add-panel {
            opacity: 1; transform: none; pointer-events: auto;
        }

        .quick-add-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin: 0 0 6px;
        }
        .quick-add-colors { display: flex; gap: 6px; align-items: center; padding-right: 2px; }
        .quick-add-colors .color-circle { border-color: #e6e6e6; box-shadow: none; }

        .quick-add-title {
            margin: 0;
            font-family: var(--font-paragraphs);
            font-size: 0.68rem;
            letter-spacing: 0.5px;
            text-transform: uppercase;
            color: #121212;
        }
        .quick-add-title span { color: #888; text-transform: none; letter-spacing: 0; }

        .quick-add-loading { margin: 0; font-size: 0.72rem; color: #888; }

        .quick-add-sizes { display: flex; flex-wrap: wrap; gap: 4px; }

        .quick-size {
            min-width: 32px;
            height: 28px;
            padding: 0 6px;
            border: 1px solid #d8d8d8;
            background: #fff;
            color: #121212;
            font-family: var(--font-paragraphs);
            font-size: 0.72rem;
            cursor: pointer;
            transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
        }
        .quick-size { position: relative; overflow: hidden; }
        .quick-size:hover:not(:disabled) { border-color: #121212; }
        .quick-size.selected { background: #121212; color: #fff; border-color: #121212; }
        .quick-size.sold-out { color: #bdbdbd; border-color: #e6e6e6; cursor: default; }
        .quick-size.sold-out::before,
        .quick-size.sold-out::after {
            content: '';
            position: absolute;
            top: 50%; left: 50%;
            width: 140%; height: 1px;
            background: #d0d0d0;
            transform: translate(-50%, -50%) rotate(40deg);
        }
        .quick-size.sold-out::after { transform: translate(-50%, -50%) rotate(-40deg); }

        .quick-add-actions {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin-top: 8px;
        }

        .quick-add-details {
            font-family: var(--font-paragraphs);
            font-size: 0.68rem;
            color: #555;
            text-decoration: underline;
            text-underline-offset: 2px;
            white-space: nowrap;
        }
        .quick-add-details:hover { color: #121212; }

        .quick-add-btn {
            height: 28px;
            padding: 0 12px;
            border: 1px solid #121212;
            background: #fff;
            color: #121212;
            font-family: var(--font-paragraphs);
            font-size: 0.68rem;
            letter-spacing: 0.5px;
            text-transform: uppercase;
            white-space: nowrap;
            cursor: pointer;
            opacity: 0.45;
            transition: background 0.15s ease, color 0.15s ease, opacity 0.15s ease;
        }
        .quick-add-btn.ready { opacity: 1; background: #121212; color: #fff; }
        .quick-add-btn.ready:hover { background: #333; }
        .quick-add-btn.added { opacity: 1; background: #155338; border-color: #155338; color: #fff; }

        @media (max-width: 640px) {
            .qa-long { display: none; }
        }

        .quick-add-toggle {
            position: absolute;
            left: 10px; bottom: 10px;
            width: 30px; height: 30px;
            border-radius: 50%;
            border: none;
            background: rgba(255, 255, 255, 0.95);
            color: #121212;
            font-size: 1.1rem;
            line-height: 1;
            display: none;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            pointer-events: auto;
            box-shadow: 0 1px 4px rgba(0,0,0,0.12);
            z-index: 2;
        }
        .quick-add-layer.open .quick-add-toggle {
            left: auto; right: 12px; bottom: 12px;
            width: 26px; height: 26px; box-shadow: none; background: transparent;
        }

        @media (hover: hover) {
            .product-card:hover .quick-add-panel { opacity: 1; transform: none; pointer-events: auto; }
            /* Solo en tarjetas con panel de tallas: los colores pasan al panel */
            .product-card:hover:has(.quick-add-layer) .card-colors-overlay { opacity: 0; pointer-events: none; }
        }
        .product-card:has(.quick-add-layer.open) .card-colors-overlay { opacity: 0; pointer-events: none; }

        @media (hover: none) {
            .quick-add-toggle { display: flex; }
            .quick-add-panel { display: none; }
            .quick-add-layer.open .quick-add-toggle { left: 10px; right: auto; bottom: 10px; width: 30px; height: 30px; background: rgba(255,255,255,0.95); }
        }

        /* Hoja inferior de tallas (celular) */
        .qa-sheet-backdrop {
            position: fixed;
            inset: 0;
            z-index: 10000; /* por encima del aviso de cookies y la barra inferior */
            background: rgba(255, 255, 255, 0.35);
            backdrop-filter: blur(6px);
            -webkit-backdrop-filter: blur(6px);
            display: flex;
            align-items: flex-end;
            animation: qaFade 0.2s ease-out;
        }
        .qa-sheet {
            width: 100%;
            background: #fff;
            border-radius: 14px 14px 0 0;
            box-shadow: 0 -4px 24px rgba(0, 0, 0, 0.12);
            padding: 20px 20px calc(18px + env(safe-area-inset-bottom));
            animation: qaUp 0.25s cubic-bezier(0.2, 0.8, 0.2, 1);
            font-family: var(--font-paragraphs);
        }
        .qa-sheet-head { display: flex; align-items: center; justify-content: space-between; }
        .qa-sheet-title { margin: 0; font-size: 1.05rem; font-weight: 600; color: #121212; }
        .qa-sheet-close { background: none; border: none; padding: 4px; margin: -4px; color: #121212; cursor: pointer; display: flex; }
        .qa-sheet-product { margin: 10px 0 14px; font-size: 0.85rem; color: #666; line-height: 1.4; }
        .qa-sheet-colors { display: flex; gap: 12px; margin-bottom: 14px; }
        .qa-sheet-color {
            width: 30px; height: 30px;
            border-radius: 50%;
            border: 1px solid transparent;
            background: none;
            padding: 3px;
            cursor: pointer;
        }
        .qa-sheet-color span { display: block; width: 100%; height: 100%; border-radius: 50%; border: 1px solid #e3e3e3; }
        .qa-sheet-color.active { border-color: #121212; }
        .qa-sheet-msg { margin: 6px 0 16px; font-size: 0.85rem; color: #888; }
        .qa-sheet-sizes {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 8px;
            margin-bottom: 18px;
        }
        .qa-sheet-size {
            position: relative;
            overflow: hidden;
            height: 46px;
            border: 1px solid #e3e3e3;
            border-radius: 4px;
            background: #fff;
            color: #121212;
            font-family: var(--font-paragraphs);
            font-size: 0.9rem;
            cursor: pointer;
        }
        .qa-sheet-size.selected { border: 1.5px solid #121212; }
        .qa-sheet-size.sold-out { background: #f5f5f5; color: #bdbdbd; cursor: default; }
        .qa-sheet-size.sold-out::before,
        .qa-sheet-size.sold-out::after {
            content: '';
            position: absolute;
            top: 50%; left: 50%;
            width: 70%; height: 1px;
            background: #d0d0d0;
            transform: translate(-50%, -50%) rotate(30deg);
        }
        .qa-sheet-size.sold-out::after { transform: translate(-50%, -50%) rotate(-30deg); }
        .qa-sheet-add {
            width: 100%;
            height: 50px;
            border: none;
            border-radius: 30px;
            background: #d6d6d6;
            color: #fff;
            font-family: var(--font-paragraphs);
            font-size: 0.9rem;
            font-weight: 600;
            cursor: pointer;
            transition: background 0.15s ease;
        }
        .qa-sheet-add.ready { background: #121212; }
        .qa-sheet-details {
            display: block;
            text-align: center;
            margin-top: 12px;
            font-size: 0.8rem;
            color: #555;
            text-decoration: underline;
            text-underline-offset: 2px;
        }
        @keyframes qaUp { from { transform: translateY(100%); } to { transform: none; } }
        @keyframes qaFade { from { opacity: 0; } to { opacity: 1; } }

        .fade-in { animation: fadeIn 0.4s ease-out; }
        @keyframes fadeIn { from { opacity: 0.5; } to { opacity: 1; } }
      `}</style>
        </div>
    );
}

function getColorCode(slug: string): string {
    const colors: Record<string, string> = {
        'negro': '#121212',
        'cafe': '#6F4E37',
        'miel': '#D4A373',
        'azul': '#1B3F8B',
        'azul-oscuro': '#0B1B32',
        'azuloscuro': '#0B1B32',
        'navy': '#0B1B32',
        'marino': '#151E3D',
        'azul-marino': '#151E3D',
        'verde': '#155338',
        'vino': '#722F37',
        'vinotinto': '#722F37',
        'vino-tinto': '#722F37',
        'burgundy': '#722F37',
        'tabaco': '#8B5A2B',
        'cognac': '#9A463D',
        'rojo': '#C41E3A',
        'naranja': '#FF6600',
        'orange': '#FF6600',
        'blanco': '#FFFFFF',
        'gris': '#888888',
        'plata': '#C0C0C0',
        'silver': '#C0C0C0',
        'oro': '#D4AF37',
        'gold': '#D4AF37',
        'beige': '#F5F5DC',
        'arena': '#E2CBA4',
        'tabac': '#8B5A2B',
        'mostaza': '#E1AD01',
        'azul-claro': '#ADD8E6',
        'light-blue': '#ADD8E6',
        'morado': '#800080',
        'purple': '#800080',
        'cafe-claro': '#A67B5B',
        'rosa': '#FFC0CB',
        'rosado': '#FFC0CB',
        'rosada': '#FFC0CB',
        'pink': '#FFC0CB',
        'camel': '#C19A6B',
        'marron': '#6F4E37',
        'marrón': '#6F4E37'
    };

    const normalized = slug.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, '').replace(/[^a-z0-9]/g, '');

    if (colors[slug.toLowerCase()]) return colors[slug.toLowerCase()];
    if (colors[slug.toLowerCase().replace(/-/g, '')]) return colors[slug.toLowerCase().replace(/-/g, '')];
    if (colors[normalized]) return colors[normalized];

    // Fallbacks para variaciones compuestas (ej. "Negro Florantik")
    if (normalized.includes('negro')) return '#121212';
    if (normalized.includes('rojo') && normalized.includes('florantik')) return '#8B0000';
    if (normalized.includes('rojo')) return '#C41E3A';
    if (normalized.includes('naranja') || normalized.includes('orange')) return '#FF6600';
    if (normalized.includes('cafe') || normalized.includes('marron')) return '#6F4E37';
    if (normalized.includes('miel')) return '#D4A373';
    if (normalized.includes('azul')) return '#1B3F8B';
    if (normalized.includes('verde')) return '#155338';
    if (normalized.includes('vino')) return '#722F37';
    if (normalized.includes('blanco')) return '#FFFFFF';
    if (normalized.includes('gris')) return '#888888';

    return '#ddd';
}
