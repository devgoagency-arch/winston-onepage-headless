import { calculateArmaTuBlack, isBlackDaysActive, isSweaterEscalera, isSweaterRombo } from '../lib/blackDays';
import { GIFT_CARD_CUSTOM_VARIATION_ID, GIFT_CARD_PRODUCT_ID, GIFT_CARD_SLUG, giftCardPersonalizationHash, isGiftCard, sanitizeGiftCardPersonalization } from '../lib/giftCard';
import { persistentMap } from '@nanostores/persistent';
import { atom } from 'nanostores';
import { trackMetaEvent } from '../utils/metaPixel';
export interface CartItem {
    product_id?: number; // Main product id
    id: number;
    name: string;
    price: number;
    regular_price?: number;
    on_sale?: boolean;
    tags?: { id: number }[];
    color: string | null;
    size: string | null;
    quantity: number;
    image: string;
    slug: string;
    is_gift_card?: boolean;
    whbr_amount?: number; // Entero en pesos COP, solo para variación de monto libre (27886)
    whbr_to?: string; // Bono: nombre de quien lo recibe
    whbr_from?: string; // Bono: nombre de quien lo regala
    whbr_message?: string; // Bono: mensaje de la tarjeta
    // Metadata for variable products
    attributes?: any[];
    variations?: any[];
    categories?: any[];
}

export const cartItems = persistentMap<Record<string, string>>('wh_cart_v2', {});
export const isCartOpen = atom(false);
export const isSearchOpen = atom(false);

// Función de normalización para comparar slugs/nombres de forma robusta
function normalizeAttr(str: any): string {
    if (!str) return '';
    const s = String(str);
    return s.toLowerCase()
        .trim()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "") // Quitar acentos
        .replace(/[^a-z0-9]/g, '');      // Quitar todo lo que no sea alfanumérico
}

// Función auxiliar robusta para encontrar variaciones de WooCommerce
function findVariation(variations: any[], color: string | null, size: string | null): any | null {
    if (!variations || variations.length === 0) return null;
    
    const targetColor = normalizeAttr(color || '');
    const targetSize = normalizeAttr(size || '');

    console.log(`[Cart Store] Buscando variación para: color="${targetColor}", talla="${targetSize}"`);

    // Prioridad 1: Coincidencia exacta de ambos (si están presentes)
    const found = variations.find((v: any) => {
        const vColorAttr = v.attributes?.find((a: any) => {
            const name = String(a.name || '').toLowerCase();
            const id = String(a.id || '').toLowerCase();
            return name.includes('color') || id.includes('color') || name.includes('selecciona-el-color');
        });

        const vSizeAttr = v.attributes?.find((a: any) => {
            const name = String(a.name || '').toLowerCase();
            const id = String(a.id || '').toLowerCase();
            return name.includes('talla') || id.includes('talla') || 
                   name.includes('size') || id.includes('size') ||
                   name.includes('tamano') || name.includes('tamaño') ||
                   name.includes('numero') || name.includes('nmero') ||
                   name.includes('selecciona-una-talla');
        });

        const vColorValue = normalizeAttr(vColorAttr?.value || vColorAttr?.option || '');
        const vSizeValue = normalizeAttr(vSizeAttr?.value || vSizeAttr?.option || '');

        // Si la variación no tiene el atributo, lo tratamos como "cualquier" (any)
        const matchesColor = !color || !vColorValue || vColorValue === targetColor;
        const matchesSize = !size || !vSizeValue || vSizeValue === targetSize;

        return matchesColor && matchesSize;
    });

    if (found) {
        console.log(`[Cart Store] ✅ Variación encontrada: ${found.id}`);
    } else {
        console.warn(`[Cart Store] ❌ No se encontró variación para los atributos seleccionados.`);
    }

    return found;
}

export function getCartLinePricing(product: any, variation?: any | null): {
    price: number;
    regular_price: number | undefined;
    on_sale: boolean | undefined;
} {
    const currencyMinorUnit = product?.prices?.currency_minor_unit || 0;
    const divisor = 10 ** currencyMinorUnit;
    const rawParentPrice = product?.prices?.price || '0';
    const parentPrice = (typeof rawParentPrice === 'string' ? parseFloat(rawParentPrice) : Number(rawParentPrice)) / divisor;
    const parentRegular = product?.prices?.regular_price
        ? Number(product.prices.regular_price) / divisor
        : undefined;

    if (!variation) {
        return {
            price: parentPrice,
            regular_price: parentRegular,
            on_sale: product?.on_sale,
        };
    }

    const parseUnitPrice = (val: unknown): number => {
        if (val === undefined || val === null || val === '') return 0;
        const num = typeof val === 'string' ? parseFloat(val) : Number(val);
        return Number.isFinite(num) && num > 0 ? num : 0;
    };

    // Los precios de variación ya vienen normalizados en unidades COP (sin minor_unit)
    const varPrice = parseUnitPrice(variation.price);
    const varRegular = parseUnitPrice(variation.regular_price);

    const price = varPrice > 0 ? varPrice : parentPrice;
    const regular_price = varRegular > 0 ? varRegular : parentRegular;
    const on_sale = Boolean(regular_price !== undefined && price > 0 && regular_price > price);

    return { price, regular_price, on_sale };
}

export interface AddGiftCardInput {
    product: any;
    variationId: number;
    amount: number;
    isCustomAmount: boolean;
    image: string;
    quantity?: number;
    whbr_to?: string;
    whbr_from?: string;
    whbr_message?: string;
}

export function buildGiftCardCartKey(productId: number, variationId: number, isCustomAmount: boolean, amount: number, personalization?: { whbr_to?: string; whbr_from?: string; whbr_message?: string }): string {
    const cleanAmount = Math.round(amount);
    // Bonos con distinto Para/De/Mensaje son líneas separadas; idénticos se unen
    const hash = giftCardPersonalizationHash(personalization);
    const suffix = hash ? `-${hash}` : '';
    if (isCustomAmount || Number(variationId) === GIFT_CARD_CUSTOM_VARIATION_ID) {
        return `gc-${productId}-${variationId}-${cleanAmount}${suffix}`;
    }
    return `gc-${productId}-${variationId}${suffix}`;
}

export function addGiftCardToCart({ product, variationId, amount, isCustomAmount, image, quantity = 1, whbr_to, whbr_from, whbr_message }: AddGiftCardInput) {
    try {
        const qty = Math.max(1, Math.floor(Number(quantity) || 1));
        const cleanAmount = Math.round(Number(amount) || 0);
        if (!(cleanAmount > 0)) {
            console.error('[Cart Store] Monto de bono inválido:', amount);
            return false;
        }
        const productId = Number(product?.id) || GIFT_CARD_PRODUCT_ID;
        const varId = Number(variationId);
        const personalization = sanitizeGiftCardPersonalization({ whbr_to, whbr_from, whbr_message });
        const itemKey = buildGiftCardCartKey(productId, varId, isCustomAmount, cleanAmount, personalization);

        const item: CartItem = {
            id: varId,
            product_id: productId,
            name: 'Bono de regalo',
            price: cleanAmount,
            regular_price: cleanAmount,
            on_sale: false,
            tags: [],
            color: null,
            size: null,
            quantity: qty,
            image: image || product?.images?.[0]?.src || '',
            slug: product?.slug || GIFT_CARD_SLUG,
            is_gift_card: true,
            ...(isCustomAmount ? { whbr_amount: cleanAmount } : {}),
            ...(personalization.whbr_to ? { whbr_to: personalization.whbr_to } : {}),
            ...(personalization.whbr_from ? { whbr_from: personalization.whbr_from } : {}),
            ...(personalization.whbr_message ? { whbr_message: personalization.whbr_message } : {}),
            categories: product?.categories || [],
        };

        const existingRaw = cartItems.get()[itemKey];
        if (existingRaw) {
            try {
                const existing = JSON.parse(existingRaw) as CartItem;
                item.quantity = (Number(existing.quantity) || 0) + qty;
            } catch (e) {
                // Línea corrupta: se reemplaza por la nueva
            }
        }

        cartItems.setKey(itemKey, JSON.stringify(item));
        isCartOpen.set(true);

        if (typeof window !== 'undefined') {
            (window as any).dataLayer = (window as any).dataLayer || [];
            (window as any).dataLayer.push({ ecommerce: null });
            (window as any).dataLayer.push({
                event: 'add_to_cart',
                ecommerce: {
                    currency: 'COP',
                    value: cleanAmount * qty,
                    items: [{
                        item_id: String(varId),
                        item_name: 'Bono de regalo',
                        price: cleanAmount,
                        quantity: qty,
                    }],
                },
            });

            trackMetaEvent('AddToCart', {
                content_name: 'Bono de regalo',
                content_ids: [String(varId)],
                content_type: 'product',
                value: cleanAmount * qty,
                currency: 'COP',
            });
        }
        return true;
    } catch (error) {
        console.error('[Cart Store] Error fatal en addGiftCardToCart:', error);
        return false;
    }
}

export function isGiftCardOnlyCart(items: CartItem[]): boolean {
    return items.length > 0 && items.every((item) => isGiftCard(item));
}

export function addToCart(product: any, quantity: number, color: string | null, size: string | null, image: string) {
    try {
        const cart = cartItems.get();

        if (!product || !product.prices) {
            console.error('[Cart Store] Producto inválido:', product);
            return;
        }

        // Si es un producto variable, intentamos encontrar el ID de la variación específica
        let finalId = product.id;
        let found: any = null;
        if (product.variations && product.variations.length > 0 && (color || size)) {
            found = findVariation(product.variations, color, size);
            if (found) {
                finalId = found.id;
                console.log(`[Cart Store] Variación detectada: ${finalId} para ${color}/${size}`);
            } else {
                console.warn(`[Cart Store] No se encontró variación para ${color}/${size} en el producto ${product.id}`);
            }
        }

        const itemId = `${product.id}-${String(color || 'no-color').toLowerCase()}-${String(size || 'no-size').toLowerCase()}`;
        const pricing = getCartLinePricing(product, found);

        if (cart[itemId]) {
            try {
                const item = JSON.parse(cart[itemId]) as CartItem;
                item.quantity += quantity;
                // Actualizamos el ID por si acaso
                item.id = finalId;
                item.price = pricing.price;
                item.regular_price = pricing.regular_price;
                item.on_sale = pricing.on_sale;
                item.tags = product.tags || [];
                cartItems.setKey(itemId, JSON.stringify(item));
            } catch (e) {
                const newItem = createCartItem(finalId, product.id, product, pricing.price, color, size, quantity, image, pricing.regular_price, pricing.on_sale);
                cartItems.setKey(itemId, JSON.stringify(newItem));
            }
        } else {
            const newItem = createCartItem(finalId, product.id, product, pricing.price, color, size, quantity, image, pricing.regular_price, pricing.on_sale);
            cartItems.setKey(itemId, JSON.stringify(newItem));
        }

        isCartOpen.set(true);

        // Disparar evento de Meta Pixel
        if (typeof window !== 'undefined') {
            trackMetaEvent('AddToCart', {
                content_name: product.name,
                content_ids: [finalId.toString()],
                content_type: 'product',
                value: pricing.price * quantity,
                currency: product?.prices?.currency_code || 'COP'
            });
        }
    } catch (error) {
        console.error('[Cart Store] Error fatal en addToCart:', error);
    }
}

function createCartItem(
    id: number,
    product_id: number,
    product: any,
    price: number,
    color: string | null,
    size: string | null,
    quantity: number,
    image: string,
    regular_price?: number,
    on_sale?: boolean
): CartItem {
    const fallbackRegular = product.prices.regular_price
        ? Number(product.prices.regular_price) / (10 ** (product.prices.currency_minor_unit || 0))
        : undefined;
    return {
        id,
        product_id,
        name: product.name,
        price,
        regular_price: regular_price !== undefined ? regular_price : fallbackRegular,
        on_sale: on_sale !== undefined ? on_sale : product.on_sale,
        tags: product.tags || [],
        color,
        size,
        quantity,
        image,
        slug: product.slug,
        attributes: product.attributes,
        variations: product.variations,
        categories: product.categories || []
    };
}

let lastCartRefresh = 0;
let refreshingCart = false;

/**
 * Actualiza precio, precio normal, oferta y etiquetas de cada línea con los datos vigentes de WooCommerce.
 * El carrito guarda esos datos al agregar; sin esto una oferta nueva (o vencida) no se refleja en el carrito.
 */
export async function refreshCartPrices(force = false) {
    if (typeof window === 'undefined' || refreshingCart) return;
    if (!force && Date.now() - lastCartRefresh < 30000) return;
    const slugs = [...new Set(Object.values(cartItems.get()).map(raw => {
        try {
            const item = JSON.parse(raw as string) as CartItem;
            // Nunca pisar líneas de bono de regalo (el precio del monto libre vive en whbr_amount)
            if (isGiftCard(item)) return '';
            return item.slug;
        } catch { return ''; }
    }).filter(Boolean))];
    if (slugs.length === 0) return;
    refreshingCart = true;
    try {
        const fresh: Record<string, any> = {};
        await Promise.all(slugs.map(async slug => {
            try {
                const res = await fetch(`/api/products?slug=${encodeURIComponent(slug)}`, { cache: 'no-store' });
                if (!res.ok) return;
                const p = await res.json();
                if (p?.prices?.price) fresh[slug] = p;
            } catch { /* se conserva el dato guardado */ }
        }));
        Object.entries(cartItems.get()).forEach(([key, raw]) => {
            if (!raw) return;
            try {
                const item = JSON.parse(raw as string) as CartItem;
                if (isGiftCard(item)) return;
                const p = fresh[item.slug];
                if (!p) return;
                const minor = 10 ** (p.prices.currency_minor_unit || 0);
                const price = Number(p.prices.price) / minor;
                const regular = p.prices.regular_price ? Number(p.prices.regular_price) / minor : undefined;
                if (!(price > 0)) return;
                if (item.price !== price || item.regular_price !== regular || item.on_sale !== p.on_sale) {
                    cartItems.setKey(key, JSON.stringify({ ...item, price, regular_price: regular, on_sale: p.on_sale, tags: p.tags || item.tags || [] }));
                }
            } catch { /* línea inválida: se ignora */ }
        });
        lastCartRefresh = Date.now();
    } finally {
        refreshingCart = false;
    }
}

export function removeFromCart(itemId: string) {
    cartItems.setKey(itemId, undefined as any);
}

export function updateQuantity(itemId: string, quantity: number) {
    if (quantity < 1) {
        removeFromCart(itemId);
        return;
    }
    const cart = cartItems.get();
    if (cart[itemId]) {
        try {
            const item = JSON.parse(cart[itemId]) as CartItem;
            item.quantity = quantity;
            cartItems.setKey(itemId, JSON.stringify(item));
        } catch(e) {}
    }
}

export function updateCartItemVariation(oldKey: string, newColor: string | null, newSize: string | null) {
    const cart = cartItems.get();
    if (!cart[oldKey]) return;

    try {
        const item = JSON.parse(cart[oldKey]) as CartItem;
        if (isGiftCard(item)) return;
        const baseProductId = oldKey.split('-')[0];
        const newKey = `${baseProductId}-${String(newColor || 'no-color').toLowerCase()}-${String(newSize || 'no-size').toLowerCase()}`;

        // Si la nueva combinación ya existe, sumamos las cantidades
        if (cart[newKey] && newKey !== oldKey) {
            const existingItem = JSON.parse(cart[newKey]) as CartItem;
            existingItem.quantity += item.quantity;
            cartItems.setKey(newKey, JSON.stringify(existingItem));
            cartItems.setKey(oldKey, undefined as any);
        } else {
            item.color = newColor;
            item.size = newSize;

            if (item.variations && item.variations.length > 0 && (newColor || newSize)) {
                const found = findVariation(item.variations, newColor, newSize);
                if (found) item.id = found.id;
            }

            if (newKey !== oldKey) {
                cartItems.setKey(oldKey, undefined as any);
            }
            cartItems.setKey(newKey, JSON.stringify(item));
        }
    } catch(e) {}
}

export function clearCart() {
    const keys = Object.keys(cartItems.get());
    keys.forEach(key => cartItems.setKey(key, undefined as any));
}

export function getCartTotal() {
    const cart = cartItems.get();
    return Object.values(cart).reduce((total, itemStr) => {
        try {
            const item = JSON.parse(itemStr) as CartItem;
            return total + (item.price * item.quantity);
        } catch(e) { return total; }
    }, 0);
}

export function getCartCount() {
    const cart = cartItems.get();
    return Object.values(cart).reduce((total, itemStr) => {
        try {
            const item = JSON.parse(itemStr) as CartItem;
            return total + item.quantity;
        } catch(e) { return total; }
    }, 0);
}

export function calculateComboDiscount(items: (CartItem & { key?: string })[]) {
    const cat_jeans = [958];
    const cat_camisas = [956, 954];
    const cat_cinturon = [967, 963];

    let tiene_jean = false;
    let tiene_camisa = false;
    let tiene_cinturon = false;

    let subtotal_combo = 0;

    items.forEach(item => {
        if (isGiftCard(item)) return;
        let es_jean = false;
        let es_camisa = false;
        let es_cinturon = false;

        if (item.categories && item.categories.length > 0) {
            const catIds = item.categories.map((c: any) => c.id);
            es_jean = catIds.some((id: number) => cat_jeans.includes(id));
            es_camisa = catIds.some((id: number) => cat_camisas.includes(id));
            es_cinturon = catIds.some((id: number) => cat_cinturon.includes(id));
        } else {
            // Fallback automático para productos viejos en el carrito que no tienen las categorías guardadas
            const slug = String(item.slug || '').toLowerCase();
            const name = String(item.name || '').toLowerCase();
            es_jean = slug.includes('jean') || name.includes('jean');
            es_camisa = slug.includes('camisa') || slug.includes('polo') || name.includes('camisa') || name.includes('polo');
            es_cinturon = slug.includes('reata') || slug.includes('cinturon') || name.includes('reata') || name.includes('cinturon');
        }

        if (es_jean) {
            tiene_jean = true;
            subtotal_combo += (item.price * item.quantity);
        }
        if (es_camisa) {
            tiene_camisa = true;
            subtotal_combo += (item.price * item.quantity);
        }
        if (es_cinturon) {
            tiene_cinturon = true;
            subtotal_combo += (item.price * item.quantity);
        }
    });

    if (tiene_jean && tiene_camisa && tiene_cinturon) {
        return subtotal_combo * 0.25;
    }

    return 0;
}

function calculateGroup2x1Discount(
    items: (CartItem & { key?: string })[],
    matcher: (item: CartItem & { key?: string }) => boolean
): number {
    const precios: number[] = [];
    items.forEach(item => {
        if (matcher(item)) {
            // Expandir por quantity
            for (let i = 0; i < item.quantity; i++) {
                precios.push(item.price);
            }
        }
    });

    if (precios.length < 2) return 0;

    // Ordenar de mayor a menor precio
    precios.sort((a, b) => b - a);

    // Por cada 2 suéteres, el de menor precio es gratis
    // Posición 1 paga, posición 2 gratis, posición 3 paga, posición 4 gratis...
    // En 0-indexed: índice 0 paga, índice 1 gratis, índice 2 paga, índice 3 gratis
    let descuento = 0;
    for (let i = 1; i < precios.length; i += 2) {
        descuento += precios[i];
    }

    return descuento;
}

/**
 * Calcula el desglose del descuento 2x1 para Suéter Tejido Escalera y Suéter Tejido Rombo.
 * Cada grupo se calcula por separado (1 Escalera + 1 Rombo NO genera descuento).
 * Regla por grupo: Por cada 2 suéteres en el carrito, el de menor precio es GRATIS.
 * - 1 suéter → precio full (sin descuento)
 * - 2 suéteres → el más barato es gratis
 * - 3 suéteres → 1 gratis + 1 full (paga 2)
 * - 4 suéteres → 2 gratis (paga 2)
 *
 * Implementación: expande los ítems según su quantity, ordena de mayor a menor precio,
 * y suma los precios en índices impares (0-indexed: 1, 3, 5...) como descuento.
 */
export function calculateSweater2x1Breakdown(items: (CartItem & { key?: string })[]): {
    escalera: number;
    rombo: number;
} {
    return {
        escalera: calculateGroup2x1Discount(items, isSweaterEscalera),
        rombo: calculateGroup2x1Discount(items, isSweaterRombo),
    };
}

/**
 * Calcula el descuento 2x1 total de suéteres (Suéter Tejido Escalera + Suéter Tejido Rombo, cada grupo por separado).
 */
export function calculateSweater2x1Discount(items: (CartItem & { key?: string })[]): number {
    const { escalera, rombo } = calculateSweater2x1Breakdown(items);
    return escalera + rombo;
}

/**
 * Calcula el total de todos los descuentos activos en el carrito.
 * Incluye: combo jean+camisa+cinturón (25%), 2x1 suéteres (Escalera y Rombo) y Arma tu Black.
 */
export function calculateTotalDiscount(items: (CartItem & { key?: string })[], hasCoupon = false): {
    comboDiscount: number;
    sweater2x1Discount: number;
    armaTuBlackDiscount: number;
    total: number;
} {
    const comboDiscount = calculateComboDiscount(items);
    const sweater2x1Discount = calculateSweater2x1Discount(items);
    const armaTuBlackDiscount = calculateArmaTuBlackDiscount(items, new Date(), hasCoupon);
    return {
        armaTuBlackDiscount,
        comboDiscount,
        sweater2x1Discount,
        total: comboDiscount + sweater2x1Discount + armaTuBlackDiscount,
    };
}

// Con un cupón aplicado solo cuenta el cupón: Arma tu Black no se suma (misma regla que WooCommerce desde el 23 nov, 3:03 p. m.).
export function calculateArmaTuBlackDiscount(items: CartItem[], now = new Date(), hasCoupon = false): number {
    if (hasCoupon) return 0;
    return isBlackDaysActive(now) ? calculateArmaTuBlack(items).discount : 0;
}
