import { GIFT_CARD_PRODUCT_ID, parseGiftCardCodes, sanitizeGiftCardPersonalization } from './giftCard';

// Lectura de líneas de bono en un pedido de WooCommerce (REST v3). Solo para el servidor.
// El plugin guarda por línea: _whbr_codes ("A, B", un código por unidad), _whbr_expires (d/m/Y),
// y metas visibles "Para", "De", "Mensaje", "Monto del bono". Antes de 1.2.0 el código podía venir como "Código del bono".

export const GIFT_CARD_HIDDEN_META_KEYS = ['_whbr_codes', '_whbr_expires', 'código del bono', 'codigo del bono'];
const GIFT_CARD_PERSONAL_META_KEYS = ['para', 'de', 'mensaje'];

function metaMap(item: any): Record<string, string> {
    const out: Record<string, string> = {};
    const list = Array.isArray(item?.meta_data) ? item.meta_data : [];
    for (const m of list) {
        const key = String(m?.key ?? '').trim().toLowerCase();
        const displayKey = String(m?.display_key ?? '').trim().toLowerCase();
        const raw = m?.value;
        if (raw === undefined || raw === null || typeof raw === 'object') continue;
        const value = String(raw).trim();
        if (!value) continue;
        if (key && !(key in out)) out[key] = value;
        if (displayKey && !(displayKey in out)) out[displayKey] = value;
    }
    return out;
}

export function isGiftCardLineItem(item: any): boolean {
    return Number(item?.product_id) === GIFT_CARD_PRODUCT_ID;
}

/** True si la meta no debe llegar al navegador por /api/get-order (códigos, caducidad y datos que se muestran aparte). */
export function isHiddenOrderMetaKey(key: unknown, isGiftCardLine: boolean): boolean {
    const k = String(key ?? '').trim().toLowerCase();
    if (!k) return true;
    if (k.startsWith('_')) return true;
    if (GIFT_CARD_HIDDEN_META_KEYS.includes(k)) return true;
    return isGiftCardLine && GIFT_CARD_PERSONAL_META_KEYS.includes(k);
}

export interface GiftCardLineInfo {
    codes: string[];
    expires: string;
    to: string;
    from: string;
    message: string;
    amount: number;
    quantity: number;
}

export function readGiftCardLine(item: any): GiftCardLineInfo {
    const meta = metaMap(item);
    const codes = parseGiftCardCodes(meta['_whbr_codes'] || meta['código del bono'] || meta['codigo del bono'] || '');
    const personal = sanitizeGiftCardPersonalization({
        whbr_to: meta['para'],
        whbr_from: meta['de'],
        whbr_message: meta['mensaje'],
    });
    const quantity = Math.max(1, Math.floor(Number(item?.quantity) || 1));
    const metaAmount = Number(String(meta['monto del bono'] || '').replace(/[^\d]/g, ''));
    const unit = (parseFloat(item?.total) || 0) / quantity;
    return {
        codes,
        expires: meta['_whbr_expires'] || '',
        to: personal.whbr_to,
        from: personal.whbr_from,
        message: personal.whbr_message,
        amount: metaAmount > 0 ? metaAmount : Math.round(unit),
        quantity,
    };
}
