# Winston & Harry — Bonos de regalo (wh-bonos-regalo)

Versión 1.1.1 · plugin normal en `wp-content/plugins/wh-bonos-regalo/`.

## Qué hace
- Cuando un pedido con el producto bono pasa a pagado (`processing`, `completed`, `addi-approved`) genera un bono por unidad:
  código `WH-BONO-0001-XXXXX` (consecutivo + sufijo aleatorio para que no se pueda adivinar), monto = valor pagado del ítem,
  vence en N días (ajuste, 365 por defecto, fin del día hora Bogotá). Envía el correo "Bono de regalo (Winston & Harry)" (WooCommerce > Ajustes > Correos).
- Idempotente: candado + clave única (ítem, unidad). Cambios de estado repetidos no duplican.
- Pedido del bono cancelado/reembolsado/fallido → bono anulado. Si vuelve a pagado → reactivado.
- Cada bono crea un cupón `shop_coupon` fixed_cart (monto = saldo, fecha de vencimiento, sin límite de usos). Los productos bono no reciben descuento de ningún cupón (filtro), sin usar la exclusión nativa porque esta invalida el cupón si hay un bono en el carrito.
  Así funciona con el campo de cupón actual del carrito/checkout de Astro (Store API) sin cambios.
- Redención: al enviar el checkout se reserva (descuenta) lo usado; si el pedido falla, se cancela o se reembolsa, se devuelve.
  Al pagar se confirma (idempotente, meta `_whbr_redemptions`). Saldo 0 → estado "agotado".
- Ningún cupón descuenta productos bono (filtro `woocommerce_coupon_get_items_to_apply`).
- Monto libre ("Otra cantidad"): Store API `POST /wc/store/v1/cart/add-item` con `whbr_amount` (min/max/step en `GET /wp-json/whbr/v1/config`).
- WooCommerce > Bonos: listado, detalle con historial, cambiar vencimiento, anular/reactivar, reenviar correo, crear bono manual, ajustes.
- Al desactivar el plugin, los cupones de bono pasan a borrador (sin el plugin no se descontaría el saldo). Al activarlo vuelven a publicarse.

## Datos
- Tablas `{prefix}wh_bonos`, `{prefix}wh_bonos_log`; opción `whbr_settings`, `whbr_db_version`.
- No usa ni borra las tablas viejas de PW Gift Cards (`pimwick_gift_card*`).

## IVA / envío / otros descuentos
- El producto bono no lleva IVA al venderse (tax_status none): el IVA se causa cuando se compra con él.
- En WooCommerce el bono es un cupón: con precios con IVA incluido, WooCommerce reparte el descuento sobre base + IVA,
  así que el pedido muestra menos IVA. Para la factura electrónica el bono debe registrarse como forma de pago, no como descuento.
- Cupones fixed_cart no cubren el envío. El envío gratis (mín. $100.000, sin ignorar descuentos) se calcula con el subtotal ya descontado.
- Se puede combinar con otros cupones, salvo cupones marcados "uso individual". "Arma tu Black" (mu-plugin) se desactiva si hay cualquier cupón aplicado.

## Changelog
- 1.1.1 (2026-12-03): los productos bono no salen en listados Store API/wc/v3 de búsqueda o categoría (siguen disponibles por ID o slug).
- 1.1.0 (2026-12-03): sufijo aleatorio de 8 caracteres en códigos nuevos; el código del pedido queda en meta oculta `_whbr_codes`; ruta pública `GET /wp-json/whbr/v1/config` (min, max, step) y `GET /wp-json/whbr/v1/check?code=` (saldo, con límite de intentos); `whbr_amount` declarado en Store API add-item; redención como forma de pago preparada detrás del flag apagado `redeem_as_payment` (no activa).
- 1.0.0 (2026-12-02): versión inicial.
