'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, Calculator, Users, Gamepad2,
  ArrowLeftRight, BarChart3, Settings, Shield,
  ChevronRight, Globe,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface NavItem {
  href: string;
  label: string;
  icon: React.ElementType;
  adminOnly?: boolean;
}

const navItems: NavItem[] = [
  { href: '/',              label: 'Dashboard',     icon: LayoutDashboard },
  { href: '/net-stock',     label: 'Net Stock',     icon: BarChart3 },
  { href: '/calculator',   label: 'Kalkulator',    icon: Calculator },
  { href: '/transactions', label: 'Transaksi',     icon: ArrowLeftRight },
  { href: '/game-accounts',label: 'Akun Game',     icon: Gamepad2 },
];

const adminItems: NavItem[] = [
  { href: '/admin/users',    label: 'Manajemen User',    icon: Users },
  { href: '/admin/kingdoms', label: 'Kingdoms',          icon: Globe },
  { href: '/admin/prices',   label: 'Harga Resource',    icon: Settings },
];

function NavLink({ item }: { item: NavItem }) {
  const pathname = usePathname();
  const isActive = item.href === '/'
    ? pathname === '/'
    : pathname.startsWith(item.href);

  return (
    <Link
      href={item.href}
      className={cn(
        'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-semibold transition-all group',
        isActive
          ? 'bg-[#2BB673] text-white shadow-sm'
          : 'text-[#6B8079] hover:bg-[#FAF5EA] hover:text-[#0E3D40]',
      )}
    >
      <item.icon className={cn('w-4 h-4 shrink-0', isActive ? 'text-white' : 'text-[#6B8079] group-hover:text-[#0E3D40]')} />
      <span className="flex-1">{item.label}</span>
      {isActive && <ChevronRight className="w-3 h-3 text-white/70" />}
    </Link>
  );
}

export default function Sidebar({ isAdmin }: { isAdmin: boolean }) {
  return (
    <aside className="hidden md:flex flex-col w-56 shrink-0 bg-white border-r border-[#E8DDC9] p-3 gap-1">
      <nav className="flex flex-col gap-0.5">
        {navItems.map(item => <NavLink key={item.href} item={item} />)}
      </nav>

      {isAdmin && (
        <>
          <div className="mt-4 mb-1 px-3 flex items-center gap-2">
            <Shield className="w-3 h-3 text-[#6B8079]" />
            <span className="text-[10px] font-bold text-[#6B8079] uppercase tracking-widest">Admin</span>
          </div>
          <nav className="flex flex-col gap-0.5">
            {adminItems.map(item => <NavLink key={item.href} item={item} />)}
          </nav>
        </>
      )}
    </aside>
  );
}
