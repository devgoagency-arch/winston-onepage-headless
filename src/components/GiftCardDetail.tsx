import { useState, useEffect, useMemo, useRef } from 'react';
import { addGiftCardToCart } from '../store/cart';
import { redirectToCheckout } from '../utils/checkout';
import { PRODUCT_DETAIL_CSS } from './productDetailStyles';
import {
  DEFAULT_GIFT_CARD_CONFIG,
  GIFT_CARD_COVER,
  GIFT_CARD_CUSTOM_VARIATION_ID,
  GIFT_CARD_MESSAGE_MAX,
  GIFT_CARD_NAME_MAX,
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
  const [quantity, setQuantity] = useState(1);
  const [giftTo, setGiftTo] = useState('');
  const [giftFrom, setGiftFrom] = useState('');
  const [giftMessage, setGiftMessage] = useState('');
  const [isFavorite, setIsFavorite] = useState(false);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const selectorsRef = useRef<HTMLDivElement>(null);

  // Favoritos: mismo almacenamiento que ProductDetail (wh_favorites)
  useEffect(() => {
    try {
      const favorites = JSON.parse(localStorage.getItem('wh_favorites') || '[]');
      setIsFavorite(favorites.some((fav: any) => fav.id === initialProduct.id));
    } catch {
      setIsFavorite(false);
    }
  }, [initialProduct.id]);

  const toggleFavorite = (e: React.MouseEvent) => {
    e.preventDefault();
    const favorites = JSON.parse(localStorage.getItem('wh_favorites') || '[]');
    const newFavorites = isFavorite
      ? favorites.filter((fav: any) => fav.id !== initialProduct.id)
      : [...favorites, initialProduct];
    localStorage.setItem('wh_favorites', JSON.stringify(newFavorites));
    setIsFavorite(!isFavorite);
    window.dispatchEvent(new Event('storage'));
  };

  // Mostrar la barra inferior cuando el selector de monto sale del viewport
  useEffect(() => {
    const node = selectorsRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => setShowStickyBar(!entry.isIntersecting),
      { threshold: 0 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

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
    if (!canAddToCart) return false;

    if (selectedMode === 'fixed' && selectedFixed) {
      addGiftCardToCart({
        product: initialProduct,
        variationId: selectedFixed.variationId,
        amount: selectedFixed.amount,
        isCustomAmount: false,
        image: mainImage,
        quantity,
        whbr_to: giftTo,
        whbr_from: giftFrom,
        whbr_message: giftMessage,
      });
      return true;
    }

    if (selectedMode === 'custom' && customValidation.valid) {
      addGiftCardToCart({
        product: initialProduct,
        variationId: customVariationId,
        amount: customValidation.amount,
        isCustomAmount: true,
        image: mainImage,
        quantity,
        whbr_to: giftTo,
        whbr_from: giftFrom,
        whbr_message: giftMessage,
      });
      return true;
    }

    return false;
  };

  const hasSelection = canAddToCart && activeAmount !== null;
  const productName = initialProduct?.name || 'Bono de regalo';
  const hasDescription = Boolean(initialProduct?.description && initialProduct.description.trim());

  const scrollToSelectors = () => {
    selectorsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="product-detail">
      <div className="product-detail-split">
        <div className="product-gallery-container gc-gallery" id="main-gallery">
          <div className="product-gallery">
            <div className="gallery-item">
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
        </div>

        <div className="product-info-sidebar">
          <div className="sidebar-inner">
            <div className="sidebar-content">
              <div className="breadcrumb-wrapper">
                <div className="product-breadcrumbs">
                  <a href="/">Inicio</a>
                  <span className="separator">/</span>
                  <span className="current">{productName}</span>
                </div>
                <button
                  className={`detail-favorite-btn ${isFavorite ? 'active' : ''}`}
                  onClick={toggleFavorite}
                  aria-label={isFavorite ? 'Eliminar de favoritos' : 'Añadir a favoritos'}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill={isFavorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                  </svg>
                </button>
              </div>

              <div className="product-title-row">
                <h1 className="product-title">{productName}</h1>
              </div>

              <div className="product-price-container" aria-live="polite">
                {activeAmount !== null ? (
                  <div className="price-wrapper">
                    <span className="sale-price highlight">{formatCop(activeAmount)}</span>
                  </div>
                ) : (
                  <p className="product-price">Desde {formatCop(minDisplayPrice)}</p>
                )}
              </div>

              <div className="product-short-description">
                <p>
                  Regala la libertad de elegir. Nuestro bono de regalo digital es válido durante 1 año,
                  conserva saldo reutilizable en varias compras y te lo enviamos por correo electrónico
                  una vez confirmado el pago.
                </p>
              </div>

              <div className="product-selectors" ref={selectorsRef}>
                <div className="selector-group">
                  <label htmlFor="gc-amount-select">
                    Monto: <strong>{activeAmount !== null ? formatCop(activeAmount) : '—'}</strong>
                  </label>

                  <div className="gc-select-wrap">
                    <select
                      id="gc-amount-select"
                      className={`gc-select ${selectedMode === 'none' ? 'is-placeholder' : 'has-selection'}`}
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

                <div className="selector-group gc-personalize">
                  <label>Personaliza tu bono (opcional)</label>
                  <div className="gc-personalize-row">
                    <div className="gc-field">
                      <label className="gc-field-label" htmlFor="gc-to">Para</label>
                      <input
                        id="gc-to"
                        type="text"
                        className="gc-input"
                        placeholder="Nombre de quien lo recibe"
                        maxLength={GIFT_CARD_NAME_MAX}
                        autoComplete="off"
                        value={giftTo}
                        onChange={(e) => setGiftTo(e.target.value)}
                      />
                    </div>
                    <div className="gc-field">
                      <label className="gc-field-label" htmlFor="gc-from">De</label>
                      <input
                        id="gc-from"
                        type="text"
                        className="gc-input"
                        placeholder="Tu nombre"
                        maxLength={GIFT_CARD_NAME_MAX}
                        autoComplete="off"
                        value={giftFrom}
                        onChange={(e) => setGiftFrom(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="gc-field">
                    <label className="gc-field-label" htmlFor="gc-message">Mensaje</label>
                    <textarea
                      id="gc-message"
                      className="gc-input gc-textarea"
                      placeholder="Escribe un mensaje para la tarjeta"
                      maxLength={GIFT_CARD_MESSAGE_MAX}
                      rows={4}
                      value={giftMessage}
                      onChange={(e) => setGiftMessage(e.target.value)}
                    />
                    <div className="gc-personalize-meta">
                      <span>Aparece en el correo y en la tarjeta para imprimir.</span>
                      <span className="gc-counter" aria-live="polite">{giftMessage.length}/{GIFT_CARD_MESSAGE_MAX}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="product-purchase-row">
                <div className="quantity-selector-container">
                  <label>Cantidad:</label>
                  <div className="quantity-controls">
                    <button onClick={() => setQuantity(Math.max(1, quantity - 1))}>−</button>
                    <span>{quantity}</span>
                    <button onClick={() => setQuantity(quantity + 1)}>+</button>
                  </div>
                </div>

                <div className="product-actions-grid">
                  <button
                    className={`btn-action btn-fill ${!hasSelection ? 'disabled' : ''}`}
                    onClick={handleAddToCart}
                    disabled={!hasSelection}
                  >
                    {hasSelection ? 'Añadir al Carrito' : 'Selecciona un monto'}
                  </button>
                  <button
                    className={`btn-action btn-outline-thick ${!hasSelection ? 'disabled' : ''}`}
                    onClick={() => {
                      if (hasSelection && handleAddToCart()) {
                        redirectToCheckout('/checkout/');
                      }
                    }}
                    disabled={!hasSelection}
                  >
                    {hasSelection ? 'Comprar Ahora' : 'Selecciona un monto'}
                  </button>
                </div>
              </div>

              <div className="addi-container">
                <div className="addi-content">
                  <img src="https://framerusercontent.com/images/z1k7Q8vHsCRiRHF6UqTSfumiSHU.svg" alt="Addi" className="addi-icon" />
                  <span className="addi-text">
                    Paga con <span className="addi-brand">Addi</span> en <strong>hasta 6 cuotas</strong>.
                    <a href="https://co.addi.com/" target="_blank" rel="noopener noreferrer" className="addi-link">Pide un cupo</a>
                  </span>
                </div>
              </div>

              <div className="product-details-dropdowns">
                <details open>
                  <summary>Descripción y Detalles</summary>
                  {hasDescription ? (
                    <div className="dropdown-inner" dangerouslySetInnerHTML={{ __html: initialProduct.description as string }} />
                  ) : (
                    <div className="dropdown-inner">
                      <p>
                        Un bono digital para que elija lo que más le guste en Winston &amp; Harry: zapatos de
                        cuero, ropa, maletas y accesorios. Le llega por correo electrónico una vez confirmado
                        el pago y puede usarlo en varias compras hasta agotar el saldo.
                      </p>
                    </div>
                  )}
                </details>
                <details>
                  <summary>Información adicional</summary>
                  <div className="dropdown-inner">
                    <div className="additional-info-container">
                      <div className="additional-info-row">
                        <span className="info-label">Entrega</span>
                        <span className="info-value">Digital, por correo electrónico</span>
                      </div>
                      <div className="additional-info-row">
                        <span className="info-label">Vigencia</span>
                        <span className="info-value">1 año</span>
                      </div>
                      <div className="additional-info-row">
                        <span className="info-label">Montos</span>
                        <span className="info-value">{formatCop(config.min_amount)} a {formatCop(config.max_amount)}</span>
                      </div>
                      <div className="additional-info-row">
                        <span className="info-label">Uso</span>
                        <span className="info-value">En varias compras hasta agotar el saldo</span>
                      </div>
                    </div>
                  </div>
                </details>
                <details>
                  <summary>Envío y Cambios</summary>
                  <div className="dropdown-inner">
                    <p>Sin costo de envío cuando lo compras solo: es digital y llega por correo. Si lo compras junto a otros productos, aplican las condiciones de envío de esos productos.</p>
                  </div>
                </details>
              </div>
              <div className="store-locator-container">
                <a href="#" className="store-locator-link">
                  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
                    <circle cx="12" cy="10" r="3"></circle>
                  </svg>
                  Clic AQUÍ para buscar una tienda cerca de ti
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Barra inferior fija (solo mobile/tablet), igual que en los productos normales */}
      <div className={`sticky-bottom-bar ${showStickyBar ? 'visible' : ''}`}>
        <div className="sticky-bar-row">
          <div className="sticky-bar-price">
            <span className="sticky-sale-price">
              {activeAmount !== null ? formatCop(activeAmount) : `Desde ${formatCop(minDisplayPrice)}`}
            </span>
          </div>
          {hasSelection ? (
            <button className="sticky-bar-cart-btn" onClick={handleAddToCart}>
              Añadir al Carrito
            </button>
          ) : (
            <button className="sticky-bar-cart-btn" onClick={scrollToSelectors}>
              Elegir Monto
            </button>
          )}
        </div>
      </div>

      <style>{PRODUCT_DETAIL_CSS}</style>
      <style>{`
        /* Solo el selector de monto y el campo de monto libre; el resto viene de PRODUCT_DETAIL_CSS */
        .gc-gallery .gallery-item img { object-fit: cover; }

        .gc-select-wrap {
          position: relative;
          width: 100%;
          max-width: 100%;
          margin-top: 0.55rem;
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

        .selector-group .gc-custom-label {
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

        .gc-personalize { margin-top: 1.25rem; }
        .gc-personalize-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 0.75rem;
          margin-top: 0.55rem;
        }
        .gc-field { margin-top: 0.55rem; min-width: 0; }
        .gc-personalize-row .gc-field { margin-top: 0; }
        .selector-group .gc-field-label {
          font-size: 0.75rem;
          text-transform: uppercase;
          color: #888;
          letter-spacing: 1px;
          margin-bottom: 0.3rem;
        }
        .gc-input {
          display: block;
          width: 100%;
          max-width: 100%;
          box-sizing: border-box;
          height: 48px;
          padding: 0 0.9rem;
          background: #fff;
          border: 1px solid #ddd;
          border-radius: 2px;
          font-family: var(--font-paragraphs, 'Helvetica', 'Arial', sans-serif);
          font-size: 16px;
          color: #121212;
          line-height: 1.2;
          transition: border-color 0.2s ease;
        }
        .gc-input::placeholder { color: #999; }
        .gc-input:hover { border-color: #bbb; }
        .gc-input:focus { border-color: #000; outline: none; }
        .gc-textarea {
          height: auto;
          min-height: 96px;
          padding: 0.75rem 0.9rem;
          line-height: 1.4;
          resize: vertical;
        }
        .gc-personalize-meta {
          display: flex;
          justify-content: space-between;
          gap: 0.75rem;
          margin-top: 0.4rem;
          font-size: 0.75rem;
          color: #888;
        }
        .gc-counter { white-space: nowrap; }
        @media (max-width: 560px) {
          .gc-personalize-row { grid-template-columns: 1fr; gap: 0.55rem; }
          .gc-personalize-row .gc-field + .gc-field { margin-top: 0; }
        }

        @media (max-width: 992px) {
          /* La portada es cuadrada con la tarjeta al centro: se recorta a 16:10 para que el botón quede cerca de la primera pantalla. */
          .product-gallery-container.gc-gallery {
            aspect-ratio: 16 / 10;
            max-height: 60svh;
          }

          .gc-gallery .gallery-item {
            aspect-ratio: 16 / 10;
            max-height: 60svh;
          }

          .gc-gallery .gallery-item img {
            object-fit: cover;
          }
        }
      `}</style>
    </div>
  );
}
