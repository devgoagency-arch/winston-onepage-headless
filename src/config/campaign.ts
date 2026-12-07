import { BLACK_DAYS_START, BLACK_DAYS_END } from '../lib/blackDays';

export const CAMPANA_DIA_PADRE = {
  activa: false,
  fecha_fin: '2026-06-22',
};

export const CAMPANA_BLACK_DAYS = {
  activa: true,
  fecha_inicio: BLACK_DAYS_START,
  fecha_fin: BLACK_DAYS_END,
};

// Lista de regalos de Navidad: cintillo y hero de la home llevan a /regalos-para-hombre en estas fechas (hora Bogotá).
export const CAMPANA_NAVIDAD = {
  activa: true,
  fecha_inicio: '2026-12-01T00:00:00-05:00',
  fecha_fin: '2026-12-24T23:59:59-05:00',
};
