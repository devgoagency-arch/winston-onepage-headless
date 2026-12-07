<?php
/**
 * Correo HTML del bono de regalo.
 * Se puede sobrescribir copiando a tu-tema/woocommerce/emails/bono-regalo.php
 *
 * @var array  $bonos
 * @var string $buyer_name
 * @var string $shop_url
 * @var string $email_heading
 * @var string $additional_content
 * @var WC_Email $email
 */
defined( 'ABSPATH' ) || exit;

do_action( 'woocommerce_email_header', $email_heading, $email ); ?>

<p><?php echo $buyer_name ? esc_html( sprintf( 'Hola %s,', $buyer_name ) ) : 'Hola,'; ?></p>
<p><?php echo count( $bonos ) > 1 ? 'Estos son tus bonos de regalo de Winston &amp; Harry:' : 'Este es tu bono de regalo de Winston &amp; Harry:'; ?></p>

<?php foreach ( $bonos as $bono ) : ?>
<?php $perso = WHBR_Product::personalization_for_item( $bono->order_item_id ?? 0 ); ?>
<?php if ( $perso['to'] || $perso['from'] || $perso['message'] ) : ?>
<table cellspacing="0" cellpadding="16" border="0" style="width:100%;background:#155338;margin:0 0 8px;">
	<tr>
		<td style="color:#F7F4EE;">
			<?php if ( $perso['to'] || $perso['from'] ) : ?>
			<div style="font-size:13px;letter-spacing:1px;text-transform:uppercase;color:#B1915F;margin-bottom:8px;">
				<?php
				$parts = array();
				if ( $perso['to'] ) {
					$parts[] = 'Para ' . esc_html( $perso['to'] );
				}
				if ( $perso['from'] ) {
					$parts[] = 'De ' . esc_html( $perso['from'] );
				}
				echo implode( ' &middot; ', $parts ); // phpcs:ignore WordPress.Security.EscapeOutput -- partes ya escapadas.
				?>
			</div>
			<?php endif; ?>
			<?php if ( $perso['message'] ) : ?>
			<div style="font-size:17px;line-height:1.5;font-style:italic;"><?php echo nl2br( esc_html( $perso['message'] ) ); ?></div>
			<?php endif; ?>
		</td>
	</tr>
</table>
<?php endif; ?>
<table cellspacing="0" cellpadding="12" border="0" style="width:100%;border:2px dashed #b08d57;margin:0 0 16px;">
	<tr>
		<td style="text-align:center;">
			<div style="font-size:13px;letter-spacing:1px;text-transform:uppercase;">Código del bono</div>
			<div style="font-size:24px;font-weight:bold;letter-spacing:2px;margin:6px 0;"><?php echo esc_html( $bono->code ); ?></div>
			<div style="font-size:16px;">Valor: <strong><?php echo wp_kses_post( wc_price( $bono->balance ) ); ?></strong></div>
			<div style="font-size:13px;margin-top:4px;">Válido hasta el <?php echo esc_html( WHBR_Bonos::format_date( $bono->expires_at ) ); ?></div>
		</td>
	</tr>
</table>
<?php endforeach; ?>

<?php
// 1.2.1: enlace a la tarjeta imprimible del sitio (solo con pedido; la clave del pedido solo la tiene quien compró).
$card_url = ( $order instanceof WC_Order )
	? add_query_arg( array( 'order' => $order->get_id(), 'key' => $order->get_order_key() ), untrailingslashit( $shop_url ) . '/bono/tarjeta' )
	: '';
if ( $card_url ) :
	?>
<table cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 20px;">
	<tr>
		<td style="background:#155338;border-radius:2px;">
			<a href="<?php echo esc_url( $card_url ); ?>" style="display:inline-block;padding:14px 26px;color:#ffffff;text-decoration:none;font-weight:bold;letter-spacing:1px;text-transform:uppercase;font-size:13px;">Ver e imprimir la tarjeta</a>
		</td>
	</tr>
</table>
<p style="font-size:12px;margin:0 0 16px;">Ábrela para imprimirla o guardarla en PDF y entregarla en mano.</p>
<?php endif; ?>

<p><strong>Cómo usarlo:</strong></p>
<ol>
	<li>Entra a <a href="<?php echo esc_url( $shop_url ); ?>"><?php echo esc_html( preg_replace( '#^https?://#', '', $shop_url ) ); ?></a> y elige tus productos.</li>
	<li>En el carrito o en el checkout, escribe el código en el campo de <strong>cupón</strong> y aplícalo.</li>
	<li>Si tu compra es menor que el valor del bono, el saldo queda disponible para otra compra con el mismo código.</li>
</ol>
<p style="font-size:12px;">El bono no se puede usar para comprar otros bonos ni cambiarse por dinero. Guarda este correo: el código es como dinero en efectivo.</p>

<?php
if ( $additional_content ) {
	echo wp_kses_post( wpautop( wptexturize( $additional_content ) ) );
}
do_action( 'woocommerce_email_footer', $email );
