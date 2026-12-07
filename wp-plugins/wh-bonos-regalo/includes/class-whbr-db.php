<?php
defined( 'ABSPATH' ) || exit;

/**
 * Tablas propias: {prefix}wh_bonos y {prefix}wh_bonos_log.
 * Fechas guardadas en UTC.
 */
class WHBR_DB {

	public static function table() {
		global $wpdb;
		return $wpdb->prefix . 'wh_bonos';
	}

	public static function log_table() {
		global $wpdb;
		return $wpdb->prefix . 'wh_bonos_log';
	}

	public static function maybe_install() {
		if ( get_option( 'whbr_db_version' ) === WHBR_DB_VERSION ) {
			return;
		}
		self::install();
	}

	public static function install() {
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		$charset = $wpdb->get_charset_collate();
		$t       = self::table();
		$l       = self::log_table();

		dbDelta( "CREATE TABLE {$t} (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			code varchar(40) NOT NULL DEFAULT '',
			coupon_id bigint(20) unsigned NOT NULL DEFAULT 0,
			order_id bigint(20) unsigned NOT NULL DEFAULT 0,
			order_item_id bigint(20) unsigned DEFAULT NULL,
			unit_index int(10) unsigned DEFAULT NULL,
			buyer_name varchar(200) NOT NULL DEFAULT '',
			buyer_email varchar(200) NOT NULL DEFAULT '',
			amount_initial decimal(19,4) NOT NULL DEFAULT 0,
			balance decimal(19,4) NOT NULL DEFAULT 0,
			expires_at datetime DEFAULT NULL,
			status varchar(20) NOT NULL DEFAULT 'activo',
			source varchar(20) NOT NULL DEFAULT 'pedido',
			note text NULL,
			created_at datetime NOT NULL,
			updated_at datetime NOT NULL,
			PRIMARY KEY  (id),
			KEY code (code),
			KEY coupon_id (coupon_id),
			KEY order_id (order_id),
			UNIQUE KEY item_unit (order_item_id,unit_index)
		) {$charset};" );

		dbDelta( "CREATE TABLE {$l} (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			bono_id bigint(20) unsigned NOT NULL,
			order_id bigint(20) unsigned NOT NULL DEFAULT 0,
			type varchar(30) NOT NULL DEFAULT '',
			amount decimal(19,4) NOT NULL DEFAULT 0,
			balance_after decimal(19,4) NOT NULL DEFAULT 0,
			note text NULL,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			created_at datetime NOT NULL,
			PRIMARY KEY  (id),
			KEY bono_id (bono_id),
			KEY order_id (order_id)
		) {$charset};" );

		update_option( 'whbr_db_version', WHBR_DB_VERSION, false );
	}

	public static function now() {
		return gmdate( 'Y-m-d H:i:s' );
	}

	public static function get( $id ) {
		global $wpdb;
		return $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM ' . self::table() . ' WHERE id = %d', $id ) );
	}

	public static function get_by_code( $code ) {
		global $wpdb;
		$code = strtoupper( trim( (string) $code ) );
		if ( '' === $code ) {
			return null;
		}
		return $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM ' . self::table() . ' WHERE code = %s', $code ) );
	}

	public static function get_by_coupon( $coupon_id ) {
		global $wpdb;
		return $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM ' . self::table() . ' WHERE coupon_id = %d', $coupon_id ) );
	}

	public static function get_by_order( $order_id ) {
		global $wpdb;
		return $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM ' . self::table() . ' WHERE order_id = %d ORDER BY id', $order_id ) );
	}

	public static function get_by_item_unit( $item_id, $unit ) {
		global $wpdb;
		return $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM ' . self::table() . ' WHERE order_item_id = %d AND unit_index = %d', $item_id, $unit ) );
	}

	public static function insert( array $data ) {
		global $wpdb;
		$now  = self::now();
		$data = array_merge( array( 'created_at' => $now, 'updated_at' => $now ), $data );
		$ok   = $wpdb->insert( self::table(), $data );
		return $ok ? (int) $wpdb->insert_id : 0;
	}

	public static function update( $id, array $data ) {
		global $wpdb;
		$data['updated_at'] = self::now();
		return false !== $wpdb->update( self::table(), $data, array( 'id' => $id ) );
	}

	public static function log( $bono_id, $type, $amount, $balance_after, $note = '', $order_id = 0 ) {
		global $wpdb;
		$wpdb->insert( self::log_table(), array(
			'bono_id'       => $bono_id,
			'order_id'      => $order_id,
			'type'          => $type,
			'amount'        => $amount,
			'balance_after' => $balance_after,
			'note'          => $note,
			'user_id'       => get_current_user_id(),
			'created_at'    => self::now(),
		) );
	}

	public static function get_log( $bono_id ) {
		global $wpdb;
		return $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM ' . self::log_table() . ' WHERE bono_id = %d ORDER BY id', $bono_id ) );
	}

	public static function query( $search = '', $status = '', $limit = 50, $offset = 0 ) {
		global $wpdb;
		$where = array( '1=1' );
		$args  = array();
		if ( '' !== $search ) {
			$like    = '%' . $wpdb->esc_like( $search ) . '%';
			$where[] = '(code LIKE %s OR buyer_email LIKE %s OR buyer_name LIKE %s OR order_id = %d)';
			array_push( $args, $like, $like, $like, absint( $search ) );
		}
		if ( '' !== $status ) {
			$where[] = 'status = %s';
			$args[]  = $status;
		}
		$sql_where = implode( ' AND ', $where );
		$count_sql = 'SELECT COUNT(*) FROM ' . self::table() . " WHERE {$sql_where}";
		$rows_sql  = 'SELECT * FROM ' . self::table() . " WHERE {$sql_where} ORDER BY id DESC LIMIT %d OFFSET %d";
		$total     = (int) ( $args ? $wpdb->get_var( $wpdb->prepare( $count_sql, $args ) ) : $wpdb->get_var( $count_sql ) );
		$rows      = $wpdb->get_results( $wpdb->prepare( $rows_sql, array_merge( $args, array( $limit, $offset ) ) ) );
		return array( $rows, $total );
	}
}
