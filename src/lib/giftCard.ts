export const GIFT_CARD_PRODUCT_ID = 27884;
export const GIFT_CARD_SLUG = 'bono-de-regalo';
// Portada propia (Hardcover, verde y dorado de marca). Sin extensión: hay .avif y .webp en 800 y 1200 px.
export const GIFT_CARD_COVER = '/images/bono/bono-regalo';
export const GIFT_CARD_CUSTOM_VARIATION_ID = 27886;

export interface GiftCardConfig {
  min_amount: number;
  max_amount: number;
  step: number;
  currency: string;
  custom_variation_id: number;
  redeem_as_payment: boolean;
}

export const DEFAULT_GIFT_CARD_CONFIG: GiftCardConfig = {
  min_amount: 100000,
  max_amount: 2000000,
  step: 1000,
  currency: 'COP',
  custom_variation_id: GIFT_CARD_CUSTOM_VARIATION_ID,
  redeem_as_payment: false,
};

export function isGiftCard(product: any): boolean {
  if (!product || typeof product !== 'object') return false;
  if (product.is_gift_card === true) return true;
  const id = Number(product.id);
  const productId = Number(product.product_id);
  const slug = String(product.slug || '').trim().toLowerCase();
  if (id === GIFT_CARD_PRODUCT_ID || productId === GIFT_CARD_PRODUCT_ID) return true;
  if (id === GIFT_CARD_CUSTOM_VARIATION_ID) return true;
  if (slug === GIFT_CARD_SLUG) return true;
  return false;
}

export function isGiftCardCouponCode(code: unknown): boolean {
  if (typeof code !== 'string') return false;
  return code.trim().toLowerCase().startsWith('wh-bono-');
}

export function isCustomAmountVariation(
  variation: any,
  customVariationId: number = GIFT_CARD_CUSTOM_VARIATION_ID
): boolean {
  if (!variation || typeof variation !== 'object') return false;
  if (Number(variation.id) === Number(customVariationId)) return true;
  const attrs = Array.isArray(variation.attributes) ? variation.attributes : [];
  return attrs.some((a: any) => {
    const val = String(a?.value ?? a?.option ?? '').trim().toLowerCase();
    return val.includes('otra cantidad') || val.includes('otro monto') || val.includes('custom');
  });
}

export function formatCop(amount: number): string {
  const rounded = Math.round(amount);
  const formatted = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (rounded < 0 ? '-$' : '$') + formatted;
}

export function validateCustomGiftCardAmount(
  amount: unknown,
  config: Pick<GiftCardConfig, 'min_amount' | 'max_amount' | 'step'> = DEFAULT_GIFT_CARD_CONFIG
): { valid: true; amount: number } | { valid: false; error: string } {
  const min = Number(config.min_amount) || DEFAULT_GIFT_CARD_CONFIG.min_amount;
  const max = Number(config.max_amount) || DEFAULT_GIFT_CARD_CONFIG.max_amount;
  const step = Number(config.step) || DEFAULT_GIFT_CARD_CONFIG.step;
  const num = typeof amount === 'number' ? amount : Number(String(amount ?? '').trim());

  const rangeMsg = `El monto debe estar entre ${formatCop(min)} y ${formatCop(max)}, en múltiplos de ${formatCop(step)}`;

  if (!Number.isFinite(num) || !Number.isInteger(num)) {
    return { valid: false, error: rangeMsg };
  }
  if (num < min || num > max) {
    return { valid: false, error: rangeMsg };
  }
  if (step > 0 && num % step !== 0) {
    return { valid: false, error: rangeMsg };
  }
  return { valid: true, amount: num };
}

// ── Personalización del bono (Para / De / Mensaje) ──────────────────────────
export const GIFT_CARD_NAME_MAX = 60;
export const GIFT_CARD_MESSAGE_MAX = 250;

export interface GiftCardPersonalization {
  whbr_to: string;
  whbr_from: string;
  whbr_message: string;
}

function cleanGiftCardText(value: unknown, max: number): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value)
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
}

/** Limpia Para / De / Mensaje: sin caracteres de control, espacios colapsados, con tope de largo. */
export function sanitizeGiftCardPersonalization(input: any): GiftCardPersonalization {
  const src = input && typeof input === 'object' ? input : {};
  return {
    whbr_to: cleanGiftCardText(src.whbr_to, GIFT_CARD_NAME_MAX),
    whbr_from: cleanGiftCardText(src.whbr_from, GIFT_CARD_NAME_MAX),
    whbr_message: cleanGiftCardText(src.whbr_message, GIFT_CARD_MESSAGE_MAX),
  };
}

/** Hash corto y estable (FNV-1a, base 36) de Para/De/Mensaje; '' si los tres están vacíos. */
export function giftCardPersonalizationHash(input: any): string {
  const p = sanitizeGiftCardPersonalization(input);
  if (!p.whbr_to && !p.whbr_from && !p.whbr_message) return '';
  const text = `${p.whbr_to}\u0001${p.whbr_from}\u0001${p.whbr_message}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/** Texto corto para líneas del carrito: "Para: Juan · De: Ana". */
export function formatGiftCardRecipientLine(input: any): string {
  const p = sanitizeGiftCardPersonalization(input);
  const parts: string[] = [];
  if (p.whbr_to) parts.push(`Para: ${p.whbr_to}`);
  if (p.whbr_from) parts.push(`De: ${p.whbr_from}`);
  return parts.join(' · ');
}

export function truncateGiftCardMessage(message: unknown, max = 60): string {
  const text = cleanGiftCardText(message, GIFT_CARD_MESSAGE_MAX);
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Códigos de un ítem de pedido: "A, B" (meta oculta _whbr_codes) -> ['A','B']. */
export function parseGiftCardCodes(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  return value.split(/[,;\n]+/).map((c) => c.trim()).filter(Boolean);
}
