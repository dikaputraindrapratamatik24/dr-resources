'use client';

import { useState } from 'react';
import { CalcTotals, AccountCalcData, ResourcePrices } from '@/lib/types';
import { RESOURCES, RESOURCE_DOT, RESOURCE_LABELS, cn, fmt } from '@/lib/utils';
import { AlertTriangle, Package, Loader2, Save } from 'lucide-react';
import { useRouter } from 'next/navigation';

export default function ResultsTable({ result, prices, activeTab, supabase, userId }: any) {
  const router = useRouter();
  const { accountsData, totals, warnings } = result;
  const [saving, setSaving] = useState(false);
  const [toName, setToName] = useState('');
  const [notes, setNotes] = useState('');

  if (!totals || (totals.total_trips === 0 && warnings.length === 0)) {
    return null; // Empty state
  }

  async function handleSaveTransaction() {
    if (!toName) return alert('Nama tujuan harus diisi.');
    if (!confirm('Simpan transaksi dan kurangi stok akun?')) return;
    
    setSaving(true);
    
    // 1. Create Transaction
    const { data: tx, error: txErr } = await supabase.from('transactions').insert({
      created_by: userId,
      to_name: toName,
      notes: notes || null,
      sent_at: new Date().toISOString(),
      kingdom: null, // can be extracted if needed
      total_food_sent: totals.food_sent,
      total_wood_sent: totals.wood_sent,
      total_stone_sent: totals.stone_sent,
      total_gold_sent: totals.gold_sent,
      total_food_received: totals.food_received,
      total_wood_received: totals.wood_received,
      total_stone_received: totals.stone_received,
      total_gold_received: totals.gold_received,
      total_estimated_value: totals.estimated_value
    }).select('id').single();

    if (txErr || !tx) {
      alert('Gagal membuat transaksi: ' + txErr?.message);
      setSaving(false);
      return;
    }

    // 2. Insert Contributions & Update Stock
    const contribs = [];
    for (const accData of accountsData as AccountCalcData[]) {
      const isContributing = RESOURCES.some(res => accData.resources[res].required_gross > 0);
      if (!isContributing) continue;

      contribs.push({
        transaction_id: tx.id,
        game_account_id: accData.account.id,
        food_sent: accData.resources.food.required_gross,
        wood_sent: accData.resources.wood.required_gross,
        stone_sent: accData.resources.stone.required_gross,
        gold_sent: accData.resources.gold.required_gross,
        food_received: accData.resources.food.required_net,
        wood_received: accData.resources.wood.required_net,
        stone_received: accData.resources.stone.required_net,
        gold_received: accData.resources.gold.required_net,
        tax_rate: accData.tax_rate,
        total_trips: Math.max(...RESOURCES.map(r => accData.resources[r].trips)),
        trip_details: null,
      });

      // Reduce stock in DB
      for (const res of RESOURCES) {
        const gross = accData.resources[res].required_gross;
        if (gross > 0) {
          const oldStock = accData.resources[res].stock;
          const newStock = Math.max(0, oldStock - gross);
          await supabase.from('resource_stocks').update({ [res]: newStock }).eq('game_account_id', accData.account.id);
        }
      }
    }

    await supabase.from('transaction_contributions').insert(contribs);

    setSaving(false);
    alert('Transaksi berhasil disimpan!');
    router.push('/transactions');
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      
      {/* WARNINGS */}
      {warnings.length > 0 && (
        <div className="bg-[#D9745A]/10 border-l-4 border-[#D9745A] p-4 rounded-r-xl">
          <div className="flex items-start">
            <AlertTriangle className="w-5 h-5 text-[#D9745A] mr-3 mt-0.5 shrink-0" />
            <div>
              <h4 className="text-sm font-bold text-[#D9745A]">Peringatan Kekurangan Stok</h4>
              <ul className="mt-2 text-xs text-[#D9745A]/80 list-disc list-inside space-y-1">
                {warnings.map((w: string, i: number) => <li key={i}>{w}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* RESULT TABLE */}
      <div className="card overflow-hidden">
        <div className="bg-[#0E3D40] text-white p-4 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider flex items-center gap-2">
            <CalculatorIcon /> Hasil Kalkulasi
          </h2>
        </div>
        
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF5EA] border-b border-[#E8DDC9] font-bold text-[#5C6E6E] uppercase tracking-wider text-[10px]">
                <th className="py-3 px-4">Akun</th>
                {RESOURCES.map(res => (
                  <th key={res} className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <div className={cn("w-2 h-2 rounded-full", RESOURCE_DOT[res])}></div>
                      {RESOURCE_LABELS[res]}
                    </div>
                  </th>
                ))}
                <th className="py-3 px-4 text-center">Trips</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8DDC9]/50">
              {accountsData.map((accData: AccountCalcData) => {
                const isUsed = RESOURCES.some(res => accData.resources[res].required_gross > 0);
                if (!isUsed) return null;

                return (
                  <tr key={accData.account.id} className="hover:bg-[#FAF5EA]/50">
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#0E3D40]">{accData.account.name}</div>
                      <div className="text-[10px] text-[#6B8079] mt-0.5">Tax: {(accData.tax_rate * 100).toFixed(0)}%</div>
                    </td>
                    
                    {RESOURCES.map(res => {
                      const r = accData.resources[res];
                      if (r.required_gross <= 0) return <td key={res} className="py-3 px-4 text-right text-[#6B8079]/30">-</td>;
                      
                      return (
                        <td key={res} className="py-3 px-4 text-right">
                          <div className="font-mono text-[#D9745A] font-bold text-[13px]" title="Gross dikirim">-{fmt(r.required_gross)}</div>
                          <div className="font-mono text-[#2BB673] font-semibold text-[10px] mt-0.5" title="Net diterima">+{fmt(r.required_net)}</div>
                        </td>
                      );
                    })}
                    
                    <td className="py-3 px-4 text-center">
                      <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-md bg-[#0E3D40]/10 text-[#0E3D40] font-bold text-xs">
                        {Math.max(...RESOURCES.map(r => accData.resources[r].trips))}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-[#FAF5EA] border-t border-[#E8DDC9]">
              <tr>
                <td className="py-4 px-4 font-bold text-[#0E3D40] uppercase text-[10px] tracking-wider">
                  <div className="mb-1">Total Gross:</div>
                  <div className="text-[#2BB673]">Total Net:</div>
                </td>
                {RESOURCES.map(res => (
                  <td key={res} className="py-4 px-4 text-right">
                    {totals[`${res}_sent`] > 0 ? (
                      <>
                        <div className="font-mono text-[#D9745A] font-bold text-sm mb-1">{fmt(totals[`${res}_sent`])}</div>
                        <div className="font-mono text-[#2BB673] font-extrabold text-xs">{fmt(totals[`${res}_received`])}</div>
                      </>
                    ) : <div className="text-[#6B8079]/30">-</div>}
                  </td>
                ))}
                <td className="py-4 px-4 text-center">
                  <div className="font-mono font-bold text-[#0E3D40] text-sm">
                    {totals.total_trips}
                  </div>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* SAVE TRANSACTION FORM */}
      {totals.total_trips > 0 && (
        <div className="card p-6 bg-gradient-to-br from-white to-[#FAF5EA]">
          <h3 className="text-sm font-bold text-[#0E3D40] uppercase tracking-wider mb-4 flex items-center gap-2">
            <Package className="w-4 h-4 text-[#2BB673]" /> Catat Transaksi & Kurangi Stok
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Nama / Tujuan / Pembeli <span className="text-[#D9745A]">*</span></label>
              <input 
                type="text" 
                required 
                value={toName} 
                onChange={e => setToName(e.target.value)} 
                placeholder="Misal: Mr. John Wick" 
                className="input bg-white" 
              />
            </div>
            <div>
              <label className="label">Catatan Tambahan</label>
              <input 
                type="text" 
                value={notes} 
                onChange={e => setNotes(e.target.value)} 
                placeholder="Misal: Lunas via PayPal" 
                className="input bg-white" 
              />
            </div>
          </div>
          <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-[#E8DDC9]">
            <div className="text-xs text-[#6B8079]">
              Estimasi Nilai: <strong className="text-[#0E3D40] text-sm font-mono tracking-tight">Rp {fmt(totals.estimated_value)}</strong>
              <span className="mx-2 opacity-30">|</span>
              Average Tax: <strong className="text-[#0E3D40]">{totals.tax_rate}%</strong>
            </div>
            <button 
              onClick={handleSaveTransaction} 
              disabled={saving || !toName} 
              className="btn-primary w-full sm:w-auto"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} 
              Simpan & Potong Stok
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function CalculatorIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
    </svg>
  );
}
