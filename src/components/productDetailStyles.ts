// CSS compartido entre ProductDetail y GiftCardDetail (la página del bono usa el mismo diseño que un producto normal).
export const PRODUCT_DETAIL_CSS = `
        .product-detail { background: #fff; width: 100%; }

        .product-breadcrumbs {
            margin-bottom: 2rem;
            font-size: 0.8rem;
            color: #777;
            font-family: var(--font-paragraphs);
            display: flex;
            align-items: center;
            gap: 0.5rem;
            flex-wrap: wrap;
            margin-bottom: 0;
        }
        .breadcrumb-wrapper {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 0rem;
            gap: 1rem;
        }
        .detail-favorite-btn {
            background: none;
            border: none;
            cursor: pointer;
            padding: 8px;
            color: #999;
            transition: all 0.3s ease;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .detail-favorite-btn:hover {
            color: #d62828;
            transform: scale(1.1);
        }
        .detail-favorite-btn.active {
            color: #d62828;
        }
        .product-breadcrumbs a {
            color: #708090;
            transition: color 0.2s;
        }
        .product-breadcrumbs a:hover {
            color: var(--color-beige);
        }
        .product-breadcrumbs .separator {
            color: #ddd;
        }
        .product-breadcrumbs .current {
            color: #121212;
            font-weight: 500;
        }

        .product-detail-split { display: flex; flex-direction: row; align-items: stretch; }
        .product-gallery-container { width: 50%; position: relative; }
        .product-gallery { display: flex; flex-direction: column; background: #f8f8f8; }
        .gallery-item { aspect-ratio: 1 / 1; overflow: hidden; }
        .gallery-item img { width: 100%; height: 100%; display: block; object-fit: cover; }
        .gallery-nav { display: none; }

        .gallery-dots {
            display: none;
            justify-content: center;
            gap: 8px;
            position: absolute;
            bottom: 20px;
            left: 0;
            right: 0;
            z-index: 50;
            pointer-events: none;
        }
        .dot {
            width: 5px;
            height: 5px;
            border-radius: 50%;
            background: rgba(0,0,0,0.3);
            border: 1px solid rgba(255,255,255,0.5);
            padding: 0;
            cursor: pointer;
            transition: all 0.3s;
            pointer-events: auto;
        }
        .dot.active { background: #000; transform: scale(1); border-color: #000; }

        .product-info-sidebar { width: 50%; background: #fff; position: relative; }

        .sidebar-inner { padding: 2rem 10% 5rem; height: 100%; }
        .sidebar-content {
            position: sticky;
            top: 20px;
            max-height: calc(100vh - 40px);
            overflow-y: auto;
            scrollbar-width: none; /* Firefox */
            -ms-overflow-style: none; /* IE/Edge */
            padding-right: 5px; /* Prevent content jump */
        }
        .sidebar-content::-webkit-scrollbar { display: none; }
        .product-category { display: block; font-size: 0.7rem; text-transform: uppercase; letter-spacing: 2px; color: #888; margin-bottom: 0rem; }
        .product-title-row {
            display: flex;
            align-items: center;
            gap: 15px;
            margin-bottom: 0.5rem;
            flex-wrap: wrap;
        }

        .product-title { 
            font-family: var(--font-products); 
            font-size: 1.25rem; 
            color: #000; 
            margin: 0; 
            text-transform: uppercase; 
            letter-spacing: 1.5px; 
            font-weight: 500; 
        }

        .detail-badges {
            display: flex;
            gap: 8px;
        }

        .product-price-container {
            margin-bottom: 1rem;
        }

        .price-wrapper {
            display: flex;
            align-items: center;
            gap: 12px;
        }

        .old-price {
            text-decoration: line-through;
            color: #b5b5b5;
            font-size: 1.2rem;
            font-weight: 300;
        }

        .sale-price.highlight {
            color: #A98B68;
            font-weight: 500;
            font-size: 1.8rem;
        }

        .product-price { 
            font-size: 1.8rem; 
            color: #A98B68; 
            margin: 0; 
            font-weight: 400;
        }

        .badge {
            font-size: 0.65rem;
            font-weight: 700;
            padding: 4px 10px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            border-radius: 2px;
            color: #fff;
        }

        .hot-badge { background-color: #E63946; }
        .discount-badge { background-color: #A98B68; }

        .product-purchase-row {
            display: flex;
            align-items: flex-end;
            gap: 1rem;
            margin: 1rem 0 0rem;
        }
        .quantity-selector-container {
            display: flex;
            align-items: center;
            gap: 0.8rem;
        }
        .quantity-selector-container label {
            font-size: 0.65rem;
            text-transform: uppercase;
            letter-spacing: 1px;
            color: #888;
            white-space: nowrap;
        }
        .quantity-controls {
            display: flex;
            align-items: center;
            border: 1px solid #eee;
            border-radius: 2px;
            overflow: hidden;
            background: #fff;
        }
        .quantity-controls button {
            background: none;
            border: none;
            width: 32px;
            height: 32px;
            cursor: pointer;
            font-size: 1.1rem;
            color: #121212;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: background 0.2s;
        }
        .quantity-controls button:hover {
            background: #f9f9f9;
        }
        .quantity-controls span {
            width: 40px;
            text-align: center;
            font-size: 0.9rem;
            font-weight: 600;
        }

        .product-actions-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 1rem;
          flex: 1;
        }
        .btn-action { padding: 0.8rem 0.5rem; font-size: 0.66rem; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; cursor: pointer; transition: all 0.3s; border-radius: 2px; font-family: var(--font-paragraphs); border: 1.5px solid var(--color-green); }
        .btn-fill { background-color: var(--color-green); color: #fff; }
        .btn-outline-thick { background-color: #fff; color: var(--color-green); border: 1px solid var(--color-green) !important; }
        .btn-action:hover:not(.disabled) { opacity: 0.8; transform: translateY(-2px); }
        .btn-action.disabled { background-color: #eee; border-color: #eee; color: #999; cursor: not-allowed; }
        .product-short-description { font-size: 0.85rem; color: #555; line-height: 1.7; margin-bottom: 0.5rem; }
        .selector-group { margin-bottom: 0.5rem; }
        .selector-group label { display: block; font-size: 0.75rem; text-transform: uppercase; color: #888; margin-bottom: 0px; letter-spacing: 1px; }
        .label-row-between { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 0rem; }
        .color-dot-btn { background: none; border: none; padding: 4px; cursor: pointer; border: 1px solid transparent; border-radius: 50%; transition: all 0.2s; position: relative; }
        .color-dot-btn.active { border-color: #000; }
        .color-dot-btn.out-of-stock { opacity: 0.6; }
        .color-dot { display: block; width: 24px; height: 24px; border-radius: 50%; border: 1px solid rgba(0,0,0,0.1); }
        .x-mark {
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            color: #d62828;
            font-size: 16px;
            font-weight: bold;
            pointer-events: none;
            z-index: 2;
            text-shadow: 0 0 3px #fff;
            line-height: 1;
        }
        .size-options { display: flex; flex-wrap: wrap; gap: 0.5rem; }
        .size-box-btn { min-width: 30px; height: 30px; border: 1px solid #eee; background: #fff; font-size: 0.85rem; cursor: pointer; transition: all 0.2s; border-radius: 2px; position: relative; color: #121212; }
        .size-box-btn.active { background: #000; color: #fff; border-color: #000; }
        .size-box-btn.out-of-stock { background-color: #fcfcfc; color: #ddd; border-color: #f1f1f1; }
        .size-guide-dark { background: none; border: none; color: #000; font-weight: 700; cursor: pointer; font-size: 0.7rem; letter-spacing: 1px; text-transform: uppercase; padding: 0; display: flex; align-items: center; gap: 6px; }
        .size-guide-dark span { text-decoration: underline; }
        .dropdown-inner{padding: 5px;}
        .selected-size-info-box {
            margin-top: 0.5rem;
            padding: 1rem;
            background-color: #f8f8f8;
            border-radius: 4px;
            font-size: 0.85rem;
            line-height: 1.6;
            color: #333;
            animation: fadeIn 0.3s ease-out;
        }
        .selected-size-info-box p { margin: 0; }
        .selected-size-info-box strong { color: #A98B68; }
        .size-length-detail { color: #666; font-size: 0.8rem; }
        .size-help-link { margin-top: 0.8rem; font-size: 0.8rem; color: #555; }
        .size-help-link a { color: var(--color-green); text-decoration: underline; font-weight: 600; }
        @keyframes fadeIn {
            from { opacity: 0; transform: translateY(5px); }
            to { opacity: 1; transform: translateY(0); }
        }

        .size-guide-modal-overlay { position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.6); backdrop-filter: blur(5px); z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 20px; }
        .size-guide-modal-content { background: #fff; padding: 3rem; max-width: 850px; width: 100%; position: relative; border-radius: 4px; box-shadow: 0 20px 50px rgba(0,0,0,0.2); max-height: 90vh; overflow-y: auto; }
        .modal-close { position: absolute; top: 15px; right: 15px; background: #f5f5f5; border: none; font-size: 1.2rem; cursor: pointer; color: #333; width: 35px; height: 35px; border-radius: 50%; display: flex; align-items: center; justify-content: center; z-index: 10; transition: background 0.2s; }
        .modal-close:hover { background: #eee; }
        .size-guide-modal-content h2 { font-family: var(--font-products); text-transform: uppercase; letter-spacing: 2px; margin-bottom: 2rem; text-align: center; color: var(--color-green); font-size: 1.5rem; }

        .table-responsive {
            width: 100%;
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
            border: 1px solid #eee;
            border-radius: 4px;
        }

        .size-guide-table { width: 100%; border-collapse: collapse; font-size: 0.8rem; min-width: 500px; }
        .size-guide-table th { background: #f9f9f9; padding: 1rem 0.5rem; text-align: center; font-weight: 700; color: var(--color-green); font-family: var(--font-products); border-bottom: 2px solid #eee; white-space: nowrap; }
        .size-guide-table td { padding: 1rem 0.5rem; text-align: center; border-bottom: 1px solid #eee; color: #666; }

        @media (max-width: 768px) {
            .size-guide-modal-content { padding: 2.5rem 1rem 1.5rem; }
            .size-guide-modal-content h2 { font-size: 1.2rem; margin-bottom: 1.5rem; }
            .size-guide-table { font-size: 0.75rem; }
            .size-guide-table th, .size-guide-table td { padding: 0.8rem 1rem; }
        }
        .product-details-dropdowns { margin-top: 0.5rem;}
        .product-details-dropdowns details{ border-top: 1px solid #eee; border-bottom: 1px solid #eee;}
        summary { list-style: none; padding: 0.5rem 0; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 1.5px; font-weight: 600; cursor: pointer; display: flex; justify-content: space-between; align-items: center; }
        summary::after { content: '+'; color: #999; font-size: 1.2rem; font-weight: 300; }
        details[open] summary::after { content: '−'; }

        .additional-info-container {
            display: flex;
            flex-direction: column;
            width: 100%;
        }
        .additional-info-row {
            display: flex;
            justify-content: space-between;
            align-items: baseline;
            padding: 1rem 0;
            border-bottom: 1px dotted #e5e5e5;
            gap: 2rem;
        }
        .additional-info-row:last-child {
            border-bottom: none;
        }
        .info-label {
            color: #000; /* Cambiado de verde a negro */
            font-size: 0.85rem;
            font-weight: 500;
            white-space: nowrap;
        }
        .info-value {
            color: #777;
            font-size: 0.85rem;
            text-align: right;
            line-height: 1.4;
        }
        .no-info {
            font-size: 0.8rem;
            color: #999;
            font-style: italic;
        }

        @media (max-width: 992px) {
          .product-breadcrumbs { margin-top: 0; margin-bottom: 1.5rem; font-size: 0.75rem; }
          .product-detail-split { display: block; position: relative; }
          .product-gallery-container {
            width: 100%;
            position: sticky !important;
            top: 65px !important;
            aspect-ratio: 1 / 1;
            z-index: 1;
            background: #f8f8f8;
          }
          .gallery-dots {
             display: flex;
             bottom: 50px; /* Lift dots above the overlapping sidebar on mobile */
          }
          .product-gallery {
            flex-direction: row;
            overflow-x: auto;
            scroll-snap-type: x mandatory;
            scrollbar-width: none;
            -webkit-overflow-scrolling: touch;
          }
          .gallery-item {
            flex: 0 0 100%;
            width: 100%;
            scroll-snap-align: center;
            aspect-ratio: 1 / 1;
            overflow: hidden;
          }
          .gallery-item img {
            height: 100%;
            width: 100%;
            object-fit: cover;
          }
          .gallery-nav {
            position: absolute;
            top: 50%;
            transform: translateY(-50%);
            background: rgba(255, 255, 255, 0.8);
            border: none;
            width: 36px;
            height: 36px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            z-index: 5;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
          }
          .gallery-nav.prev { left: 15px; }
          .gallery-nav.next { right: 15px; }

          .product-info-sidebar {
            width: 100%;
            position: relative !important;
            z-index: 10;
            background: #fff;
            margin-top: -30px;
            border-radius: 0px;
            box-shadow: 0 -15px 30px rgba(0,0,0,0.08);
          }
          .sidebar-inner { padding: 2.5rem 1.5rem 5rem; }
          .sidebar-content {
            position: static !important;
            max-height: none !important;
            overflow: visible !important;
          }

          .product-actions-grid { grid-template-columns: 1fr 1fr; }
          .product-purchase-row {
            flex-direction: column;
            align-items: stretch;
            gap: 1.5rem;
          }
          .quantity-selector-container {
            flex-direction: row;
            align-items: center;
            justify-content: space-between;
          }
        }


        .addi-container {
            margin-top: 0.5rem;
            margin-bottom: 0rem;
            padding: 8px 0px;
            display: flex;
            align-items: center;
            background-color: #fff;
            transition: all 0.3s;
        }
        .addi-container:hover {
            border-color: #0068ff;
            box-shadow: 0 2px 8px rgba(0, 104, 255, 0.1);
        }
        .addi-content {
            display: flex;
            align-items: center;
            gap: 10px;
            font-size: 0.8rem;
            color: #333;
            width: 100%;
            flex-wrap: wrap;
        }
        .addi-icon {
            width: 24px;
            height: 24px;
            flex-shrink: 0;
            border-radius: 6px;
        }
        .addi-brand {
            color: #0068ff;
            font-weight: 800;
        }
        .addi-text {
            display: flex;
            align-items: center;
            gap: 4px;
            flex-wrap: wrap;
        }
        .addi-text strong {
            font-weight: 700;
        }
        .addi-link {
            color: #0068ff;
            text-decoration: underline;
            margin-left: 2px;
            white-space: nowrap;
             font-weight: 600;
             cursor: pointer;
        }
        @media (max-width: 480px) {
            .addi-content { gap: 8px; font-size: 0.75rem; }
            .addi-icon { width: 20px; height: 20px; }
        }

        @media (max-width: 992px) {
            .addi-container { margin-top: 0.5rem; }
        }

        .store-locator-container {
            margin-top: 0.5rem;
            padding-top: 0.5rem;        }
        .store-locator-link {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            color: #121212;
            font-size: 0.7rem;
            text-transform: uppercase;
            letter-spacing: 1px;
            font-weight: 600;
            text-decoration: none;
            transition: color 0.2s;
        }
        .store-locator-link svg {
            color: var(--color-green);
        }
        .store-locator-link:hover {
            color: var(--color-green);
            text-decoration: underline;
        }

        /* Lightbox Styles (Global) */
        .cursor-zoom { cursor: zoom-in; }
        .lightbox-overlay {
          position: fixed;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          background: rgba(255, 255, 255, 0.9); /* Gris claro semitransparente como referencia */
          backdrop-filter: blur(2px);
          z-index: 10000;
          display: flex;
          align-items: center;
          justify-content: center;
          animation: fadeIn 0.3s ease-out;
        }

        /* Botones Flotantes Circulares */
        .lightbox-close,
        .lightbox-nav,
        .lightbox-zoom-indicator {
          background: #fff;
          border: none;
          border-radius: 50%;
          width: 44px;
          height: 44px;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          color: #121212;
          box-shadow: 0 4px 12px rgba(0,0,0,0.1);
          transition: transform 0.2s, box-shadow 0.2s;
          position: absolute;
          z-index: 10002;
        }

        .lightbox-close {
          top: 25px;
          right: 25px;
        }

        .lightbox-nav.prev {
          left: 25px;
          top: 50%;
          transform: translateY(-50%);
        }

        .lightbox-nav.next {
          right: 25px;
          top: 50%;
          transform: translateY(-50%);
        }

        .lightbox-zoom-indicator {
          bottom: 25px;
          left: 25px;
          pointer-events: auto; /* Ensure clickable */
        }

        .lightbox-close:hover,
        .lightbox-nav:hover {
          transform: translateY(-50%) scale(1.1);
          box-shadow: 0 6px 16px rgba(0,0,0,0.15);
        }
        .lightbox-close:hover {
           transform: scale(1.1); /* Close button doesn't have translateY center */
        }

        .lightbox-content {
          width: 100%;
          height: 100%;
          overflow: hidden;
          position: relative;
          pointer-events: none;
        }

        .lightbox-slider {
          display: flex;
          height: 100%;
          width: 100%;
          transition: transform 0.5s cubic-bezier(0.4, 0, 0.2, 1);
          will-change: transform;
          pointer-events: none;
        }

        .lightbox-slide {
          flex: 0 0 100%;
          width: 100%;
          height: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          pointer-events: none;
        }

        .lightbox-image-wrapper {
          width: 100%;
          height: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          pointer-events: auto;
        }

        .lightbox-img {
          max-width: 90vh;
          max-height: 90vh;
          aspect-ratio: 1 / 1;
          object-fit: cover;
          box-shadow: 0 20px 60px rgba(0,0,0,0.2);
          background: #fff;
          transition: transform 0.2s ease-out;
        }

        .lightbox-img.zoomed {
            cursor: zoom-out;
            max-width: none;
            max-height: none;
            /* width: 100%; height: 100%; controlled by transform */
        }

        @media (max-width: 768px) {
            .lightbox-img {
                max-width: 90vw;
                max-height: 90vw;
                aspect-ratio: 1 / 1;
                object-fit: cover;
            }
            .lightbox-nav, .lightbox-zoom-indicator {
                width: 25px;
                height: 25px;
            }
            .lightbox-nav.prev { left: 10px; }
            .lightbox-nav.next { right: 10px; }
            .lightbox-close { top: 15px; right: 15px; width: 36px; height: 36px; }
            .lightbox-zoom-indicator { bottom: 15px; left: 15px; }
        }

        /* --- FBT PREMIUM NEW SECTION --- */
        .fbt-new-section {
          padding: 2rem 0;
          background-color: #f9f9f9;
          border-top: 1px solid #12121208;
          width: 100vw;
          margin-left: calc(50% - 50vw);
          position: relative;
        }
        .fbt-fullwidth-container {
          width: 100%;
          max-width: 1440px;
          margin: 0 auto;
          padding: 0 4rem;
        }
        .fbt-title-premium {
          font-family: var(--font-products);
          font-size: 1.1rem;
          font-weight: 500;
          color: var(--color-green);
          margin-bottom: 2rem;
          text-transform: uppercase;
          letter-spacing: 2px;
          text-align: center;
        }
        .fbt-bundle-grid {
          display: flex;
          flex-direction: row;
          align-items: center;
          justify-content: center;
          gap: 4rem;
          width: 100%;
        }
        .fbt-visual-row {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 2rem;
        }
        .fbt-bundle-step {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 2rem;
        }
        .fbt-math-plus {
          font-size: 2.5rem;
          color: #155338;
          font-weight: 300;
          margin-top: -60px; /* Centrado respecto a las cards */
        }
        .fbt-card-isla {
          width: 320px;
          background: #fff;
          transition: transform 0.4s ease;
        }
        .fbt-card-isla:hover {
          transform: translateY(-5px);
        }

        .fbt-action-card {
          background: #fbfbfb;
          padding: 2.5rem;
          border-radius: 4px;
          display: flex;
          flex-direction: column;
          gap: 1.2rem;
          min-width: 300px;
          border: 1px solid #f0f0f0;
        }
        .fbt-total-row {
          display: flex;
          flex-direction: column;
          gap: 0.4rem;
        }
        .fbt-total-row .label { font-size: 0.8rem; color: #777; text-transform: uppercase; letter-spacing: 1px; }
        .fbt-total-row .value { font-size: 1.6rem; color: var(--color-green); font-family: var(--font-paragraph); font-weight: 500; }
        
        .fbt-submit-btn {
          background: var(--color-green);
          color: #fff;
          border: none;
          padding: 1.2rem;
          font-family: var(--font-headings);
          font-size: 0.85rem;
          text-transform: uppercase;
          letter-spacing: 1.5px;
          cursor: pointer;
          transition: all 0.3s ease;
        }
        .fbt-submit-btn:hover:not(:disabled) {
          background: var(--color-beige);
          transform: translateY(-2px);
        }
        .fbt-submit-btn:disabled {
          background: #eee;
          color: #aaa;
          cursor: not-allowed;
        }
        .fbt-note {
          font-size: 0.75rem;
          color: #999;
          margin: 0;
          font-style: italic;
        }

        @media (max-width: 1100px) {
          .fbt-bundle-grid { flex-direction: column; gap: 3rem; }
          .fbt-action-card { width: 100%; max-width: 500px; min-width: 0; padding: 2rem; }
        }

        @media (max-width: 600px) {
            .fbt-new-section { padding: 2rem 0; }
            .fbt-fullwidth-container { padding: 0 1.5rem; }
            .fbt-visual-row { gap: 1rem; width: 100%; align-items: stretch; }
            .fbt-bundle-step { gap: 1rem; flex: 1; }
            .fbt-card-isla { width: 100%; min-width: 0; height: 100%; display: flex; flex-direction: column; }
            .fbt-math-plus { font-size: 1.2rem; margin-top: -30px; display: none;}
            .fbt-item-name { font-size: 0.7rem; }
            .fbt-action-card { padding: 1.5rem; }
            .fbt-title-premium { margin-bottom: 2rem; }
        }

        /* --- STYLES FOR RELATED PRODUCTS (PREMIUM) --- */
        .related-products-section {
          padding: 2rem 0;
          background-color: #fcfcfc;
          border-top: 1px solid #eee;
          margin-top: 0rem;
        }
        .related-section-header {
          text-align: center;
          margin: 0rem 0rem;
        }
        .related-title {
          font-size: 1.5rem;
          color: var(--color-green);
          font-family: var(--font-headings);
          font-weight: 500;
        }
        .related-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 0rem;
          width: 100%;
          margin: 0 auto;
        }

        @media (max-width: 992px) {
          .related-grid { grid-template-columns: repeat(2, 1fr); }
          .related-products-section { padding: 2rem 0; }
        }

        /* ===== STICKY BOTTOM BAR ===== */
        .sticky-bottom-bar {
          position: fixed;
          bottom: 0;
          left: 0;
          right: 0;
          z-index: 9999;
          background: #fff;
          border-top: 1px solid #eee;
          box-shadow: 0 -4px 20px rgba(0,0,0,0.08);
          padding: 10px 16px;
          padding-bottom: max(10px, env(safe-area-inset-bottom));
          transform: translateY(100%);
          transition: transform 250ms ease-out;
          display: none;
        }
        .sticky-bottom-bar.visible {
          transform: translateY(0);
        }
        .sticky-bar-row {
          display: flex;
          align-items: center;
          gap: 12px;
          width: 100%;
        }
        .sticky-bar-price {
          display: flex;
          flex-direction: column;
          flex-shrink: 0;
          line-height: 1.15;
        }
        .sticky-old-price {
          font-size: 0.65rem;
          color: #999;
          text-decoration: line-through;
        }
        .sticky-sale-price {
          font-size: 0.95rem;
          font-weight: 700;
          color: #121212;
          white-space: nowrap;
        }
        .sticky-bar-summary {
          flex: 1;
          min-width: 0;
          display: flex;
          align-items: center;
          gap: 4px;
          background: none;
          border: none;
          padding: 4px 0;
          cursor: pointer;
          text-align: left;
        }
        .sticky-bar-summary-text {
          font-size: 0.75rem;
          color: #333;
          font-family: var(--font-paragraphs);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          text-decoration: underline;
          text-decoration-style: dotted;
          text-underline-offset: 3px;
          text-decoration-color: #bbb;
        }
        .sticky-bar-edit-icon {
          flex-shrink: 0;
          color: #999;
          transition: color 0.15s;
        }
        .sticky-bar-summary:active .sticky-bar-summary-text {
          color: #121212;
        }
        .sticky-bar-summary:active .sticky-bar-edit-icon {
          color: #121212;
        }
        .sticky-bar-cart-btn {
          flex-shrink: 0;
          background: #121212;
          color: #fff;
          border: none;
          border-radius: 6px;
          padding: 10px 18px;
          font-size: 0.75rem;
          font-weight: 600;
          font-family: var(--font-paragraphs);
          text-transform: uppercase;
          letter-spacing: 0.3px;
          cursor: pointer;
          transition: background 0.2s;
          white-space: nowrap;
        }
        .sticky-bar-cart-btn:active { background: #333; }
        .sticky-bar-cart-btn.disabled {
          background: #ccc;
          cursor: not-allowed;
        }

        @media (max-width: 992px) {
          .sticky-bottom-bar { display: block; }
        }

        /* ===== BOTTOM SHEET ===== */
        .bs-overlay {
          position: fixed;
          inset: 0;
          z-index: 10000;
          background: rgba(0,0,0,0.45);
          animation: bsOverlayIn 200ms ease-out;
        }
        @keyframes bsOverlayIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .bs-sheet {
          position: absolute;
          bottom: 0;
          left: 0;
          right: 0;
          background: #fff;
          border-radius: 16px 16px 0 0;
          max-height: 70vh;
          display: flex;
          flex-direction: column;
          animation: bsSlideUp 300ms cubic-bezier(0.32, 0.72, 0, 1);
          padding-bottom: max(16px, env(safe-area-inset-bottom));
        }
        @keyframes bsSlideUp {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
        .bs-handle-bar {
          display: flex;
          justify-content: center;
          padding: 10px 0 4px;
        }
        .bs-handle-bar span {
          width: 36px;
          height: 4px;
          border-radius: 2px;
          background: #ddd;
        }
        .bs-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 20px 12px;
          border-bottom: 1px solid #f0f0f0;
        }
        .bs-title {
          font-size: 1rem;
          font-weight: 600;
          color: #121212;
          font-family: var(--font-paragraphs);
          margin: 0;
        }
        .bs-close {
          background: none;
          border: none;
          cursor: pointer;
          padding: 4px;
          color: #666;
          display: flex;
          align-items: center;
        }
        .bs-close:hover { color: #121212; }
        .bs-price {
          padding: 12px 20px 0;
          display: flex;
          align-items: baseline;
          gap: 8px;
        }
        .bs-old-price {
          font-size: 0.85rem;
          color: #999;
          text-decoration: line-through;
        }
        .bs-current-price {
          font-size: 1.15rem;
          font-weight: 700;
          color: #121212;
        }
        .bs-body {
          padding: 16px 20px;
          overflow-y: auto;
          flex: 1;
        }
        .bs-selector-group {
          margin-bottom: 20px;
        }
        .bs-selector-group:last-child {
          margin-bottom: 0;
        }
        .bs-label {
          display: block;
          font-size: 0.8rem;
          color: #555;
          margin-bottom: 10px;
          font-family: var(--font-paragraphs);
        }
        .bs-color-options {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .bs-size-options {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .bs-footer {
          padding: 12px 20px 0;
          border-top: 1px solid #f0f0f0;
        }
        .bs-add-btn {
          width: 100%;
          background: #121212;
          color: #fff;
          border: none;
          border-radius: 8px;
          padding: 14px;
          font-size: 0.85rem;
          font-weight: 600;
          font-family: var(--font-paragraphs);
          text-transform: uppercase;
          letter-spacing: 0.5px;
          cursor: pointer;
          transition: background 0.2s;
        }
        .bs-add-btn:active { background: #333; }
        .bs-add-btn.disabled {
          background: #ccc;
          cursor: not-allowed;
        }
`;
