<?php
/**
 * Correo de texto plano del bono de regalo.
 */
defined( 'ABSPATH' ) || exit;

echo '= ' . esc_html( wp_strip_all_tags( $email_heading ) ) . " =\n\n";
echo ( $buyer_name ? 'Hola ' . esc_html( $buyer_name ) . ',' : 'Hola,' ) . "\n\n";
echo ( count( $bonos ) > 1 ? 'Estos son tus bonos de regalo de Winston & Harry:' : 'Este es tu bono de regalo de Winston & Harry:' ) . "\n\n";
foreach ( $bonos as $bono ) {
	$perso = WHBR_Product::personalization_for_item( $bono->order_item_id ?? 0 );
	if ( $perso['to'] ) {
		echo 'Para: ' . esc_html( $perso['to'] ) . "\n";
	}
	if ( $perso['from'] ) {
		echo 'De: ' . esc_html( $perso['from'] ) . "\n";
	}
	if ( $perso['message'] ) {
		echo 'Mensaje: ' . esc_html( $perso['message'] ) . "\n";
	}
	echo 'Código: ' . esc_html( $bono->code ) . "\n";
	echo 'Valor: ' . esc_html( wp_strip_all_tags( wc_price( $bono->balance ) ) ) . "\n";
	echo 'Válido hasta: ' . esc_html( WHBR_Bonos::format_date( $bono->expires_at ) ) . "\n\n";
}
if ( $order instanceof WC_Order ) {
	echo "Ver e imprimir la tarjeta:\n";
	echo esc_url_raw( add_query_arg( array( 'order' => $order->get_id(), 'key' => $order->get_order_key() ), untrailingslashit( $shop_url ) . '/bono/tarjeta' ) ) . "\n\n";
}
echo "Cómo usarlo:\n";
echo '1. Entra a ' . esc_url( $shop_url ) . " y elige tus productos.\n";
echo "2. En el carrito o en el checkout, escribe el código en el campo de cupón.\n";
echo "3. Si tu compra es menor que el bono, el saldo queda para otra compra con el mismo código.\n\n";
echo "El bono no se puede usar para comprar otros bonos ni cambiarse por dinero.\n\n";
if ( $additional_content ) {
	echo esc_html( wp_strip_all_tags( wptexturize( $additional_content ) ) ) . "\n\n";
}
echo wp_kses_post( apply_filters( 'woocommerce_email_footer_text', get_option( 'woocommerce_email_footer_text' ) ) );
