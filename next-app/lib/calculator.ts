import {
  AccountCalcData,
  CalcTotals,
  ResourceData,
  ResourcePrices,
  ResourceType,
} from './types';
import { RESOURCES, TRADING_POST_CONFIG, STOREHOUSE_CONFIG } from './utils';
import type { GameAccount } from './types';

const EMPTY_TOTALS = (): CalcTotals => ({
  food_sent: 0, food_received: 0,
  wood_sent: 0, wood_received: 0,
  stone_sent: 0, stone_received: 0,
  gold_sent: 0, gold_received: 0,
  total_trips: 0,
  estimated_value: 0,
  tax_rate: 0,
  has_insufficient_stock: false,
});

/** Build per-account resource data from raw accounts */
export function buildAccountData(accounts: GameAccount[]): AccountCalcData[] {
  return accounts.map(acc => {
    const tpConfig = TRADING_POST_CONFIG[acc.trading_post_level];
    const shConfig = STOREHOUSE_CONFIG[acc.storehouse_level];
    const taxRate = tpConfig?.tax_rate ?? 0;
    const capacityPerTrip = tpConfig?.capacity_per_trip ?? 0;

    const resources = {} as Record<ResourceType, ResourceData>;
    for (const res of RESOURCES) {
      const protection = shConfig?.[res] ?? 0;
      const stock = acc.resource_stock?.[res] ?? 0;
      const sendableGross = Math.max(0, stock - protection);
      const sendableNet = Math.floor(sendableGross / (1 + taxRate));
      resources[res] = {
        stock, protection, sendableGross, sendableNet,
        required_gross: 0, required_net: 0, trips: 0,
      };
    }
    return { account: acc, tax_rate: taxRate, capacity_per_trip: capacityPerTrip, resources };
  });
}

/** Calculate trips for a net amount */
function calcTrips(net: number, capacityPerTrip: number): number {
  if (capacityPerTrip <= 0 || net <= 0) return 0;
  return Math.ceil(net / capacityPerTrip);
}

/** Sum totals from accountsData and compute derived fields */
function sumTotals(accountsData: AccountCalcData[], prices: ResourcePrices): CalcTotals {
  const totals = EMPTY_TOTALS();
  for (const accData of accountsData) {
    for (const res of RESOURCES) {
      totals[`${res}_sent`] += accData.resources[res].required_gross;
      totals[`${res}_received`] += accData.resources[res].required_net;
      totals.total_trips += accData.resources[res].trips;
    }
  }
  let totalSent = 0, totalRecv = 0;
  for (const res of RESOURCES) {
    totals.estimated_value += (totals[`${res}_received`] / 1_000_000) * prices[res];
    totalSent += totals[`${res}_sent`];
    totalRecv += totals[`${res}_received`];
  }
  if (totalSent > 0 && totalRecv > 0) {
    totals.tax_rate = Math.round(((totalSent - totalRecv) / totalRecv) * 100 * 100) / 100;
  }
  return totals;
}

// ─── Mode: Proportional (Single / Accounts) ──────────────────────────────────

export function calculateProportional(
  accounts: GameAccount[],
  targets: Record<ResourceType, number>,
  prices: ResourcePrices,
): { accountsData: AccountCalcData[]; totals: CalcTotals; warnings: string[] } {
  const accountsData = buildAccountData(accounts);
  const warnings: string[] = [];

  // Compute total sendable net per resource
  const totalSendableNet = { food: 0, wood: 0, stone: 0, gold: 0 } as Record<ResourceType, number>;
  for (const accData of accountsData) {
    for (const res of RESOURCES) {
      totalSendableNet[res] += accData.resources[res].sendableNet;
    }
  }

  for (const res of RESOURCES) {
    const target = targets[res];
    if (target <= 0) continue;

    const netCap = totalSendableNet[res];
    let scaling = 0;

    if (netCap <= 0) {
      warnings.push(`Stok ${res} yang aman dikirim adalah 0.`);
      continue;
    } else if (target > netCap) {
      scaling = 1.0;
      warnings.push(`Stok bersih gabungan untuk ${res} (${netCap.toLocaleString('id-ID')}) tidak mencukupi target (${target.toLocaleString('id-ID')})!`);
    } else {
      scaling = target / netCap;
    }

    for (const accData of accountsData) {
      const r = accData.resources[res];
      r.required_gross = scaling >= 1.0
        ? r.sendableGross
        : Math.round(r.sendableGross * scaling);
      r.required_net = Math.floor(r.required_gross / (1 + accData.tax_rate));
      r.trips = calcTrips(r.required_net, accData.capacity_per_trip);
    }
  }

  return { accountsData, totals: sumTotals(accountsData, prices), warnings };
}

// ─── Mode: Fair-share Multi ───────────────────────────────────────────────────

export function calculateFairShare(
  accounts: GameAccount[],
  targets: Record<ResourceType, number>,
  prices: ResourcePrices,
): { accountsData: AccountCalcData[]; totals: CalcTotals; warnings: string[] } {
  const accountsData = buildAccountData(accounts);
  const warnings: string[] = [];

  const globalCapNet = { food: 0, wood: 0, stone: 0, gold: 0 } as Record<ResourceType, number>;
  for (const accData of accountsData) {
    for (const res of RESOURCES) globalCapNet[res] += accData.resources[res].sendableNet;
  }

  for (const res of RESOURCES) {
    const target = targets[res];
    if (target <= 0) continue;

    const cap = globalCapNet[res];
    if (cap <= 0) { warnings.push(`Kapasitas ${res} seluruh akun adalah 0.`); continue; }

    if (target > cap) {
      warnings.push(`Kapasitas bersih gabungan ${res} (${cap.toLocaleString('id-ID')}) tidak mencukupi target (${target.toLocaleString('id-ID')})!`);
      for (const accData of accountsData) {
        const r = accData.resources[res];
        r.required_gross = r.sendableGross;
        r.required_net = r.sendableNet;
        r.trips = calcTrips(r.required_net, accData.capacity_per_trip);
      }
      continue;
    }

    // Fair-share: sort by sendable_net ASC, distribute equally
    const indices = accountsData.map((_, i) => i)
      .sort((a, b) => accountsData[a].resources[res].sendableNet - accountsData[b].resources[res].sendableNet);

    let remaining = target;
    let remainingAccounts = indices.length;
    const assignments = new Array(accountsData.length).fill(0);

    for (const idx of indices) {
      if (remainingAccounts <= 0 || remaining <= 0) break;
      const equalShare = remaining / remainingAccounts;
      const maxNet = accountsData[idx].resources[res].sendableNet;
      const contribution = Math.min(maxNet, equalShare);
      assignments[idx] = contribution;
      remaining -= contribution;
      remainingAccounts--;
    }

    accountsData.forEach((accData, idx) => {
      const netAssigned = Math.round(assignments[idx]);
      if (netAssigned <= 0) return;
      const grossNeeded = Math.min(
        Math.ceil(netAssigned * (1 + accData.tax_rate)),
        accData.resources[res].sendableGross,
      );
      const netActual = Math.floor(grossNeeded / (1 + accData.tax_rate));
      accData.resources[res].required_gross = grossNeeded;
      accData.resources[res].required_net = netActual;
      accData.resources[res].trips = calcTrips(netActual, accData.capacity_per_trip);
    });
  }

  return { accountsData, totals: sumTotals(accountsData, prices), warnings };
}

// ─── Mode: Manual (input net → compute gross) ────────────────────────────────

export function calculateManual(
  accounts: GameAccount[],
  manualInputs: Record<string, Record<ResourceType, number>>, // accId → res → net value
  prices: ResourcePrices,
): { accountsData: AccountCalcData[]; totals: CalcTotals; warnings: string[] } {
  const accountsData = buildAccountData(accounts);
  const warnings: string[] = [];
  let hasInsufficient = false;

  for (const accData of accountsData) {
    const accKey = String(accData.account.id);
    for (const res of RESOURCES) {
      const netTarget = manualInputs[accKey]?.[res] ?? 0;
      const r = accData.resources[res];

      if (netTarget <= 0) continue;

      if (netTarget > r.sendableNet) {
        warnings.push(`Stok bersih ${res} di akun "${accData.account.name}" tidak mencukupi! Target net ${netTarget.toLocaleString('id-ID')}, stok aman bersih ${r.sendableNet.toLocaleString('id-ID')}.`);
        hasInsufficient = true;
        r.required_gross = r.sendableGross;
        r.required_net = r.sendableNet;
      } else {
        const grossNeeded = Math.ceil(netTarget * (1 + accData.tax_rate));
        r.required_gross = Math.min(grossNeeded, r.sendableGross);
        r.required_net = Math.floor(r.required_gross / (1 + accData.tax_rate));
      }
      r.trips = calcTrips(r.required_net, accData.capacity_per_trip);
    }
  }

  const totals = sumTotals(accountsData, prices);
  totals.has_insufficient_stock = hasInsufficient;
  return { accountsData, totals, warnings };
}
