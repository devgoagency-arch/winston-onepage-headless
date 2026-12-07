import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { getOptimizedUrl, getImageSrcSet } from '../utils/image';
import ProductCard from './ProductCard';
import { addToCart } from '../store/cart';
import { redirectToCheckout } from '../utils/checkout';
import { trackMetaEvent } from '../utils/metaPixel';
import { isArmaCatalogProduct } from '../lib/blackDays';
import { useArmaSaving } from '../lib/armaSaving';
import { PRODUCT_DETAIL_CSS } from './productDetailStyles';
import { getFromPrice, getDiscountPct, parsePrice } from '../lib/variationPricing';
// Función de normalización robusta para comparar slugs/nombres con acentos
function normalizeAttr(str: any): string {
  if (!str) return '';
  const s = String(str);
  return s.toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Quitar acentos
    .replace(/\s+/g, '')             // Quitar espacios
    .replace(/[^a-z0-9]/g, '');      // Quitar todo lo no alfanumérico
}

// Función para obtener el nombre base de una imagen de WordPress ignorando sufijos de edición o escalado
function getBaseImageName(url: string): string {
  if (!url) return '';
  let name = url.split('/').pop() || '';
  name = name.split('?')[0];
  name = name.replace(/-e\d+/i, ''); // Sufijo de edición de WP (ej: -e16345678)
  name = name.replace(/-scaled/i, ''); // Sufijo de escalado
  name = name.replace(/-\d+x\d+/i, ''); // Dimensiones (ej: -150x150)
  return name.toLowerCase();
}

// Función para asegurar que se carga la imagen original y no una miniatura (ej: -150x150)
function getOriginalImageUrl(url: string): string {
  if (!url) return '';
  return url.replace(/-\d+x\d+(?=\.(jpg|jpeg|png|webp|gif)$)/i, '');
}

interface Product {
  id: number;
  name: string;
  description: string;
  short_description: string;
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
    id: number;
    src: string;
    alt: string;
    name: string;
  }[];
  attributes: {
    id: number;
    name: string;
    slug?: string;
    terms: { id: number; name: string; slug: string }[];
  }[];
  categories: { id: number; name: string; slug: string }[];
  variations?: {
    id: number;
    // WooCommerce v3 usa 'option', Store API puede usar 'value'. Aceptamos ambos.
    attributes: { name: string; value?: string; option?: string; id?: string }[];
    image?: { id: number; src: string; alt: string };
    stock_status?: string;
    manage_stock?: boolean;
    stock_quantity?: number | null;
    price?: string;
    regular_price?: string;
    sale_price?: string;
  }[];
  variation_images_map?: Record<string, any[]>;
  related_products?: any[];
  fbt_products?: any[];
  on_sale?: boolean;
  featured?: boolean;
  type?: string;
  stock_status?: string;
  manage_stock?: boolean;
  stock_quantity?: number | null;
}

interface Props {
  initialProduct: Product;
}

const SIZE_GUIDE_DATA = [
  ['37', '37', '6.5', '5', '39', '24.5'],
  ['38', '38', '7.5', '6', '41.5', '25.5'],
  ['39', '39', '8', '7', '41', '26'],
  ['40', '40', '9', '8', '42', '27'],
  ['41', '41', '9.5', '8.5', '42.5', '27.5'],
  ['42', '42', '10', '9', '43', '28'],
  ['43', '43', '11', '10', '44', '29'],
  ['44', '44', '12', '11', '45', '29.5'],
];

export default function ProductDetail({ initialProduct }: Props) {
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [isFavorite, setIsFavorite] = useState(false);
  const product = initialProduct;
  const [selectedFbtIds, setSelectedFbtIds] = useState<number[]>([]);
  const [fbtVariations, setFbtVariations] = useState<Record<number, { color: string | null, size: string | null, variationId?: number | null }>>({});
  const [failedSyntheticColors, setFailedSyntheticColors] = useState<string[]>([]);
  const [enrichedProduct, setEnrichedProduct] = useState<Product | null>(null);
  const [isFetchingVariations, setIsFetchingVariations] = useState(false);

  // Re-hidratar el producto con datos frescos para inventario real
  useEffect(() => {
    if (enrichedProduct || isFetchingVariations) return;

    const fetchFullProduct = async () => {
      setIsFetchingVariations(true);
      try {
        // Cargamos desde el JSON estático pre-generado
        const res = await fetch(`/api/products?slug=${product.slug}`);
        if (res.ok) {
          const fullData = await res.json();
          if (fullData) {
            setEnrichedProduct(fullData);
          }
        }
      } catch (e) {
        console.error("[ProductDetail] Error fetching enriched data from static JSON:", e);
      } finally {
        setIsFetchingVariations(false);
      }
    };

    fetchFullProduct();
  }, [product.slug, product.type]);

  const currentProduct = enrichedProduct || product;

  const handleFbtVariationChange = useCallback((productId: number, color: string | null, size: string | null, variationId?: number | null) => {
    // Sincronizar con el estado principal si es el mismo producto
    if (productId === product.id) {
      if (color) setSelectedColor(prev => (color !== prev) ? color : prev);
      if (size) setSelectedSize(prev => (size !== prev) ? size : prev);
    }

    setFbtVariations(prev => {
      const current = prev[productId];
      if (current?.color === color && current?.size === size && current?.variationId === variationId) return prev;

      return {
        ...prev,
        [productId]: { color, size, variationId }
      };
    });
  }, [product.id]);

  useEffect(() => {
    if (product.fbt_products) {
      setSelectedFbtIds([product.id, ...product.fbt_products.map((p: any) => p.id)]);
    } else {
      setSelectedFbtIds([product.id]);
    }
  }, [product.id, product.fbt_products]);

  const toggleFbtSelection = useCallback((id: number) => {
    setSelectedFbtIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  }, []);

  const sizeAttribute = useMemo(() =>
    currentProduct.attributes?.find(attr =>
      attr.name.toLowerCase().includes('talla') ||
      attr.name.toLowerCase().includes('tamano') ||
      attr.name.toLowerCase().includes('tamaño') ||
      attr.name.toLowerCase().includes('size') ||
      attr.name.toLowerCase().includes('selecciona-una-talla') ||
      (attr.terms && attr.terms.some(t => !isNaN(Number(t.name))))
    ), [currentProduct]);

  // Ordenar las tallas numéricamente o por orden de ropa (XS, S, M, L, XL, XXL)
  const sortedSizeTerms = useMemo(() => {
    if (!sizeAttribute) return [];

    const sizeOrder: Record<string, number> = {
      'xs': 1, 's': 2, 'm': 3, 'l': 4, 'xl': 5, 'xxl': 6, '2xl': 6, 'xxxl': 7, '3xl': 7
    };

    return [...sizeAttribute.terms].sort((a, b) => {
      const nameA = a.name.toLowerCase().trim();
      const nameB = b.name.toLowerCase().trim();

      if (sizeOrder[nameA] && sizeOrder[nameB]) return sizeOrder[nameA] - sizeOrder[nameB];

      const valA = parseFloat(nameA.replace(',', '.'));
      const valB = parseFloat(nameB.replace(',', '.'));

      if (!isNaN(valA) && !isNaN(valB)) return valA - valB;
      return nameA.localeCompare(nameB);
    });
  }, [sizeAttribute]);

  const hasSize = !!sizeAttribute;

  const colorAttribute = useMemo(() =>
    currentProduct.attributes?.find(attr =>
      attr.name.toLowerCase().includes('color') ||
      attr.name.toLowerCase().includes('selecciona-el-color') ||
      attr.slug?.includes('color')
    ), [currentProduct]);

  const currentSizeInfo = useMemo(() => {
    if (!selectedSize || !sizeAttribute) return null;
    const sizeName = sortedSizeTerms.find(t => t.slug === selectedSize)?.name;
    const found = SIZE_GUIDE_DATA.find(s => s[1] === sizeName);
    if (!found) return null;
    return {
      wh: found[1],
      us: found[2],
      eu: found[4],
      cm: found[5]
    };
  }, [selectedSize, sizeAttribute]);

  useEffect(() => {
    const favorites = JSON.parse(localStorage.getItem('wh_favorites') || '[]');
    setIsFavorite(favorites.some((fav: any) => fav.id === product.id));
  }, [product.id]);

  const toggleFavorite = (e: React.MouseEvent) => {
    e.preventDefault();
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

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const colorParam = params.get('color');
    const tallaParam = params.get('talla');

    if (colorParam) {
      setSelectedColor(colorParam);
    } else if (colorAttribute && colorAttribute.terms.length > 0 && !selectedColor) {
      setSelectedColor(colorAttribute.terms[0].slug);
    }

    if (tallaParam) setSelectedSize(tallaParam);
  }, [colorAttribute]);

  const colorSynonyms = useMemo(() => {
    if (!selectedColor) return [];
    const colorLower = normalizeAttr(selectedColor);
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

    // El set original incluye el slug completo
    const results = new Set([colorLower]);

    // Intentar descomponer colores compuestos (ej: 'suede-tan' -> 'suede', 'tan')
    const parts = selectedColor.split(/[-_\s]+/).map(p => normalizeAttr(p)).filter(p => p.length > 2);
    parts.forEach(p => {
      results.add(p);
      if (synonyms[p]) synonyms[p].forEach(s => results.add(s));
    });

    if (synonyms[colorLower]) synonyms[colorLower].forEach(s => results.add(s));
    return Array.from(results).filter(s => s.length > 2);
  }, [selectedColor]);

  const mainCategory = useMemo(() => {
    if (!product.categories || product.categories.length === 0) return null;
    const cat = product.categories.find(c =>
      !c.name.includes('$') &&
      !c.name.toLowerCase().includes('regalo') &&
      !c.name.toLowerCase().includes('grande')
    );
    return cat;
  }, [product.categories]);

  const selectedVariation = useMemo(() => {
    const variations = (Array.isArray(currentProduct.variations) && typeof currentProduct.variations[0] === 'object') 
      ? currentProduct.variations 
      : (currentProduct.variations_data || []);
      
    if (!variations || variations.length === 0) return null;
    if (hasSize && !selectedSize) return null;
    if (!selectedColor && !selectedSize) return null;

    const targetColor = normalizeAttr(selectedColor);
    const targetSize = normalizeAttr(selectedSize);

    return variations.find((v: any) => {
      const vColorAttr = v.attributes?.find((a: any) => {
        const n = (a.name || "").toLowerCase();
        const sid = (a.id || "").toString().toLowerCase();
        return n.includes('color') || n.includes('pa_color') ||
          n.includes('selecciona-el-color') || sid.includes('color');
      });
      const vSizeAttr = v.attributes?.find((a: any) => {
        const n = (a.name || "").toLowerCase();
        const sid = (a.id || "").toString().toLowerCase();
        return n.includes('talla') || n.includes('size') || n.includes('tamano') ||
          n.includes('tamaño') || n.includes('pa_talla') ||
          n.includes('selecciona-una-talla') || sid.includes('talla') || sid.includes('size');
      });

      const vColorRaw = vColorAttr?.value || vColorAttr?.option || vColorAttr?.text || '';
      const vSizeRaw = vSizeAttr?.value || vSizeAttr?.option || vSizeAttr?.text || '';

      const vColor = normalizeAttr(vColorRaw);
      const vSize = normalizeAttr(vSizeRaw);

      // Match exacto o inteligente (fuzzy/synonyms)
      const matchesColor = !selectedColor || vColor === targetColor || vColorRaw === '' ||
        vColor.includes(targetColor) || targetColor.includes(vColor) ||
        (targetColor === 'vinotinto' && vColor === 'vino') ||
        (targetColor === 'vino' && vColor === 'vinotinto');
      const matchesSize = !selectedSize || vSize === targetSize || vSizeRaw === '';

      return matchesColor && matchesSize;
    });
  }, [currentProduct.variations, currentProduct.variations_data, selectedColor, selectedSize, hasSize]);

  const fromPrice = useMemo(() => getFromPrice(currentProduct), [currentProduct]);

  const isVariableProduct = useMemo(() => {
    if (currentProduct.type === 'variable') return true;
    const vars = (Array.isArray(currentProduct.variations) && typeof currentProduct.variations[0] === 'object')
      ? currentProduct.variations
      : ((currentProduct as any).variations_data || []);
    return Array.isArray(vars) && vars.length > 0;
  }, [currentProduct]);

  const displayPricing = useMemo(() => {
    if (selectedVariation) {
      const varPrice = parsePrice(selectedVariation.price);
      const price = varPrice > 0 ? Math.round(varPrice) : Math.round(fromPrice.price);
      const varRegular = Math.round(parsePrice(selectedVariation.regular_price));
      const hasDiscount = varRegular > price && price > 0;
      return {
        price,
        regular: hasDiscount ? varRegular : 0,
        discountPct: hasDiscount ? getDiscountPct(price, varRegular) : 0,
        showFromPrefix: false,
      };
    }

    const price = Math.round(fromPrice.price);
    const regular = Math.round(fromPrice.regular);
    const hasDiscount = regular > price && price > 0;
    return {
      price,
      regular: hasDiscount ? regular : 0,
      discountPct: fromPrice.discountPct,
      showFromPrefix: isVariableProduct && fromPrice.hasRange,
    };
  }, [selectedVariation, fromPrice, isVariableProduct]);

  /* Galería de imágenes: filtra por color seleccionado, con p.images como fallback */
  const filteredImages = useMemo(() => {
    // Todas las imágenes de la galería general (fila "Imágenes" en WooCommerce)
    const allBaseImages: any[] = (currentProduct.images || []).map((img: any) => ({
      src: img.src,
      alt: img.alt || currentProduct.name
    }));

    // Determinar el color efectivo (seleccionado o primero disponible)
    const effectiveColor = selectedColor || (colorAttribute?.terms?.length > 0 ? colorAttribute.terms[0].slug : null);

    // Sin color (producto simple o sin variaciones de color): mostrar todas las imágenes
    if (!effectiveColor || !currentProduct.variation_images_map) {
      return allBaseImages.length > 0 ? allBaseImages : [];
    }

    // Buscar las imágenes del color seleccionado en variation_images_map
    // (el mapa ya tiene el orden correcto: imagen principal → gallery_image_ids → IDs del plugin)
    const colorTerm = colorAttribute?.terms.find((t: any) => t.slug === effectiveColor);
    const colorName = colorTerm?.name || "";
    const colorSlugNormalized = normalizeAttr(effectiveColor);
    const colorNameNormalized = normalizeAttr(colorName);
    const searchTerms = new Set([colorSlugNormalized, colorNameNormalized].filter(s => s && s.length > 0));

    let colorImages: any[] = [];
    Object.keys(currentProduct.variation_images_map).forEach(key => {
      const k = normalizeAttr(key);
      const isMatch = Array.from(searchTerms).some(term => k === term);
      if (isMatch) {
        const imagesForKey = currentProduct.variation_images_map![key];
        if (Array.isArray(imagesForKey)) {
          imagesForKey.forEach((img: any) => {
            if (!colorImages.some((e: any) => e.src === img.src)) {
              colorImages.push(img);
            }
          });
        }
      }
    });

    // Si el mapa tiene imágenes para este color, usarlas únicamente.
    if (colorImages.length > 0) {
      return colorImages;
    }

    // Fallback: no hay entradas para este color en el mapa → mostrar toda la galería general
    return allBaseImages.length > 0 ? allBaseImages : [];
  }, [selectedColor, currentProduct.images, currentProduct.variation_images_map, colorAttribute]);




  /* State for Lightbox Gallery */
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [isZoomed, setIsZoomed] = useState(false);
  const [zoomPosition, setZoomPosition] = useState({ x: 50, y: 50 });
  const [verifiedGuessedImages, setVerifiedGuessedImages] = useState<string[]>([]);

  // Reset verified images when color changes
  useEffect(() => {
    setVerifiedGuessedImages([]);
  }, [selectedColor, product.name]);

  const handleGuessedImageLoad = (src: string) => {
    setVerifiedGuessedImages(prev => {
      if (prev.includes(src)) return prev;
      return [...prev, src];
    });
  };

  // Rango máximo de fotos adicionales que intentaremos adivinar de WooCommerce
  const GUESSED_PHOTO_RANGE = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  const galleryDOMImages = useMemo(() => {
    // Base images
    const images = filteredImages.map(img => ({ src: img.src, alt: img.alt || currentProduct.name }));

    // Append Verified Guessed images IN ORDER
    GUESSED_PHOTO_RANGE.forEach(num => {
      const match = verifiedGuessedImages.find(src => {
        const m = src.match(/[-_](\d+)(?:-e\d+)?\.(jpg|jpeg|png|webp)$/i);
        return m && parseInt(m[1], 10) === num;
      });

      if (match) {
        const exists = images.some(img => img.src === match);
        if (!exists) {
          images.push({ src: match, alt: `${currentProduct.name} vista ${num}` });
        }
      }
    });

    return images;
  }, [filteredImages, verifiedGuessedImages, currentProduct.name]);

  // Reset index when color changes
  useEffect(() => {
    setActiveImageIndex(0);
    
    // Scroll suave al inicio del producto si se cambia el color
    if (productDetailRef.current) {
      const topOffset = productDetailRef.current.getBoundingClientRect().top + window.scrollY - 80;
      window.scrollTo({ top: topOffset, behavior: 'smooth' });
    }
  }, [selectedColor]);

  // Función dinámica encargada de contar las fotos disponibles (WooCommerce + Cargadas)
  // Esta es la función que solicitaste para calcular dinámicamente cuántos puntos mostrar.
  const getGalleryCount = () => {
    return galleryDOMImages.length;
  };

  const openLightbox = (index: number) => {
    setLightboxIndex(index);
    setLightboxOpen(true);
    document.body.style.overflow = 'hidden';
  };

  const closeLightbox = () => {
    setLightboxOpen(false);
    setIsZoomed(false); // Reset zoom on close
    document.body.style.overflow = '';
  };

  const nextImage = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (isZoomed) {
      setIsZoomed(false); // Reset zoom on slide change
    }
    setLightboxIndex((prev) => (prev + 1) % galleryDOMImages.length);
  };

  const prevImage = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (isZoomed) {
      setIsZoomed(false); // Reset zoom on slide change
    }
    setLightboxIndex((prev) => (prev - 1 + galleryDOMImages.length) % galleryDOMImages.length);
  };

  const toggleZoom = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsZoomed(!isZoomed);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isZoomed) return;
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - left) / width) * 100;
    const y = ((e.clientY - top) / height) * 100;
    setZoomPosition({ x, y });
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isZoomed) return;
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const touch = e.touches[0];
    const x = ((touch.clientX - left) / width) * 100;
    const y = ((touch.clientY - top) / height) * 100;
    setZoomPosition({ x, y });
  };



  const galleryRef = useRef<HTMLDivElement>(null);
  const productDetailRef = useRef<HTMLDivElement>(null);
  const selectorsRef = useRef<HTMLDivElement>(null);
  // Descuento de Arma tu Black de este producto según lo que haya en el carrito.
  const armaSaving = useArmaSaving(Number(product.prices?.price || 0) / (10 ** (product.prices?.currency_minor_unit || 0)), product.slug, product.name, product.tags);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const [bottomSheetOpen, setBottomSheetOpen] = useState(false);

  // Nombre legible del color/talla seleccionados para el resumen de la sticky bar
  const selectedColorName = colorAttribute?.terms.find(
    (t: any) => normalizeAttr(t.slug) === normalizeAttr(selectedColor) || normalizeAttr(t.name) === normalizeAttr(selectedColor)
  )?.name || '';
  const selectedSizeName = sizeAttribute?.terms.find(
    (t: any) => normalizeAttr(t.slug) === normalizeAttr(selectedSize) || normalizeAttr(t.name) === normalizeAttr(selectedSize)
  )?.name || '';

  // IntersectionObserver: mostrar sticky bar cuando los selectores salen del viewport
  useEffect(() => {
    const node = selectorsRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => setShowStickyBar(!entry.isIntersecting),
      { threshold: 0 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setActiveImageIndex(0);
    if (galleryRef.current) {
      galleryRef.current.scrollLeft = 0;
      galleryRef.current.scrollTop = 0; // Fix para desktop (scroll vertical)
    }
  }, [filteredImages]);

  const slideTo = (index: number) => {
    if (galleryRef.current) {
      const width = galleryRef.current.offsetWidth;
      galleryRef.current.scrollTo({
        left: index * width,
        behavior: 'smooth'
      });
      setActiveImageIndex(index);
    }
  };

  const nextSlide = () => {
    const nextIndex = (activeImageIndex + 1) % galleryDOMImages.length;
    slideTo(nextIndex);
  };

  const prevSlide = () => {
    const prevIndex = (activeImageIndex - 1 + galleryDOMImages.length) % galleryDOMImages.length;
    slideTo(prevIndex);
  };



  const isCombinationAvailable = (color: string | null, size: string | null) => {
    const variations = (Array.isArray(currentProduct.variations) && typeof currentProduct.variations[0] === 'object') 
      ? currentProduct.variations 
      : (currentProduct.variations_data || []);
      
    if (!variations || variations.length === 0) {
      return currentProduct.stock_status !== 'outofstock';
    }

    const targetColor = normalizeAttr(color);
    const targetSize = normalizeAttr(size);

    return variations.some(variation => {
      const vColorAttr = variation.attributes.find(a => {
        const n = (a.name || "").toLowerCase();
        const sid = (a.id || "").toString().toLowerCase();
        return n.includes('color') || n.includes('pa_color') ||
          n.includes('selecciona-el-color') || sid.includes('color');
      });
      const vSizeAttr = variation.attributes.find(a => {
        const n = (a.name || "").toLowerCase();
        const sid = (a.id || "").toString().toLowerCase();
        return n.includes('talla') || n.includes('size') || n.includes('tamano') ||
          n.includes('tamaño') || n.includes('pa_talla') ||
          n.includes('selecciona-una-talla') || sid.includes('talla') || sid.includes('size');
      });

      const vColorRaw = vColorAttr?.value || vColorAttr?.option || '';
      const vSizeRaw = vSizeAttr?.value || vSizeAttr?.option || '';

      const vColor = normalizeAttr(vColorRaw);
      const vSize = normalizeAttr(vSizeRaw);

      // Si la variación tiene el atributo vacío, significa que aplica a "Cualquiera"
      const matchesColor = !color || vColor === targetColor || vColorRaw === '';
      const matchesSize = !size || vSize === targetSize || vSizeRaw === '';

      // Crucial: También verificar stock_status de la variación
      // Aceptamos 'instock' o si tiene cantidad positiva si manage_stock es true
      const isVariationInStock = variation.stock_status === 'instock' ||
        (variation.manage_stock && variation.stock_quantity && variation.stock_quantity > 0);

      return matchesColor && matchesSize && isVariationInStock;
    });
  };

  useEffect(() => {
    if (selectedVariation) {
      console.log("[ProductDetail] Variation Selected:", {
        id: selectedVariation.id,
        price: selectedVariation.price,
        reg: selectedVariation.regular_price,
        attrs: selectedVariation.attributes
      });
    }
  }, [selectedVariation]);

  const isOutOfStock = useMemo(() => {
    if (currentProduct.type === 'simple') {
      return currentProduct.stock_status === 'outofstock';
    }
    if (currentProduct.type === 'variable') {
      const vars = Array.isArray(currentProduct.variations) ? currentProduct.variations : [];
      // Si no hay variación seleccionada todavía, solo es outofstock si TODAS las variaciones lo están
      if (!selectedColor || (hasSize && !selectedSize)) {
        return vars.length > 0 && vars.every((v: any) => v.stock_status === 'outofstock');
      }
      return selectedVariation?.stock_status === 'outofstock';
    }
    return currentProduct.stock_status === 'outofstock';
  }, [currentProduct, selectedVariation, selectedColor, selectedSize, hasSize]);

  const formatPrice = (price: string | number | undefined) => {
    if (price === undefined || price === null) return "$ 0";
    const pStr = price.toString();
    const pInt = parseInt(pStr.replace(/[^0-9]/g, ''));
    if (isNaN(pInt)) return "$ 0";

    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: product.prices.currency_code,
      minimumFractionDigits: 0
    }).format(pInt / (10 ** product.prices.currency_minor_unit));
  };

  const isSelectionComplete = selectedColor && (!hasSize || selectedSize);

  const handleAddToCart = () => {
    if (product.type === 'variable' || (currentProduct.variations && currentProduct.variations.length > 0)) {
      if (!selectedColor) {
        alert('Por favor, selecciona un color.');
        return false;
      }
      if (hasSize && !selectedSize) {
        alert('Por favor, selecciona una talla.');
        return false;
      }
    }

    // Usar la variación ya encontrada por selectVariation
    let productIdToCart = product.id;
    if (selectedVariation) {
      productIdToCart = selectedVariation.id;
      console.log('[Cart Debug] ✅ Usando variación seleccionada:', productIdToCart);
    } else if (product.type === 'variable') {
      console.warn('[Cart Debug] ❌ No se encontró variación para:', { selectedColor, selectedSize });
      alert('No se pudo identificar la variación exacta. Por favor, intenta de nuevo.');
      return false;
    }

    addToCart(
      currentProduct,
      quantity,
      selectedColor,
      selectedSize,
      filteredImages[0]?.src || product.images[0]?.src,
      productIdToCart !== currentProduct.id ? productIdToCart : null
    );

    // GA4 + Meta add_to_cart
    const price = parseFloat(String(currentProduct?.prices?.price || currentProduct?.price || '0')) || 0;
    if (typeof window !== 'undefined') {
      console.log('[GTM Debug] Ejecutando dataLayer.push add_to_cart', price);
      (window as any).dataLayer = (window as any).dataLayer || [];
      (window as any).dataLayer.push({ ecommerce: null });
      (window as any).dataLayer.push({
        event: 'add_to_cart',
        ecommerce: {
          currency: 'COP', 
          value: price,
          items: [{ item_id: String(currentProduct.id), item_name: currentProduct.name, price, quantity: 1 }]
        }
      });
      console.log("[META Debug] Intentando trackear AddToCart");
      trackMetaEvent('AddToCart', {
        content_ids: [String(currentProduct.id)], content_type: 'product', value: price, currency: 'COP'
      });
      console.log("✅ META TRACKING EXITOSO: AddToCart", price);
    }

    return true;
  };

  const handleAddBothToCart = () => {
    // 1. Añadir el producto principal (usando la misma lógica de handleAddToCart)
    if (selectedFbtIds.includes(product.id)) {
      let mainProductId = product.id;
      if (selectedVariation) {
        mainProductId = selectedVariation.id;
      }
      addToCart(currentProduct, 1, selectedColor, selectedSize, filteredImages[0]?.src || product.images[0]?.src, mainProductId !== product.id ? mainProductId : null);
    }

    // 2. Añadir productos FBT (ya usan variationId de ProductCard)
    if (product.fbt_products) {
      for (const p of product.fbt_products) {
        if (selectedFbtIds.includes(p.id)) {
          const pVar = fbtVariations[p.id];
          const finalId = pVar?.variationId || p.id;
          addToCart(p, 1, pVar?.color || null, pVar?.size || null, p.images[0]?.src, finalId !== p.id ? finalId : null);
        }
      }
    }
  };


  const fbtTotalPrice = useMemo(() => {
    let total = 0;
    if (selectedFbtIds.includes(product.id)) {
      total += parseInt(product.prices.price);
    }
    if (product.fbt_products) {
      product.fbt_products.forEach((p) => {
        if (selectedFbtIds.includes(p.id)) {
          total += parseInt(p.prices.price);
        }
      });
    }
    return total;
  }, [product, product.fbt_products, selectedFbtIds]);

  // Se elimina toggleFbtStatus ya que usaremos ProductCard directamente
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const scrollLeft = e.currentTarget.scrollLeft;
    const width = e.currentTarget.offsetWidth;
    const newIndex = Math.round(scrollLeft / width);
    if (newIndex !== activeImageIndex) setActiveImageIndex(newIndex);
  };

  return (
    <div className="product-detail" ref={productDetailRef}>
      <div className="product-detail-split">
        <div className="product-gallery-container" id="main-gallery">
          <div className="product-gallery" onScroll={handleScroll} ref={galleryRef}>
            {/* 1. Main Carousel: Renders confirmed images from filteredImages */}
            {filteredImages.map((img, index) => (
              <div key={img.id || index} className="gallery-item">
                <picture>
                  <img
                    src={getOptimizedUrl(img.src, { width: 1200 })}
                    srcSet={getImageSrcSet(img.src, [600, 900, 1200])}
                    sizes={img.sizes || "(max-width: 768px) 100vw, 50vw"}
                    alt={img.alt || product.name}
                    className="reveal-on-scroll is-visible cursor-zoom"
                    loading={index < 2 ? "eager" : "lazy"}
                    fetchPriority={index === 0 ? "high" : "auto"}
                    decoding={index < 2 ? "sync" : "async"}
                    onClick={() => openLightbox(index)}
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      target.onerror = null;
                      const currentSrc = target.getAttribute('src') || '';

                      // Si falló el optimizado, intentar con el original
                      if (currentSrc.includes('/_image')) {
                        target.src = img.src;
                        target.removeAttribute('srcset');
                        return;
                      }

                      // 1. Si es .webp, quitar .webp para volver al formato original (ej: .jpg.webp → .jpg)
                      if (currentSrc.toLowerCase().endsWith('.webp')) {
                        const originalSrc = currentSrc.replace(/\.webp$/i, '');
                        target.onerror = () => {
                          target.onerror = null;
                          target.src = 'https://via.placeholder.com/1200x1200?text=Winston+%26+Harry';
                        };
                        target.src = originalSrc;
                        return;
                      }

                      // 2. Limpiar sufijo de edición WordPress (-e123...)
                      const cleanSrc = currentSrc.replace(/-e\d+(?=\.(jpg|jpeg|png))/i, '');
                      if (cleanSrc !== currentSrc) {
                        target.src = cleanSrc;
                        return;
                      }

                      // 2.5 Si es una imagen sintética (predicha), marcar como fallida
                      if ((img as any).isSynthetic && selectedColor) {
                        setFailedSyntheticColors(prev => [...prev, selectedColor]);
                        target.src = product.images[0]?.src || '';
                        return;
                      }

                      // 3. Último recurso: placeholder
                      target.src = 'https://via.placeholder.com/1200x1200?text=Winston+%26+Harry';
                    }}
                  />
                </picture>
              </div>
            ))}

            {/* Smart Gallery Expansion: Intentamos completar la galería dinámicamente */}
            {GUESSED_PHOTO_RANGE.map(num => {
              const firstImg = filteredImages[0];
              if (!firstImg?.src) return null;

              // 2. Intento de adivinar el nombre de la foto (WooCommerce suele usar sufijos numéricos)
              const match1 = firstImg.src.match(/([-_])1(?:-e\d+)?(\.(?:jpg|jpeg|png|webp))$/i);
              let guessedSrc = "";

              if (match1) {
                // Si la primera imagen termina en -1, reemplazamos por -num
                guessedSrc = firstImg.src.replace(/([-_])1(?:-e\d+)?(\.(?:jpg|jpeg|png|webp))$/i, `$1${num}$2`);
              } else {
                // Si no tiene el sufijo -1, intentamos inyectar el número antes de la extensión (ej: camisa.jpg -> camisa-2.jpg)
                guessedSrc = firstImg.src.replace(/(\.(?:jpg|jpeg|png|webp))$/i, `-${num}$1`);
              }

              // Evitamos duplicados si la imagen ya está en las iniciales de WooCommerce
              const guessedBase = getBaseImageName(guessedSrc);
              const alreadyExists = filteredImages.some(img => getBaseImageName(img.src) === guessedBase);
              
              if (alreadyExists) return null;

              return (
                <div key={`guessed-${num}`} className="gallery-item">
                  <picture>
                    <img
                      src={getOptimizedUrl(guessedSrc, { width: 1200 })}
                      srcSet={getImageSrcSet(guessedSrc, [600, 900, 1200])}
                      sizes="(max-width: 768px) 100vw, 50vw"
                      alt={`${product.name} vista ${num}`}
                      className="reveal-on-scroll is-visible cursor-zoom"
                      loading="lazy"
                      decoding="async"
                      onClick={() => {
                        const verifiedIndex = verifiedGuessedImages.indexOf(guessedSrc);
                        if (verifiedIndex !== -1) {
                          openLightbox(filteredImages.length + verifiedIndex);
                        }
                      }}
                      onLoad={() => handleGuessedImageLoad(guessedSrc)}
                      onError={(e) => {
                        const target = e.target as HTMLImageElement;
                        const currentSrc = target.getAttribute('src') || '';

                        // Si falló el optimizado, intentar con el original (para que onLoad/onError funcione)
                        if (currentSrc.includes('/_image')) {
                          target.src = guessedSrc;
                          target.removeAttribute('srcset');
                          return;
                        }

                        // Si la foto no existe en WooCommerce, ocultamos este slide
                        const container = target.closest('.gallery-item') as HTMLElement;
                        if (container) container.style.display = 'none';
                      }}
                    />
                  </picture>
                </div>
              );
            })}
          </div>

          {getGalleryCount() > 1 && (
            <div className="gallery-dots">
              {Array.from({ length: getGalleryCount() }).map((_, i) => (
                <button
                  key={`dot-${i}`}
                  className={`dot ${i === activeImageIndex ? 'active' : ''}`}
                  onClick={() => slideTo(i)}
                  aria-label={`Ir a imagen ${i + 1}`}
                />
              ))}
            </div>
          )}
        </div>

        <div className="product-info-sidebar">
          <div className="sidebar-inner">
            <div className="sidebar-content">
              <div className="breadcrumb-wrapper">
                <div className="product-breadcrumbs">
                  <a href="/">Inicio</a>
                  <span className="separator">/</span>
                  {mainCategory && (
                    <>
                      <a href={`/categoria/${mainCategory.slug}`}>{mainCategory.name}</a>
                      <span className="separator">/</span>
                    </>
                  )}
                  <span className="current">{product.name}</span>
                </div>
                <button
                  className={`detail-favorite-btn ${isFavorite ? 'active' : ''}`}
                  onClick={toggleFavorite}
                  aria-label={isFavorite ? "Eliminar de favoritos" : "Añadir a favoritos"}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill={isFavorite ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                  </svg>
                </button>
              </div>


              <div className="product-title-row">
                <h1 className="product-title">{product.name}</h1>
                <div className="detail-badges">
                  {product.featured && <span className="badge hot-badge">HOT</span>}
                  {displayPricing.discountPct > 0 && (
                    <span className="badge discount-badge">
                      -{displayPricing.discountPct}%
                    </span>
                  )}
                </div>
              </div>

              <div className="product-price-container">
                {displayPricing.regular > 0 ? (
                  <div className="price-wrapper">
                    <span className="old-price">{formatPrice(displayPricing.regular)}</span>
                    <span className="sale-price highlight">
                      {displayPricing.showFromPrefix ? 'Desde ' : ''}{formatPrice(displayPricing.price)}
                    </span>
                  </div>
                ) : selectedVariation ? (
                  <div className="price-wrapper">
                    <span className="sale-price highlight">{formatPrice(displayPricing.price)}</span>
                  </div>
                ) : (
                  <p className="product-price">
                    {displayPricing.showFromPrefix ? 'Desde ' : ''}{formatPrice(displayPricing.price)}
                  </p>
                )}
              </div>

              {isArmaCatalogProduct(product) && (
                <p className="black-pdp-note">
                  <strong>🖤 Arma tu Black</strong> ·{' '}
                  {armaSaving.inCart === 0
                    ? `15 % off en este producto: queda en $${new Intl.NumberFormat('es-CO').format(Math.round(Number(product.prices?.price || 0) / (10 ** (product.prices?.currency_minor_unit || 0))) - armaSaving.saving)}. Suma otro y el de menor precio lleva 50 %.`
                    : armaSaving.saving > 0
                      ? `Súmalo a tu carrito y ahorras $${new Intl.NumberFormat('es-CO').format(armaSaving.saving)} en total.`
                      : '15 % off en tu producto y 50 % en el de menor precio si llevas 2.'}{' '}
                  <a href="/black-days?campaigntab=249#favoritos-sticky">Ver cómo →</a>
                </p>
              )}

              <div className="product-short-description" dangerouslySetInnerHTML={{ __html: product.short_description }} />

              <div className="product-selectors" ref={selectorsRef}>
                {colorAttribute && (() => {
                  const terms = colorAttribute.terms;
                  if (terms.length === 0) return null;

                  return (
                    <div className="selector-group">
                      <label>Color: <strong>{colorAttribute.terms.find(t => normalizeAttr(t.slug) === normalizeAttr(selectedColor) || normalizeAttr(t.name) === normalizeAttr(selectedColor))?.name || ''}</strong></label>
                      <div className="color-options">
                        {terms.map((term: any) => {
                          const isAvailable = isCombinationAvailable(term.slug, null);
                          const isSelected = selectedColor && normalizeAttr(selectedColor) === normalizeAttr(term.slug);
                          return (
                            <button
                              key={term.id}
                              className={`color-dot-btn ${isSelected ? 'active' : ''} ${!isAvailable ? 'out-of-stock' : ''}`}
                              onClick={() => setSelectedColor(term.slug)}
                            >
                              <span className="color-dot" style={{ backgroundColor: getColorCode(term.slug) }}></span>
                              {!isAvailable && <span className="x-mark">✕</span>}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {hasSize && (
                  <div className="selector-group">
                    <div className="label-row-between">
                      <label>Talla: <strong>{sizeAttribute?.terms.find(t => normalizeAttr(t.slug) === normalizeAttr(selectedSize) || normalizeAttr(t.name) === normalizeAttr(selectedSize))?.name || ''}</strong></label>
                      <button className="size-guide-dark" onClick={() => setShowSizeGuide(true)}>
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"></path>
                          <path d="m14.5 12.5 2-2"></path>
                          <path d="m11.5 9.5 2-2"></path>
                          <path d="m8.5 6.5 2-2"></path>
                          <path d="m17.5 15.5 2-2"></path>
                        </svg>
                        <span>GUÍA DE TALLAS</span>
                      </button>
                    </div>
                    <div className="size-options">
                      {sortedSizeTerms.map((term) => {
                        const isAvailable = isCombinationAvailable(selectedColor, term.slug);
                        const isSelected = selectedSize && normalizeAttr(selectedSize) === normalizeAttr(term.slug);
                        return (
                          <button
                            key={term.id}
                            className={`size-box-btn ${isSelected ? 'active' : ''} ${!isAvailable ? 'out-of-stock' : ''}`}
                            onClick={() => isAvailable && setSelectedSize(term.slug)}
                          >
                            {term.name}
                            {!isAvailable && <span className="x-mark" style={{ fontSize: '12px' }}>✕</span>}
                          </button>
                        );
                      })}
                    </div>
                    {currentSizeInfo && (
                      <div className="selected-size-info-box">
                        <p>
                          El tamaño etiquetado en el artículo es <strong>{currentSizeInfo.wh}</strong>, igual que <strong>US {currentSizeInfo.us}</strong> y <strong>EU {currentSizeInfo.eu}</strong>
                          <span className="size-length-detail"> (Largo del pie: <strong>{currentSizeInfo.cm} cm</strong>)</span>.
                        </p>
                      </div>
                    )}
                    <div className="size-help-link">
                      <span>¿No encuentras tu talla? </span>
                      <a href="https://wa.me/573100000000" target="_blank" rel="noopener noreferrer">Te ayudamos</a>
                    </div>
                  </div>
                )}
              </div>

              <div className="product-purchase-row">
                <div className="quantity-selector-container">
                  <label>Cantidad:</label>
                  <div className="quantity-controls">
                    <button onClick={() => setQuantity(Math.max(1, quantity - 1))}>−</button>
                    <span>{quantity}</span>
                    <button onClick={() => setQuantity(quantity + 1)}>+</button>
                  </div>
                </div>

                <div className="product-actions-grid">
                  <button
                    className={`btn-action btn-fill ${isOutOfStock ? 'disabled' : ''}`}
                    onClick={handleAddToCart}
                    disabled={isOutOfStock}
                  >
                    {isOutOfStock ? 'Producto Agotado' :
                      (!selectedColor || (hasSize && !selectedSize)) ? 'Selecciona Opciones' :
                        'Añadir al Carrito'}
                  </button>
                  <button
                    className={`btn-action btn-outline-thick ${isOutOfStock ? 'disabled' : ''}`}
                    onClick={() => {
                      if (!isOutOfStock && handleAddToCart()) {
                        // After adding, redirect using our unified utility
                        redirectToCheckout('/checkout/');
                      }
                    }}
                    disabled={isOutOfStock}
                  >
                    {isOutOfStock ? 'Sin Stock' :
                      (!selectedColor || (hasSize && !selectedSize)) ? 'Selecciona Opciones' :
                        'Comprar Ahora'}
                  </button>
                </div>
              </div>

              <div className="addi-container">
                <div className="addi-content">
                  <img src="https://framerusercontent.com/images/z1k7Q8vHsCRiRHF6UqTSfumiSHU.svg" alt="Addi" className="addi-icon" />
                  <span className="addi-text">
                    Paga con <span className="addi-brand">Addi</span> en <strong>hasta 6 cuotas</strong>.
                    <a href="https://co.addi.com/" target="_blank" rel="noopener noreferrer" className="addi-link">Pide un cupo</a>
                  </span>
                </div>
              </div>

              <div className="product-details-dropdowns">
                <details open>
                  <summary>Descripción y Detalles</summary>
                  <div className="dropdown-inner" dangerouslySetInnerHTML={{ __html: product.description }} />
                </details>
                <details>
                  <summary>Información adicional</summary>
                  <div className="dropdown-inner">
                    <div className="additional-info-container">
                      {product.attributes && product.attributes.length > 0 ? (
                        product.attributes.map((attr) => {
                          let displayName = attr.name;
                          if (displayName.toLowerCase().includes('selecciona el color')) displayName = 'Color';
                          if (displayName.toLowerCase().includes('selecciona una talla')) displayName = 'Tallas';

                          return (
                            <div key={attr.id} className="additional-info-row">
                              <span className="info-label">{displayName}</span>
                              <span className="info-value">
                                {attr.terms ? attr.terms.map(t => t.name).join(' , ') : attr.options ? attr.options.join(' , ') : ''}
                              </span>
                            </div>
                          );
                        })
                      ) : (
                        <p className="no-info">No hay información adicional disponible.</p>
                      )}
                    </div>
                  </div>
                </details>
                <details>
                  <summary>Envío y Cambios</summary>
                  <div className="dropdown-inner">
                    <p>Entrega estándar gratuita en todos los pedidos. Cambios disponibles dentro de los 15 días.</p>
                  </div>
                </details>
              </div>
              <div className="store-locator-container">
                <a href="#" className="store-locator-link">
                  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
                    <circle cx="12" cy="10" r="3"></circle>
                  </svg>
                  Clic AQUÍ para buscar una tienda cerca de ti
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* SECCIÓN COMPRADOS JUNTOS HABITUALMENTE (Uso de ProductCard para consistencia) */}
      {product.fbt_products && product.fbt_products.length > 0 && (
        <section className="fbt-new-section">
          <div className="fbt-fullwidth-container">
            <h2 className="fbt-title-premium">Combínalo con:</h2>
            <div className="fbt-bundle-grid">
              <div className="fbt-visual-row">
                <div className="fbt-bundle-step">
                  <div className="fbt-card-isla">
                    <ProductCard
                      product={product}
                      isSelected={selectedFbtIds.includes(product.id)}
                      onSelectionToggle={toggleFbtSelection}
                      onVariationChange={handleFbtVariationChange}
                      initialColor={selectedColor}
                      initialSize={selectedSize}
                    />
                  </div>
                </div>

                {product.fbt_products.map((p, idx) => (
                  <div key={p.id} className="fbt-bundle-step">
                    <span className="fbt-math-plus">+</span>
                    <div className="fbt-card-isla">
                      <ProductCard
                        product={p}
                        isSelected={selectedFbtIds.includes(p.id)}
                        onSelectionToggle={toggleFbtSelection}
                        onVariationChange={handleFbtVariationChange}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="fbt-action-card">
                <div className="fbt-total-row">
                  <span className="label">Total por los seleccionados:</span>
                  <span className="value">{formatPrice(fbtTotalPrice.toString())}</span>
                </div>
                <button
                  className="fbt-submit-btn"
                  onClick={handleAddBothToCart}
                >
                  Añadir seleccionados al carrito
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SECCIÓN COMPLETA TU LOOK (Premium Related Products) */}
      {product.related_products && product.related_products.length > 0 && (
        <section className="related-products-section">
          <div className="related-section-header">
            <h2 className="fbt-title-premium">COMPLETA TU LOOK</h2>
          </div>
          <div className="related-grid">
            {product.related_products.map((item: any) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}

      {lightboxOpen && (
        <div className="lightbox-overlay" onClick={closeLightbox}>
          <button className="lightbox-close" onClick={closeLightbox}>
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
          </button>

          <button className="lightbox-nav prev" onClick={prevImage}>
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
          </button>

          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <div
              className="lightbox-slider"
              style={{ transform: `translateX(-${lightboxIndex * 100}%)` }}
            >
              {galleryDOMImages.map((img, i) => (
                <div key={i} className="lightbox-slide">
                  <div className="lightbox-image-wrapper" onMouseMove={handleMouseMove} onTouchMove={handleTouchMove}>
                    <img
                      src={img.src}
                      alt={img.alt}
                      className={`lightbox-img ${isZoomed && lightboxIndex === i ? 'zoomed' : ''}`}
                      style={isZoomed && lightboxIndex === i ? { transformOrigin: `${zoomPosition.x}% ${zoomPosition.y}%`, transform: 'scale(2)' } : {}}
                      onDragStart={(e) => e.preventDefault()}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button className="lightbox-nav next" onClick={nextImage}>
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
          </button>

          <button className="lightbox-zoom-indicator" onClick={toggleZoom}>
            {isZoomed ? (
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><path d="M8 11h6" /></svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /><path d="M11 8v6" /><path d="M8 11h6" /></svg>
            )}
          </button>
        </div>
      )}

      {showSizeGuide && (
        <div className="size-guide-modal-overlay" onClick={() => setShowSizeGuide(false)}>
          <div className="size-guide-modal-content" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setShowSizeGuide(false)}>✕</button>
            <h2>Guía de Tallas</h2>
            <div className="table-responsive">
              <table className="size-guide-table">
                <thead>
                  <tr>
                    <th>COLOMBIA</th>
                    <th>WINSTON & HARRY</th>
                    <th>US</th>
                    <th>UK</th>
                    <th>EUROPA</th>
                    <th>PIE (CM)</th>
                  </tr>
                </thead>
                <tbody>
                  {SIZE_GUIDE_DATA.map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => <td key={j}>{cell}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===== STICKY BOTTOM BAR (solo mobile/tablet) ===== */}
      <div className={`sticky-bottom-bar ${showStickyBar ? 'visible' : ''}`}>
        <div className="sticky-bar-row">
          {/* Precio */}
          <div className="sticky-bar-price">
            {displayPricing.regular > 0 && (
              <span className="sticky-old-price">{formatPrice(displayPricing.regular)}</span>
            )}
            <span className="sticky-sale-price">
              {displayPricing.showFromPrefix ? 'Desde ' : ''}{formatPrice(displayPricing.price)}
            </span>
          </div>

          {/* Caso A: selección completa → resumen + agregar */}
          {isSelectionComplete ? (
            <>
              <button className="sticky-bar-summary" onClick={() => setBottomSheetOpen(true)}>
                <span className="sticky-bar-summary-text">
                  {selectedColorName}{hasSize && selectedSizeName ? ` · ${selectedSizeName}` : ''}
                </span>
                <svg className="sticky-bar-edit-icon" xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>
              </button>
              <button
                className={`sticky-bar-cart-btn ${isOutOfStock ? 'disabled' : ''}`}
                onClick={handleAddToCart}
                disabled={isOutOfStock}
              >
                {isOutOfStock ? 'Agotado' : 'Añadir al Carrito'}
              </button>
            </>
          ) : (
            /* Caso B: falta selección → abrir bottom sheet */
            <button
              className="sticky-bar-cart-btn"
              onClick={() => setBottomSheetOpen(true)}
            >
              Elegir Opciones
            </button>
          )}
        </div>
      </div>

      {/* ===== BOTTOM SHEET (selectores completos) ===== */}
      {bottomSheetOpen && (
        <div className="bs-overlay" onClick={() => setBottomSheetOpen(false)}>
          <div className="bs-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="bs-handle-bar"><span /></div>

            <div className="bs-header">
              <h3 className="bs-title">Selecciona tus opciones</h3>
              <button className="bs-close" onClick={() => setBottomSheetOpen(false)}>
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
              </button>
            </div>

            {/* Precio dentro del bottom sheet */}
            <div className="bs-price">
              {displayPricing.regular > 0 && (
                <span className="bs-old-price">{formatPrice(displayPricing.regular)}</span>
              )}
              <span className="bs-current-price">
                {displayPricing.showFromPrefix ? 'Desde ' : ''}{formatPrice(displayPricing.price)}
              </span>
            </div>

            <div className="bs-body">
              {/* Selector de color completo */}
              {colorAttribute && colorAttribute.terms.length > 0 && (
                <div className="bs-selector-group">
                  <label className="bs-label">Color: <strong>{selectedColorName}</strong></label>
                  <div className="bs-color-options">
                    {colorAttribute.terms.map((term: any) => {
                      const isAvailable = isCombinationAvailable(term.slug, null);
                      const isSelected = selectedColor && normalizeAttr(selectedColor) === normalizeAttr(term.slug);
                      return (
                        <button
                          key={`bs-c-${term.id}`}
                          className={`color-dot-btn ${isSelected ? 'active' : ''} ${!isAvailable ? 'out-of-stock' : ''}`}
                          onClick={() => setSelectedColor(term.slug)}
                        >
                          <span className="color-dot" style={{ backgroundColor: getColorCode(term.slug) }}></span>
                          {!isAvailable && <span className="x-mark">✕</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Selector de talla completo */}
              {hasSize && sortedSizeTerms.length > 0 && (
                <div className="bs-selector-group">
                  <label className="bs-label">Talla: <strong>{selectedSizeName}</strong></label>
                  <div className="bs-size-options">
                    {sortedSizeTerms.map((term) => {
                      const isAvailable = isCombinationAvailable(selectedColor, term.slug);
                      const isSelected = selectedSize && normalizeAttr(selectedSize) === normalizeAttr(term.slug);
                      return (
                        <button
                          key={`bs-s-${term.id}`}
                          className={`size-box-btn ${isSelected ? 'active' : ''} ${!isAvailable ? 'out-of-stock' : ''}`}
                          onClick={() => isAvailable && setSelectedSize(term.slug)}
                        >
                          {term.name}
                          {!isAvailable && <span className="x-mark" style={{ fontSize: '12px' }}>✕</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Botón agregar dentro del bottom sheet */}
            <div className="bs-footer">
              <button
                className={`bs-add-btn ${(!isSelectionComplete || isOutOfStock) ? 'disabled' : ''}`}
                onClick={() => {
                  if (isSelectionComplete && !isOutOfStock) {
                    handleAddToCart();
                    setBottomSheetOpen(false);
                  }
                }}
                disabled={!isSelectionComplete || isOutOfStock}
              >
                {isOutOfStock ? 'Producto Agotado' :
                  !isSelectionComplete ? 'Selecciona color y talla' :
                    'Agregar al Carrito'}
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{PRODUCT_DETAIL_CSS}</style>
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

  const normalized = normalizeAttr(slug);
  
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
