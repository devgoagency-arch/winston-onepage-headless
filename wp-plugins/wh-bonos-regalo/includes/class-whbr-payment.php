<?php
defined( 'ABSPATH' ) || exit;

/**
 * Redención como forma de pago / saldo (no como cupón de descuento).
 *
 * Apagado por defecto (whbr_settings.redeem_as_payment = false). No se engancha
 * ni registra pasarela ni cambia totales hasta que Nestor lo active.
 *
 * Cuando esté activo:
 * - El código se aplica por POST /wc/store/v1/cart/extensions (namespace wh-bonos-regalo)
 *   o, como compatibilidad, si el cliente lo escribe en el campo de cupón se convierte
 *   internamente a un pago (se quita el cupón para que no baje la base ni el IVA).
 * - El total a pagar se reduce después de calcular IVA y envío (el bono cubre el total
 *   con impuestos). Lo aplicado queda en meta _whbr_payments para facturación.
 * - Si el bono cubre el 100%, needs_payment() es false y el checkout de la Store API
 *   puede cerrarse sin payment_method.
 *
 * Inspirado en PW Gift Cards y WooCommerce Gift Cards: saldo aparte, no fee negativo
 * (los fees a menudo se leen como recargo/descuento en facturación) y no cupón.
 */
class WHBR_Payment {

	const SESSION_KEY = 'whbr_applied';
	const ORDER_META  = '_whbr_payments';
	const ORIG_TOTAL  = '_whbr_original_total';

	public static function enabled() {
		return (bool) WHBR_Settings::get( 'redeem_as_payment' );
	}

	public static function init() {
		if ( ! self::enabled() ) {
			return;
		}

		add_action( 'woocommerce_applied_coupon', array( __CLASS__, 'convert_coupon' ), 1 );
		add_action( 'woocommerce_after_calculate_totals', array( __CLASS__, 'reduce_payable_total' ), 9999 );
		add_action( 'woocommerce_checkout_create_order', array( __CLASS__, 'save_on_order' ), 20, 1 );
		add_action( 'woocommerce_store_api_checkout_order_processed', array( __CLASS__, 'save_on_order' ), 5, 1 );
		add_filter( 'woocommerce_get_order_item_totals', array( __CLASS__, 'order_totals_row' ), 20, 2 );
		add_action( 'woocommerce_admin_order_data_after_billing_address', array( __CLASS__, 'admin_box' ) );
		add_action( 'woocommerce_cart_emptied', array( __CLASS__, 'clear_session' ) );

		add_action( 'woocommerce_blocks_loaded', array( __CLASS__, 'register_store_api' ) );
		if ( did_action( 'woocommerce_blocks_loaded' ) ) {
			self::register_store_api();
		}
	}

	public static function register_store_api() {
		if ( function_exists( 'woocommerce_store_api_register_update_callback' ) ) {
			woocommerce_store_api_register_update_callback( array(
				'namespace' => 'wh-bonos-regalo',
				'callback'  => array( __CLASS__, 'store_api_update' ),
			) );
		}
		if ( function_exists( 'woocommerce_store_api_register_endpoint_data' ) && class_exists( \Automattic\WooCommerce\StoreApi\Schemas\V1\CartSchema::class ) ) {
			woocommerce_store_api_register_endpoint_data( array(
				'endpoint'        => \Automattic\WooCommerce\StoreApi\Schemas\V1\CartSchema::IDENTIFIER,
				'namespace'       => 'wh-bonos-regalo',
				'data_callback'   => array( __CLASS__, 'cart_extension_data' ),
				'schema_callback' => array( __CLASS__, 'cart_extension_schema' ),
				'schema_type'     => ARRAY_A,
			) );
		}
	}

	/** Extensión Store API: { action: apply|remove, code: "WH-BONO-..." }. */
	public static function store_api_update( $data ) {
		$data   = is_array( $data ) ? $data : array();
		$action = sanitize_key( $data['action'] ?? '' );
		$code   = strtoupper( trim( (string) ( $data['code'] ?? '' ) ) );
		if ( 'apply' === $action ) {
			$result = self::apply_code( $code );
			if ( is_wp_error( $result ) ) {
				throw new Exception( $result->get_error_message() );
			}
		} elseif ( 'remove' === $action ) {
			self::remove_code( $code );
		}
		if ( WC()->cart ) {
			WC()->cart->calculate_totals();
		}
	}

	public static function cart_extension_data() {
		$lines   = array();
		$applied = 0;
		foreach ( self::applied() as $row ) {
			$lines[]  = array(
				'code'            => $row['code'],
				'balance'         => (int) $row['balance'],
				'applied'         => (int) $row['applied'],
				'remaining_after' => (int) max( 0, $row['balance'] - $row['applied'] ),
			);
			$applied += (int) $row['applied'];
		}
		return array(
			'applied'       => $lines,
			'total_applied' => $applied,
			'currency'      => 'COP',
		);
	}

	public static function cart_extension_schema() {
		return array(
			'applied'       => array( 'type' => 'array' ),
			'total_applied' => array( 'type' => 'integer' ),
			'currency'      => array( 'type' => 'string' ),
		);
	}

	/** Si alguien aplica un WH-BONO como cupón, lo convertimos a pago y lo quitamos del cupón. */
	public static function convert_coupon( $code ) {
		$bono = WHBR_DB::get_by_code( $code );
		if ( ! $bono ) {
			return;
		}
		if ( WC()->cart ) {
			WC()->cart->remove_coupon( $code );
		}
		self::apply_code( $code );
	}

	public static function apply_code( $code ) {
		$bono = WHBR_DB::get_by_code( $code );
		if ( ! $bono ) {
			return new WP_Error( 'whbr_invalid', 'Este código no es válido.' );
		}
		if ( 'anulado' === $bono->status ) {
			return new WP_Error( 'whbr_void', 'Este bono fue anulado.' );
		}
		if ( 'agotado' === $bono->status || (float) $bono->balance <= 0 ) {
			return new WP_Error( 'whbr_empty', 'Este bono ya no tiene saldo.' );
		}
		if ( WHBR_Bonos::is_expired( $bono ) ) {
			return new WP_Error( 'whbr_expired', 'Este bono venció el ' . WHBR_Bonos::format_date( $bono->expires_at ) . '.' );
		}
		$codes   = self::session_codes();
		$codes[] = $bono->code;
		self::set_session_codes( array_values( array_unique( $codes ) ) );
		return true;
	}

	public static function remove_code( $code ) {
		$code  = strtoupper( trim( (string) $code ) );
		$codes = array_values( array_filter( self::session_codes(), function ( $c ) use ( $code ) {
			return 0 !== strcasecmp( $c, $code );
		} ) );
		self::set_session_codes( $codes );
	}

	public static function session_codes() {
		if ( ! WC()->session ) {
			return array();
		}
		$codes = WC()->session->get( self::SESSION_KEY, array() );
		return is_array( $codes ) ? array_values( array_filter( array_map( 'strval', $codes ) ) ) : array();
	}

	public static function set_session_codes( array $codes ) {
		if ( WC()->session ) {
			WC()->session->set( self::SESSION_KEY, $codes );
		}
	}

	public static function clear_session() {
		self::set_session_codes( array() );
	}

	/** Cálculo de cuánto aplica cada bono sobre el total ya con IVA y envío. */
	public static function applied() {
		$rows      = array();
		$remaining = 0;
		if ( WC()->cart ) {
			$remaining = (float) WC()->cart->get_total( 'edit' );
			// Si este filtro corre después de reduce_payable_total, el total ya está rebajado;
			// usamos un recálculo desde session only (los applied amounts se fijan dentro de reduce).
		}
		foreach ( self::session_codes() as $code ) {
			$bono = WHBR_DB::get_by_code( $code );
			if ( ! $bono || 'anulado' === $bono->status || WHBR_Bonos::is_expired( $bono ) ) {
				continue;
			}
			$balance = (float) $bono->balance;
			if ( $balance <= 0 ) {
				continue;
			}
			$rows[] = array(
				'code'    => $bono->code,
				'balance' => $balance,
				'applied' => 0,
			);
		}
		return $rows;
	}

	/**
	 * Baja el total a pagar sin tocar subtotal ni impuestos.
	 * El bono cubre productos + IVA + envío, como una forma de pago.
	 */
	public static function reduce_payable_total( $cart ) {
		if ( ! $cart || ( is_admin() && ! wp_doing_ajax() ) ) {
			return;
		}
		if ( did_action( 'woocommerce_after_calculate_totals' ) > 1 && doing_action( 'woocommerce_after_calculate_totals' ) ) {
			// Evitar bucles si calculate_totals se reentra; el total se setea una vez por pasada.
		}
		$original = (float) $cart->get_total( 'edit' );
		$left     = $original;
		$applied  = array();
		foreach ( self::session_codes() as $code ) {
			$bono = WHBR_DB::get_by_code( $code );
			if ( ! $bono || 'anulado' === $bono->status || WHBR_Bonos::is_expired( $bono ) || (float) $bono->balance <= 0 ) {
				continue;
			}
			$use = min( (float) $bono->balance, $left );
			if ( $use <= 0 ) {
				continue;
			}
			$applied[] = array(
				'code'    => $bono->code,
				'balance' => (float) $bono->balance,
				'applied' => WHBR_Bonos::money( $use ),
			);
			$left     -= $use;
		}
		$cart->whbr_payment_applied  = $applied;
		$cart->whbr_original_total   = $original;
		if ( $applied ) {
			$cart->set_total( max( 0, WHBR_Bonos::money( $left ) ) );
		}
	}

	public static function current_applied_from_cart() {
		if ( WC()->cart && ! empty( WC()->cart->whbr_payment_applied ) ) {
			return WC()->cart->whbr_payment_applied;
		}
		// Recalcular si aún no corrió el hook de totales.
		$original = WC()->cart ? (float) WC()->cart->get_total( 'edit' ) : 0;
		$left     = $original;
		$applied  = array();
		foreach ( self::session_codes() as $code ) {
			$bono = WHBR_DB::get_by_code( $code );
			if ( ! $bono || (float) $bono->balance <= 0 ) {
				continue;
			}
			$use = min( (float) $bono->balance, $left );
			if ( $use <= 0 ) {
				continue;
			}
			$applied[] = array( 'code' => $bono->code, 'balance' => (float) $bono->balance, 'applied' => WHBR_Bonos::money( $use ) );
			$left     -= $use;
		}
		return $applied;
	}

	/** Guarda los pagos del bono en el pedido (para facturar como forma de pago, no descuento). */
	public static function save_on_order( $order ) {
		if ( ! $order instanceof WC_Order ) {
			return;
		}
		$applied = self::current_applied_from_cart();
		if ( ! $applied ) {
			return;
		}
		$original = isset( WC()->cart->whbr_original_total ) ? (float) WC()->cart->whbr_original_total : ( (float) $order->get_total() + array_sum( wp_list_pluck( $applied, 'applied' ) ) );
		$order->update_meta_data( self::ORDER_META, $applied );
		$order->update_meta_data( self::ORIG_TOTAL, WHBR_Bonos::money( $original ) );
		$parts = array();
		foreach ( $applied as $row ) {
			$parts[] = $row['code'] . ' ' . wp_strip_all_tags( wc_price( $row['applied'] ) );
		}
		$order->add_order_note( 'Pagado con bono de regalo (forma de pago, no descuento): ' . implode( '; ', $parts ) . '. Total mercancía+IVA+envío: ' . wp_strip_all_tags( wc_price( $original ) ) . '. Pendiente de pasarela: ' . wp_strip_all_tags( wc_price( $order->get_total() ) ) . '.' );
	}

	public static function order_totals_row( $totals, $order ) {
		$applied = (array) $order->get_meta( self::ORDER_META );
		if ( ! $applied ) {
			return $totals;
		}
		$label = 'Bono de regalo';
		$value = '';
		foreach ( $applied as $row ) {
			$value .= esc_html( $row['code'] ) . ': ' . wc_price( $row['applied'] ) . '<br>';
		}
		$insert = array( 'whbr_payment' => array( 'label' => $label, 'value' => $value ) );
		// Colocar antes del total.
		if ( isset( $totals['order_total'] ) ) {
			$out = array();
			foreach ( $totals as $k => $v ) {
				if ( 'order_total' === $k ) {
					$out = array_merge( $out, $insert );
				}
				$out[ $k ] = $v;
			}
			return $out;
		}
		return array_merge( $totals, $insert );
	}

	public static function admin_box( $order ) {
		$applied = (array) $order->get_meta( self::ORDER_META );
		if ( ! $applied ) {
			return;
		}
		$orig = $order->get_meta( self::ORIG_TOTAL );
		echo '<div class="notice" style="padding:8px 12px;margin-top:8px"><strong>Bonos de regalo (forma de pago)</strong><ul style="margin:6px 0 0 16px">';
		foreach ( $applied as $row ) {
			echo '<li>' . esc_html( $row['code'] ) . ': ' . wp_kses_post( wc_price( $row['applied'] ) ) . '</li>';
		}
		echo '</ul>';
		if ( $orig ) {
			echo '<p>Total mercancía+IVA+envío: ' . wp_kses_post( wc_price( $orig ) ) . '. A facturar el bono como forma de pago, no como descuento.</p>';
		}
		echo '</div>';
	}
}
