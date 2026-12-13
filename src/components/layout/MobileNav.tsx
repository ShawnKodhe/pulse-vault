import React from 'react';
import { NavLink } from 'react-router-dom';
import { Menu, Music, Home, ListMusic, BarChart3, Settings } from 'lucide-react';
import { useUIStore } from '../../store/uiStore';
import { Logo } from '../ui/Logo';
import { cn } from '../../utils/helpers';

// Slim top bar shown only on mobile — hosts the drawer toggle + brand
export const MobileTopBar: React.FC = () => {
  const { toggleSidebar } = useUIStore();

  return (
    <header
      className="md:hidden flex items-center gap-3 px-3 h-14 flex-shrink-0 border-b border-white/[0.06] z-30"
      style={{ background: 'rgba(10,10,15,0.9)', backdropFilter: 'blur(20px)' }}
    >
      <button
        onClick={toggleSidebar}
        aria-label="Open menu"
        className="p-2 -ml-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
      >
        <Menu className="w-5 h-5" />
      </button>
      <div className="flex items-center gap-2">
        <Logo className="w-7 h-7" />
        <span className="font-display font-bold text-lg gradient-text">PulseVault</span>
      </div>
    </header>
  );
};

const TABS = [
  { path: '/', label: 'Home', icon: Home },
  { path: '/library', label: 'Library', icon: Music },
  { path: '/playlists', label: 'Playlists', icon: ListMusic },
  { path: '/analytics', label: 'Stats', icon: BarChart3 },
  { path: '/settings', label: 'Settings', icon: Settings },
];

// Bottom tab bar — the primary navigation on mobile
export const BottomNav: React.FC = () => (
  <nav
    className="md:hidden flex items-stretch justify-around flex-shrink-0 border-t border-white/[0.06] z-30"
    style={{
      background: 'rgba(10,10,15,0.95)',
      backdropFilter: 'blur(20px)',
      paddingBottom: 'env(safe-area-inset-bottom)',
    }}
  >
    {TABS.map(({ path, label, icon: Icon }) => (
      <NavLink
        key={path}
        to={path}
        end={path === '/'}
        className={({ isActive }) =>
          cn(
            'flex flex-col items-center justify-center gap-1 flex-1 py-2 text-[10px] font-medium transition-colors',
            isActive ? 'text-pulse-400' : 'text-slate-500 hover:text-slate-300'
          )
        }
      >
        {({ isActive }) => (
          <>
            <Icon className={cn('w-[22px] h-[22px]', isActive && 'text-pulse-400')} />
            <span>{label}</span>
          </>
        )}
      </NavLink>
    ))}
  </nav>
);
