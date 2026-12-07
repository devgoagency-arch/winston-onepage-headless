// src/pages/api/get-order.ts
export const prerender = false;
import type { APIRoute } from 'astro';
import { isPaidOrderStatus, markCartRecovered } from '../../lib/abandonedCartRecovery';
import { isGiftCardLineItem, isHiddenOrderMetaKey, readGiftCardLine } from '../../lib/giftCardOrder';

const WC_URL = import.meta.env.WC_URL || 'https://tienda.winstonandharrystore.com';
const WC_KEY = import.meta.env.WC_CONSUMER_KEY;
const WC_SECRET = import.meta.env.WC_CONSUMER_SECRET;

/** Generic fail-closed response — same for missing/wrong key and missing order (no ID oracle). */
function notFound() {
    return new Response(JSON.stringify({ error: 'Order not found' }), { status: 404 });
}

export const GET: APIRoute = async ({ url, request }) => {
    const orderId = url.searchParams.get('id') || new URL(request.url).searchParams.get('id');
    const orderKeyRaw = url.searchParams.get('key') || new URL(request.url).searchParams.get('key');
    const orderKey = typeof orderKeyRaw === 'string' ? orderKeyRaw.trim() : '';

    if (!orderId || isNaN(Number(orderId))) {
        return new Response(JSON.stringify({ error: 'Invalid order ID' }), { status: 400 });
    }

    // Require a non-empty key BEFORE calling WooCommerce (avoid loading PII without auth).
    if (!orderKey) {
        return notFound();
    }

    try {
        const credentials = btoa(`${WC_KEY}:${WC_SECRET}`);
        const res = await fetch(`${WC_URL}/wp-json/wc/v3/orders/${orderId}`, {
            headers: { Authorization: `Basic ${credentials}` }
        });

        if (!res.ok) {
            return notFound();
        }

        const wcOrder = await res.json();

        if (!wcOrder?.order_key || wcOrder.order_key !== orderKey) {
            return notFound();
        }

        if (isPaidOrderStatus(wcOrder.status) && wcOrder.billing?.email) {
            try {
                await markCartRecovered(wcOrder.billing.email);
            } catch {
                // Best-effort: nunca afectar la respuesta de /api/get-order
            }
        }

        // Obtener IDs de productos que no trajeron imagen en la orden
        const productIds = wcOrder.line_items
            ?.filter((item: any) => !item.image?.src)
            ?.map((item: any) => item.product_id)
            ?.filter(Boolean) || [];

        let productImages: Record<string, string> = {};
        
        if (productIds.length > 0) {
            try {
                // Consultar WooCommerce para traer las imágenes en un solo llamado
                const resProducts = await fetch(`${WC_URL}/wp-json/wc/v3/products?include=${productIds.join(',')}&_fields=id,images`, {
                    headers: { Authorization: `Basic ${credentials}` }
                });
                if (resProducts.ok) {
                    const productsData = await resProducts.json();
                    productsData.forEach((p: any) => {
                        if (p.images && p.images.length > 0) {
                            productImages[p.id] = p.images[0].src;
                        }
                    });
                }
            } catch (e) {
                console.error("Error fetching product images for order:", e);
            }
        }

        // Devolver campos necesarios para tracking y para el UI del resumen
        return new Response(JSON.stringify({
            id: wcOrder.id,
            status: wcOrder.status,
            has_gift_card: Boolean(wcOrder.line_items?.some((item: any) => isGiftCardLineItem(item))),
            number: wcOrder.number,
            total: wcOrder.total,
            shipping_total: wcOrder.shipping_total,
            total_tax: wcOrder.total_tax,
            email: wcOrder.billing?.email,
            billing: wcOrder.billing ? {
                first_name: wcOrder.billing.first_name,
                last_name: wcOrder.billing.last_name,
                city: wcOrder.billing.city,
                state: wcOrder.billing.state,
                postcode: wcOrder.billing.postcode,
                country: wcOrder.billing.country
            } : undefined,
            phone: wcOrder.billing?.phone || null,
            items: wcOrder.line_items?.map((item: any) => ({
                id: item.product_id,
                name: item.name,
                price: parseFloat(item.total || item.price) + parseFloat(item.total_tax || '0'),
                quantity: item.quantity,
                image: item.image?.src || productImages[item.product_id] || '',
                // Bono: el código y la caducidad NO viajan al navegador (se ven en el correo y en /bono/tarjeta)
                ...(isGiftCardLineItem(item) ? (() => {
                    const gc = readGiftCardLine(item);
                    return {
                        is_gift_card: true,
                        gift_card: { to: gc.to, from: gc.from, message: gc.message },
                    };
                })() : {}),
                attributes: item.meta_data
                    ?.filter((m: any) => !isHiddenOrderMetaKey(m.key, isGiftCardLineItem(item)))
                    ?.map((m: any) => {
                        let cleanKey = m.display_key || m.key;
                        // Eliminar frases como "Selecciona una ", "Selecciona el ", etc.
                        cleanKey = cleanKey.replace(/^Selecciona (el |la |un |una )?/i, '').trim();
                        return {
                            key: cleanKey,
                            value: m.display_value || m.value
                        };
                    }) || []
            })) || []
        }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
        });

    } catch (err) {
        return new Response(JSON.stringify({ error: 'Server error' }), { status: 500 });
    }
};
