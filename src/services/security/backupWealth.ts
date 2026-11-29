type Row = Record<string, unknown>;
const object = (v: unknown): v is Row => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const nonnegative = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const finite = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const date = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));
const choice = (v: unknown, options: string[]) => typeof v === 'string' && options.includes(v);

// Keep the discriminated details used by wealth screens safe before restoring them.
const fields: Record<string, { text?: string[]; numbers?: string[] }> = {
  cash: { text: ['currency'] },
  bank: { text: ['currency', 'accountType'] },
  gold: { text: ['goldType', 'unit'], numbers: ['weight', 'purchasePriceRial', 'currentPricePerUnitRial'] },
  silver: { text: ['silverType', 'unit'], numbers: ['weight', 'purity', 'purchasePriceRial', 'currentPricePerUnitRial'] },
  currency: { text: ['currencyCode'], numbers: ['amount', 'averagePurchaseRateRial', 'currentRateRial'] },
  crypto: { text: ['symbol', 'name'], numbers: ['quantity', 'averageBuyPriceRial', 'currentPriceRial'] },
  stock: { text: ['symbol', 'company', 'market'], numbers: ['quantity', 'averagePurchasePriceRial', 'currentPriceRial'] },
  fund: { text: ['fundName', 'fundType'], numbers: ['units', 'purchaseNavRial', 'currentNavRial'] },
  real_estate: { text: ['propertyType', 'city'], numbers: ['areaSqm', 'ownershipPercent', 'purchasePriceRial', 'estimatedValueRial'] },
  vehicle: { text: ['brand', 'model'], numbers: ['year', 'purchasePriceRial', 'estimatedValueRial', 'ownershipPercent'] },
  jewelry: { text: ['category'], numbers: ['purchasePriceRial', 'estimatedValueRial'] },
  collectible: { text: ['category'], numbers: ['purchasePriceRial', 'estimatedValueRial'] },
  business: { text: ['businessName'], numbers: ['ownershipPercent', 'estimatedBusinessValueRial', 'investmentAmountRial'] },
  other: { numbers: ['purchaseValueRial', 'currentValueRial'] },
};
const assetClasses = Object.keys(fields);
const enums: Record<string, Record<string, string[]>> = {
  bank: { accountType: ['checking', 'savings', 'deposit', 'short_term', 'long_term'] },
  gold: { goldType: ['melted', 'emami', 'bahar', 'half', 'quarter', 'grami', 'karat18', 'karat24', 'jewelry', 'other'], unit: ['gram', 'mithqal', 'coin', 'piece'] },
  silver: { silverType: ['raw', 'bar', 'coin', 'jewelry', 'other'], unit: ['gram', 'kilogram', 'ounce'] },
  stock: { market: ['iran', 'us', 'other'] },
  fund: { fundType: ['income', 'equity', 'mixed', 'gold', 'index', 'other'] },
  real_estate: { propertyType: ['apartment', 'house', 'land', 'commercial', 'office', 'warehouse', 'other'] },
  jewelry: { category: ['ring', 'necklace', 'bracelet', 'earring', 'watch', 'other'] },
  collectible: { category: ['art', 'watch', 'collectible', 'antique', 'other'] },
};

export function accountDetailsValid(account: Row): boolean {
  if (account.assetClass != null && !choice(account.assetClass, assetClasses)) return false;
  if (account.liquidity != null && !choice(account.liquidity, ['high', 'medium', 'low'])) return false;
  if (account.priceSource != null && !choice(account.priceSource, ['manual', 'provider'])) return false;
  if (account.assetId != null && !choice(account.assetId, ['gold_gram', 'gold_coin', 'usd', 'eur', 'usdt', 'silver', 'crypto', 'other'])) return false;
  if (!['quantity', 'unitPriceRial', 'liabilityRial'].every(k => account[k] == null || nonnegative(account[k]))) return false;
  // Older migrations used the current balance as cost basis, including overdrafts.
  if (account.costBasisRial != null && !finite(account.costBasisRial)) return false;
  if (account.priceUpdatedAt != null && !date(account.priceUpdatedAt)) return false;
  if (account.valueHistory != null && (!Array.isArray(account.valueHistory) ||
    !account.valueHistory.every(p => object(p) && date(p.date) && finite(p.valueRial) && choice(p.source, ['manual', 'provider']) && (p.note == null || typeof p.note === 'string')))) return false;
  if (account.details == null) return true; // Pre-wealth accounts are still supported.
  const d = account.details;
  if (!object(d) || !choice(d.class, assetClasses)) return false;
  if (account.assetClass != null && d.class !== account.assetClass) return false;
  const spec = fields[d.class as string];
  if (d.class === 'cash' && !finite(d.amount)) return false;
  if (!(spec.text ?? []).every(k => typeof d[k] === 'string') ||
    !(spec.numbers ?? []).every(k => nonnegative(d[k]))) return false;
  if (!Object.entries(enums[d.class as string] ?? {}).every(([k, options]) => choice(d[k], options))) return false;
  for (const [key, value] of Object.entries(d)) {
    if (value == null) continue;
    if (d.class === 'cash' && key === 'amount') {
      if (!finite(value)) return false;
    } else if (key.endsWith('Rial') || ['amount', 'weight', 'purity', 'quantity', 'ownershipPercent', 'year', 'units', 'areaSqm'].includes(key)) {
      if (!nonnegative(value)) return false;
    } else if (key === 'purchaseDate') {
      if (!date(value)) return false;
    } else if (key === 'valueAsBullion') {
      if (typeof value !== 'boolean') return false;
    } else if (key !== 'lots' && typeof value !== 'string') return false;
  }
  if (d.ownershipPercent != null && (d.ownershipPercent as number) > 100) return false;
  if (d.lots != null && (!Array.isArray(d.lots) || !d.lots.every(lot =>
    object(lot) && typeof lot.id === 'string' && nonnegative(lot.amount) && nonnegative(lot.purchaseRateRial) &&
    (lot.purchaseDate == null || date(lot.purchaseDate))))) return false;
  return true;
}
