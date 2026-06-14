import { createClient } from '@/lib/supabase/server';
import { Database, Gamepad2, Users } from 'lucide-react';
import { RESOURCES, TRADING_POST_CONFIG, STOREHOUSE_CONFIG, fmt } from '@/lib/utils';
import type { ResourceType } from '@/lib/types';

export default async function DashboardPage() {
  const supabase = await createClient();

  const [pRes, aRes] = await Promise.all([
    supabase.from('profiles').select('*'),
    supabase.from('game_accounts').select('*, resource_stock(*)')
  ]);

  const users = pRes.data || [];
  const accounts = aRes.data || [];

  // Calculate totals
  const totalNet = { food: 0, wood: 0, stone: 0, gold: 0 } as Record<ResourceType, number>;
  
  accounts.forEach((acc: any) => {
    const tp = TRADING_POST_CONFIG[acc.trading_post_level];
    const sh = STOREHOUSE_CONFIG[acc.storehouse_level];
    const tax = tp?.tax_rate ?? 0;

    RESOURCES.forEach(res => {
      const stock = acc.resource_stock?.[res] ?? 0;
      const prot = sh?.[res] ?? 0;
      const sendableGross = Math.max(0, stock - prot);
      const sendableNet = Math.floor(sendableGross / (1 + tax));
      totalNet[res] += sendableNet;
    });
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#0E3D40] tracking-tight">Dashboard</h1>
        <p className="text-sm text-[#6B8079] mt-1">Ringkasan kapasitas guild secara keseluruhan.</p>
      </div>

      {/* Top stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-6 flex flex-col gap-2 relative overflow-hidden">
          <div className="absolute right-4 top-4 opacity-10"><Users className="w-16 h-16" /></div>
          <h3 className="text-sm font-bold text-[#6B8079] uppercase tracking-wider">Total Anggota</h3>
          <p className="text-4xl font-extrabold text-[#0E3D40]">{users.length}</p>
        </div>
        <div className="card p-6 flex flex-col gap-2 relative overflow-hidden">
          <div className="absolute right-4 top-4 opacity-10"><Gamepad2 className="w-16 h-16" /></div>
          <h3 className="text-sm font-bold text-[#6B8079] uppercase tracking-wider">Total Akun</h3>
          <p className="text-4xl font-extrabold text-[#0E3D40]">{accounts.length}</p>
        </div>
      </div>

      {/* Resource totals */}
      <h2 className="text-lg font-extrabold text-[#0E3D40] pt-4">Kapasitas Net Global</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {RESOURCES.map(res => (
          <div key={res} className="card p-6 flex flex-col items-center justify-center text-center gap-2">
            <h3 className="text-sm font-bold text-[#6B8079] uppercase tracking-wider capitalize">{res} Net</h3>
            <p className="text-2xl font-mono font-extrabold text-[#0E3D40]">{fmt(totalNet[res])}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
