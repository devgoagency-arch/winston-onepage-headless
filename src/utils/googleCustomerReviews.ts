export const GCR_MERCHANT_ID = 668385028;

export const GCR_PAID_STATUSES: readonly string[] = [
    'processing',
    'completed',
    'transaccion-aprobada',
    'addi-approved',
];

const GCR_ALLOWED_HOSTNAME = 'www.winstonandharrystore.com';
const GCR_PLATFORM_SCRIPT_URL = 'https://apis.google.com/js/platform.js';
const GCR_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GCR_COUNTRY_REGEX = /^[A-Z]{2}$/;
const GCR_WIN_FLAG = '__whGcrOptinTriggered';

export interface BogotaDateParts {
    year: number;
    month: number;
    day: number;
}

export interface GcrOrderBilling {
    country?: string | null;
}

export interface GcrOrderLike {
    id?: unknown;
    status?: unknown;
    email?: unknown;
    billing?: GcrOrderBilling | null;
}

export interface GcrOptinPayload {
    merchant_id: number;
    order_id: string;
    email: string;
    delivery_country: string;
    estimated_delivery_date: string;
}

export function bogotaDateParts(date: Date): BogotaDateParts {
    const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Bogota',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    const year = Number(parts.find((p) => p.type === 'year')?.value);
    const month = Number(parts.find((p) => p.type === 'month')?.value);
    const day = Number(parts.find((p) => p.type === 'day')?.value);
    return { year, month, day };
}

export function addBusinessDays(date: Date, days: number): string {
    const { year, month, day } = bogotaDateParts(date);
    const current = new Date(Date.UTC(year, month - 1, day));
    let added = 0;

    while (added < days) {
        current.setUTCDate(current.getUTCDate() + 1);
        const dayOfWeek = current.getUTCDay();
        if (dayOfWeek !== 0 && dayOfWeek !== 6) {
            added += 1;
        }
    }

    const yyyy = String(current.getUTCFullYear()).padStart(4, '0');
    const mm = String(current.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(current.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

export function isValidGcrEmail(email: unknown): boolean {
    if (typeof email !== 'string') return false;
    return GCR_EMAIL_REGEX.test(email.trim());
}

export function shouldShowGcrOptin(
    order: GcrOrderLike | null | undefined,
    hostname: string
): boolean {
    if (hostname !== GCR_ALLOWED_HOSTNAME) return false;
    if (!order || typeof order !== 'object') return false;
    if (typeof order.id !== 'number' || !Number.isInteger(order.id) || order.id <= 0) {
        return false;
    }
    if (typeof order.status !== 'string') return false;
    const normalizedStatus = order.status.trim().toLowerCase();
    if (!GCR_PAID_STATUSES.includes(normalizedStatus)) return false;
    if (!isValidGcrEmail(order.email)) return false;
    return true;
}

export function buildGcrOptinPayload(
    order: GcrOrderLike,
    now: Date = new Date()
): GcrOptinPayload {
    const rawCountry =
        typeof order.billing?.country === 'string'
            ? order.billing.country.trim().toUpperCase()
            : '';
    const deliveryCountry = GCR_COUNTRY_REGEX.test(rawCountry) ? rawCountry : 'CO';

    return {
        merchant_id: GCR_MERCHANT_ID,
        order_id: String(order.id),
        email: typeof order.email === 'string' ? order.email.trim() : '',
        delivery_country: deliveryCountry,
        estimated_delivery_date: addBusinessDays(now, 4),
    };
}

export function showGcrOptin(
    order: GcrOrderLike | null | undefined,
    win: any = typeof window !== 'undefined' ? window : undefined
): boolean {
    try {
        if (!win || !win.document) return false;

        const hostname = typeof win.location?.hostname === 'string' ? win.location.hostname : '';
        if (!shouldShowGcrOptin(order, hostname)) return false;

        const storageKey = `gcr_optin_${order!.id}`;
        try {
            if (win.localStorage?.getItem(storageKey) === '1') {
                return false;
            }
        } catch {
            // localStorage may be unavailable; continue with in-memory guard
        }

        if (win[GCR_WIN_FLAG]) {
            return false;
        }
        win[GCR_WIN_FLAG] = true;

        const payload = buildGcrOptinPayload(order!);

        const script = win.document.createElement('script');
        script.src = GCR_PLATFORM_SCRIPT_URL;
        script.async = true;
        script.defer = true;
        script.onload = () => {
            try {
                if (!win.gapi || typeof win.gapi.load !== 'function') return;
                win.gapi.load('surveyoptin', () => {
                    try {
                        if (
                            win.gapi?.surveyoptin &&
                            typeof win.gapi.surveyoptin.render === 'function'
                        ) {
                            win.gapi.surveyoptin.render(payload);
                            try {
                                win.localStorage?.setItem(storageKey, '1');
                            } catch {
                                // ignore storage errors
                            }
                        }
                    } catch {
                        // never break /gracias
                    }
                });
            } catch {
                // never break /gracias
            }
        };

        const target = win.document.head || win.document.body || win.document.documentElement;
        if (!target || typeof target.appendChild !== 'function') {
            return false;
        }
        target.appendChild(script);
        return true;
    } catch {
        return false;
    }
}
