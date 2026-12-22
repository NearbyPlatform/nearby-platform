import { randomUUID, randomBytes } from 'node:crypto';

export class DomainError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const fail = (status, code, message) => { throw new DomainError(status, code, message); };
const cities = new Set(['Lagos', 'Abuja', 'Ibadan', 'Port Harcourt', 'Enugu', 'Benin City']);
const parcelTypes = new Set(['documents', 'small', 'medium']);
export const PROVIDERS = Object.freeze([
  Object.freeze({ id: 'demo-flex', name: 'Nearby Flex (sample)', service: 'Economy', base: 180000, days: '2–3 days' }),
  Object.freeze({ id: 'demo-direct', name: 'Nearby Direct (sample)', service: 'Standard', base: 290000, days: '1–2 days' }),
  Object.freeze({ id: 'demo-priority', name: 'Nearby Priority (sample)', service: 'Express', base: 460000, days: '1 day' })
]);
export const QUOTE_TTL_MS = 15 * 60 * 1000;
export const STATUSES = Object.freeze(['booked', 'picked_up', 'in_transit', 'delivered']);
export function validateRoute(input) {
  if (!input || !cities.has(input.origin) || !cities.has(input.destination) || !parcelTypes.has(input.parcelType)) {
    fail(400, 'invalid_route', 'Choose supported sample cities and parcel size.');
  }
  return { origin: input.origin, destination: input.destination, parcelType: input.parcelType };
}
export function money(minor, currency = 'NGN') {
  if (!Number.isSafeInteger(minor) || minor < 0 || currency !== 'NGN') fail(400, 'invalid_money', 'Expected non-negative integer kobo in NGN.');
  return { minor, currency };
}
// Illustrative deterministic rates, never live carrier quotes.
export function demoOffers(input) {
  const route = validateRoute(input);
  const distanceFee = route.origin === route.destination ? 0 : 200000;
  const parcelFee = { documents: 0, small: 60000, medium: 120000 }[route.parcelType];
  return PROVIDERS.map(p => ({
    providerId: p.id, provider: p.name, service: p.service, estimate: p.days,
    amount: money(p.base + distanceFee + parcelFee),
    breakdown: { base: p.base, route: distanceFee, parcel: parcelFee },
    source: 'demo', eligible: true
  }));
}
export function createLogisticsStore({ now = Date.now, uuid = randomUUID } = {}) {
  const quotes = new Map(), bookings = new Map(), requests = new Map();
  const owned = (map, owner, id) => {
    const item = map.get(id);
    if (!item || item.owner !== owner) fail(404, 'not_found', 'Record not found.');
    return item;
  };
  const publicRecord = ({ owner, ...rest }) => structuredClone(rest);
  function quote(owner, input) {
    const route = validateRoute(input);
    if (quotes.size >= 2000) {
      for (const [id, q] of quotes) if (q.expiresAt <= now()) quotes.delete(id);
      if (quotes.size >= 2000) fail(503, 'demo_capacity', 'Demo capacity reached; try again later.');
    }
    const createdAt = now();
    const q = { id: uuid(), owner, route, offers: demoOffers(route), expiresAt: createdAt + QUOTE_TTL_MS, mode: 'demo' };
    quotes.set(q.id, q);
    return publicRecord(q);
  }
  function book(owner, { quoteId, providerId } = {}, key) {
    if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(key)) fail(400, 'invalid_idempotency_key', 'An idempotency key is required.');
    if (typeof quoteId !== 'string' || typeof providerId !== 'string') fail(400, 'invalid_booking', 'Select a quote and provider.');
    const requestKey = JSON.stringify([owner, key]);
    const fingerprint = JSON.stringify([quoteId, providerId]);
    const previous = requests.get(requestKey);
    if (previous) {
      if (previous.fingerprint !== fingerprint) fail(409, 'idempotency_conflict', 'Idempotency key already used for another request.');
      return publicRecord(bookings.get(previous.bookingId));
    }
    const q = owned(quotes, owner, quoteId);
    if (q.expiresAt <= now()) fail(409, 'quote_expired', 'Quote expired; request a new quote.');
    const offer = q.offers.find(o => o.providerId === providerId && o.eligible);
    if (!offer) fail(400, 'invalid_provider', 'Provider is not available for this quote.');
    if (bookings.size >= 1000) fail(503, 'demo_capacity', 'Demo booking capacity reached.');
    const at = new Date(now()).toISOString();
    const booking = {
      id: uuid(), owner, tracking: 'DEMO-' + randomBytes(6).toString('hex').toUpperCase(),
      route: q.route, offer, status: 'booked', mode: 'demo', paymentStatus: 'not_collected',
      events: [{ status: 'booked', at, source: 'demo' }], createdAt: at
    };
    bookings.set(booking.id, booking);
    requests.set(requestKey, { fingerprint, bookingId: booking.id });
    return publicRecord(booking);
  }
  function advance(owner, id) {
    const b = owned(bookings, owner, id);
    const next = STATUSES[STATUSES.indexOf(b.status) + 1];
    if (!next) fail(409, 'terminal_status', 'Sample delivery is already complete.');
    b.status = next;
    b.events.push({ status: next, at: new Date(now()).toISOString(), source: 'demo' });
    return publicRecord(b);
  }
  return {
    quote, book, advance,
    get: (owner, id) => publicRecord(owned(bookings, owner, id)),
    list: owner => [...bookings.values()].filter(b => b.owner === owner).map(publicRecord),
    summary: () => ({
      quotes: quotes.size, bookings: bookings.size,
      delivered: [...bookings.values()].filter(b => b.status === 'delivered').length,
      paymentsCollectedMinor: 0, mode: 'demo'
    })
  };
}
// Validate accounting batches before writing to a future transactional ledger.
// Amounts are integer minor units; no actual funds or persistence here.
export function validateLedgerBatch(lines) {
  if (!Array.isArray(lines) || lines.length < 2) fail(400, 'invalid_ledger', 'At least two ledger entries required.');
  let debits = 0n, credits = 0n;
  for (const line of lines) {
    if (!line || typeof line.account !== 'string' || !line.account.trim() || !['debit', 'credit'].includes(line.side)) fail(400, 'invalid_ledger', 'Invalid ledger entry.');
    money(line.minor, line.currency);
    if (!line.minor) fail(400, 'invalid_ledger', 'Zero-value entries are not allowed.');
    if (line.side === 'debit') debits += BigInt(line.minor);
    else credits += BigInt(line.minor);
  }
  if (debits !== credits) fail(400, 'unbalanced_ledger', 'Ledger batch must balance.');
  return { balanced: true, totalMinor: debits.toString(), currency: 'NGN' };
}
