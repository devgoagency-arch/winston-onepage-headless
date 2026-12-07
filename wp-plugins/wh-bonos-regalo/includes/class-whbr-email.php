<?php
defined( 'ABSPATH' ) || exit;

/**
 * Correo al comprador con el/los código(s) del bono.
 * Se puede activar/desactivar y editar en WooCommerce > Ajustes > Correos electrónicos.
 */
class WHBR_Email_Bono extends WC_Email {

	/** @var array Bonos a enviar. */
	public $bonos = array();

	public function __construct() {
		$this->id             = 'whbr_bono_regalo';
		$this->customer_email = true;
		$this->title          = 'Bono de regalo (Winston & Harry)';
		$this->description    = 'Se envía al comprador cuando se genera un bono de regalo (pedido pagado o bono creado a mano).';
		$this->template_html  = 'emails/bono-regalo.php';
		$this->template_plain = 'emails/plain/bono-regalo.php';
		$this->template_base  = WHBR_DIR . 'templates/';
		$this->placeholders   = array( '{order_number}' => '' );
		parent::__construct();
	}

	public function get_default_subject() {
		return 'Tu bono de regalo de {site_title}';
	}

	public function get_default_heading() {
		return 'Tu bono de regalo';
	}

	/**
	 * @param array         $bonos Filas de bonos.
	 * @param WC_Order|null $order Pedido (null si es manual).
	 */
	public function trigger( $bonos, $order = null ) {
		$this->setup_locale();
		$this->bonos  = array_values( (array) $bonos );
		$this->object = $order instanceof WC_Order ? $order : null;
		$first        = $this->bonos[0] ?? null;
		if ( $this->object ) {
			$this->recipient                        = $this->object->get_billing_email();
			$this->placeholders['{order_number}'] = $this->object->get_order_number();
		} elseif ( $first ) {
			$this->recipient = $first->buyer_email;
		}
		$sent = false;
		if ( $this->is_enabled() && $this->get_recipient() && $this->bonos ) {
			$sent = $this->send( $this->get_recipient(), $this->get_subject(), $this->get_content(), $this->get_headers(), $this->get_attachments() );
			foreach ( $this->bonos as $b ) {
				WHBR_DB::log( $b->id, $sent ? 'correo' : 'correo_error', 0, $b->balance, $sent ? 'Correo enviado al comprador' : 'No se pudo enviar el correo', (int) $b->order_id );
			}
		}
		$this->restore_locale();
		return $sent;
	}

	private function template_args( $plain ) {
		$first = $this->bonos[0] ?? null;
		return array(
			'order'              => $this->object,
			'bonos'              => $this->bonos,
			'buyer_name'         => $first ? $first->buyer_name : '',
			'shop_url'           => WHBR_Settings::get( 'shop_url' ),
			'email_heading'      => $this->get_heading(),
			'additional_content' => $this->get_additional_content(),
			'sent_to_admin'      => false,
			'plain_text'         => $plain,
			'email'              => $this,
		);
	}

	public function get_content_html() {
		return wc_get_template_html( $this->template_html, $this->template_args( false ), '', $this->template_base );
	}

	public function get_content_plain() {
		return wc_get_template_html( $this->template_plain, $this->template_args( true ), '', $this->template_base );
	}

	public function get_default_additional_content() {
		return '¿Dudas? Responde este correo y te ayudamos.';
	}
}
