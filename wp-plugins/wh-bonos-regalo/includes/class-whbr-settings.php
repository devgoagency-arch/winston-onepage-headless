<?php
defined( 'ABSPATH' ) || exit;

/**
 * Ajustes del plugin (opción whbr_settings).
 */
class WHBR_Settings {

	const OPTION = 'whbr_settings';

	public static function defaults() {
		return array(
			'validity_days' => 365,
			'min_amount'    => 100000,
			'max_amount'    => 2000000,
			'amount_step'   => 1000,
			'redeem_as_payment' => false,
			'product_ids'   => array( 27884, 49749 ),
			'shop_url'      => 'https://www.winstonandharrystore.com',
		);
	}

	public static function all() {
		$saved = get_option( self::OPTION, array() );
		return wp_parse_args( is_array( $saved ) ? $saved : array(), self::defaults() );
	}

	public static function get( $key ) {
		$all = self::all();
		return $all[ $key ] ?? null;
	}

	public static function update( array $values ) {
		$all = array_merge( self::all(), $values );
		update_option( self::OPTION, $all, false );
	}

	/** IDs de los productos bono (padres). */
	public static function product_ids() {
		return array_values( array_filter( array_map( 'absint', (array) self::get( 'product_ids' ) ) ) );
	}

	/** IDs de los productos bono y todas sus variaciones. */
	public static function product_and_variation_ids() {
		$ids = self::product_ids();
		foreach ( self::product_ids() as $pid ) {
			$children = get_posts( array(
				'post_type'      => 'product_variation',
				'post_parent'    => $pid,
				'post_status'    => 'any',
				'fields'         => 'ids',
				'posts_per_page' => -1,
			) );
			$ids = array_merge( $ids, array_map( 'absint', $children ) );
		}
		return array_values( array_unique( $ids ) );
	}
}
