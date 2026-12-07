<?php
defined( 'ABSPATH' ) || exit;

/**
 * Rutas REST públicas de solo lectura:
 * - GET /wp-json/whbr/v1/config  min, max y step del monto libre
 * - GET /wp-json/whbr/v1/check?code=  validez y saldo (con límite de intentos)
 *
 * No devuelven datos personales ni el código completo en errores.
 */
class WHBR_REST {

	const NS = 'whbr/v1';

	/** Si true, las consultas de listado de esta petición REST no deben incluir productos bono. */
	private static $exclude_from_listing = false;

	public static function init() {
		add_action( 'rest_api_init', array( __CLASS__, 'register' ) );
		add_filter( 'rest_endpoints', array( __CLASS__, 'register_store_api_amount_arg' ) );
		// La Store API y wc/v3, sin catalog_visibility, listan productos hidden. Astro busca y
		// lista por categoría así, así que los sacamos de esos listados (siguen disponibles por ID o slug).
		add_filter( 'rest_request_before_callbacks', array( __CLASS__, 'maybe_exclude_from_listing' ), 10, 3 );
		add_action( 'pre_get_posts', array( __CLASS__, 'exclude_bono_from_listing_query' ), 20 );
		add_filter( 'woocommerce_rest_product_object_query', array( __CLASS__, 'exclude_bono_from_wc_query' ), 20, 2 );
	}

	/**
	 * ¿Es un listado (búsqueda o categoría) y no una consulta directa por slug, include o ID?
	 */
	private static function is_listing_request( $request ) {
		if ( ! $request instanceof WP_REST_Request ) {
			return false;
		}
		if ( 'GET' !== $request->get_method() ) {
			return false;
		}
		$route = $request->get_route();
		// Solo colecciones /products, no /products/123.
		if ( ! preg_match( '#^/wc/(store(?:/v[0-9]+)?|v[0-9]+)/products/?$#', $route ) ) {
			return false;
		}
		if ( $request->get_param( 'slug' ) ) {
			return false;
		}
		$include = $request->get_param( 'include' );
		if ( ! empty( $include ) ) {
			return false;
		}
		$vis = $request->get_param( 'catalog_visibility' );
		if ( in_array( $vis, array( 'hidden', 'any' ), true ) ) {
			return false;
		}
		return true;
	}

	public static function maybe_exclude_from_listing( $response, $handler, $request ) {
		self::$exclude_from_listing = self::is_listing_request( $request );
		return $response;
	}

	private static function listing_exclude_ids() {
		return class_exists( 'WHBR_Settings' ) ? WHBR_Settings::product_ids() : array( 27884, 49749 );
	}

	public static function exclude_bono_from_listing_query( $query ) {
		if ( ! self::$exclude_from_listing || ! $query instanceof WP_Query ) {
			return;
		}
		$types = (array) $query->get( 'post_type' );
		if ( $types && ! in_array( 'product', $types, true ) && ! in_array( 'any', $types, true ) ) {
			return;
		}
		$ids    = array_map( 'intval', self::listing_exclude_ids() );
		$not_in = array_map( 'intval', (array) $query->get( 'post__not_in' ) );
		$query->set( 'post__not_in', array_values( array_unique( array_merge( $not_in, $ids ) ) ) );
	}

	public static function exclude_bono_from_wc_query( $args, $request ) {
		if ( ! self::is_listing_request( $request ) ) {
			return $args;
		}
		$ids    = array_map( 'intval', self::listing_exclude_ids() );
		$not_in = array_map( 'intval', (array) ( $args['post__not_in'] ?? array() ) );
		$args['post__not_in'] = array_values( array_unique( array_merge( $not_in, $ids ) ) );
		return $args;
	}

	public static function register() {
		register_rest_route( self::NS, '/config', array(
			'methods'             => 'GET',
			'callback'            => array( __CLASS__, 'config' ),
			'permission_callback' => '__return_true',
		) );
		register_rest_route( self::NS, '/check', array(
			'methods'             => 'GET',
			'callback'            => array( __CLASS__, 'check' ),
			'permission_callback' => '__return_true',
			'args'                => array(
				'code' => array(
					'type'              => 'string',
					'required'          => true,
					'sanitize_callback' => 'sanitize_text_field',
				),
			),
		) );
	}

	/** Min, max y paso para el selector "Otra cantidad". Sin auth. */
	public static function config() {
		$custom_id = 0;
		foreach ( WHBR_Settings::product_and_variation_ids() as $id ) {
			if ( class_exists( 'WHBR_Product' ) && WHBR_Product::is_custom_amount_variation( $id ) ) {
				$product = wc_get_product( $id );
				if ( $product && 'publish' === $product->get_status() ) {
					$custom_id = (int) $id;
					break;
				}
				if ( ! $custom_id ) {
					$custom_id = (int) $id;
				}
			}
		}
		return rest_ensure_response( array(
			'min_amount'           => (int) WHBR_Settings::get( 'min_amount' ),
			'max_amount'           => (int) WHBR_Settings::get( 'max_amount' ),
			'step'                 => (int) ( WHBR_Settings::get( 'amount_step' ) ?: 1000 ),
			'currency'             => 'COP',
			'custom_variation_id'  => $custom_id,
			'redeem_as_payment'    => (bool) WHBR_Settings::get( 'redeem_as_payment' ),
		) );
	}

	/**
	 * Consulta de un código. Límite: 10 intentos / 15 min por IP.
	 * El front no debe usar wc/v3/coupons: esa ruta no pasa por woocommerce_coupon_is_valid.
	 */
	public static function check( WP_REST_Request $request ) {
		if ( ! self::rate_allow() ) {
			return new WP_Error( 'whbr_rate', 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.', array( 'status' => 429 ) );
		}

		$code = strtoupper( trim( (string) $request->get_param( 'code' ) ) );
		$bono = $code ? WHBR_DB::get_by_code( $code ) : null;
		if ( ! $bono ) {
			return rest_ensure_response( array(
				'valid' => false,
				'reason' => 'invalid',
				'message' => 'Este código no es válido.',
			) );
		}
		if ( 'anulado' === $bono->status ) {
			return rest_ensure_response( array(
				'valid' => false,
				'reason' => 'void',
				'message' => 'Este bono fue anulado.',
			) );
		}
		if ( 'agotado' === $bono->status || (float) $bono->balance <= 0 ) {
			return rest_ensure_response( array(
				'valid' => false,
				'reason' => 'empty',
				'message' => 'Este bono ya no tiene saldo.',
			) );
		}
		if ( WHBR_Bonos::is_expired( $bono ) ) {
			return rest_ensure_response( array(
				'valid' => false,
				'reason' => 'expired',
				'message' => 'Este bono venció el ' . WHBR_Bonos::format_date( $bono->expires_at ) . '.',
			) );
		}

		return rest_ensure_response( array(
			'valid'      => true,
			'balance'    => (int) round( (float) $bono->balance ),
			'currency'   => 'COP',
			'expires_at' => WHBR_Bonos::format_date( $bono->expires_at, 'Y-m-d' ),
		) );
	}

	private static function rate_allow() {
		$ip  = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '0';
		$key = 'whbr_check_' . md5( $ip );
		$n   = (int) get_transient( $key );
		if ( $n >= 10 ) {
			return false;
		}
		set_transient( $key, $n + 1, 15 * MINUTE_IN_SECONDS );
		return true;
	}

	/**
	 * Declara whbr_amount en POST /wc/store/v1/cart/add-item (y /wc/store/cart/add-item)
	 * para que la Store API no lo ignore.
	 */
	public static function register_store_api_amount_arg( $endpoints ) {
		$arg = array(
			'description'       => 'Monto libre del bono de regalo (COP). Obligatorio si la variación es "Otra cantidad".',
			'type'              => 'integer',
			'required'          => false,
			'sanitize_callback' => 'absint',
		);
		foreach ( $endpoints as $route => &$handlers ) {
			if ( ! is_string( $route ) || ! preg_match( '#/cart/add-item/?$#', $route ) ) {
				continue;
			}
			if ( false === strpos( $route, 'wc/store' ) ) {
				continue;
			}
			foreach ( $handlers as $i => $handler ) {
				if ( ! is_array( $handler ) || empty( $handler['methods'] ) ) {
					continue;
				}
				if ( ! isset( $handlers[ $i ]['args'] ) || ! is_array( $handlers[ $i ]['args'] ) ) {
					$handlers[ $i ]['args'] = array();
				}
				$handlers[ $i ]['args']['whbr_amount'] = $arg;
			}
		}
		return $endpoints;
	}
}
