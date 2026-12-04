# Bonos de regalo — Pendientes para próximas fases (sin deploy)

## Implementado en esta vista local
- Snapshot incluye producto `#27884` (`bono-de-regalo`) con sus variaciones (incluyendo `27886` "Otra cantidad") y fallback a `config.custom_variation_id`.
- Exclusión del bono en tienda, categorías, buscador (`/api/search`, `searchProducts`, `SearchModal`, `SearchDrawer`), relacionados / FBT, ofertas, home, `public/data/catalog/*`, Black Days y sitemap (retirando el redirect legacy de `/productos/bono-de-regalo`).
- Vista dedicada `src/components/GiftCardDetail.tsx` montada en `/productos/bono-de-regalo` con los 10 montos fijos + "Otra cantidad" validada (`min/max/step` desde config embebido + refresh a `/wp-json/whbr/v1/config`).
- Carrito (`src/store/cart.ts`, `SideCart.tsx`, `CartView.tsx`): líneas con `is_gift_card` y `whbr_amount`, llaves independientes por monto, protegidas de `refreshCartPrices()`, envío `$0` en carrito solo de bonos, excluidas de `abandoned-cart`.
- Checkout (`CheckoutPage.tsx`, `/api/create-order.ts`): envío de `whbr_amount` solo en monto libre (`27886`, `quantity: 1`) con validación en servidor (`100000..750000`, múltiplo de `1000`), bloqueo de cupón `WH-BONO` al comprar bono, y soporte de total `$0` (oculta pasarelas, omite `payment_method`, redirige a `/gracias`).
- Validación de códigos `WH-BONO-*` en `/api/apply-coupon.ts` contra `GET /wp-json/whbr/v1/check?code=` con límite en memoria por IP (10 intentos / 15 min).

## Pendiente antes de salida a producción (requiere decisión/aprobación de Nestor)
1. **Ocultar meta "Código del bono" en `/api/get-order.ts` y `/gracias`**: actualmente `/api/get-order.ts` expone toda meta que no empiece con `_`. Falta filtrar `"Código del bono"` en el resumen de `/gracias` y mostrar en su lugar un aviso ("Te enviamos el bono por correo").
2. **Meta Pixel Purchase con valor `$0` en `OrderConfirmation.tsx`**: definir si en pedidos cubiertos 100 % con bono (total `$0`) se omite el evento `Purchase` hacia Meta Pixel mientras se mantiene GA4.
3. **Modo futuro "bono como forma de pago" (`redeem_as_payment: true`)**: cuando el plugin active `POST /wc/store/v1/cart/extensions` (namespace `wh-bonos-regalo`, action `apply`/`remove`), conectar el checkout a esa extensión en lugar de `/cart/apply-coupon` (la UI ya evita acoplarse a "descuento").
4. **Cupón en carrito (`/carrito`)**: el campo de cupón en `CartView.tsx` redirige a `/checkout?coupon=...`, pero `CheckoutPage.tsx` no lee `?coupon=` al montar (comportamiento preexistente; por definir si se conecta).
5. **Cupones normales que fallan en silencio en `/api/create-order.ts`**: solo se endureció el error para códigos `WH-BONO-*`; para cupones generales se dejó el comportamiento actual (solo log) pendiente de decisión de Nestor.
6. **Pruebas end-to-end reales (con autorización)**:
   - Compra real de bono fijo y bono de monto libre contra WooCommerce/Mercado Pago.
   - Redención real con un bono `WH-BONO-*` de prueba (saldo parcial, total `$0`, carrito mixto, bono vencido/anulado/sin saldo).
   - Verificar compatibilidad con `wh-mp-reopen-cancelled` (que no descuente/devuelva saldo dos veces al reabrir un pedido cancelado).
   - Revisar montos mínimos de Mercado Pago / Addi cuando queda un remanente pequeño tras aplicar bono.
7. **Navegación / descubrimiento**: el producto sigue oculto de listados y sitemap. Cuando se apruebe el lanzamiento, decidir en qué menú/banner/footer enlazar `/productos/bono-de-regalo` y si se agrega al sitemap.
