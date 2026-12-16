import ArmaTuBlackProgress, { ArmaTuBlackGroupHeading, ArmaTuBlackLineBadge, ArmaTuBlackLinePrice, goToArmaTuBlack, sortForArmaTuBlack, useArmaTuBlack } from './ArmaTuBlackProgress';
import { useStore } from '@nanostores/react';
import PriceWas from './PriceWas';
import { cartItems, isCartOpen, removeFromCart, updateQuantity, updateCartItemVariation, calculateComboDiscount, calculateSweater2x1Breakdown, calculateSweater2x1Discount, refreshCartPrices, isGiftCardOnlyCart, type CartItem } from '../store/cart';
import { formatCop, formatGiftCardRecipientLine, isGiftCard, truncateGiftCardMessage } from '../lib/giftCard';
import { Fragment, useEffect, useState, useMemo } from 'react';
import { redirectToCheckout } from '../utils/checkout';

export default function SideCart() {
    const $cartItems = useStore(cartItems);
    const $isCartOpen = useStore(isCartOpen);
    const [isClosing, setIsClosing] = useState(false);

    const giftCardOnly = useMemo(() => isGiftCardOnlyCart(Object.values($cartItems).map((raw) => { try { return JSON.parse(raw as string); } catch { return {}; } })), [$cartItems]);
    const items = useMemo(() => {
        return Object.entries($cartItems)
            .filter(([_, value]) => !!value) // Filtrar nulos o undefined para evitar errores de JSON.parse
            .map(([key, value]) => {
                try {
                    return {
                        key,
                        ...(JSON.parse(value) as CartItem)
                    };
                } catch (e) {
                    console.error("Error parsing cart item:", key, e);
                    return null;
                }
            })
            .filter((item): item is (CartItem & { key: string }) => item !== null);
    }, [$cartItems]);

    const subtotal = useMemo(() => {
        return items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    }, [items]);

    const discount = useMemo(() => {
        return calculateComboDiscount(items);
    }, [items]);

    const sweater2x1Breakdown = useMemo(() => {
        return calculateSweater2x1Breakdown(items);
    }, [items]);

    const sweater2x1Discount = useMemo(() => {
        return calculateSweater2x1Discount(items);
    }, [items]);

    const black = useArmaTuBlack(items);
    const armaTuBlackDiscount = black.active ? black.discount : 0;
    const totalDiscount = discount + sweater2x1Discount + armaTuBlackDiscount;

    const total = subtotal - totalDiscount;

    useEffect(() => {
        if ($isCartOpen) refreshCartPrices();
    }, [$isCartOpen]);

    useEffect(() => {
        if ($isCartOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = '';
        }
        return () => {
            document.body.style.overflow = '';
        };
    }, [$isCartOpen]);

    const handleClose = () => {
        setIsClosing(true);
        setTimeout(() => {
            isCartOpen.set(false);
            setIsClosing(false);
        }, 300);
    };

    const handleCheckout = () => {
        window.location.href = '/checkout';
    };

    const handleViewCart = () => {
        console.log("[SideCart] Navegando a /carrito");
        window.location.href = '/carrito';
    };

    if (!$isCartOpen && !isClosing) return null;

    return (
        <div className={`cart-overlay ${isClosing ? 'fade-out' : 'fade-in'}`} onClick={handleClose}>
            <div
                className={`side-cart ${isClosing ? 'slide-out' : 'slide-in'}`}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="cart-header">
                    <h2>CARRITO DE COMPRAS</h2>
                    <button className="close-cart" onClick={handleClose}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M18 6L6 18M6 6l12 12" />
                        </svg>
                        <span>Cerrar</span>
                    </button>
                </div>

                <div className="cart-items modern-scroll">
                    {items.length === 0 ? (
                        <div className="empty-cart">
                            <h2 style={{ textAlign: 'center', margin: '80% 0px' }}>Tu carrito está vacío</h2>
                            <button className="btn-buy" onClick={handleClose}>Seguir Comprando</button>
                        </div>
                    ) : (
                        sortForArmaTuBlack(items, black.byItem, black.active).map(({ item, index, heading }) => {
                            const line = black.active ? black.byItem[index] : undefined;
                            const lineDiscount = line?.discount ?? 0;
                            const isGC = isGiftCard(item);
                            const colorAttr = isGC ? undefined : item.attributes?.find(a => {
                                const name = String(a.name || '').toLowerCase();
                                const id = String(a.id || '').toLowerCase();
                                return name.includes('color') || id.includes('color') || name.includes('selecciona-el-color');
                            });
                            const sizeAttr = isGC ? undefined : item.attributes?.find(a => {
                                const name = String(a.name || '').toLowerCase();
                                const id = String(a.id || '').toLowerCase();
                                return name.includes('talla') || id.includes('talla') ||
                                    name.includes('size') || id.includes('size') ||
                                    name.includes('tamano') || name.includes('tamaño') ||
                                    name.includes('numero') || name.includes('nmero') ||
                                    name.includes('selecciona-una-talla');
                            });

                            const itemSlug = item.slug || item.name?.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
                            const displayName = isGC ? `Bono de regalo · ${formatCop(item.price)}` : item.name;
                            return (
                                <Fragment key={item.key}>
                                {heading && <ArmaTuBlackGroupHeading group={heading} />}
                                <div className="cart-item">
                                    <div className="item-image">
                                        {itemSlug ? (
                                            <img
                                                src={item.image}
                                                alt={displayName}
                                                style={{ cursor: 'pointer' }}
                                                onClick={(e) => { e.stopPropagation(); isCartOpen.set(false); window.location.href = `/productos/${itemSlug}`; }}
                                            />
                                        ) : (
                                            <img src={item.image} alt={displayName} />
                                        )}
                                    </div>
                                    <div className="item-details">
                                        <div className="item-title-row">
                                            <h3>
                                                {itemSlug ? (
                                                    <span
                                                        onClick={(e) => { e.stopPropagation(); isCartOpen.set(false); window.location.href = `/productos/${itemSlug}`; }}
                                                        style={{ color: 'inherit', textDecoration: 'none', cursor: 'pointer' }}
                                                    >
                                                        {displayName}
                                                    </span>
                                                ) : (
                                                    displayName
                                                )}
                                            </h3>
                                            <button className="item-remove-x" onClick={() => removeFromCart(item.key)} aria-label="Eliminar del carrito">
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                                    <path d="M18 6L6 18M6 6l12 12" />
                                                </svg>
                                            </button>
                                        </div>

                                        {isGC ? (
                                            <div className="item-variants-selectors">
                                                <div className="selector-field">
                                                    <span className="v-value">Envío digital por correo · Válido 1 año</span>
                                                </div>
                                                {formatGiftCardRecipientLine(item) && (
                                                    <div className="selector-field">
                                                        <span className="v-value">{formatGiftCardRecipientLine(item)}</span>
                                                    </div>
                                                )}
                                                {item.whbr_message && (
                                                    <div className="selector-field">
                                                        <span className="v-value">“{truncateGiftCardMessage(item.whbr_message)}”</span>
                                                    </div>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="item-variants-selectors">
                                                <div className="selector-field">
                                                    <label>Selecciona el Color:</label>
                                                    {colorAttr ? (
                                                        <select
                                                            value={item.color || ''}
                                                            onChange={(e) => updateCartItemVariation(item.key, e.target.value, item.size)}
                                                            className="minimal-select"
                                                        >
                                                            <option value="" disabled>Elegir</option>
                                                            {(colorAttr.terms || colorAttr.options || []).map((term: any) => {
                                                                const val = typeof term === 'string' ? term : (term.slug || term.name);
                                                                const lab = typeof term === 'string' ? term : term.name;
                                                                return <option key={val} value={val}>{lab}</option>;
                                                            })}
                                                        </select>
                                                    ) : (
                                                        <span className="v-value">{item.color || 'N/A'}</span>
                                                    )}
                                                </div>

                                                <div className="selector-field">
                                                    <label>Selecciona una Talla:</label>
                                                    {sizeAttr ? (
                                                        <select
                                                            value={item.size || ''}
                                                            onChange={(e) => updateCartItemVariation(item.key, item.color, e.target.value)}
                                                            className="minimal-select"
                                                        >
                                                            <option value="" disabled>Elegir</option>
                                                            {(sizeAttr.terms || sizeAttr.options || []).map((term: any) => {
                                                                const val = typeof term === 'string' ? term : (term.slug || term.name);
                                                                const lab = typeof term === 'string' ? term : term.name;
                                                                return <option key={val} value={val}>{lab}</option>;
                                                            })}
                                                        </select>
                                                    ) : (
                                                        <span className="v-value">{item.size || 'N/A'}</span>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        <div className="item-price-qty-row">
                                            {isGC ? (
                                                <span className="v-value" style={{ fontSize: '0.8rem' }}>Cant. {item.quantity}</span>
                                            ) : (
                                                <div className="qty-selector">
                                                    <button onClick={() => updateQuantity(item.key, item.quantity - 1)}>−</button>
                                                    <span className="qty-number">{item.quantity}</span>
                                                    <button onClick={() => updateQuantity(item.key, item.quantity + 1)}>+</button>
                                                </div>
                                            )}
                                            <div className="item-price-calc">
                                                {isGC ? (
                                                    <span>{formatCop(item.price)}</span>
                                                ) : (
                                                    <>
                                                        × <PriceWas price={item.price} regular={item.regular_price} /><span>${new Intl.NumberFormat('es-CO').format(item.price)}</span>
                                                        {lineDiscount > 0 && <> = <span><ArmaTuBlackLinePrice total={item.price * item.quantity} discount={lineDiscount} /></span></>}
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                        {line?.eligible && <ArmaTuBlackLineBadge pcts={line.pcts} />}
                                    </div>
                                </div>
                                </Fragment>
                            );
                        })
                    )}
                </div>

                {items.length > 0 && (
                    <div className="cart-footer">
                        <div className="footer-top">
                            <span className="subtotal-label">Subtotal:</span>
                            <div className="price-stack">
                                <span className="subtotal-value">
                                    ${new Intl.NumberFormat('es-CO').format(subtotal)}
                                </span>
                            </div>
                        </div>
                        {discount > 0 && (
                            <div className="footer-top discount-row">
                                <span className="subtotal-label">Descuento Combo -25%:</span>
                                <div className="price-stack">
                                    <span className="subtotal-value" style={{ color: '#d9534f' }}>
                                        -${new Intl.NumberFormat('es-CO').format(discount)}
                                    </span>
                                </div>
                            </div>
                        )}
                        {black.active && <ArmaTuBlackProgress compact count={black.eligibleCount} onContinue={() => { isCartOpen.set(false); goToArmaTuBlack('carrito'); }} />}
                        {armaTuBlackDiscount > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 0', fontFamily: 'var(--font-paragraphs)' }}>
                                <span>🖤 Arma tu Black</span>
                                <span>−${new Intl.NumberFormat('es-CO').format(armaTuBlackDiscount)}</span>
                            </div>
                        )}
                        {sweater2x1Breakdown.escalera > 0 && (
                            <div className="footer-top discount-row">
                                <span className="subtotal-label">🎁 2x1 Suéter Escalera:</span>
                                <div className="price-stack">
                                    <span className="subtotal-value" style={{ color: '#d9534f' }}>
                                        -${new Intl.NumberFormat('es-CO').format(sweater2x1Breakdown.escalera)}
                                    </span>
                                </div>
                            </div>
                        )}
                        {sweater2x1Breakdown.rombo > 0 && (
                            <div className="footer-top discount-row">
                                <span className="subtotal-label">🎁 2x1 Suéter Rombo:</span>
                                <div className="price-stack">
                                    <span className="subtotal-value" style={{ color: '#d9534f' }}>
                                        -${new Intl.NumberFormat('es-CO').format(sweater2x1Breakdown.rombo)}
                                    </span>
                                </div>
                            </div>
                        )}
                        {totalDiscount > 0 && (
                            <div className="footer-top total-row">
                                <span className="subtotal-label">Total:</span>
                                <div className="price-stack">
                                    <span className="subtotal-value">
                                        ${new Intl.NumberFormat('es-CO').format(total)}
                                    </span>
                                    {!giftCardOnly && <span className="tax-note">(con impuestos)</span>}
                                </div>
                            </div>
                        )}
                        {totalDiscount === 0 && (
                            <div className="footer-top">
                                <span className="subtotal-label"></span>
                                <div className="price-stack">
                                    {!giftCardOnly && <span className="tax-note">(con impuestos)</span>}
                                </div>
                            </div>
                        )}
                        <div className="cart-actions">
                            <button className="btn-action btn-green" onClick={handleCheckout}>
                                FINALIZAR COMPRA
                            </button>
                            <button className="btn-action btn-secondary-cart" onClick={handleViewCart}>
                                VER CARRITO
                            </button>
                        </div>
                    </div>
                )}
            </div>

            <style>{`
                .cart-overlay {
                    position: fixed;
                    top: 0;
                    left: 0;
                    width: 100%;
                    height: 100%;
                    background: rgba(0, 0, 0, 0.4);
                    z-index: 2000;
                    display: flex;
                    justify-content: flex-end;
                }

                .side-cart {
                    width: 100%;
                    max-width: 450px;
                    height: 100%;
                    background: #fff;
                    display: flex;
                    flex-direction: column;
                    box-shadow: -10px 0 30px rgba(0,0,0,0.1);
                }

                .cart-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 2.5rem 2rem;
                    background: #fff;
                    border-bottom: 1px solid #f9f9f9;
                }

                .cart-header h2 {
                    font-family: var(--font-titles, 'Antonio', sans-serif);
                    font-size: 1.4rem;
                    color: var(--color-green, #155338);
                    letter-spacing: 1px;
                    font-weight: 700;
                    margin: 0;
                }

                .close-cart {
                    background: none;
                    border: none;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    font-size: 0.9rem;
                    color: #1a1a1a;
                    font-family: var(--font-paragraphs, sans-serif);
                }

                .cart-items {
                    flex: 1;
                    overflow-y: auto;
                    padding: 0 2rem;
                }

                .modern-scroll::-webkit-scrollbar { width: 5px; }
                .modern-scroll::-webkit-scrollbar-track { background: #f9f9f9; }
                .modern-scroll::-webkit-scrollbar-thumb { background: #bbb; border-radius: 10px; }

                .cart-item {
                    display: flex;
                    gap: 1.2rem;
                    padding: 1.5rem 0;
                    border-bottom: 1px solid #f0f0f0;
                }

                .item-image {
                    width: 65px;
                    height: 65px;
                    flex-shrink: 0;
                    background: #f6f6f6;
                    border-radius: 4px;
                    overflow: hidden;
                }
                .item-image img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }

                .item-details {
                    flex: 1;
                    display: flex;
                    flex-direction: column;
                    gap: 0.2rem;
                }

                .item-title-row {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                }
                .item-details h3 {
                    font-size: 0.8rem;
                    margin: 0;
                    text-transform: uppercase;
                    font-weight: 400;
                    font-family: var(--font-products);
                    letter-spacing: 0.5px;
                    color: var(--color-green);
                }

                .item-remove-x {
                    background: none;
                    border: none;
                    cursor: pointer;
                    color: #ccc;
                    padding: 0;
                    font-size: 1.2rem;
                }

                .item-variants-selectors {
                    display: flex;
                    flex-direction: column;
                    gap: 2px;
                    margin-bottom: 0.5rem;
                }

                .selector-field {
                    font-size: 0.8rem;
                    color: #1a1a1a;
                    display: flex;
                    align-items: center;
                    gap: 1rem;
                }

                .selector-field label {
                    color: #1a1a1a;
                }

                .minimal-select {
                    border: none;
                    padding: 0;
                    font-size: 0.8rem;
                    background: transparent;
                    color: #999;
                    cursor: pointer;
                    font-family: var(--font-paragraphs, sans-serif);
                    text-decoration: none;
                    opacity: 0.8;
                }
                .minimal-select:hover { opacity: 1; }

                .v-value {
                    color: #999;
                }

                .item-price-qty-row {
                    display: flex;
                    align-items: center;
                    gap: 15px;
                    margin-top: 5px;
                }

                .qty-selector {
                    display: flex;
                    align-items: center;
                    border: 1px solid #e0e0e0;
                    padding: 0;
                    background: #fff;
                }
                .qty-selector button {
                    width: 24px;
                    height: 26px;
                    border: none;
                    background: none;
                    cursor: pointer;
                    font-size: 0.9rem;
                    color: #666;
                }
                .qty-number {
                    width: 24px;
                    text-align: center;
                    font-size: 0.8rem;
                    font-family: var(--font-paragraphs, sans-serif);
                }

                .item-price-calc {
                    font-size: 0.8rem;
                    color: #999;
                    font-family: var(--font-paragraphs);
                }
                .item-price-calc span {
                    color: #B1915F; /* Tono dorado/beige de la imagen */
                    font-weight: 500;
                    margin-left: 5px;
                    font-size: 1rem;
                    font-family: var(--font-paragraphs, sans-serif);
                }

                .cart-footer {
                    padding: 2.5rem 2rem;
                    background: #fff;
                    border-top: 1px solid #f0f0f0;
                }

                .footer-top {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    margin-bottom: 2.5rem;
                }

                .subtotal-label {
                    font-size: 1.2rem;
                    font-weight: 700;
                    color: #1a1a1a;
                    font-family: var(--font-paragraphs, sans-serif);
                }

                .price-stack {
                    text-align: right;
                }

                .subtotal-value {
                    display: block;
                    font-size: 1.2rem;
                    font-weight: 600;
                    color: #B1915F;
                    line-height: 1;
                    font-family: var(--font-paragraphs, sans-serif);
                }

                .tax-note {
                    display: block;
                    font-size: 0.75rem;
                    color: #aaa;
                    margin-top: 5px;
                }

                .cart-actions {
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                }

                .btn-action, .btn-buy {
                    width: 100%;
                    padding: 1.2rem;
                    font-family: var(--font-titles, 'Antonio', sans-serif);
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 2px;
                    border: none;
                    cursor: pointer;
                    font-size: 0.95rem;
                    transition: all 0.3s ease;
                }

                .btn-green, .btn-buy {
                    background-color: #155338;
                    color: #fff;
                }
                .btn-secondary-cart {
                    background-color: transparent;
                    color: #155338;
                    border: 1.5px solid #155338 !important;
                }
                .btn-action:hover {
                    filter: brightness(1.1);
                    transform: translateY(-1px);
                }

                .slide-in { animation: slideIn 0.3s cubic-bezier(0.25, 1, 0.5, 1) forwards; }
                .slide-out { animation: slideOut 0.3s cubic-bezier(0.25, 1, 0.5, 1) forwards; }
                .fade-in { animation: fadeIn 0.3s ease forwards; }
                .fade-out { animation: fadeOut 0.3s ease forwards; }

                @keyframes slideIn { from { transform: translateX(100%); } to { transform: translateX(0); } }
                @keyframes slideOut { from { transform: translateX(0); } to { transform: translateX(100%); } }
                @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
                @keyframes fadeOut { from { opacity: 1; } to { opacity: 0; } }
            `}</style>
        </div>
    );
}
