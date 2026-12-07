<?php
defined( 'ABSPATH' ) || exit;

/**
 * Pantalla WooCommerce > Bonos.
 */
class WHBR_Admin {

	const PAGE = 'whbr-bonos';
	const CAP  = 'manage_woocommerce';

	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ), 60 );
		add_action( 'admin_post_whbr_action', array( __CLASS__, 'handle_action' ) );
	}

	public static function menu() {
		add_submenu_page( 'woocommerce', 'Bonos de regalo', 'Bonos', self::CAP, self::PAGE, array( __CLASS__, 'render' ) );
	}

	private static function url( $args = array() ) {
		return add_query_arg( array_merge( array( 'page' => self::PAGE ), $args ), admin_url( 'admin.php' ) );
	}

	private static function status_label( $status ) {
		$labels = array(
			'activo'  => 'Activo',
			'agotado' => 'Agotado',
			'anulado' => 'Anulado',
			'vencido' => 'Vencido',
		);
		return $labels[ $status ] ?? $status;
	}

	private static function log_label( $type ) {
		$labels = array(
			'emitido'        => 'Emitido',
			'redimido'       => 'Usado',
			'devuelto'       => 'Saldo devuelto',
			'anulado_pedido' => 'Anulado (pedido cancelado/reembolsado)',
			'anulado'        => 'Anulado a mano',
			'reactivado'     => 'Reactivado',
			'vencimiento'    => 'Vencimiento cambiado',
			'correo'         => 'Correo enviado',
			'correo_error'   => 'Error de correo',
		);
		return $labels[ $type ] ?? $type;
	}

	public static function render() {
		if ( ! current_user_can( self::CAP ) ) {
			wp_die( 'Sin permiso.' );
		}
		echo '<div class="wrap"><h1 class="wp-heading-inline">Bonos de regalo</h1> ';
		echo '<a class="page-title-action" href="' . esc_url( self::url( array( 'view' => 'nuevo' ) ) ) . '">Crear bono manual</a> ';
		echo '<a class="page-title-action" href="' . esc_url( self::url( array( 'view' => 'ajustes' ) ) ) . '">Ajustes</a>';
		echo '<hr class="wp-header-end">';

		if ( ! empty( $_GET['whbr_msg'] ) ) { // phpcs:ignore
			$type = ( isset( $_GET['whbr_err'] ) ) ? 'error' : 'success'; // phpcs:ignore
			echo '<div class="notice notice-' . esc_attr( $type ) . ' is-dismissible"><p>' . esc_html( wp_unslash( $_GET['whbr_msg'] ) ) . '</p></div>'; // phpcs:ignore
		}

		$view = isset( $_GET['view'] ) ? sanitize_key( $_GET['view'] ) : ''; // phpcs:ignore
		if ( 'nuevo' === $view ) {
			self::render_new();
		} elseif ( 'ajustes' === $view ) {
			self::render_settings();
		} elseif ( ! empty( $_GET['bono'] ) ) { // phpcs:ignore
			self::render_detail( absint( $_GET['bono'] ) ); // phpcs:ignore
		} else {
			self::render_list();
		}
		echo '</div>';
	}

	private static function render_list() {
		$search = isset( $_GET['s'] ) ? sanitize_text_field( wp_unslash( $_GET['s'] ) ) : ''; // phpcs:ignore
		$status = isset( $_GET['estado'] ) ? sanitize_key( $_GET['estado'] ) : ''; // phpcs:ignore
		$paged  = max( 1, absint( $_GET['paged'] ?? 1 ) ); // phpcs:ignore
		$per    = 50;
		list( $rows, $total ) = WHBR_DB::query( $search, $status, $per, ( $paged - 1 ) * $per );

		echo '<form method="get" style="margin:12px 0;"><input type="hidden" name="page" value="' . esc_attr( self::PAGE ) . '">';
		echo '<input type="search" name="s" value="' . esc_attr( $search ) . '" placeholder="Código, correo, nombre o # pedido"> ';
		echo '<select name="estado"><option value="">Todos los estados</option>';
		foreach ( array( 'activo', 'agotado', 'anulado' ) as $s ) {
			echo '<option value="' . esc_attr( $s ) . '"' . selected( $status, $s, false ) . '>' . esc_html( self::status_label( $s ) ) . '</option>';
		}
		echo '</select> <button class="button">Filtrar</button></form>';

		echo '<table class="widefat striped"><thead><tr><th>Código</th><th>Pedido</th><th>Comprador</th><th>Monto inicial</th><th>Saldo</th><th>Vence</th><th>Estado</th><th>Origen</th></tr></thead><tbody>';
		if ( ! $rows ) {
			echo '<tr><td colspan="8">No hay bonos todavía.</td></tr>';
		}
		foreach ( $rows as $b ) {
			$order_link = $b->order_id ? '<a href="' . esc_url( admin_url( 'post.php?post=' . (int) $b->order_id . '&action=edit' ) ) . '">#' . (int) $b->order_id . '</a>' : '—';
			echo '<tr>';
			echo '<td><a href="' . esc_url( self::url( array( 'bono' => $b->id ) ) ) . '"><strong>' . esc_html( $b->code ) . '</strong></a></td>';
			echo '<td>' . $order_link . '</td>'; // phpcs:ignore
			echo '<td>' . esc_html( $b->buyer_name ) . '<br><small>' . esc_html( $b->buyer_email ) . '</small></td>';
			echo '<td>' . wp_kses_post( wc_price( $b->amount_initial ) ) . '</td>';
			echo '<td>' . wp_kses_post( wc_price( $b->balance ) ) . '</td>';
			echo '<td>' . esc_html( WHBR_Bonos::format_date( $b->expires_at ) ) . '</td>';
			echo '<td>' . esc_html( self::status_label( WHBR_Bonos::display_status( $b ) ) ) . '</td>';
			echo '<td>' . esc_html( 'manual' === $b->source ? 'Manual' : 'Pedido' ) . '</td>';
			echo '</tr>';
		}
		echo '</tbody></table>';
		$pages = (int) ceil( $total / $per );
		if ( $pages > 1 ) {
			echo '<p>';
			for ( $i = 1; $i <= $pages; $i++ ) {
				echo $i === $paged ? '<strong>' . (int) $i . '</strong> ' : '<a href="' . esc_url( self::url( array( 'paged' => $i, 's' => $search, 'estado' => $status ) ) ) . '">' . (int) $i . '</a> ';
			}
			echo '</p>';
		}
		echo '<p><small>Fechas en hora Bogotá. Total: ' . (int) $total . ' bono(s).</small></p>';
	}

	private static function action_form_open( $action, $bono_id = 0 ) {
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
		echo '<input type="hidden" name="action" value="whbr_action"><input type="hidden" name="whbr_do" value="' . esc_attr( $action ) . '">';
		echo '<input type="hidden" name="bono" value="' . (int) $bono_id . '">';
		wp_nonce_field( 'whbr_' . $action . '_' . $bono_id );
	}

	private static function render_detail( $id ) {
		$b = WHBR_DB::get( $id );
		if ( ! $b ) {
			echo '<p>Bono no encontrado.</p>';
			return;
		}
		echo '<p><a href="' . esc_url( self::url() ) . '">&larr; Volver al listado</a></p>';
		echo '<h2>' . esc_html( $b->code ) . '</h2>';
		echo '<table class="form-table"><tbody>';
		$rows = array(
			'Estado'        => self::status_label( WHBR_Bonos::display_status( $b ) ),
			'Monto inicial' => wp_strip_all_tags( wc_price( $b->amount_initial ) ),
			'Saldo'         => wp_strip_all_tags( wc_price( $b->balance ) ),
			'Vence'         => WHBR_Bonos::format_date( $b->expires_at, 'd/m/Y H:i' ) . ' (hora Bogotá)',
			'Comprador'     => trim( $b->buyer_name . ' ' . $b->buyer_email ),
			'Pedido'        => $b->order_id ? '#' . $b->order_id : '— (manual)',
			'Creado'        => WHBR_Bonos::format_date( $b->created_at, 'd/m/Y H:i' ),
			'Nota'          => $b->note ?: '—',
		);
		foreach ( $rows as $k => $v ) {
			echo '<tr><th>' . esc_html( $k ) . '</th><td>' . esc_html( $v ) . '</td></tr>';
		}
		echo '</tbody></table>';

		echo '<h3>Acciones</h3><div style="display:flex;gap:24px;flex-wrap:wrap;align-items:flex-end;">';

		self::action_form_open( 'expiry', $b->id );
		$current = $b->expires_at ? WHBR_Bonos::format_date( $b->expires_at, 'Y-m-d' ) : '';
		echo '<label>Nuevo vencimiento<br><input type="date" name="expires" value="' . esc_attr( $current ) . '" required></label> ';
		echo '<input type="text" name="note" placeholder="Motivo (opcional)"> ';
		submit_button( 'Cambiar vencimiento', 'secondary', 'submit', false );
		echo '</form>';

		self::action_form_open( 'resend', $b->id );
		submit_button( 'Reenviar correo al comprador', 'secondary', 'submit', false );
		echo '</form>';

		if ( 'anulado' === $b->status ) {
			self::action_form_open( 'reactivate', $b->id );
			submit_button( 'Reactivar bono', 'secondary', 'submit', false );
		} else {
			self::action_form_open( 'void', $b->id );
			echo '<input type="text" name="note" placeholder="Motivo" required> ';
			submit_button( 'Anular bono', 'delete', 'submit', false, array( 'onclick' => "return confirm('¿Anular este bono? El cliente no podrá usarlo.');" ) );
		}
		echo '</form></div>';

		echo '<h3>Historial</h3><table class="widefat striped"><thead><tr><th>Fecha (Bogotá)</th><th>Movimiento</th><th>Monto</th><th>Saldo después</th><th>Pedido</th><th>Detalle</th><th>Usuario</th></tr></thead><tbody>';
		foreach ( WHBR_DB::get_log( $b->id ) as $l ) {
			$user = $l->user_id ? get_userdata( $l->user_id ) : null;
			echo '<tr><td>' . esc_html( WHBR_Bonos::format_date( $l->created_at, 'd/m/Y H:i' ) ) . '</td>';
			echo '<td>' . esc_html( self::log_label( $l->type ) ) . '</td>';
			echo '<td>' . ( 0.0 === (float) $l->amount ? '—' : wp_kses_post( wc_price( $l->amount ) ) ) . '</td>';
			echo '<td>' . wp_kses_post( wc_price( $l->balance_after ) ) . '</td>';
			echo '<td>' . ( $l->order_id ? '#' . (int) $l->order_id : '—' ) . '</td>';
			echo '<td>' . esc_html( $l->note ) . '</td>';
			echo '<td>' . esc_html( $user ? $user->display_name : 'Sistema' ) . '</td></tr>';
		}
		echo '</tbody></table>';
	}

	private static function render_new() {
		$days    = (int) WHBR_Settings::get( 'validity_days' );
		$default = WHBR_Bonos::format_date( WHBR_Bonos::expiry_from_days( $days ), 'Y-m-d' );
		echo '<p><a href="' . esc_url( self::url() ) . '">&larr; Volver al listado</a></p>';
		echo '<h2>Crear bono manual</h2><p>Úsalo para regalar un bono o para honrar un bono antiguo. Se crea con código consecutivo y su cupón.</p>';
		self::action_form_open( 'create', 0 );
		echo '<table class="form-table"><tbody>';
		echo '<tr><th><label for="whbr_amount">Monto (COP)</label></th><td><input id="whbr_amount" type="number" name="amount" min="1" step="1" required></td></tr>';
		echo '<tr><th><label for="whbr_name">Nombre del cliente</label></th><td><input id="whbr_name" type="text" name="buyer_name" class="regular-text"></td></tr>';
		echo '<tr><th><label for="whbr_email">Correo del cliente</label></th><td><input id="whbr_email" type="email" name="buyer_email" class="regular-text"></td></tr>';
		echo '<tr><th><label for="whbr_exp">Vence</label></th><td><input id="whbr_exp" type="date" name="expires" value="' . esc_attr( $default ) . '" required></td></tr>';
		echo '<tr><th><label for="whbr_note">Nota interna</label></th><td><input id="whbr_note" type="text" name="note" class="regular-text" placeholder="Ej: honra bono antiguo del pedido #59306"></td></tr>';
		echo '<tr><th>Correo</th><td><label><input type="checkbox" name="send_email" value="1"> Enviar el código al correo del cliente</label></td></tr>';
		echo '</tbody></table>';
		submit_button( 'Crear bono' );
		echo '</form>';
	}

	private static function render_settings() {
		$s = WHBR_Settings::all();
		echo '<p><a href="' . esc_url( self::url() ) . '">&larr; Volver al listado</a></p><h2>Ajustes</h2>';
		self::action_form_open( 'settings', 0 );
		echo '<table class="form-table"><tbody>';
		echo '<tr><th>Vigencia de bonos nuevos (días)</th><td><input type="number" name="validity_days" min="1" value="' . (int) $s['validity_days'] . '"> <p class="description">En Colombia el mínimo legal es 1 año (365 días).</p></td></tr>';
		echo '<tr><th>Monto libre mínimo</th><td><input type="number" name="min_amount" min="1" value="' . (int) $s['min_amount'] . '"></td></tr>';
		echo '<tr><th>Monto libre máximo</th><td><input type="number" name="max_amount" min="1" value="' . (int) $s['max_amount'] . '"></td></tr>';
		echo '<tr><th>URL de la tienda (para el correo)</th><td><input type="url" name="shop_url" class="regular-text" value="' . esc_attr( $s['shop_url'] ) . '"></td></tr>';
		echo '<tr><th>IDs de productos bono</th><td><input type="text" name="product_ids" value="' . esc_attr( implode( ',', (array) $s['product_ids'] ) ) . '"></td></tr>';
		echo '</tbody></table>';
		submit_button( 'Guardar ajustes' );
		echo '</form>';
	}

	public static function handle_action() {
		if ( ! current_user_can( self::CAP ) ) {
			wp_die( 'Sin permiso.' );
		}
		$do      = sanitize_key( $_POST['whbr_do'] ?? '' ); // phpcs:ignore
		$bono_id = absint( $_POST['bono'] ?? 0 ); // phpcs:ignore
		check_admin_referer( 'whbr_' . $do . '_' . $bono_id );
		$note = sanitize_text_field( wp_unslash( $_POST['note'] ?? '' ) );
		$back = $bono_id ? array( 'bono' => $bono_id ) : array();
		$msg  = '';
		$err  = false;

		switch ( $do ) {
			case 'create':
				$amount  = absint( $_POST['amount'] ?? 0 );
				$expires = WHBR_Bonos::expiry_from_date( sanitize_text_field( wp_unslash( $_POST['expires'] ?? '' ) ) );
				$bono    = WHBR_Bonos::create_bono( array(
					'amount'      => $amount,
					'buyer_name'  => wp_unslash( $_POST['buyer_name'] ?? '' ),
					'buyer_email' => wp_unslash( $_POST['buyer_email'] ?? '' ),
					'expires_at'  => $expires,
					'source'      => 'manual',
					'note'        => $note,
				) );
				if ( is_wp_error( $bono ) ) {
					$msg = $bono->get_error_message();
					$err = true;
					$back = array( 'view' => 'nuevo' );
				} else {
					$back = array( 'bono' => $bono->id );
					$msg  = 'Bono creado: ' . $bono->code;
					if ( ! empty( $_POST['send_email'] ) && $bono->buyer_email ) {
						$msg .= WHBR_Bonos::send_email( array( $bono ) ) ? ' (correo enviado)' : ' (no se pudo enviar el correo)';
					}
				}
				break;

			case 'expiry':
				$b       = WHBR_DB::get( $bono_id );
				$expires = WHBR_Bonos::expiry_from_date( sanitize_text_field( wp_unslash( $_POST['expires'] ?? '' ) ) );
				if ( $b && $expires ) {
					WHBR_Bonos::set_expiry( $b, $expires, $note );
					$msg = 'Vencimiento actualizado.';
				} else {
					$msg = 'Fecha no válida.';
					$err = true;
				}
				break;

			case 'void':
				$b = WHBR_DB::get( $bono_id );
				if ( $b ) {
					WHBR_Bonos::set_status( $b, 'anulado', 'anulado', $note );
					$msg = 'Bono anulado.';
				}
				break;

			case 'reactivate':
				$b = WHBR_DB::get( $bono_id );
				if ( $b ) {
					WHBR_Bonos::set_status( $b, (float) $b->balance > 0 ? 'activo' : 'agotado', 'reactivado', 'Reactivado a mano' );
					$msg = 'Bono reactivado.';
				}
				break;

			case 'resend':
				$b = WHBR_DB::get( $bono_id );
				if ( $b && $b->buyer_email ) {
					$order = $b->order_id ? wc_get_order( $b->order_id ) : null;
					$ok    = WHBR_Bonos::send_email( array( $b ), $order ?: null );
					$msg   = $ok ? 'Correo reenviado.' : 'No se pudo enviar el correo (revisa que el correo esté activo en Ajustes > Correos electrónicos).';
					$err   = ! $ok;
				} else {
					$msg = 'El bono no tiene correo de comprador.';
					$err = true;
				}
				break;

			case 'settings':
				WHBR_Settings::update( array(
					'validity_days' => max( 1, absint( $_POST['validity_days'] ?? 365 ) ),
					'min_amount'    => max( 1, absint( $_POST['min_amount'] ?? 100000 ) ),
					'max_amount'    => max( 1, absint( $_POST['max_amount'] ?? 750000 ) ),
					'shop_url'      => esc_url_raw( wp_unslash( $_POST['shop_url'] ?? '' ) ),
					'product_ids'   => array_values( array_filter( array_map( 'absint', explode( ',', sanitize_text_field( wp_unslash( $_POST['product_ids'] ?? '' ) ) ) ) ) ),
				) );
				$back = array( 'view' => 'ajustes' );
				$msg  = 'Ajustes guardados.';
				break;
		}

		$args = array_merge( $back, array( 'whbr_msg' => rawurlencode( $msg ) ) );
		if ( $err ) {
			$args['whbr_err'] = 1;
		}
		wp_safe_redirect( self::url( $args ) );
		exit;
	}
}
