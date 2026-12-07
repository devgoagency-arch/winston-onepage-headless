<?php
/**
 * Plugin Name: Winston & Harry — Bonos de regalo
 * Description: Bonos de regalo propios: código consecutivo al pagarse el pedido, correo al comprador, redención por el campo de cupón (compatible con Store API / Astro) con saldo parcial, y pantalla WooCommerce > Bonos.
 * Version: 1.2.0
 * Author: Winston & Harry
 * Requires PHP: 8.1
 * Requires Plugins: woocommerce
 * WC requires at least: 9.0
 * Text Domain: wh-bonos-regalo
 */

defined( 'ABSPATH' ) || exit;

define( 'WHBR_VERSION', '1.2.0' );
define( 'WHBR_DB_VERSION', '1' );
define( 'WHBR_FILE', __FILE__ );
define( 'WHBR_DIR', plugin_dir_path( __FILE__ ) );

require_once WHBR_DIR . 'includes/class-whbr-settings.php';
require_once WHBR_DIR . 'includes/class-whbr-db.php';
require_once WHBR_DIR . 'includes/class-whbr-bonos.php';
require_once WHBR_DIR . 'includes/class-whbr-product.php';
require_once WHBR_DIR . 'includes/class-whbr-admin.php';
require_once WHBR_DIR . 'includes/class-whbr-rest.php';
require_once WHBR_DIR . 'includes/class-whbr-payment.php';

register_activation_hook( __FILE__, array( 'WHBR_Bonos', 'on_activate' ) );
register_deactivation_hook( __FILE__, array( 'WHBR_Bonos', 'on_deactivate' ) );

// Compatibilidad declarada con HPOS y con el carrito/checkout por bloques.
add_action( 'before_woocommerce_init', function () {
	if ( class_exists( \Automattic\WooCommerce\Utilities\FeaturesUtil::class ) ) {
		\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true );
		\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'cart_checkout_blocks', __FILE__, true );
	}
} );

add_action( 'plugins_loaded', function () {
	if ( ! class_exists( 'WooCommerce' ) ) {
		return;
	}
	WHBR_DB::maybe_install();
	WHBR_Bonos::init();
	WHBR_Product::init();
	WHBR_REST::init();
	WHBR_Payment::init();
	if ( is_admin() ) {
		WHBR_Admin::init();
	}
	add_filter( 'woocommerce_email_classes', function ( $emails ) {
		require_once WHBR_DIR . 'includes/class-whbr-email.php';
		$emails['WHBR_Email_Bono'] = new WHBR_Email_Bono();
		return $emails;
	} );
}, 20 );
