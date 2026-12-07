<?php
defined( 'ABSPATH' ) || exit;

/**
 * Comportamiento del producto bono en el carrito:
 * - Ningún cupón descuenta productos bono (el bono vale lo que se paga por él).
 * - Monto libre ("Otra cantidad") vía Store API (parámetro whbr_amount) o formulario clásico.
 */
class WHBR_Product {

	const CUSTOM_VALUE = 'Otra cantidad';

	public static function init() {
		add_filter( 'woocommerce_coupon_get_items_to_apply', array( __CLASS__, 'exclude_bono_items_from_coupons' ), 20, 3 );

		add_filter( 'woocommerce_store_api_add_to_cart_data', array( __CLASS__, 'store_api_add_to_cart_data' ), 10, 2 );
		add_filter( 'woocommerce_add_cart_item_data', array( __CLASS__, 'add_cart_item_data' ), 10, 3 );
		add_filter( 'woocommerce_add_to_cart_validation', array( __CLASS__, 'validate_add_to_cart' ), 10, 6 );
		add_action( 'woocommerce_before_calculate_totals', array( __CLASS__, 'apply_custom_prices' ), 20 );
		add_filter( 'woocommerce_get_cart_item_from_session', array( __CLASS__, 'restore_from_session' ), 10, 2 );
		add_filter( 'woocommerce_get_item_data', array( __CLASS__, 'show_item_data' ), 10, 2 );
		add_action( 'woocommerce_checkout_create_order_line_item', array( __CLASS__, 'save_order_item_meta' ), 10, 3 );
	}

	/** Quita los productos bono de los ítems a los que aplica cualquier cupón. */
	public static function exclude_bono_items_from_coupons( $items, $coupon, $discounts ) {
		return array_values( array_filter( $items, function ( $item ) {
			return empty( $item->product ) || ! WHBR_Bonos::is_bono_product( $item->product );
		} ) );
	}

	/** ¿La variación es la de monto libre? */
	public static function is_custom_amount_variation( $variation_id ) {
		$variation_id = absint( $variation_id );
		if ( ! $variation_id ) {
			return false;
		}
		$product = wc_get_product( $variation_id );
		if ( ! $product || ! $product->is_type( 'variation' ) || ! WHBR_Bonos::is_bono_product( $product ) ) {
			return false;
		}
		if ( 'yes' === $product->get_meta( '_whbr_custom_amount' ) ) {
			return true;
		}
		foreach ( $product->get_variation_attributes() as $value ) {
			if ( 0 === strcasecmp( (string) $value, self::CUSTOM_VALUE ) ) {
				return true;
			}
		}
		return false;
	}

	public static function sanitize_amount( $raw ) {
		$raw = preg_replace( '/[^0-9]/', '', (string) $raw );
		return '' === $raw ? 0 : (int) $raw;
	}

	public static function amount_error( $amount ) {
		$min = (int) WHBR_Settings::get( 'min_amount' );
		$max = (int) WHBR_Settings::get( 'max_amount' );
		if ( $amount <= 0 ) {
			return 'Escribe el monto del bono.';
		}
		if ( $amount < $min || $amount > $max ) {
			return sprintf( 'El monto del bono debe estar entre %s y %s.', wp_strip_all_tags( wc_price( $min ) ), wp_strip_all_tags( wc_price( $max ) ) );
		}
		return '';
	}

	/** Store API: pasa whbr_amount del request (param declarado o cuerpo JSON) al cart_item_data. */
	public static function store_api_add_to_cart_data( $data, $request ) {
		$amount = $request->get_param( 'whbr_amount' );
		if ( ( null === $amount || '' === $amount ) && is_object( $request ) && method_exists( $request, 'get_json_params' ) ) {
			$json   = $request->get_json_params();
			$amount = is_array( $json ) && isset( $json['whbr_amount'] ) ? $json['whbr_amount'] : $amount;
		}
		if ( null !== $amount && '' !== $amount ) {
			$data['cart_item_data']['whbr_amount'] = self::sanitize_amount( $amount );
		}
		return $data;
	}

	public static function add_cart_item_data( $cart_item_data, $product_id, $variation_id ) {
		if ( ! self::is_custom_amount_variation( $variation_id ) ) {
			unset( $cart_item_data['whbr_amount'] );
			return $cart_item_data;
		}
		if ( empty( $cart_item_data['whbr_amount'] ) && isset( $_POST['whbr_amount'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			$cart_item_data['whbr_amount'] = self::sanitize_amount( wp_unslash( $_POST['whbr_amount'] ) ); // phpcs:ignore
		}
		return $cart_item_data;
	}

	public static function validate_add_to_cart( $passed, $product_id, $quantity, $variation_id = 0, $variations = array(), $cart_item_data = array() ) {
		if ( ! $passed || ! self::is_custom_amount_variation( $variation_id ) ) {
			return $passed;
		}
		$amount = isset( $cart_item_data['whbr_amount'] ) ? (int) $cart_item_data['whbr_amount']
			: ( isset( $_POST['whbr_amount'] ) ? self::sanitize_amount( wp_unslash( $_POST['whbr_amount'] ) ) : 0 ); // phpcs:ignore
		$error  = self::amount_error( $amount );
		if ( $error ) {
			wc_add_notice( $error, 'error' );
			return false;
		}
		return $passed;
	}

	public static function restore_from_session( $cart_item, $values ) {
		if ( isset( $values['whbr_amount'] ) ) {
			$cart_item['whbr_amount'] = (int) $values['whbr_amount'];
		}
		return $cart_item;
	}

	public static function apply_custom_prices( $cart ) {
		foreach ( $cart->get_cart() as $item ) {
			if ( ! empty( $item['whbr_amount'] ) && ! empty( $item['data'] ) && self::is_custom_amount_variation( $item['data']->get_id() ) ) {
				if ( '' === self::amount_error( (int) $item['whbr_amount'] ) ) {
					$item['data']->set_price( (int) $item['whbr_amount'] );
					$item['data']->set_regular_price( (int) $item['whbr_amount'] );
				}
			}
		}
	}

	public static function show_item_data( $data, $cart_item ) {
		if ( ! empty( $cart_item['whbr_amount'] ) ) {
			$data[] = array( 'key' => 'Monto del bono', 'value' => wp_strip_all_tags( wc_price( (int) $cart_item['whbr_amount'] ) ) );
		}
		return $data;
	}

	public static function save_order_item_meta( $item, $cart_item_key, $values ) {
		if ( ! empty( $values['whbr_amount'] ) ) {
			$item->add_meta_data( 'Monto del bono', (int) $values['whbr_amount'], true );
		}
	}
}
