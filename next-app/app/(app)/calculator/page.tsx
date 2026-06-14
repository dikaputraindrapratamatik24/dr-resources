'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { GameAccount, ResourcePrices, ResourceType, Profile, Kingdom } from '@/lib/types';
import { RESOURCES, RESOURCE_LABELS, RESOURCE_DOT, RESOURCE_BORDER, cn, parseShorthand, formatInput } from '@/lib/utils';
import { calculateProportional, calculateFairShare, calculateManual } from '@/lib/calculator';
import { Loader2, Calculator as CalcIcon, AlertTriangle } from 'lucide-react';
import ResultsTable from './ResultsTable';

export default function CalculatorPage() {
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  
  // Data
  const [accounts, setAccounts] = useState<GameAccount[]>([]);
  const [allAccounts, setAllAccounts] = useState<GameAccount[]>([]);
  const [prices, setPrices] = useState<ResourcePrices>({ food: 0, wood: 0, stone: 0, gold: 0 });
  const [userId, setUserId] = useState<string>('');
  
  // State
  const [activeTab, setActiveTab] = useState<'single' | 'selected' | 'multi' | 'manual'>('single');
  const [kingdomId, setKingdomId] = useState<number | null>(null);
  
  // Inputs (Targets)
  const [targets, setTargets] = useState<Record<ResourceType, string>>({ food: '', wood: '', stone: '', gold: '' });
  
  // Tab-specific inputs
  const [selectedAccountIds, setSelectedAccountIds] = useState<number[]>([]);
  const [multiUserIds, setMultiUserIds] = useState<string[]>([]);
  const [manualInputs, setManualInputs] = useState<Record<string, Record<ResourceType, string>>>({}); // accId -> res -> value
  
  // Calculation Results
  const [result, setResult] = useState<any>(null);

  useEffect(() => {
    fetchInitialData();
  }, []);

  async function fetchInitialData() {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (user) setUserId(user.id);

    const [aRes, pRes] = await Promise.all([
      supabase.from('game_accounts').select('*, resource_stock(*)').order('id'),
      supabase.from('resource_prices').select('*')
    ]);

    const accs = (aRes.data || []) as GameAccount[];
    setAllAccounts(accs);
    setAccounts(accs.filter(a => a.user_id === user?.id));
    
    // Set default prices (global)
    const ps = pRes.data || [];
    const pMap: ResourcePrices = { food: 0, wood: 0, stone: 0, gold: 0 };
    ps.filter(p => p.kingdom_id === null).forEach(p => pMap[p.resource] = p.price_per_million);
    setPrices(pMap);
    
    setLoading(false);
  }

  // Trigger calculation when inputs or active tab change
  useEffect(() => {
    if (loading) return;
    handleCalculate();
  }, [activeTab, targets, selectedAccountIds, multiUserIds, manualInputs, allAccounts]);

  function handleCalculate() {
    let pool: GameAccount[] = [];
    const numericTargets = {
      food: parseShorthand(targets.food),
      wood: parseShorthand(targets.wood),
      stone: parseShorthand(targets.stone),
      gold: parseShorthand(targets.gold),
    };

    let res = null;

    if (activeTab === 'single') {
      pool = accounts;
      res = calculateProportional(pool, numericTargets, prices);
    } 
    else if (activeTab === 'selected') {
      pool = accounts.filter(a => selectedAccountIds.includes(a.id));
      res = calculateProportional(pool, numericTargets, prices);
    }
    else if (activeTab === 'multi') {
      pool = allAccounts.filter(a => multiUserIds.includes(a.user_id));
      res = calculateFairShare(pool, numericTargets, prices);
    }
    else if (activeTab === 'manual') {
      pool = accounts;
      // Convert manualInputs string to numbers
      const numericManual: Record<string, Record<ResourceType, number>> = {};
      for (const accId in manualInputs) {
        numericManual[accId] = {} as any;
        for (const res of RESOURCES) {
          numericManual[accId][res] = parseShorthand(manualInputs[accId][res] || '');
        }
      }
      res = calculateManual(pool, numericManual, prices);
    }

    setResult(res);
  }

  const tabs = [
    { id: 'single', label: 'Single User (Proporsional)' },
    { id: 'selected', label: 'Pilih Akun Tertentu' },
    { id: 'multi', label: 'Multi Anggota (Fair-Share)' },
    { id: 'manual', label: 'Manual Input (Net)' },
  ];

  if (loading) return <div className="flex justify-center p-12"><Loader2 className="w-8 h-8 animate-spin text-[#2BB673]" /></div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#0E3D40] tracking-tight">Kalkulator Pengiriman</h1>
        <p className="text-sm text-[#6B8079] mt-1">Hitung otomatis gross pengiriman, sisa stok, dan trip yang dibutuhkan.</p>
      </div>

      {/* TABS */}
      <div className="flex space-x-1 bg-white p-1 rounded-xl shadow-sm border border-[#E8DDC9] overflow-x-auto">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={cn(
              "flex-1 px-4 py-2.5 text-xs font-bold uppercase tracking-wider rounded-lg transition-all whitespace-nowrap",
              activeTab === tab.id 
                ? "bg-[#0E3D40] text-white shadow" 
                : "text-[#6B8079] hover:bg-[#FAF5EA] hover:text-[#0E3D40]"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* INPUTS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Col: Target Inputs */}
        <div className="lg:col-span-4 space-y-6">
          {activeTab !== 'manual' && (
            <div className="card p-6">
              <h3 className="text-sm font-bold text-[#0E3D40] uppercase tracking-wider mb-4 border-b border-[#E8DDC9] pb-2">Target Bersih (Net)</h3>
              <div className="space-y-4">
                {RESOURCES.map(res => (
                  <div key={res}>
                    <label className="label capitalize">{res}</label>
                    <input 
                      type="text"
                      placeholder="Misal: 200m, 1.5m"
                      value={formatInput(targets[res])}
                      onChange={e => setTargets({...targets, [res]: e.target.value})}
                      className={cn("input font-mono font-semibold", RESOURCE_BORDER[res])}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'selected' && (
            <div className="card p-6">
              <h3 className="text-sm font-bold text-[#0E3D40] uppercase tracking-wider mb-4 border-b border-[#E8DDC9] pb-2">Pilih Akun Anda</h3>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-2">
                {accounts.map(acc => (
                  <label key={acc.id} className="flex items-center gap-3 p-2 hover:bg-[#FAF5EA] rounded cursor-pointer transition-colors">
                    <input 
                      type="checkbox" 
                      checked={selectedAccountIds.includes(acc.id)}
                      onChange={e => {
                        if (e.target.checked) setSelectedAccountIds([...selectedAccountIds, acc.id]);
                        else setSelectedAccountIds(selectedAccountIds.filter(id => id !== acc.id));
                      }}
                      className="w-4 h-4 rounded border-[#E8DDC9] text-[#2BB673] focus:ring-[#2BB673]"
                    />
                    <span className="text-sm font-bold text-[#0E3D40]">{acc.name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'multi' && (
            <div className="card p-6">
              <h3 className="text-sm font-bold text-[#0E3D40] uppercase tracking-wider mb-4 border-b border-[#E8DDC9] pb-2">Pilih Anggota Guild</h3>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-2">
                {/* Extract unique users from allAccounts */}
                {Array.from(new Set(allAccounts.map(a => a.user_id))).map(uid => {
                  const uAccs = allAccounts.filter(a => a.user_id === uid);
                  if (uAccs.length === 0) return null;
                  return (
                    <label key={uid} className="flex items-center gap-3 p-2 hover:bg-[#FAF5EA] rounded cursor-pointer transition-colors">
                      <input 
                        type="checkbox" 
                        checked={multiUserIds.includes(uid)}
                        onChange={e => {
                          if (e.target.checked) setMultiUserIds([...multiUserIds, uid]);
                          else setMultiUserIds(multiUserIds.filter(id => id !== uid));
                        }}
                        className="w-4 h-4 rounded border-[#E8DDC9] text-[#2BB673] focus:ring-[#2BB673]"
                      />
                      <div>
                        <span className="text-sm font-bold text-[#0E3D40]">User ID: {uid.substring(0,8)}</span>
                        <div className="text-[10px] text-[#6B8079]">{uAccs.length} akun terdaftar</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Col: Manual Input OR Results Summary */}
        <div className="lg:col-span-8">
          {activeTab === 'manual' && (
            <div className="card p-6 mb-6">
              <div className="border-b border-[#E8DDC9] pb-3 mb-4">
                <h3 className="text-sm font-bold text-[#0E3D40] uppercase tracking-wider">Input Pengiriman Manual</h3>
                <p className="text-[11px] text-[#6B8079] mt-0.5">Input jumlah <strong>bersih (net)</strong> yang ingin diterima per akun.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#FAF5EA] border-b border-[#E8DDC9] font-bold text-[#5C6E6E] uppercase tracking-wider text-[10px]">
                      <th className="py-2.5 px-3 w-1/4">Akun</th>
                      {RESOURCES.map(res => <th key={res} className="py-2.5 px-3 text-right capitalize">{res} (Net)</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8DDC9]/50">
                    {accounts.map(acc => (
                      <tr key={acc.id} className="hover:bg-[#FAF5EA]/50">
                        <td className="py-3 px-3 font-bold text-[#0E3D40] truncate max-w-[120px]">{acc.name}</td>
                        {RESOURCES.map(res => (
                          <td key={res} className="py-3 px-3">
                            <input 
                              type="text" 
                              placeholder="0"
                              value={formatInput(manualInputs[acc.id]?.[res] || '')}
                              onChange={e => {
                                setManualInputs({
                                  ...manualInputs,
                                  [acc.id]: {
                                    ...(manualInputs[acc.id] || {}),
                                    [res]: e.target.value
                                  }
                                });
                              }}
                              className={cn("w-full text-right font-mono font-semibold rounded-lg text-xs py-1.5 px-2 border outline-none", RESOURCE_BORDER[res])}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* RESULTS COMPONENT */}
          {result && (
             <ResultsTable result={result} prices={prices} activeTab={activeTab} supabase={supabase} userId={userId} />
          )}

        </div>
      </div>
    </div>
  );
}
