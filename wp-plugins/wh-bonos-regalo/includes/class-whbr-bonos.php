<?php
defined( 'ABSPATH' ) || exit;

/**
 * Lógica central: emisión, anulación, redención y validación de bonos.
 *
 * Cada bono tiene un cupón shop_coupon (fixed_cart) cuyo monto = saldo del bono.
 * La tabla propia es la fuente de verdad; el cupón se sincroniza desde ella.
 */
class WHBR_Bonos {

	const PAID_STATUSES = array( 'processing', 'completed', 'addi-approved' );
	const VOID_STATUSES = array( 'cancelled', 'refunded', 'failed' );
	const META_REDEMPTIONS = '_whbr_redemptions';

	public static function init() {
		add_action( 'woocommerce_order_status_changed', array( __CLASS__, 'on_status_changed' ), 20, 4 );
		add_action( 'woocommerce_payment_complete', array( __CLASS__, 'on_payment_complete' ), 20, 1 );

		// Reserva del saldo al enviar el checkout (evita usar el mismo saldo en dos pedidos a la vez).
		add_action( 'woocommerce_checkout_order_processed', array( __CLASS__, 'on_checkout_processed' ), 20, 3 );
		add_action( 'woocommerce_store_api_checkout_order_processed', array( __CLASS__, 'on_store_api_checkout' ), 20, 1 );

		add_filter( 'woocommerce_coupon_is_valid', array( __CLASS__, 'validate_coupon' ), 20, 3 );
		add_filter( 'woocommerce_hidden_order_itemmeta', array( __CLASS__, 'hidden_item_meta' ) );
		add_action( 'edit_form_top', array( __CLASS__, 'coupon_edit_notice' ) );
	}

	/* ---------------------------------------------------------------------
	 * Utilidades
	 * ------------------------------------------------------------------- */

	public static function decimals() {
		return function_exists( 'wc_get_price_decimals' ) ? wc_get_price_decimals() : 0;
	}

	public static function money( $amount ) {
		return round( (float) $amount, self::decimals() );
	}

	public static function bogota() {
		return new DateTimeZone( 'America/Bogota' );
	}

	/** Fecha de vencimiento (UTC, Y-m-d H:i:s) = fin del día en Bogotá dentro de N días. */
	public static function expiry_from_days( $days ) {
		$d = new DateTime( 'now', self::bogota() );
		$d->modify( '+' . absint( $days ) . ' days' );
		$d->setTime( 23, 59, 59 );
		$d->setTimezone( new DateTimeZone( 'UTC' ) );
		return $d->format( 'Y-m-d H:i:s' );
	}

	/** Convierte una fecha Y-m-d (Bogotá) a fin del día en UTC. */
	public static function expiry_from_date( $ymd ) {
		$d = DateTime::createFromFormat( 'Y-m-d H:i:s', $ymd . ' 23:59:59', self::bogota() );
		if ( ! $d ) {
			return null;
		}
		$d->setTimezone( new DateTimeZone( 'UTC' ) );
		return $d->format( 'Y-m-d H:i:s' );
	}

	/** Muestra una fecha UTC en hora Bogotá. */
	public static function format_date( $utc, $format = 'd/m/Y' ) {
		if ( empty( $utc ) ) {
			return '—';
		}
		$d = new DateTime( $utc, new DateTimeZone( 'UTC' ) );
		$d->setTimezone( self::bogota() );
		return $d->format( $format );
	}

	public static function is_expired( $bono ) {
		return ! empty( $bono->expires_at ) && time() > strtotime( $bono->expires_at . ' UTC' );
	}

	/** Estado para mostrar (incluye "vencido", que no se guarda). */
	public static function display_status( $bono ) {
		if ( 'activo' === $bono->status && self::is_expired( $bono ) ) {
			return 'vencido';
		}
		return $bono->status;
	}

	public static function is_bono_product( $product ) {
		if ( ! $product instanceof WC_Product ) {
			$product = wc_get_product( $product );
		}
		if ( ! $product ) {
			return false;
		}
		$ids = WHBR_Settings::product_ids();
		return in_array( (int) $product->get_id(), $ids, true ) || in_array( (int) $product->get_parent_id(), $ids, true );
	}

	public static function is_bono_item( $item ) {
		if ( ! $item instanceof WC_Order_Item_Product ) {
			return false;
		}
		$ids = WHBR_Settings::product_ids();
		return in_array( (int) $item->get_product_id(), $ids, true );
	}

	/**
	 * Candado atómico con INSERT IGNORE sobre wp_options (no pasa por la caché de objetos).
	 */
	public static function lock( $key, $ttl = 120 ) {
		global $wpdb;
		$name = 'whbr_lock_' . $key;
		$now  = time();
		$ok   = $wpdb->query( $wpdb->prepare( "INSERT IGNORE INTO {$wpdb->options} (option_name, option_value, autoload) VALUES (%s, %s, 'no')", $name, $now ) );
		if ( $ok ) {
			return true;
		}
		$since = (int) $wpdb->get_var( $wpdb->prepare( "SELECT option_value FROM {$wpdb->options} WHERE option_name = %s", $name ) );
		if ( $since && ( $now - $since ) > $ttl ) {
			$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->options} WHERE option_name = %s", $name ) );
			return (bool) $wpdb->query( $wpdb->prepare( "INSERT IGNORE INTO {$wpdb->options} (option_name, option_value, autoload) VALUES (%s, %s, 'no')", $name, $now ) );
		}
		return false;
	}

	public static function unlock( $key ) {
		global $wpdb;
		$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->options} WHERE option_name = %s", 'whbr_lock_' . $key ) );
	}

	/** Sufijo aleatorio (sin caracteres ambiguos) para que el código no se pueda adivinar. */
	public static function random_suffix( $len = 8 ) {
		$alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
		$out      = '';
		for ( $i = 0; $i < $len; $i++ ) {
			$out .= $alphabet[ random_int( 0, strlen( $alphabet ) - 1 ) ];
		}
		return $out;
	}

	public static function build_code( $id ) {
		do {
			$code = sprintf( 'WH-BONO-%04d-%s', $id, self::random_suffix() );
		} while ( wc_get_coupon_id_by_code( $code ) );
		return $code;
	}

	/* ---------------------------------------------------------------------
	 * Creación y cupón
	 * ------------------------------------------------------------------- */

	/**
	 * Crea un bono y su cupón.
	 *
	 * @param array $args amount, buyer_name, buyer_email, order_id, order_item_id, unit_index, expires_at (UTC), source, note.
	 * @return object|WP_Error Fila del bono.
	 */
	public static function create_bono( array $args ) {
		$amount = self::money( $args['amount'] ?? 0 );
		if ( $amount <= 0 ) {
			return new WP_Error( 'whbr_amount', 'El monto del bono debe ser mayor que cero.' );
		}
		$expires = $args['expires_at'] ?? self::expiry_from_days( WHBR_Settings::get( 'validity_days' ) );
		$data    = array(
			'code'           => 'TMP-' . wp_generate_password( 12, false ),
			'order_id'       => absint( $args['order_id'] ?? 0 ),
			'buyer_name'     => sanitize_text_field( $args['buyer_name'] ?? '' ),
			'buyer_email'    => sanitize_email( $args['buyer_email'] ?? '' ),
			'amount_initial' => $amount,
			'balance'        => $amount,
			'expires_at'     => $expires,
			'status'         => 'activo',
			'source'         => sanitize_key( $args['source'] ?? 'pedido' ),
			'note'           => sanitize_textarea_field( $args['note'] ?? '' ),
		);
		if ( isset( $args['order_item_id'] ) ) {
			$data['order_item_id'] = absint( $args['order_item_id'] );
			$data['unit_index']    = absint( $args['unit_index'] ?? 0 );
		}
		$id = WHBR_DB::insert( $data );
		if ( ! $id ) {
			return new WP_Error( 'whbr_insert', 'No se pudo guardar el bono (posible duplicado).' );
		}
		$code = self::build_code( $id );
		WHBR_DB::update( $id, array( 'code' => $code ) );
		$bono      = WHBR_DB::get( $id );
		$coupon_id = self::sync_coupon( $bono );
		if ( is_wp_error( $coupon_id ) ) {
			WHBR_DB::update( $id, array( 'status' => 'anulado', 'note' => 'Error creando cupón: ' . $coupon_id->get_error_message() ) );
			return $coupon_id;
		}
		$label = 'manual' === $data['source'] ? 'Bono creado a mano' : 'Bono emitido por pedido #' . $data['order_id'];
		WHBR_DB::log( $id, 'emitido', $amount, $amount, $label . ( $data['note'] ? ' — ' . $data['note'] : '' ), $data['order_id'] );
		return WHBR_DB::get( $id );
	}

	/**
	 * Crea o actualiza el cupón WooCommerce del bono (monto = saldo, vencimiento).
	 *
	 * @return int|WP_Error ID del cupón.
	 */
	public static function sync_coupon( $bono ) {
		try {
			$coupon = $bono->coupon_id ? new WC_Coupon( (int) $bono->coupon_id ) : null;
			if ( ! $coupon || ! $coupon->get_id() ) {
				$coupon = new WC_Coupon();
				$coupon->set_code( $bono->code );
			}
			$coupon->set_discount_type( 'fixed_cart' );
			$coupon->set_amount( max( 0, (float) $bono->balance ) );
			$coupon->set_date_expires( $bono->expires_at ? strtotime( $bono->expires_at . ' UTC' ) : null );
			$coupon->set_individual_use( false );
			$coupon->set_usage_limit( 0 );
			$coupon->set_usage_limit_per_user( 0 );
			$coupon->set_free_shipping( false );
			$coupon->set_exclude_sale_items( false );
			// Sin exclusiones nativas: WooCommerce rechazaría el cupón entero si hay un bono en el carrito.
			// Los productos bono se excluyen del descuento con WHBR_Product::exclude_bono_items_from_coupons.
			$coupon->set_excluded_product_ids( array() );
			$coupon->set_description( 'Bono de regalo (plugin WH Bonos). No editar aquí: usar WooCommerce > Bonos.' );
			$coupon->update_meta_data( '_whbr_bono_id', (int) $bono->id );
			$coupon_id = $coupon->save();
		} catch ( Exception $e ) {
			return new WP_Error( 'whbr_coupon', $e->getMessage() );
		}
		if ( 'publish' !== get_post_status( $coupon_id ) ) {
			wp_update_post( array( 'ID' => $coupon_id, 'post_status' => 'publish' ) );
		}
		if ( (int) $bono->coupon_id !== (int) $coupon_id ) {
			WHBR_DB::update( $bono->id, array( 'coupon_id' => $coupon_id ) );
		}
		return (int) $coupon_id;
	}

	/* ---------------------------------------------------------------------
	 * Eventos de pedido
	 * ------------------------------------------------------------------- */

	public static function on_status_changed( $order_id, $from, $to, $order = null ) {
		$order = $order instanceof WC_Order ? $order : wc_get_order( $order_id );
		if ( ! $order ) {
			return;
		}
		if ( in_array( $to, self::PAID_STATUSES, true ) ) {
			self::issue_for_order( $order );
			self::redeem_for_order( $order );
		} elseif ( in_array( $to, self::VOID_STATUSES, true ) ) {
			self::void_for_order( $order, $to );
			self::restore_for_order( $order, $to );
		}
	}

	public static function on_payment_complete( $order_id ) {
		$order = wc_get_order( $order_id );
		if ( $order && $order->has_status( self::PAID_STATUSES ) ) {
			self::issue_for_order( $order );
			self::redeem_for_order( $order );
		}
	}

	public static function on_checkout_processed( $order_id, $posted = array(), $order = null ) {
		$order = $order instanceof WC_Order ? $order : wc_get_order( $order_id );
		if ( $order ) {
			self::redeem_for_order( $order );
		}
	}

	public static function on_store_api_checkout( $order ) {
		if ( $order instanceof WC_Order ) {
			self::redeem_for_order( $order );
		}
	}

	/**
	 * Emite un bono por cada unidad de producto bono pagada. Idempotente.
	 *
	 * @return array Bonos nuevos emitidos.
	 */
	public static function issue_for_order( WC_Order $order ) {
		$new      = array();
		$has_bono = false;
		foreach ( $order->get_items( 'line_item' ) as $item ) {
			if ( self::is_bono_item( $item ) ) {
				$has_bono = true;
				break;
			}
		}
		if ( ! $has_bono || ! self::lock( 'issue_' . $order->get_id() ) ) {
			return $new;
		}
		try {
			$validity = WHBR_Settings::get( 'validity_days' );
			$name     = trim( $order->get_billing_first_name() . ' ' . $order->get_billing_last_name() );
			foreach ( $order->get_items( 'line_item' ) as $item_id => $item ) {
				if ( ! self::is_bono_item( $item ) ) {
					continue;
				}
				$qty  = max( 1, (int) $item->get_quantity() );
				$paid = (float) $item->get_total() + (float) $item->get_total_tax();
				$unit = self::money( $paid / $qty );
				if ( $unit <= 0 ) {
					$order->add_order_note( 'Bonos: el ítem "' . $item->get_name() . '" tiene valor $0; no se generó bono.' );
					continue;
				}
				$codes   = array();
				$expires = '';
				for ( $u = 0; $u < $qty; $u++ ) {
					$existing = WHBR_DB::get_by_item_unit( $item_id, $u );
					if ( $existing ) {
						if ( 'anulado' === $existing->status && self::last_log_type( $existing->id ) === 'anulado_pedido' ) {
							self::set_status( $existing, $existing->balance > 0 ? 'activo' : 'agotado', 'reactivado', 'Pedido #' . $order->get_id() . ' volvió a estado pagado' );
						}
						$codes[] = $existing->code;
						$expires = $existing->expires_at;
						continue;
					}
					$bono = self::create_bono( array(
						'amount'        => $unit,
						'buyer_name'    => $name,
						'buyer_email'   => $order->get_billing_email(),
						'order_id'      => $order->get_id(),
						'order_item_id' => $item_id,
						'unit_index'    => $u,
						'expires_at'    => self::expiry_from_days( $validity ),
						'source'        => 'pedido',
					) );
					if ( is_wp_error( $bono ) ) {
						$order->add_order_note( 'Bonos: error al generar bono — ' . $bono->get_error_message() );
						continue;
					}
					$new[]   = $bono;
					$codes[] = $bono->code;
					$expires = $bono->expires_at;
				}
				if ( $codes ) {
					$item->update_meta_data( '_whbr_codes', implode( ', ', $codes ) );
					if ( $expires ) {
						// 1.2.0: vencimiento legible para la tarjeta imprimible del sitio.
						$item->update_meta_data( '_whbr_expires', self::format_date( $expires ) );
					}
					$item->save();
				}
			}
			if ( $new ) {
				$order->add_order_note( 'Bonos generados: ' . implode( ', ', wp_list_pluck( $new, 'code' ) ) . '.' );
				self::send_email( $new, $order );
			}
		} finally {
			self::unlock( 'issue_' . $order->get_id() );
		}
		return $new;
	}

	/** Anula los bonos emitidos por un pedido cancelado/reembolsado/fallido. */
	public static function void_for_order( WC_Order $order, $to = '' ) {
		foreach ( WHBR_DB::get_by_order( $order->get_id() ) as $bono ) {
			if ( 'pedido' !== $bono->source || 'anulado' === $bono->status ) {
				continue;
			}
			$used = self::money( $bono->amount_initial - $bono->balance );
			self::set_status( $bono, 'anulado', 'anulado_pedido', 'Pedido #' . $order->get_id() . ' pasó a ' . $to );
			$order->add_order_note( 'Bono ' . $bono->code . ' anulado porque el pedido pasó a ' . $to . '.'
				. ( $used > 0 ? ' OJO: ya se habían usado ' . wc_price( $used ) . ' de ese bono.' : '' ) );
		}
	}

	/**
	 * Descuenta del saldo lo usado en un pedido. Idempotente (meta _whbr_redemptions).
	 */
	public static function redeem_for_order( WC_Order $order ) {
		$coupon_items = $order->get_items( 'coupon' );
		$payments     = (array) $order->get_meta( '_whbr_payments' );
		if ( ! $coupon_items && ! $payments ) {
			return;
		}
		$lock = 'redeem_' . $order->get_id();
		if ( ! self::lock( $lock ) ) {
			return;
		}
		try {
			$applied = (array) $order->get_meta( self::META_REDEMPTIONS );
			$changed = false;
			foreach ( $coupon_items as $ci ) {
				$bono = WHBR_DB::get_by_code( $ci->get_code() );
				if ( ! $bono || isset( $applied[ $bono->code ] ) ) {
					continue;
				}
				$used = self::money( (float) $ci->get_discount() + (float) $ci->get_discount_tax() );
				if ( $used <= 0 ) {
					continue;
				}
				$bono    = WHBR_DB::get( $bono->id ); // Saldo fresco.
				$balance = self::money( $bono->balance );
				$deduct  = min( $used, $balance );
				$new     = self::money( $balance - $deduct );
				$status  = $bono->status;
				if ( $new <= 0 && 'activo' === $status ) {
					$status = 'agotado';
				}
				WHBR_DB::update( $bono->id, array( 'balance' => $new, 'status' => $status ) );
				$bono = WHBR_DB::get( $bono->id );
				self::sync_coupon( $bono );
				$note = 'Usado en pedido #' . $order->get_id();
				if ( $used > $deduct ) {
					$note .= ' — ALERTA: el pedido descontó ' . wc_price( $used ) . ' pero solo había ' . wc_price( $balance ) . ' de saldo.';
				}
				WHBR_DB::log( $bono->id, 'redimido', -$deduct, $new, wp_strip_all_tags( $note ), $order->get_id() );
				$applied[ $bono->code ] = $deduct;
				$changed                = true;
				$order->add_order_note( 'Bono ' . $bono->code . ': se descontaron ' . wc_price( $deduct ) . '. Saldo restante: ' . wc_price( $new ) . '.'
					. ( $used > $deduct ? ' ALERTA: faltó saldo por ' . wc_price( $used - $deduct ) . '.' : '' ) );
			}
			// Forma de pago (flag redeem_as_payment): descuenta lo guardado en _whbr_payments.
			$payments = (array) $order->get_meta( '_whbr_payments' );
			foreach ( $payments as $row ) {
				$code = isset( $row['code'] ) ? $row['code'] : '';
				$used = isset( $row['applied'] ) ? self::money( $row['applied'] ) : 0;
				$bono = $code ? WHBR_DB::get_by_code( $code ) : null;
				if ( ! $bono || isset( $applied[ $bono->code ] ) || $used <= 0 ) {
					continue;
				}
				$bono    = WHBR_DB::get( $bono->id );
				$balance = self::money( $bono->balance );
				$deduct  = min( $used, $balance );
				$new     = self::money( $balance - $deduct );
				$status  = $bono->status;
				if ( $new <= 0 && 'activo' === $status ) {
					$status = 'agotado';
				}
				WHBR_DB::update( $bono->id, array( 'balance' => $new, 'status' => $status ) );
				self::sync_coupon( WHBR_DB::get( $bono->id ) );
				WHBR_DB::log( $bono->id, 'redimido', -$deduct, $new, 'Usado en pedido #' . $order->get_id() . ' (forma de pago)', $order->get_id() );
				$applied[ $bono->code ] = $deduct;
				$changed                = true;
				$order->add_order_note( 'Bono ' . $bono->code . ': se descontaron ' . wc_price( $deduct ) . ' como forma de pago. Saldo restante: ' . wc_price( $new ) . '.' );
			}
			if ( $changed ) {
				$order->update_meta_data( self::META_REDEMPTIONS, $applied );
				$order->save_meta_data();
			}
		} finally {
			self::unlock( $lock );
		}
	}

	/** Devuelve el saldo usado si el pedido se cancela, falla o se reembolsa. Idempotente. */
	public static function restore_for_order( WC_Order $order, $to = '' ) {
		$applied = (array) $order->get_meta( self::META_REDEMPTIONS );
		$applied = array_filter( $applied );
		if ( ! $applied ) {
			return;
		}
		$lock = 'redeem_' . $order->get_id();
		if ( ! self::lock( $lock ) ) {
			return;
		}
		try {
			foreach ( $applied as $code => $amount ) {
				$bono = WHBR_DB::get_by_code( $code );
				if ( ! $bono ) {
					continue;
				}
				$new    = self::money( $bono->balance + $amount );
				$status = ( 'agotado' === $bono->status && $new > 0 ) ? 'activo' : $bono->status;
				WHBR_DB::update( $bono->id, array( 'balance' => $new, 'status' => $status ) );
				self::sync_coupon( WHBR_DB::get( $bono->id ) );
				WHBR_DB::log( $bono->id, 'devuelto', $amount, $new, 'Pedido #' . $order->get_id() . ' pasó a ' . $to, $order->get_id() );
				$order->add_order_note( 'Bono ' . $code . ': se devolvieron ' . wc_price( $amount ) . ' al saldo (pedido ' . $to . '). Saldo: ' . wc_price( $new ) . '.' );
			}
			$order->delete_meta_data( self::META_REDEMPTIONS );
			$order->save_meta_data();
		} finally {
			self::unlock( $lock );
		}
	}

	/* ---------------------------------------------------------------------
	 * Acciones de administración
	 * ------------------------------------------------------------------- */

	public static function set_status( $bono, $status, $log_type, $note = '' ) {
		WHBR_DB::update( $bono->id, array( 'status' => $status ) );
		self::sync_coupon( WHBR_DB::get( $bono->id ) );
		WHBR_DB::log( $bono->id, $log_type, 0, $bono->balance, $note, (int) $bono->order_id );
	}

	public static function set_expiry( $bono, $expires_utc, $note = '' ) {
		WHBR_DB::update( $bono->id, array( 'expires_at' => $expires_utc ) );
		self::sync_coupon( WHBR_DB::get( $bono->id ) );
		WHBR_DB::log( $bono->id, 'vencimiento', 0, $bono->balance, 'Nuevo vencimiento: ' . self::format_date( $expires_utc ) . ( $note ? ' — ' . $note : '' ) );
	}

	public static function last_log_type( $bono_id ) {
		$log = WHBR_DB::get_log( $bono_id );
		$last = end( $log );
		return $last ? $last->type : '';
	}

	public static function send_email( array $bonos, $order = null ) {
		$mailer = WC()->mailer();
		$emails = $mailer->get_emails();
		if ( empty( $emails['WHBR_Email_Bono'] ) ) {
			return false;
		}
		return $emails['WHBR_Email_Bono']->trigger( $bonos, $order );
	}

	/* ---------------------------------------------------------------------
	 * Validación del cupón
	 * ------------------------------------------------------------------- */

	public static function validate_coupon( $valid, $coupon, $discounts = null ) {
		if ( ! $valid || ! $coupon instanceof WC_Coupon ) {
			return $valid;
		}
		$bono = $coupon->get_id() ? WHBR_DB::get_by_coupon( $coupon->get_id() ) : null;
		if ( ! $bono ) {
			return $valid;
		}
		if ( 'anulado' === $bono->status ) {
			throw new Exception( 'Este bono fue anulado. Escríbenos si crees que es un error.', 100 );
		}
		if ( 'agotado' === $bono->status || (float) $bono->balance <= 0 ) {
			throw new Exception( 'Este bono ya no tiene saldo.', 100 );
		}
		if ( self::is_expired( $bono ) ) {
			throw new Exception( 'Este bono venció el ' . self::format_date( $bono->expires_at ) . '.', 100 );
		}
		if ( $discounts instanceof WC_Discounts ) {
			$items     = $discounts->get_items();
			$has_other = false;
			foreach ( $items as $item ) {
				if ( ! empty( $item->product ) && ! self::is_bono_product( $item->product ) ) {
					$has_other = true;
					break;
				}
			}
			if ( $items && ! $has_other ) {
				throw new Exception( 'Un bono de regalo no se puede usar para comprar otro bono.', 100 );
			}
		}
		return $valid;
	}


	/** El código no debe verse en el pedido ni en /gracias; el cliente lo recibe por correo. */
	public static function hidden_item_meta( $hidden ) {
		$hidden[] = '_whbr_codes';
		$hidden[] = '_whbr_expires';
		$hidden[] = 'Código del bono';
		return $hidden;
	}

	public static function coupon_edit_notice( $post ) {
		if ( $post && 'shop_coupon' === $post->post_type && get_post_meta( $post->ID, '_whbr_bono_id', true ) ) {
			echo '<div class="notice notice-warning"><p><strong>Este cupón es un bono de regalo.</strong> Su monto es el saldo del bono y lo maneja el plugin. No lo edites aquí: usa <a href="' . esc_url( admin_url( 'admin.php?page=whbr-bonos' ) ) . '">WooCommerce &gt; Bonos</a>.</p></div>';
		}
	}

	/* ---------------------------------------------------------------------
	 * Activación / desactivación
	 * ------------------------------------------------------------------- */

	public static function on_activate() {
		WHBR_DB::install();
		if ( ! get_option( WHBR_Settings::OPTION ) ) {
			update_option( WHBR_Settings::OPTION, WHBR_Settings::defaults(), false );
		}
		self::set_coupons_status( 'publish' );
	}

	/**
	 * Al desactivar el plugin los cupones de bono pasan a borrador: sin el plugin
	 * nadie descontaría el saldo y el cupón se podría usar varias veces.
	 */
	public static function on_deactivate() {
		self::set_coupons_status( 'draft' );
	}

	public static function set_coupons_status( $status ) {
		global $wpdb;
		$table = WHBR_DB::table();
		if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $table ) ) !== $table ) {
			return;
		}
		$ids = $wpdb->get_col( "SELECT coupon_id FROM {$table} WHERE coupon_id > 0" );
		foreach ( $ids as $id ) {
			if ( get_post_type( $id ) === 'shop_coupon' && get_post_status( $id ) !== $status ) {
				wp_update_post( array( 'ID' => (int) $id, 'post_status' => $status ) );
			}
		}
	}
}
