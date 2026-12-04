import { useState, useEffect, useMemo } from 'react';
import { addGiftCardToCart } from '../store/cart';
import {
  DEFAULT_GIFT_CARD_CONFIG,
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

  const mainImage =
    initialProduct?.images?.[0]?.src ||
    'https://tienda.winstonandharrystore.com/wp-content/uploads/2022/12/bono-de-regalo-Winston-and-harry.jpg';

  const minDisplayPrice = fixedOptions.length > 0 ? fixedOptions[0].amount : config.min_amount;

  const handleSelectFixed = (opt: FixedOption) => {
    setSelectedMode('fixed');
    setSelectedFixed(opt);
  };

  const handleSelectCustom = () => {
    setSelectedMode('custom');
    setSelectedFixed(null);
  };

  const handleCustomInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // Permitir solo dígitos (el usuario puede pegar con puntos o espacios y se limpian)
    const digitsOnly = raw.replace(/\D/g, '').slice(0, 7);
    setCustomInput(digitsOnly);
    if (digitsOnly.length > 0) {
      setCustomTouched(true);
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
            <img
              src={mainImage}
              alt="Bono de regalo Winston & Harry"
              loading="eager"
              decoding="async"
            />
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

            <div className="gc-price-row">
              {activeAmount !== null ? (
                <span className="gc-price">{formatCop(activeAmount)}</span>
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
                <span className="gc-selector-label">ELIGE EL MONTO</span>
                {activeAmount !== null && (
                  <span className="gc-selector-chosen">{formatCop(activeAmount)}</span>
                )}
              </div>

              <div className="gc-chips-grid" role="radiogroup" aria-label="Monto del bono de regalo">
                {fixedOptions.map((opt) => {
                  const isActive =
                    selectedMode === 'fixed' && selectedFixed?.variationId === opt.variationId;
                  return (
                    <button
                      key={opt.variationId}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      className={`gc-chip ${isActive ? 'active' : ''}`}
                      onClick={() => handleSelectFixed(opt)}
                    >
                      {opt.label}
                    </button>
                  );
                })}

                <button
                  type="button"
                  role="radio"
                  aria-checked={selectedMode === 'custom'}
                  className={`gc-chip gc-chip-custom ${selectedMode === 'custom' ? 'active' : ''}`}
                  onClick={handleSelectCustom}
                >
                  Otra cantidad
                </button>
              </div>

              {/* Campo numérico para monto libre */}
              {selectedMode === 'custom' && (
                <div className="gc-custom-box">
                  <label htmlFor="gc-custom-amount" className="gc-custom-label">
                    Ingresa el monto deseado (COP)
                  </label>
                  <div
                    className={`gc-custom-input-wrap ${
                      customValidation.error ? 'has-error' : customValidation.valid ? 'is-valid' : ''
                    }`}
                  >
                    <span className="gc-custom-prefix">$</span>
                    <input
                      id="gc-custom-amount"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoComplete="off"
                      placeholder={`Ej: ${config.min_amount}`}
                      value={customInput}
                      onChange={handleCustomInputChange}
                      onBlur={() => setCustomTouched(true)}
                      aria-invalid={Boolean(customValidation.error)}
                      aria-describedby="gc-custom-help"
                    />
                    {customInput && (
                      <span className="gc-custom-preview">
                        {formatCop(parseInt(customInput, 10) || 0)}
                      </span>
                    )}
                  </div>

                  {customValidation.error ? (
                    <p id="gc-custom-help" className="gc-custom-error" role="alert">
                      {customValidation.error}
                    </p>
                  ) : (
                    <p id="gc-custom-help" className="gc-custom-hint">
                      Entre {formatCop(config.min_amount)} y {formatCop(config.max_amount)}, en
                      múltiplos de {formatCop(config.step)}.
                    </p>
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
          gap: 8px;
          margin-bottom: 1.25rem;
        }

        .gc-price {
          font-size: 1.75rem;
          color: var(--color-beige, #B1915F);
          font-weight: 500;
          line-height: 1;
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
          margin: 0 0 2rem;
        }

        .gc-selector-block {
          margin-bottom: 2rem;
        }

        .gc-selector-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 0.85rem;
        }

        .gc-selector-label {
          font-size: 0.72rem;
          font-weight: 700;
          letter-spacing: 1.5px;
          text-transform: uppercase;
          color: #121212;
        }

        .gc-selector-chosen {
          font-size: 0.85rem;
          font-weight: 600;
          color: var(--color-green, #155338);
        }

        .gc-chips-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
        }

        .gc-chip {
          appearance: none;
          background: #fff;
          border: 1px solid #d9d9d9;
          color: #121212;
          padding: 0.8rem 0.6rem;
          font-family: var(--font-paragraphs, 'Helvetica', 'Arial', sans-serif);
          font-size: 0.88rem;
          font-weight: 500;
          letter-spacing: 0.3px;
          cursor: pointer;
          transition: border-color 0.2s ease, background-color 0.2s ease, color 0.2s ease;
          border-radius: 2px;
          text-align: center;
        }

        .gc-chip:hover {
          border-color: var(--color-beige, #B1915F);
          color: var(--color-green, #155338);
        }

        .gc-chip.active {
          background: var(--color-green, #155338);
          border-color: var(--color-green, #155338);
          color: #fff;
          font-weight: 600;
        }

        .gc-chip-custom {
          grid-column: span 2;
        }

        .gc-custom-box {
          margin-top: 1.25rem;
          padding: 1.15rem 1.25rem;
          background: #fafafa;
          border: 1px solid #e8e8e8;
          border-radius: 2px;
        }

        .gc-custom-label {
          display: block;
          font-size: 0.75rem;
          text-transform: uppercase;
          letter-spacing: 1px;
          color: #333;
          font-weight: 600;
          margin-bottom: 0.6rem;
        }

        .gc-custom-input-wrap {
          display: flex;
          align-items: center;
          background: #fff;
          border: 1px solid #d4d4d4;
          border-radius: 2px;
          padding: 0 0.85rem;
          height: 48px;
          transition: border-color 0.2s ease;
        }

        .gc-custom-input-wrap:focus-within {
          border-color: var(--color-green, #155338);
        }

        .gc-custom-input-wrap.has-error {
          border-color: #c0392b;
        }

        .gc-custom-input-wrap.is-valid {
          border-color: var(--color-green, #155338);
        }

        .gc-custom-prefix {
          font-size: 1rem;
          font-weight: 600;
          color: #666;
          margin-right: 6px;
        }

        .gc-custom-input-wrap input {
          flex: 1;
          border: none;
          outline: none;
          font-size: 1rem;
          font-family: inherit;
          color: #121212;
          background: transparent;
          width: 100%;
          min-width: 0;
        }

        .gc-custom-preview {
          font-size: 0.82rem;
          color: var(--color-beige, #B1915F);
          font-weight: 600;
          white-space: nowrap;
          margin-left: 8px;
        }

        .gc-custom-hint {
          margin: 0.55rem 0 0;
          font-size: 0.78rem;
          color: #666;
          line-height: 1.45;
        }

        .gc-custom-error {
          margin: 0.55rem 0 0;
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
          padding: 1.1rem 2rem;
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
        }

        .gc-add-btn:hover:not(:disabled) {
          background: var(--color-beige, #B1915F);
          transform: translateY(-2px);
        }

        .gc-add-btn:disabled {
          background: #d9d9d9;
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

          .gc-info-inner {
            padding: 1.75rem 1.25rem 3.5rem;
            max-width: 100%;
          }

          .gc-title {
            font-size: 1.45rem;
          }

          .gc-chips-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .gc-chip-custom {
            grid-column: span 2;
          }
        }
      `}</style>
    </div>
  );
}
