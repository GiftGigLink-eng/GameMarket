/**
 * Internationalisation helpers: countries, currencies, number/date formatting and time zones.
 *
 * Built only on the platform `Intl` API, so there are no extra dependencies and no cost.
 *
 * IMPORTANT: GameMarket never converts prices. A price is always shown in the provider's own
 * currency together with its ISO 4217 code (there is no reliable, free exchange-rate source in
 * scope for this release).
 */
import { readStored, writeStored } from './storage.js';

/* ------------------------------------------------------------------ */
/* Countries (ISO 3166-1 alpha-2)                                      */
/* ------------------------------------------------------------------ */

/** Inhabited states and territories. Uninhabited territories are intentionally left out. */
export const COUNTRY_CODES: string[] = (
  'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK ' +
  'FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS ' +
  'IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ' +
  'ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL ' +
  'PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC ' +
  'TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

export function isCountryCode(value: unknown): value is string {
  return typeof value === 'string' && COUNTRY_CODES.includes(value);
}

/** Flag emoji built from the two regional-indicator letters. Some desktop OSes show the letters instead. */
export function countryFlag(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map(c => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export function countryName(code: string, locale = getLocale()): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export interface CountryOption { code: string; name: string; flag: string }

export function countryOptions(locale = getLocale()): CountryOption[] {
  return COUNTRY_CODES
    .map(code => ({ code, name: countryName(code, locale), flag: countryFlag(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
}

/* ------------------------------------------------------------------ */
/* Currencies (ISO 4217)                                               */
/* ------------------------------------------------------------------ */

/** Kept in sync with the `currency` list in firestore.rules (a unit test enforces this). */
export const CURRENCY_CODES: string[] = (
  'USD EUR GBP CAD AUD NZD CHF SEK NOK DKK PLN CZK HUF RON UAH TRY ILS AED SAR QAR KWD EGP MAD NGN GHS KES ' +
  'UGX TZS ZAR XOF XAF ETB RWF INR PKR BDT LKR CNY JPY KRW HKD SGD MYR IDR PHP THB VND TWD BRL MXN ARS CLP ' +
  'COP PEN'
).split(' ');

export function isCurrencyCode(value: unknown): value is string {
  return typeof value === 'string' && CURRENCY_CODES.includes(value);
}

export function currencyName(code: string, locale = getLocale()): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'currency' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Number of minor-unit digits the currency allows (JPY = 0, USD = 2, KWD = 3). */
export function currencyDigits(code: string): number {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

export interface MoneyParts { text: string; code: string }

/** Formats an amount in its own currency, e.g. `{ text: '₦5,000', code: 'NGN' }`. No conversion. */
export function formatMoney(amount: number, currency: string, locale = getLocale()): MoneyParts {
  const code = isCurrencyCode(currency) ? currency : String(currency || '').toUpperCase();
  if (!Number.isFinite(amount)) return { text: '—', code };
  try {
    const digits = currencyDigits(code);
    const whole = Number.isInteger(amount);
    const text = new Intl.NumberFormat(locale, {
      style: 'currency', currency: code, currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: whole ? 0 : digits, maximumFractionDigits: digits
    }).format(amount);
    return { text, code };
  } catch {
    return { text: `${code} ${amount}`, code };
  }
}

export type PricingType = 'fixed' | 'starting_at';

/** One line such as `From ₦5,000 NGN`; the currency code is always explicit. */
export function formatPriceLine(
  price: { priceAmount?: number; currency?: string; pricingType?: PricingType },
  locale = getLocale()
): string {
  if (typeof price.priceAmount !== 'number' || !price.currency) return 'Contact for pricing';
  const { text, code } = formatMoney(price.priceAmount, price.currency, locale);
  return `${price.pricingType === 'starting_at' ? 'From ' : ''}${text} ${code}`;
}

/* ------------------------------------------------------------------ */
/* Locale and time zone preferences (per device, stored locally)       */
/* ------------------------------------------------------------------ */

const LOCALE_KEY = 'gm_locale';
const TZ_KEY = 'gm_timezone';

export function detectLocale(): string {
  try {
    const first = typeof navigator !== 'undefined' ? navigator.languages?.[0] || navigator.language : '';
    return first || 'en';
  } catch {
    return 'en';
  }
}

export function getLocale(): string {
  const saved = readStored(LOCALE_KEY);
  if (saved && isValidLocale(saved)) return saved;
  return detectLocale();
}

export function setLocalePreference(locale: string | null) {
  writeStored(LOCALE_KEY, locale && isValidLocale(locale) ? locale : null);
}

export function isValidLocale(locale: string): boolean {
  try {
    return Intl.getCanonicalLocales(locale).length === 1;
  } catch {
    return false;
  }
}

export function detectTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function getTimeZone(): string {
  const saved = readStored(TZ_KEY);
  if (saved && isValidTimeZone(saved)) return saved;
  return detectTimeZone();
}

export function setTimeZonePreference(zone: string | null) {
  writeStored(TZ_KEY, zone && isValidTimeZone(zone) ? zone : null);
}

export function isValidTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export function timeZoneOptions(): string[] {
  const fn = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
  const list = typeof fn === 'function' ? fn.call(Intl, 'timeZone') : [];
  const base = list.length ? list : ['UTC', 'Africa/Lagos', 'Africa/Johannesburg', 'Europe/London', 'America/New_York', 'Asia/Kolkata', 'Asia/Tokyo'];
  const detected = detectTimeZone();
  return base.includes(detected) ? base : [detected, ...base];
}

/* ------------------------------------------------------------------ */
/* Date and time                                                       */
/* ------------------------------------------------------------------ */

/** Converts a Firestore Timestamp, `{seconds}` object or epoch number to milliseconds (0 if unknown). */
export function toMillis(value: unknown): number {
  if (typeof value === 'number') return value;
  if (value && typeof value === 'object') {
    const v = value as { toMillis?: () => number; seconds?: number };
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (typeof v.seconds === 'number') return v.seconds * 1000;
  }
  return 0;
}

export interface DateOptions { locale?: string; timeZone?: string }

export function formatDate(value: unknown, opts: DateOptions = {}): string {
  const ms = toMillis(value);
  if (!ms) return '';
  return new Intl.DateTimeFormat(opts.locale ?? getLocale(), {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: opts.timeZone ?? getTimeZone()
  }).format(ms);
}

/** Date and time with the zone abbreviation, e.g. `12 Dec 2026, 14:00 WAT`, in the viewer's zone. */
export function formatDateTime(value: unknown, opts: DateOptions = {}): string {
  const ms = toMillis(value);
  if (!ms) return '';
  return new Intl.DateTimeFormat(opts.locale ?? getLocale(), {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    timeZoneName: 'short', timeZone: opts.timeZone ?? getTimeZone()
  }).format(ms);
}

const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

/** `just now`, `2m ago`, `1h ago`, `3d ago`; older than a week falls back to a date. */
export function relativeTime(value: unknown, now = Date.now(), opts: DateOptions = {}): string {
  const ms = toMillis(value);
  if (!ms) return '';
  const diff = now - ms;
  const rtf = new Intl.RelativeTimeFormat(opts.locale ?? getLocale(), { numeric: 'auto', style: 'narrow' });
  if (diff < 45_000 && diff > -45_000) return rtf.format(0, 'second');
  if (Math.abs(diff) < HOUR) return rtf.format(-Math.round(diff / MINUTE), 'minute');
  if (Math.abs(diff) < DAY) return rtf.format(-Math.round(diff / HOUR), 'hour');
  if (Math.abs(diff) < 7 * DAY) return rtf.format(-Math.round(diff / DAY), 'day');
  return formatDate(ms, opts);
}

/** Whole days from `now` until `due` (negative when overdue). */
export function daysUntil(due: unknown, now = Date.now()): number | null {
  const ms = toMillis(due);
  return ms ? Math.ceil((ms - now) / DAY) : null;
}

export function formatNumber(value: number, locale = getLocale(), maximumFractionDigits = 1): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits }).format(value);
}

/* ------------------------------------------------------------------ */
/* <input type="datetime-local"> helpers (wall-clock time in a chosen zone) */
/* ------------------------------------------------------------------ */

/** `yyyy-MM-ddTHH:mm` showing instant `ms` as wall-clock time in `timeZone`. */
export function toZonedInputValue(ms: number, timeZone = getTimeZone()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date(ms));
  const v = (type: string) => parts.find(p => p.type === type)?.value ?? '00';
  return `${v('year')}-${v('month')}-${v('day')}T${v('hour')}:${v('minute')}`;
}

/** Inverse of {@link toZonedInputValue}: the instant at which `timeZone` shows that wall-clock time. */
export function fromZonedInputValue(value: string, timeZone = getTimeZone()): number {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return NaN;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const wanted = Date.UTC(y, mo - 1, d, h, mi);
  let ms = wanted;
  for (let i = 0; i < 2; i++) ms += wanted - Date.parse(`${toZonedInputValue(ms, timeZone)}:00Z`);
  return ms;
}

/* ------------------------------------------------------------------ */
/* Suggested currency (only a default in forms; the provider can change it) */
/* ------------------------------------------------------------------ */

const EURO = 'AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK'.split(' ');
const CURRENCY_BY_COUNTRY: Record<string, string> = {
  US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', NZ: 'NZD', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON',
  UA: 'UAH', TR: 'TRY', IL: 'ILS', AE: 'AED', SA: 'SAR', QA: 'QAR', KW: 'KWD', EG: 'EGP', MA: 'MAD', NG: 'NGN', GH: 'GHS', KE: 'KES', UG: 'UGX',
  TZ: 'TZS', ZA: 'ZAR', SN: 'XOF', CI: 'XOF', CM: 'XAF', ET: 'ETB', RW: 'RWF', IN: 'INR', PK: 'PKR', BD: 'BDT', LK: 'LKR', CN: 'CNY', JP: 'JPY',
  KR: 'KRW', HK: 'HKD', SG: 'SGD', MY: 'MYR', ID: 'IDR', PH: 'PHP', TH: 'THB', VN: 'VND', TW: 'TWD', BR: 'BRL', MX: 'MXN', AR: 'ARS', CL: 'CLP',
  CO: 'COP', PE: 'PEN', ...Object.fromEntries(EURO.map(c => [c, 'EUR']))
};

/** A sensible starting currency for a provider's country; falls back to USD. */
export function defaultCurrencyFor(country: string | undefined): string {
  return (country && CURRENCY_BY_COUNTRY[country]) || 'USD';
}
