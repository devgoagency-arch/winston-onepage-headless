import { useState, useEffect, useMemo } from 'react';
import { addGiftCardToCart } from '../store/cart';
import {
  DEFAULT_GIFT_CARD_CONFIG,
  GIFT_CARD_COVER,
  GIFT_CARD_CUSTOM_VARIATION_ID,
  formatCop,
  isCustomAmountVariation,
  validateCustomGiftCardAmount,
  type GiftCardConfig,
} from '../lib/giftCard';

const WHBR_CONFIG_URL = 'https://tienda.winstonandharrystore.com/wp-json/whbr/v1/config';

interface ProductVariation {
  id: number;
  price?: string;
  regular_price?: string;
  sale_price?: string;
  stock_status?: string;
  image?: { id: number; src: string; alt?: string } | null;
  attributes?: { name?: string; slug?: string; option?: string; value?: string }[];
}

interface GiftCardProduct {
  id: number;
  name: string;
  slug: string;
  description?: string;
  short_description?: string;
  price?: string;
  prices?: {
    price?: string;
    regular_price?: string;
    currency_code?: string;
    currency_minor_unit?: number;
  };
  images?: { id: number; src: string; alt?: string; name?: string }[];
  categories?: { id: number; name: string; slug: string }[];
  variations?: ProductVariation[];
}

interface FixedOption {
  variationId: number;
  amount: number;
  label: string;
}

interface Props {
  initialProduct: GiftCardProduct;
}

function formatThousands(digits: string): string {
  if (!digits) return '';
  const normalized = digits.replace(/^0+(?=\d)/, '');
  return normalized.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export default function GiftCardDetail({ initialProduct }: Props) {
  const [config, setConfig] = useState<GiftCardConfig>(DEFAULT_GIFT_CARD_CONFIG);
  const [selectedMode, setSelectedMode] = useState<'none' | 'fixed' | 'custom'>('none');
  const [selectedFixed, setSelectedFixed] = useState<FixedOption | null>(null);
  const [customInput, setCustomInput] = useState('');
  const [customTouched, setCustomTouched] = useState(false);

  // Refrescar configuración pública desde WordPress con fallback silencioso al config por defecto
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    fetch(WHBR_CONFIG_URL, { method: 'GET', signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || typeof data !== 'object') return;
        const min = Number(data.min_amount);
        const max = Number(data.max_amount);
        const step = Number(data.step);
        const customVarId = Number(data.custom_variation_id);
        setConfig({
          min_amount: Number.isFinite(min) && min > 0 ? min : DEFAULT_GIFT_CARD_CONFIG.min_amount,
          max_amount: Number.isFinite(max) && max >= (min || DEFAULT_GIFT_CARD_CONFIG.min_amount) ? max : DEFAULT_GIFT_CARD_CONFIG.max_amount,
          step: Number.isFinite(step) && step > 0 ? step : DEFAULT_GIFT_CARD_CONFIG.step,
          currency: typeof data.currency === 'string' && data.currency ? data.currency : DEFAULT_GIFT_CARD_CONFIG.currency,
          custom_variation_id: Number.isFinite(customVarId) && customVarId > 0 ? customVarId : GIFT_CARD_CUSTOM_VARIATION_ID,
          redeem_as_payment: Boolean(data.redeem_as_payment),
        });
      })
      .catch(() => {
        // Fallback silencioso: mantenemos DEFAULT_GIFT_CARD_CONFIG
      })
      .finally(() => {
        clearTimeout(timeout);
      });

    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  // Extraer las variaciones de monto fijo desde el snapshot (ordenadas de menor a mayor y sin duplicados)
  const fixedOptions = useMemo<FixedOption[]>(() => {
    const vars = Array.isArray(initialProduct?.variations) ? initialProduct.variations : [];
    const byAmount = new Map<number, FixedOption>();

    for (const v of vars) {
      if (!v || !v.id) continue;
      if (v.stock_status === 'outofstock') continue;
      if (isCustomAmountVariation(v, config.custom_variation_id)) continue;

      const rawPrice = parseFloat(String(v.price || v.regular_price || '0'));
      const amount = Math.round(rawPrice);
      if (!(Number.isFinite(amount) && amount > 0)) continue;

      if (!byAmount.has(amount)) {
        byAmount.set(amount, {
          variationId: Number(v.id),
          amount,
          label: formatCop(amount),
        });
      }
    }

    return Array.from(byAmount.values()).sort((a, b) => a.amount - b.amount);
  }, [initialProduct?.variations, config.custom_variation_id]);

  // Variación de monto libre: del snapshot si vino, o construida desde config (id 27886)
  const customVariationId = useMemo(() => {
    const vars = Array.isArray(initialProduct?.variations) ? initialProduct.variations : [];
    const found = vars.find((v) => Number(v.id) === Number(config.custom_variation_id));
    return found ? Number(found.id) : Number(config.custom_variation_id || GIFT_CARD_CUSTOM_VARIATION_ID);
  }, [initialProduct?.variations, config.custom_variation_id]);

  // Validación del monto libre
  const customValidation = useMemo(() => {
    const digits = customInput.replace(/\D/g, '');
    if (!digits) {
      return {
        empty: true,
        valid: false as const,
        amount: 0,
        error: customTouched
          ? `Ingresa un monto entre ${formatCop(config.min_amount)} y ${formatCop(config.max_amount)}`
          : '',
      };
    }
    const parsed = parseInt(digits, 10);
    const check = validateCustomGiftCardAmount(parsed, config);
    if (check.valid) {
      return { empty: false, valid: true as const, amount: check.amount, error: '' };
    }
    return { empty: false, valid: false as const, amount: parsed, error: check.error };
  }, [customInput, customTouched, config]);

  const activeAmount = useMemo(() => {
    if (selectedMode === 'fixed' && selectedFixed) return selectedFixed.amount;
    if (selectedMode === 'custom' && customValidation.valid) return customValidation.amount;
    return null;
  }, [selectedMode, selectedFixed, customValidation]);

  const canAddToCart =
    (selectedMode === 'fixed' && selectedFixed !== null) ||
    (selectedMode === 'custom' && customValidation.valid);

  // Portada local con la tipografía actual; la de WooCommerce (2022) quedó con otra fuente.
  const mainImage = `${GIFT_CARD_COVER}-800.webp`;

  const minDisplayPrice = fixedOptions.length > 0 ? fixedOptions[0].amount : config.min_amount;

  const selectValue =
    selectedMode === 'fixed' && selectedFixed
      ? String(selectedFixed.variationId)
      : selectedMode === 'custom'
        ? 'custom'
        : '';

  const formattedCustomInput = useMemo(() => formatThousands(customInput), [customInput]);

  const handleSelectFixed = (opt: FixedOption) => {
    setSelectedMode('fixed');
    setSelectedFixed(opt);
  };

  const handleSelectCustom = () => {
    setSelectedMode('custom');
    setSelectedFixed(null);
  };

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const value = e.target.value;
    if (value === 'custom') {
      handleSelectCustom();
      return;
    }
    const match = fixedOptions.find((opt) => String(opt.variationId) === value);
    if (match) {
      handleSelectFixed(match);
    }
  };

  const handleCustomInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const raw = inputEl.value;
    const selectionEnd = inputEl.selectionEnd ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, selectionEnd).replace(/\D/g, '').length;

    // Permitir solo dígitos (el usuario puede pegar con puntos, $ o espacios y se limpian)
    const digitsOnly = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 8);
    setCustomInput(digitsOnly);
    if (digitsOnly.length > 0) {
      setCustomTouched(true);
    }

    // Mantener el cursor en el lugar correcto si edita en medio del monto formateado
    if (selectionEnd < raw.length) {
      const formatted = formatThousands(digitsOnly);
      let targetPos = formatted.length;
      if (digitsBeforeCaret === 0) {
        targetPos = 0;
      } else {
        let seenDigits = 0;
        for (let i = 0; i < formatted.length; i += 1) {
          if (/\d/.test(formatted[i])) {
            seenDigits += 1;
          }
          if (seenDigits === digitsBeforeCaret) {
            targetPos = i + 1;
            break;
          }
        }
      }
      requestAnimationFrame(() => {
        if (document.activeElement === inputEl) {
          inputEl.setSelectionRange(targetPos, targetPos);
        }
      });
    }
  };

  const handleAddToCart = () => {
    if (!canAddToCart) return;

    if (selectedMode === 'fixed' && selectedFixed) {
      addGiftCardToCart({
        product: initialProduct,
        variationId: selectedFixed.variationId,
        amount: selectedFixed.amount,
        isCustomAmount: false,
        image: mainImage,
      });
      return;
    }

    if (selectedMode === 'custom' && customValidation.valid) {
      addGiftCardToCart({
        product: initialProduct,
        variationId: customVariationId,
        amount: customValidation.amount,
        isCustomAmount: true,
        image: mainImage,
      });
    }
  };

  return (
    <div className="gc-detail">
      <div className="gc-split">
        {/* Columna izquierda: imagen del bono */}
        <div className="gc-gallery-col">
          <div className="gc-image-frame">
            <picture>
              <source type="image/avif" srcSet={`${GIFT_CARD_COVER}-800.avif 800w, ${GIFT_CARD_COVER}-1200.avif 1200w`} sizes="(max-width: 992px) 100vw, 50vw" />
              <img
                src={`${GIFT_CARD_COVER}-1200.webp`}
                srcSet={`${GIFT_CARD_COVER}-800.webp 800w, ${GIFT_CARD_COVER}-1200.webp 1200w`}
                sizes="(max-width: 992px) 100vw, 50vw"
                width={1200}
                height={1200}
                alt="Bono de regalo Winston & Harry"
                loading="eager"
                decoding="async"
              />
            </picture>
          </div>
        </div>

        {/* Columna derecha: selector de monto y CTA */}
        <div className="gc-info-col">
          <div className="gc-info-inner">
            <nav className="gc-breadcrumbs" aria-label="Breadcrumb">
              <a href="/">Inicio</a>
              <span className="gc-sep">/</span>
              <span className="gc-current">Bono de regalo</span>
            </nav>

            <span className="gc-eyebrow">TARJETA DIGITAL · WINSTON &amp; HARRY</span>
            <h1 className="gc-title">Bono de regalo</h1>

            <div className="gc-price-row" aria-live="polite">
              {activeAmount !== null ? (
                <span className="gc-price">
                  <span className="gc-price-label">Monto:</span> {formatCop(activeAmount)}
                </span>
              ) : (
                <span className="gc-price gc-price-from">
                  Desde {formatCop(minDisplayPrice)}
                </span>
              )}
              <span className="gc-currency">COP</span>
            </div>

            <p className="gc-description">
              Regala la libertad de elegir. Nuestro bono de regalo digital es válido durante 1 año,
              conserva saldo reutilizable en varias compras y te lo enviamos por correo electrónico
              una vez confirmado el pago.
            </p>

            {/* Selector de montos */}
            <div className="gc-selector-block">
              <div className="gc-selector-header">
                <label htmlFor="gc-amount-select" className="gc-selector-label">
                  Monto:{' '}
                  <strong>{activeAmount !== null ? formatCop(activeAmount) : '—'}</strong>
                </label>
              </div>

              <div className="gc-select-wrap">
                <select
                  id="gc-amount-select"
                  className={`gc-select ${
                    selectedMode === 'none' ? 'is-placeholder' : 'has-selection'
                  }`}
                  value={selectValue}
                  onChange={handleSelectChange}
                >
                  <option value="" disabled>
                    Selecciona un monto
                  </option>
                  {fixedOptions.map((opt) => (
                    <option key={opt.variationId} value={String(opt.variationId)}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="custom">Otra cantidad…</option>
                </select>
                <svg
                  className="gc-select-chevron"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </div>

              {/* Campo numérico para monto libre */}
              {selectedMode === 'custom' && (
                <div className="gc-custom-box">
                  <label htmlFor="gc-custom-amount" className="gc-custom-label">
                    Ingresa el monto deseado (COP)
                  </label>
                  <div
                    className={`gc-custom-input-wrap ${
                      customValidation.error
                        ? 'has-error'
                        : customValidation.valid
                          ? 'is-valid'
                          : ''
                    }`}
                  >
                    <span className="gc-custom-prefix" aria-hidden="true">
                      $
                    </span>
                    <input
                      id="gc-custom-amount"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder={`Ej: ${formatThousands(String(config.min_amount))}`}
                      value={formattedCustomInput}
                      onChange={handleCustomInputChange}
                      onBlur={() => setCustomTouched(true)}
                      aria-invalid={Boolean(customValidation.error)}
                      aria-describedby={
                        customValidation.error
                          ? 'gc-custom-help'
                          : customValidation.valid
                            ? 'gc-custom-valid gc-custom-help'
                            : 'gc-custom-help'
                      }
                    />
                    {customValidation.valid && (
                      <svg
                        className="gc-custom-status-icon is-valid"
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                    {customValidation.error && (
                      <svg
                        className="gc-custom-status-icon has-error"
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="12" r="10" />
                        <line x1="12" y1="8" x2="12" y2="12" />
                        <line x1="12" y1="16" x2="12.01" y2="16" />
                      </svg>
                    )}
                  </div>

                  {customValidation.error ? (
                    <p id="gc-custom-help" className="gc-custom-error" role="alert">
                      {customValidation.error}
                    </p>
                  ) : (
                    <>
                      {customValidation.valid && (
                        <p id="gc-custom-valid" className="gc-custom-valid">
                          Monto válido: {formatCop(customValidation.amount)}
                        </p>
                      )}
                      <p id="gc-custom-help" className="gc-custom-hint">
                        Entre {formatCop(config.min_amount)} y {formatCop(config.max_amount)}, en
                        múltiplos de {formatCop(config.step)}.
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Botón principal */}
            <div className="gc-cta-block">
              <button
                type="button"
                className="gc-add-btn"
                disabled={!canAddToCart}
                onClick={handleAddToCart}
              >
                {canAddToCart && activeAmount
                  ? `AGREGAR AL CARRITO · ${formatCop(activeAmount)}`
                  : 'AGREGAR AL CARRITO'}
              </button>
              {!canAddToCart && (
                <p className="gc-cta-helper">
                  {selectedMode === 'custom'
                    ? 'Ingresa un monto válido para continuar.'
                    : 'Selecciona un monto para agregar el bono al carrito.'}
                </p>
              )}
            </div>

            {/* Nota de condiciones del bono */}
            <div className="gc-notes">
              <div className="gc-note-item">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect width="20" height="16" x="2" y="4" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
                <div>
                  <strong>Entrega por correo electrónico</strong>
                  <span>Recibirás el código del bono en tu correo al confirmarse el pago. Envío sin costo.</span>
                </div>
              </div>
              <div className="gc-note-item">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <div>
                  <strong>Válido por 1 año · Saldo reutilizable</strong>
                  <span>Si no usas el valor completo en una sola compra, el saldo restante queda disponible hasta su vencimiento.</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        .gc-detail {
          background: #fff;
          width: 100%;
          color: var(--color-black, #121212);
          font-family: var(--font-paragraphs, 'Helvetica', 'Arial', sans-serif);
        }

        .gc-detail,
        .gc-detail * {
          box-sizing: border-box;
        }

        .gc-split {
          display: flex;
          flex-direction: row;
          align-items: stretch;
          max-width: 1440px;
          margin: 0 auto;
        }

        .gc-gallery-col {
          width: 50%;
          background: #f8f8f8;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .gc-image-frame {
          width: 100%;
          aspect-ratio: 1 / 1;
          overflow: hidden;
          background: #f8f8f8;
        }

        .gc-image-frame img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }

        .gc-info-col {
          width: 50%;
          background: #fff;
        }

        .gc-info-inner {
          padding: 2.5rem 10% 4.5rem;
          max-width: 640px;
        }

        .gc-breadcrumbs {
          font-size: 0.78rem;
          color: #777;
          display: flex;
          align-items: center;
          gap: 0.5rem;
          margin-bottom: 1.5rem;
        }

        .gc-breadcrumbs a {
          color: #708090;
          text-decoration: none;
          transition: color 0.2s;
        }

        .gc-breadcrumbs a:hover {
          color: var(--color-beige, #B1915F);
        }

        .gc-sep {
          color: #ccc;
        }

        .gc-current {
          color: #121212;
          font-weight: 500;
        }

        .gc-eyebrow {
          display: block;
          font-size: 0.7rem;
          text-transform: uppercase;
          letter-spacing: 2px;
          color: #888;
          margin-bottom: 0.5rem;
        }

        .gc-title {
          font-family: var(--font-titles, 'darkmode-off', 'Antonio', sans-serif);
          font-size: 1.75rem;
          color: var(--color-green, #155338);
          text-transform: uppercase;
          letter-spacing: 2px;
          font-weight: 700;
          margin: 0 0 0.75rem;
          line-height: 1.2;
        }

        .gc-price-row {
          display: flex;
          align-items: baseline;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 1.25rem;
        }

        .gc-price {
          font-size: 1.75rem;
          color: var(--color-beige, #B1915F);
          font-weight: 500;
          line-height: 1.15;
        }

        .gc-price-label {
          font-size: 1rem;
          font-weight: 500;
          color: #666;
          margin-right: 2px;
        }

        .gc-price-from {
          font-size: 1.45rem;
        }

        .gc-currency {
          font-size: 0.75rem;
          letter-spacing: 1px;
          color: #888;
          text-transform: uppercase;
        }

        .gc-description {
          font-size: 0.9rem;
          line-height: 1.65;
          color: #444;
          margin: 0 0 1.75rem;
        }

        .gc-selector-block {
          margin-bottom: 1.75rem;
          width: 100%;
        }

        .gc-selector-header {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          margin-bottom: 0.55rem;
        }

        .gc-selector-label {
          display: block;
          font-size: 0.75rem;
          text-transform: uppercase;
          letter-spacing: 1px;
          color: #888;
          font-family: var(--font-paragraphs, 'Helvetica', 'Arial', sans-serif);
          line-height: 1.4;
        }

        .gc-selector-label strong {
          color: #121212;
          font-weight: 700;
          font-size: 0.85rem;
          text-transform: none;
          letter-spacing: 0.2px;
        }

        .gc-select-wrap {
          position: relative;
          width: 100%;
          max-width: 100%;
        }

        .gc-select {
          appearance: none;
          -webkit-appearance: none;
          -moz-appearance: none;
          width: 100%;
          max-width: 100%;
          height: 48px;
          padding: 0 2.75rem 0 0.9rem;
          background-color: #fff;
          border: 1px solid #eee;
          border-radius: 2px;
          font-family: var(--font-paragraphs, 'Helvetica', 'Arial', sans-serif);
          font-size: 16px;
          font-weight: 500;
          color: #121212;
          line-height: 1.2;
          cursor: pointer;
          transition: border-color 0.2s ease, background-color 0.2s ease, color 0.2s ease;
          text-overflow: ellipsis;
        }

        .gc-select.is-placeholder {
          color: #777;
          font-weight: 400;
        }

        .gc-select.has-selection {
          border-color: #000;
          color: #121212;
        }

        .gc-select:hover {
          border-color: #bbb;
        }

        .gc-select.has-selection:hover,
        .gc-select:focus {
          border-color: #000;
          outline: none;
        }

        .gc-select-chevron {
          position: absolute;
          right: 0.85rem;
          top: 50%;
          transform: translateY(-50%);
          color: #121212;
          pointer-events: none;
        }

        .gc-custom-box {
          margin-top: 0.85rem;
          padding: 1rem 1.05rem;
          background: #fafafa;
          border: 1px solid #eee;
          border-radius: 2px;
          width: 100%;
          max-width: 100%;
        }

        .gc-custom-label {
          display: block;
          font-size: 0.75rem;
          text-transform: uppercase;
          letter-spacing: 1px;
          color: #555;
          font-weight: 600;
          margin-bottom: 0.5rem;
        }

        .gc-custom-input-wrap {
          display: flex;
          align-items: center;
          background: #fff;
          border: 1px solid #eee;
          border-radius: 2px;
          padding: 0 0.85rem;
          height: 48px;
          width: 100%;
          max-width: 100%;
          transition: border-color 0.2s ease, background-color 0.2s ease;
        }

        .gc-custom-input-wrap:hover {
          border-color: #ccc;
        }

        .gc-custom-input-wrap:focus-within {
          border-color: #000;
        }

        .gc-custom-input-wrap.has-error {
          border-color: #c0392b;
          background: #fffafa;
        }

        .gc-custom-input-wrap.is-valid {
          border-color: var(--color-green, #155338);
          background: #f8fcf9;
        }

        .gc-custom-prefix {
          font-size: 16px;
          font-weight: 600;
          color: #555;
          margin-right: 6px;
          flex-shrink: 0;
        }

        .gc-custom-input-wrap input {
          flex: 1;
          border: none;
          outline: none;
          font-size: 16px;
          font-weight: 500;
          font-family: inherit;
          color: #121212;
          background: transparent;
          width: 100%;
          min-width: 0;
        }

        .gc-custom-input-wrap input::placeholder {
          color: #999;
          font-weight: 400;
        }

        .gc-custom-status-icon {
          flex-shrink: 0;
          margin-left: 8px;
        }

        .gc-custom-status-icon.is-valid {
          color: var(--color-green, #155338);
        }

        .gc-custom-status-icon.has-error {
          color: #c0392b;
        }

        .gc-custom-valid {
          margin: 0.5rem 0 0;
          font-size: 0.8rem;
          color: var(--color-green, #155338);
          font-weight: 600;
          line-height: 1.4;
        }

        .gc-custom-hint {
          margin: 0.45rem 0 0;
          font-size: 0.78rem;
          color: #666;
          line-height: 1.45;
        }

        .gc-custom-error {
          margin: 0.5rem 0 0;
          font-size: 0.8rem;
          color: #c0392b;
          font-weight: 500;
          line-height: 1.45;
        }

        .gc-cta-block {
          margin-bottom: 2rem;
        }

        .gc-add-btn {
          width: 100%;
          padding: 1.05rem 1.5rem;
          background: var(--color-green, #155338);
          color: var(--color-white, #EFEFEF);
          border: none;
          font-family: var(--font-titles, 'darkmode-off', 'Antonio', sans-serif);
          font-size: 0.95rem;
          font-weight: 700;
          letter-spacing: 2px;
          text-transform: uppercase;
          cursor: pointer;
          transition: background-color 0.25s ease, transform 0.25s ease;
          border-radius: 2px;
          line-height: 1.3;
        }

        .gc-add-btn:hover:not(:disabled) {
          background: var(--color-beige, #B1915F);
          transform: translateY(-2px);
        }

        .gc-add-btn:disabled {
          background: #e6e6e6;
          color: #888;
          cursor: not-allowed;
          transform: none;
        }

        .gc-cta-helper {
          margin: 0.65rem 0 0;
          font-size: 0.78rem;
          color: #777;
          text-align: center;
        }

        .gc-notes {
          border-top: 1px solid #ececec;
          padding-top: 1.5rem;
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }

        .gc-note-item {
          display: flex;
          align-items: flex-start;
          gap: 0.85rem;
          color: var(--color-green, #155338);
        }

        .gc-note-item svg {
          flex-shrink: 0;
          margin-top: 2px;
        }

        .gc-note-item strong {
          display: block;
          font-size: 0.82rem;
          color: #121212;
          margin-bottom: 2px;
          font-weight: 600;
        }

        .gc-note-item span {
          display: block;
          font-size: 0.78rem;
          color: #666;
          line-height: 1.5;
        }

        @media (max-width: 992px) {
          .gc-split {
            flex-direction: column;
          }

          .gc-gallery-col,
          .gc-info-col {
            width: 100%;
          }

          /* Móvil y tablet: la foto cuadrada tenía mucho blanco y empujaba el monto y el botón fuera de la pantalla. */
          .gc-image-frame {
            aspect-ratio: 16 / 10;
            max-height: 60svh;
          }

          .gc-info-inner {
            padding: 1.75rem 1.25rem 3.5rem;
            max-width: 100%;
          }

          .gc-title {
            font-size: 1.45rem;
          }

          .gc-selector-label {
            font-size: 0.8rem;
            color: #555;
          }
        }

        @media (max-width: 480px) {
          .gc-info-inner {
            padding: 1.5rem 1rem 3rem;
          }

          .gc-price {
            font-size: 1.5rem;
          }

          .gc-price-from {
            font-size: 1.3rem;
          }

          .gc-custom-box {
            padding: 0.85rem;
          }

          .gc-add-btn {
            padding: 1rem 1rem;
            font-size: 0.88rem;
            letter-spacing: 1.5px;
          }
        }
      `}</style>
    </div>
  );
}
