export interface BioLinkItem {
  id: string;
  label: string;
  href: string;
  isStoreLink: boolean;
  utmCampaign?: string;
  utmContent?: string;
  external?: boolean;
}

export interface BioSocialItem {
  id: 'facebook' | 'instagram' | 'tiktok' | 'youtube' | 'email';
  label: string;
  href: string;
}

export const BIO_UTM_SOURCE = 'instagram';
export const BIO_UTM_MEDIUM = 'bio';
export const BIO_SUBTITLE = '100% Hechos a Mano 100% Colombianos';

export const BIO_LINKS: readonly BioLinkItem[] = [
  {
    id: 'regalos_navidad',
    label: 'Regalos de Navidad para Hombre',
    href: 'https://www.winstonandharrystore.com/regalos-para-hombre',
    isStoreLink: true,
    utmCampaign: 'navidad_2026',
    utmContent: 'regalos_navidad',
  },
  {
    id: '2x1_sueteres',
    label: '2x1 en Suéteres Tejidos Escalera',
    href: 'https://www.winstonandharrystore.com/2x1-sueter-tejido-escalera',
    isStoreLink: true,
    utmCampaign: 'navidad_2026',
    utmContent: '2x1_sueteres',
  },
  {
    id: 'envio_gratis',
    label: 'Compra Online con Envío GRATIS',
    href: 'https://www.winstonandharrystore.com/',
    isStoreLink: true,
    utmCampaign: 'evergreen',
    utmContent: 'envio_gratis',
  },
  {
    id: 'whatsapp',
    label: 'Contáctanos por WhatsApp',
    href: 'https://wa.link/kdb622',
    isStoreLink: false,
    external: true,
  },
  {
    id: 'sale',
    label: 'Sale · Últimas Piezas',
    href: 'https://www.winstonandharrystore.com/sale',
    isStoreLink: true,
    utmCampaign: 'evergreen',
    utmContent: 'sale',
  },
  {
    id: 'tiendas_bogota',
    label: 'Tiendas en Bogotá',
    href: 'https://www.winstonandharrystore.com/contacto',
    isStoreLink: true,
    utmCampaign: 'evergreen',
    utmContent: 'tiendas_bogota',
  },
];

export const BIO_SOCIALS: readonly BioSocialItem[] = [
  {
    id: 'facebook',
    label: 'Facebook',
    href: 'https://www.facebook.com/winstonandharrystore/',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    href: 'https://instagram.com/winstonandharrystore',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    href: 'https://tiktok.com/@winstonandharrystore',
  },
  {
    id: 'youtube',
    label: 'YouTube',
    href: 'https://www.youtube.com/@winstonandharrystore',
  },
  {
    id: 'email',
    label: 'Email',
    href: 'mailto:info@winstonandharrystore.com',
  },
];

/**
 * Construye la URL final de un enlace de /links.
 * Agrega UTM de bio (instagram/bio) únicamente a enlaces de la tienda.
 * Los enlaces externos (WhatsApp) y redes sociales quedan intactos.
 */
export function buildLinkUrl(item: BioLinkItem): string {
  if (!item.isStoreLink) {
    return item.href;
  }

  const url = new URL(item.href);
  url.searchParams.set('utm_source', BIO_UTM_SOURCE);
  url.searchParams.set('utm_medium', BIO_UTM_MEDIUM);
  if (item.utmCampaign) {
    url.searchParams.set('utm_campaign', item.utmCampaign);
  }
  if (item.utmContent) {
    url.searchParams.set('utm_content', item.utmContent);
  }
  return url.toString();
}
