// Server facade for the shared, browser-safe pilot domain.
import { DomainError, minorMoney } from '../../apps/web/logistics-contract.js';
export { DomainError, PROVIDERS, QUOTE_TTL_MS, STATUSES, validateRoute, demoOffers, createLogisticsStore, minorMoney as money } from '../../apps/web/logistics-contract.js';
const ledgerFail = (status, code, message) => { throw new DomainError(status, code, message); };
// Validate accounting batches before writing to a future transactional ledger.
// Amounts are integer minor units; no actual funds or persistence here.
export function validateLedgerBatch(lines) {
  if (!Array.isArray(lines) || lines.length < 2) ledgerFail(400, 'invalid_ledger', 'At least two ledger entries required.');
  let debits = 0n, credits = 0n;
  for (const line of lines) {
    if (!line || typeof line.account !== 'string' || !line.account.trim() || !['debit', 'credit'].includes(line.side)) ledgerFail(400, 'invalid_ledger', 'Invalid ledger entry.');
    minorMoney(line.minor, line.currency);
    if (!line.minor) ledgerFail(400, 'invalid_ledger', 'Zero-value entries are not allowed.');
    if (line.side === 'debit') debits += BigInt(line.minor);
    else credits += BigInt(line.minor);
  }
  if (debits !== credits) ledgerFail(400, 'unbalanced_ledger', 'Ledger batch must balance.');
  return { balanced: true, totalMinor: debits.toString(), currency: 'NGN' };
}
