import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Music, ListMusic, BarChart3, Settings, Upload, Plus, ChevronLeft, ChevronRight, Home, X } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { useUIStore } from '../../store/uiStore';
import { Avatar } from '../ui/Avatar';
import { Logo } from '../ui/Logo';
import { cn } from '../../utils/helpers';

const NAV_ITEMS = [
  { path: '/', label: 'Home', icon: Home },
  { path: '/library', label: 'Library', icon: Music },
  { path: '/playlists', label: 'Playlists', icon: ListMusic },
  { path: '/analytics', label: 'Analytics', icon: BarChart3 },
  { path: '/settings', label: 'Settings', icon: Settings },
];

interface SidebarContentProps { collapsed: boolean; onNavigate?: () => void; }

const SidebarContent: React.FC<SidebarContentProps> = ({ collapsed, onNavigate }) => {
  const { user } = useAuthStore();
  const { setUploadModal, setCreatePlaylistModal } = useUIStore();
  const navigate = useNavigate();

  return (
    <>
      <div className={cn('flex items-center gap-3 p-4 border-b border-white/[0.06]', collapsed && 'justify-center')}>
        <Logo className="w-8 h-8 shadow-neon-purple" />
        {!collapsed && <span className="font-display font-bold text-xl gradient-text whitespace-nowrap">PulseVault</span>}
      </div>

      <div className={cn('flex gap-2 p-3 border-b border-white/[0.06]', collapsed ? 'flex-col items-center' : '')}>
        <button onClick={() => { setUploadModal(true); onNavigate?.(); }} className={cn('flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-all bg-pulse-500/10 hover:bg-pulse-500/20 border border-pulse-500/20 text-pulse-400 hover:text-pulse-300', collapsed ? 'p-2' : 'flex-1')}>
          <Upload className="w-3.5 h-3.5 flex-shrink-0" />{!collapsed && <span>Upload</span>}
        </button>
        <button onClick={() => { setCreatePlaylistModal(true); onNavigate?.(); }} className={cn('flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-all bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/20 text-cyan-400 hover:text-cyan-300', collapsed ? 'p-2' : 'flex-1')}>
          <Plus className="w-3.5 h-3.5 flex-shrink-0" />{!collapsed && <span>Playlist</span>}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-2 space-y-0.5 px-2 no-scrollbar">
        {NAV_ITEMS.map(({ path, label, icon: Icon }) => (
          <NavLink key={path} to={path} end={path === '/'} onClick={onNavigate}
            className={({ isActive }) => cn('flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 group relative', isActive ? 'bg-pulse-500/15 text-pulse-300 border border-pulse-500/20' : 'text-slate-400 hover:text-white hover:bg-white/[0.04]', collapsed && 'justify-center px-2')}>
            {({ isActive }) => (<><Icon className={cn('w-5 h-5 flex-shrink-0', isActive && 'text-pulse-400')} />{!collapsed && <span className="text-sm font-medium">{label}</span>}</>)}
          </NavLink>
        ))}
      </nav>

      <div className={cn('p-3 border-t border-white/[0.06]', collapsed ? 'flex justify-center' : '')}>
        <button onClick={() => { navigate('/settings'); onNavigate?.(); }} className={cn('flex items-center gap-3 w-full rounded-xl p-2 hover:bg-white/[0.04] transition-all', collapsed && 'justify-center')}>
          <Avatar src={user?.avatar_url || undefined} username={user?.username || 'User'} size="sm" />
          {!collapsed && (<div className="min-w-0 flex-1 text-left"><p className="text-sm font-medium text-white truncate">{user?.username}</p><p className="text-xs text-slate-500 truncate">{user?.email}</p></div>)}
        </button>
      </div>
    </>
  );
};

export const Sidebar: React.FC = () => {
  const { sidebarCollapsed, setSidebarCollapsed, sidebarOpen, setSidebarOpen } = useUIStore();
  return (
    <>
      <motion.aside animate={{ width: sidebarCollapsed ? 64 : 240 }} transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
        className="relative hidden md:flex flex-col h-full border-r border-white/[0.06] overflow-hidden flex-shrink-0"
        style={{ background: 'rgba(10,10,15,0.8)', backdropFilter: 'blur(20px)' }}>
        <SidebarContent collapsed={sidebarCollapsed} />
        <button onClick={() => setSidebarCollapsed(!sidebarCollapsed)} className="absolute -right-3 top-20 w-6 h-6 rounded-full bg-vault-700 border border-white/10 flex items-center justify-center text-slate-400 hover:text-white transition-all shadow-lg z-10">
          {sidebarCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
        </button>
      </motion.aside>
      <AnimatePresence>
        {sidebarOpen && (
          <div className="md:hidden">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSidebarOpen(false)} className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
            <motion.aside initial={{ x: -288 }} animate={{ x: 0 }} exit={{ x: -288 }} transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
              className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] flex flex-col border-r border-white/[0.06]" style={{ background: 'rgba(12,12,18,0.98)', backdropFilter: 'blur(24px)' }}>
              <button onClick={() => setSidebarOpen(false)} className="absolute right-3 top-3 z-10 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"><X className="w-5 h-5" /></button>
              <SidebarContent collapsed={false} onNavigate={() => setSidebarOpen(false)} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
