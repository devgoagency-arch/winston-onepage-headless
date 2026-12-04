export const prerender = false;
import type { APIRoute } from 'astro';
import { isGiftCardCouponCode } from '../../lib/giftCard';

const PUBLIC_WP_URL = import.meta.env.PUBLIC_WP_URL || 'https://tienda.winstonandharrystore.com';
const WC_CONSUMER_KEY = import.meta.env.WC_CONSUMER_KEY || '';
const WC_CONSUMER_SECRET = import.meta.env.WC_CONSUMER_SECRET || '';

// Límite simple en memoria por IP para consultas de bonos WH-BONO (10 intentos / 15 min)
const WHBR_RATE_LIMIT_MAX = 10;
const WHBR_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const whbrAttemptsByIp = new Map<string, number[]>();

function checkWhbrRateLimit(ip: string): boolean {
    const now = Date.now();
    const prev = (whbrAttemptsByIp.get(ip) || []).filter((t) => now - t < WHBR_RATE_LIMIT_WINDOW_MS);
    if (prev.length >= WHBR_RATE_LIMIT_MAX) {
        whbrAttemptsByIp.set(ip, prev);
        return false;
    }
    prev.push(now);
    whbrAttemptsByIp.set(ip, prev);
    // Limpieza ocasional para evitar crecimiento indefinido
    if (whbrAttemptsByIp.size > 500) {
        for (const [key, list] of whbrAttemptsByIp.entries()) {
            if (list.every((t) => now - t >= WHBR_RATE_LIMIT_WINDOW_MS)) {
                whbrAttemptsByIp.delete(key);
            }
        }
    }
    return true;
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
    try {
        const { code, subtotal, has_gift_card, non_gift_card_subtotal } = await request.json();

        if (!code || typeof code !== 'string' || !code.trim()) {
            return new Response(JSON.stringify({ error: 'Código de cupón requerido.' }), { status: 400 });
        }

        const trimmedCode = code.trim();

        // ── Flujo dedicado para bonos de regalo WH-BONO-* (consulta /wp-json/whbr/v1/check) ──
        if (isGiftCardCouponCode(trimmedCode)) {
            if (has_gift_card === true) {
                return new Response(
                    JSON.stringify({ error: 'No puedes usar un bono de regalo para comprar otro bono de regalo.' }),
                    { status: 400, headers: { 'Content-Type': 'application/json' } }
                );
            }

            const ip = (request.headers.get('x-forwarded-for') || clientAddress || '127.0.0.1')
                .split(',')[0]
                .trim();

            if (!checkWhbrRateLimit(ip)) {
                return new Response(
                    JSON.stringify({ error: 'Has realizado demasiados intentos. Espera unos minutos e intenta de nuevo.' }),
                    { status: 429, headers: { 'Content-Type': 'application/json' } }
                );
            }

            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 6000);
            let checkRes: Response;
            try {
                checkRes = await fetch(
                    `${PUBLIC_WP_URL}/wp-json/whbr/v1/check?code=${encodeURIComponent(trimmedCode.toUpperCase())}`,
                    { method: 'GET', headers: { Accept: 'application/json' }, signal: controller.signal }
                );
            } catch {
                clearTimeout(timeout);
                return new Response(
                    JSON.stringify({ error: 'No se pudo verificar el bono en este momento. Intenta de nuevo.' }),
                    { status: 503, headers: { 'Content-Type': 'application/json' } }
                );
            }
            clearTimeout(timeout);

            if (checkRes.status === 429) {
                return new Response(
                    JSON.stringify({ error: 'Has realizado demasiados intentos. Espera unos minutos e intenta de nuevo.' }),
                    { status: 429, headers: { 'Content-Type': 'application/json' } }
                );
            }

            const checkData = await checkRes.json().catch(() => null);
            if (!checkRes.ok || !checkData) {
                return new Response(
                    JSON.stringify({ error: checkData?.message || 'No se pudo validar el bono de regalo.' }),
                    { status: checkRes.status >= 400 && checkRes.status < 500 ? checkRes.status : 500, headers: { 'Content-Type': 'application/json' } }
                );
            }

            if (!checkData.valid) {
                return new Response(
                    JSON.stringify({
                        error: checkData.message || 'El código de bono no es válido.',
                        reason: checkData.reason || 'invalid',
                    }),
                    { status: 400, headers: { 'Content-Type': 'application/json' } }
                );
            }

            const balance = Math.max(0, Math.round(Number(checkData.balance || 0)));
            const eligibleSubtotal =
                typeof non_gift_card_subtotal === 'number' && Number.isFinite(non_gift_card_subtotal)
                    ? Math.max(0, Math.round(non_gift_card_subtotal))
                    : Math.max(0, Math.round(Number(subtotal) || 0));
            const discount = Math.min(balance, eligibleSubtotal);

            return new Response(
                JSON.stringify({
                    discount,
                    balance,
                    code: trimmedCode.toUpperCase(),
                    type: 'gift_card',
                    expires_at: checkData.expires_at || null,
                    free_shipping: false,
                    is_gift_card_coupon: true,
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
        }

        // Consultar el cupón directamente a la WooCommerce REST API
        const credentials = Buffer.from(`${WC_CONSUMER_KEY}:${WC_CONSUMER_SECRET}`).toString('base64');
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 6000);
        let res: Response;
        try {
            res = await fetch(
                `${PUBLIC_WP_URL}/wp-json/wc/v3/coupons?code=${encodeURIComponent(code)}&per_page=1`,
                { headers: { 'Authorization': `Basic ${credentials}` }, signal: controller.signal }
            );
        } catch (fetchErr: any) {
            clearTimeout(timeout);
            return new Response(JSON.stringify({ error: 'No se pudo conectar al servidor. Intenta de nuevo.' }), { status: 503 });
        }
        clearTimeout(timeout);

        if (!res.ok) {
            return new Response(JSON.stringify({ error: 'Error al verificar el cupón.' }), { status: 500 });
        }

        const coupons = await res.json();
        if (!Array.isArray(coupons) || coupons.length === 0) {
            return new Response(JSON.stringify({ error: 'Cupón inválido o no encontrado.' }), { status: 404 });
        }

        const coupon = coupons[0];

        // Validar fecha de expiración
        if (coupon.date_expires && new Date(coupon.date_expires) < new Date()) {
            return new Response(JSON.stringify({ error: 'Este cupón ya expiró.' }), { status: 400 });
        }

        // Validar uso máximo
        if (coupon.usage_limit && coupon.usage_count >= coupon.usage_limit) {
            return new Response(JSON.stringify({ error: 'Este cupón ya alcanzó su límite de usos.' }), { status: 400 });
        }

        // Calcular el descuento según el tipo
        const discountType = coupon.discount_type; // 'percent', 'fixed_cart', 'fixed_product'
        const amount = parseFloat(coupon.amount || '0');
        let discount = 0;

        if (discountType === 'percent') {
            discount = Math.round((subtotal * amount) / 100);
        } else if (discountType === 'fixed_cart' || discountType === 'fixed_product') {
            discount = Math.round(amount);
        }

        // Validar monto mínimo
        if (coupon.minimum_amount && parseFloat(coupon.minimum_amount) > 0) {
            if (subtotal < parseFloat(coupon.minimum_amount)) {
                return new Response(
                    JSON.stringify({ error: `El monto mínimo para este cupón es $${parseFloat(coupon.minimum_amount).toLocaleString('es-CO')}.` }),
                    { status: 400 }
                );
            }
        }

        return new Response(
            JSON.stringify({ 
                discount, 
                code: coupon.code, 
                type: discountType,
                free_shipping: Boolean(coupon.free_shipping)
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
        );

    } catch (err: any) {
        console.error('[apply-coupon] Error:', err.message);
        return new Response(JSON.stringify({ error: 'Error al verificar el cupón.' }), { status: 500 });
    }
};
