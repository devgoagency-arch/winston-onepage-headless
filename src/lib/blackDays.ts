import { isGiftCard } from './giftCard.ts';

// America/Bogota no cambia de UTC-5. El fin incluye todo el último segundo.
export const BLACK_DAYS_START = '2026-11-23T00:00:00-05:00';
export const BLACK_DAYS_END = '2026-11-30T23:59:59-05:00';
// El Deploy Hook corre a las 11 pm del domingo 22; el margen de 15 min evita que un retraso del cron deje el build en vista previa.
export const BLACK_DAYS_PREVIEW_START = '2026-11-22T22:45:00-05:00';
export const EXTRA_UNITS_DISCOUNT = 0; // por confirmar con negocio

export function isBlackDaysPreviewBuild(nowMs = Date.now()): boolean {
    return nowMs < Date.parse(BLACK_DAYS_PREVIEW_START);
}

export interface BlackUnit {
    price: number;
    regular_price?: number;
    on_sale?: boolean;
    quantity?: number;
    slug?: string;
    name?: string;
    tags?: { id: number }[];
}

// Detección por nombre/slug del suéter Escalera (promo 2x1).
export function isSweaterEscalera(item: BlackUnit): boolean {
    return `${item.slug || ''} ${item.name || ''}`.toLowerCase().includes('escalera');
}

// Detección por nombre/slug del suéter Tejido Rombo (promo 2x1). Excluye Chaleco Rombos.
export function isSweaterRombo(item: { slug?: string; name?: string }): boolean {
    const normalized = `${item.slug || ''} ${item.name || ''}`
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[-_]+/g, ' ');
    if (normalized.includes('chaleco')) return false;
    return /\bsueter\s+tejido\s+rombo\b/.test(normalized);
}

export function isBlackDaysActive(now = new Date()): boolean {
    // Sin forzar en local: la campaña terminó y dev debe verse como producción.
    return now.getTime() >= Date.parse(BLACK_DAYS_START)
        && now.getTime() < Date.parse(BLACK_DAYS_END) + 1000;
}

export function getArmaTuBlackHint(n: number): string {
    return [
        'Arma tu Black: agrega productos sin descuento y empieza con 15 % off.',
        'Llevas 15 % off. Agrega otro y el de menor precio lleva 50 % off',
        'Agrega un 3.º: 15 % al 2.º y 50 % al 3.º',
        'Agrega un 4.º: 50 % a los 2 de menor precio',
        '¡Máximo beneficio Arma tu Black!',
    ][Math.min(4, Math.max(0, Math.floor(n)))];
}

// Productos sin descuento propio (los zapatos con banda, el suéter Escalera y los bonos de regalo quedan fuera).
export function isArmaTuBlackEligible(item: BlackUnit): boolean {
    if (isGiftCard(item)) return false;
    return !item.on_sale
        && !(item.regular_price !== undefined && item.price < item.regular_price)
        && !isSweaterEscalera(item) && !item.tags?.some(tag => tag.id === 937)
        && Number.isFinite(item.price) && item.price >= 0;
}

// Misma regla para un producto del catálogo (Store API): sin precio de oferta y fuera del suéter Escalera.
// Las medias siguen siendo elegibles, pero van al final de la pestaña Arma tu Black aunque sean nuevas.
export function isArmaLowPriority(p: { slug?: string; name?: string }): boolean {
    return /(^|[^a-z])(medias?|calcetines?)([^a-z]|$)/.test(`${p.slug || ''} ${p.name || ''}`.toLowerCase());
}

export function isArmaCatalogProduct(p: { slug?: string; name?: string; on_sale?: boolean; prices?: { price?: string; regular_price?: string } }): boolean {
    if (isGiftCard(p)) return false;
    const price = Number(p.prices?.price || 0), regular = Number(p.prices?.regular_price || 0);
    return !p.on_sale && !(regular > price && price > 0)
        && !`${p.slug || ''} ${p.name || ''}`.toLowerCase().includes('escalera');
}

// Black Days: con descuento primero (mayor %), luego el resto; las medias siempre al final (siguen disponibles).
// Mismo criterio que la tarjeta (precio menor al normal): así el orden y la pestaña coinciden con lo que se ve.
export function isOnSaleProduct(p: { prices?: { price?: string | number; regular_price?: string | number } } | null | undefined): boolean {
    const price = Number(p?.prices?.price);
    const regular = Number(p?.prices?.regular_price);
    return price > 0 && regular > price;
}

export function discountOf(p: { prices?: { price?: string | number; regular_price?: string | number } } | null | undefined): number {
    const price = Number(p?.prices?.price);
    const regular = Number(p?.prices?.regular_price);
    return regular > 0 ? 1 - price / regular : 0;
}

export function orderBlackDays<T extends { slug?: string; name?: string; prices?: { price?: string | number; regular_price?: string | number } }>(list: T[]): T[] {
    const sorted = (group: T[]) => [
        ...group.filter(isOnSaleProduct).sort((a, b) => discountOf(b) - discountOf(a)),
        ...group.filter(p => !isOnSaleProduct(p)),
    ];
    return [
        ...sorted(list.filter(p => !isArmaLowPriority(p))),
        ...sorted(list.filter(isArmaLowPriority)),
    ];
}

export const BLACK_DAYS_TAB_IDS = ['sale', '63', '249', '190', '126', '955', 'all'] as const;

// Orden exacto de claves JS de categoryCache en producción:
// numéricas ascendentes ('63','126','190','249','955') primero, luego 'all' y 'sale'.
export const BLACK_DAYS_SALE_POOL_KEYS = ['63', '126', '190', '249', '955', 'all', 'sale'] as const;

export function buildBlackDaysSalePool<
    T extends { id: number; prices?: { price?: string | number; regular_price?: string | number } }
>(baseListsByTab: Record<string, T[] | undefined>): T[] {
    const seen = new Set<number>();
    const pool: T[] = [];
    for (const key of BLACK_DAYS_SALE_POOL_KEYS) {
        const list = baseListsByTab[key];
        if (!Array.isArray(list)) continue;
        for (const p of list) {
            if (!p || !isOnSaleProduct(p) || seen.has(p.id)) continue;
            seen.add(p.id);
            pool.push(p);
        }
    }
    return pool;
}

function isRelevantCardAttribute(attr: { name?: string; slug?: string } | null | undefined): boolean {
    const name = String(attr?.name || '').toLowerCase();
    const slug = String(attr?.slug || '').toLowerCase();
    return (
        name.includes('color') ||
        slug.includes('color') ||
        name.includes('talla') ||
        name.includes('tamaño') ||
        name.includes('tamano') ||
        name.includes('size') ||
        name.includes('numero') ||
        name.includes('nmero') ||
        slug.includes('talla') ||
        slug.includes('size')
    );
}

export interface MinimalBlackDaysProduct {
    id: number;
    name: string;
    slug: string;
    type: string;
    prices: {
        price: string;
        regular_price: string;
        sale_price: string;
        currency_symbol: string;
        currency_minor_unit?: number;
    };
    on_sale: boolean;
    images: { src: string; alt: string }[];
    categories: { id: number; name: string; slug: string }[];
    tags: { id: number }[];
    attributes: {
        name: string;
        slug: string;
        terms: { id: number; name: string; slug: string }[];
    }[];
    stock_status: string;
    menu_order: number;
    date_created: string | null;
    featured?: boolean;
    sizes_in_stock?: string[];
    colors_in_stock?: string[];
}

/**
 * Reduce un producto ligero (salida de toLightweightProduct / toLightweightCatalogProduct)
 * a los campos mínimos requeridos por ProductCard y los filtros de Black Days.
 * Omite variation_images_map, variations completas y galerías largas.
 */
export function toMinimalBlackDaysProduct(lw: any): MinimalBlackDaysProduct {
    const rawPrices = lw?.prices || {};
    const price = String(rawPrices.price ?? lw?.price ?? '0');
    const regularPrice = String(rawPrices.regular_price ?? lw?.regular_price ?? '0');
    const salePrice = String(rawPrices.sale_price ?? lw?.sale_price ?? '');
    const prices: MinimalBlackDaysProduct['prices'] = {
        price,
        regular_price: regularPrice,
        sale_price: salePrice,
        currency_symbol: String(rawPrices.currency_prefix || rawPrices.currency_symbol || '$'),
    };
    if (rawPrices.currency_minor_unit) {
        prices.currency_minor_unit = Number(rawPrices.currency_minor_unit);
    }

    const item: MinimalBlackDaysProduct = {
        id: Number(lw.id),
        name: String(lw.name || ''),
        slug: String(lw.slug || ''),
        type: String(lw.type || 'simple'),
        prices,
        on_sale: Boolean(lw.on_sale),
        images: (Array.isArray(lw.images) ? lw.images : [])
            .slice(0, 2)
            .map((img: any) => ({ src: String(img?.src || ''), alt: String(img?.alt || '') })),
        categories: (Array.isArray(lw.categories) ? lw.categories : []).map((c: any) => ({
            id: Number(c.id),
            name: String(c.name || ''),
            slug: String(c.slug || ''),
        })),
        tags: (Array.isArray(lw.tags) ? lw.tags : []).map((t: any) => ({ id: Number(t.id) })),
        attributes: (Array.isArray(lw.attributes) ? lw.attributes : [])
            .filter(isRelevantCardAttribute)
            .map((a: any) => ({
                name: String(a.name || ''),
                slug: String(a.slug || ''),
                terms: (Array.isArray(a.terms) ? a.terms : []).map((t: any, idx: number) => ({
                    id: t.id !== undefined ? Number(t.id) : idx,
                    name: String(t.name || ''),
                    slug: String(t.slug || ''),
                })),
            })),
        stock_status: String(lw.stock_status || 'instock'),
        menu_order: Number(lw.menu_order || 0),
        date_created: lw.date_created || null,
    };

    if (lw.featured) item.featured = true;
    if (Array.isArray(lw.sizes_in_stock)) item.sizes_in_stock = lw.sizes_in_stock;
    if (Array.isArray(lw.colors_in_stock)) item.colors_in_stock = lw.colors_in_stock;

    return item;
}

// Escalera de descuentos, de mayor a menor precio: el de menor precio lleva el descuento más hondo.
function ladderRates(eligibleCount: number): number[] {
    return eligibleCount === 1 ? [15] : eligibleCount === 2 ? [0, 50] : eligibleCount === 3 ? [0, 15, 50] : [0, 0, 50, 50];
}

// Reparte el descuento entre las líneas del carrito (mismo orden que `items`).
// `pcts` trae un porcentaje por unidad de la línea; `discount` es el ahorro de toda la línea.
export function allocateArmaTuBlack(items: BlackUnit[]): { eligible: boolean; pcts: number[]; discount: number }[] {
    const units: { line: number; price: number }[] = [];
    items.forEach((item, line) => {
        if (!isArmaTuBlackEligible(item)) return;
        for (let i = 0; i < Math.max(0, Math.floor(item.quantity ?? 1)); i++) units.push({ line, price: item.price });
    });
    units.sort((a, b) => b.price - a.price);
    const rates = ladderRates(units.length);
    const result = items.map(item => ({ eligible: isArmaTuBlackEligible(item), pcts: [] as number[], discount: 0 }));
    units.forEach((unit, index) => {
        const pct = rates[index] ?? EXTRA_UNITS_DISCOUNT;
        result[unit.line].pcts.push(pct);
        result[unit.line].discount += Math.round(unit.price * pct / 100);
    });
    return result;
}

// Cálculo puro independiente del reloj; el consumidor aplica la ventana.
// Acepta unidades o líneas con quantity, sin mutar la entrada.
export function calculateArmaTuBlack(units: BlackUnit[]) {
    const prices = units.filter(isArmaTuBlackEligible)
        .flatMap(item => Array.from({ length: Math.max(0, Math.floor(item.quantity ?? 1)) }, () => item.price))
        .sort((a, b) => b - a);
    const eligibleCount = prices.length;
    const rates = ladderRates(eligibleCount);
    const lines = prices.map((price, index) => {
        const pct = rates[index] ?? EXTRA_UNITS_DISCOUNT;
        return { price, pct, amount: Math.round(price * pct / 100) };
    });
    return {
        discount: lines.reduce((sum, line) => sum + line.amount, 0),
        eligibleCount, lines, tier: Math.min(4, eligibleCount),
        next: { missing: eligibleCount < 4 ? 1 : 0, message: getArmaTuBlackHint(eligibleCount) },
    };
}
