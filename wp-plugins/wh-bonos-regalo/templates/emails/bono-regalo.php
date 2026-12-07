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
