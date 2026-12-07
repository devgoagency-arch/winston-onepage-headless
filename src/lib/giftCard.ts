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
  max_amount: 750000,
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
