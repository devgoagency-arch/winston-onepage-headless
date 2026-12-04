// src/lib/abandonedCartRecovery.ts

const DEFAULT_DIGAPP_COMMERCE_URL = 'https://oxmpgcqpsdgdrhecixgv.supabase.co';
const DEFAULT_DIGAPP_TIENDA_SLUG = 'winston-harry';
const RECOVERY_TIMEOUT_MS = 4000;

export const PAID_ORDER_STATUSES = [
    'processing',
    'completed',
    'transaccion-aprobada',
    'addi-approved',
] as const;

const PAID_ORDER_STATUS_SET = new Set<string>(PAID_ORDER_STATUSES);

function isValidEmail(email: unknown): email is string {
    return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Determina si un estado de pedido de WooCommerce corresponde a un pago confirmado.
 */
export function isPaidOrderStatus(status: unknown): boolean {
    if (typeof status !== 'string') return false;
    return PAID_ORDER_STATUS_SET.has(status.trim().toLowerCase());
}

/**
 * Marca el carrito abandonado asociado al correo como recuperado en Supabase digapp-commerce.
 * Best-effort: nunca lanza excepciones ni expone correos o claves en logs.
 */
export async function markCartRecovered(email: string | null | undefined): Promise<boolean> {
    if (!isValidEmail(email)) {
        return false;
    }

    const cleanEmail = email.trim();

    const rawBaseUrl =
        (typeof import.meta !== 'undefined' && import.meta.env
            ? import.meta.env.DIGAPP_COMMERCE_URL
            : undefined) ||
        (typeof process !== 'undefined' ? process.env.DIGAPP_COMMERCE_URL : undefined) ||
        DEFAULT_DIGAPP_COMMERCE_URL;
    const baseUrl = String(rawBaseUrl).trim().replace(/\/+$/, '');

    const serviceRoleKey =
        (typeof import.meta !== 'undefined' && import.meta.env
            ? import.meta.env.DIGAPP_COMMERCE_SERVICE_ROLE_KEY
            : undefined) ||
        (typeof process !== 'undefined' ? process.env.DIGAPP_COMMERCE_SERVICE_ROLE_KEY : undefined);

    if (!serviceRoleKey) {
        console.warn('[AbandonedCart] DIGAPP_COMMERCE_SERVICE_ROLE_KEY is not configured; skipping carrito_marcar_recuperado');
        return false;
    }

    const rawTiendaSlug =
        (typeof import.meta !== 'undefined' && import.meta.env
            ? import.meta.env.DIGAPP_TIENDA_SLUG
            : undefined) ||
        (typeof process !== 'undefined' ? process.env.DIGAPP_TIENDA_SLUG : undefined) ||
        DEFAULT_DIGAPP_TIENDA_SLUG;
    const tiendaSlug = String(rawTiendaSlug).trim() || DEFAULT_DIGAPP_TIENDA_SLUG;

    const endpoint = `${baseUrl}/rest/v1/rpc/carrito_marcar_recuperado`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), RECOVERY_TIMEOUT_MS);

    try {
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
                apikey: serviceRoleKey,
                Authorization: `Bearer ${serviceRoleKey}`,
                'Content-Type': 'application/json',
                Prefer: 'return=representation',
            },
            body: JSON.stringify({
                p_tienda_slug: tiendaSlug,
                p_email: cleanEmail,
                p_carrito_id: null,
            }),
            signal: controller.signal,
        });

        if (!res.ok) {
            console.warn(`[AbandonedCart] carrito_marcar_recuperado failed with HTTP ${res.status}`);
            return false;
        }

        return true;
    } catch (err) {
        const reason = err instanceof Error ? err.name : 'unknown_error';
        console.warn(`[AbandonedCart] carrito_marcar_recuperado request error (${reason})`);
        return false;
    } finally {
        clearTimeout(timeoutId);
    }
}
