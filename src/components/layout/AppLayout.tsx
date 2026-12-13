import React from 'react';
import { motion } from 'framer-motion';
import { Sidebar } from './Sidebar';
import { MobileTopBar, BottomNav } from './MobileNav';
import { MusicPlayer } from '../player/MusicPlayer';
import { QueuePanel } from '../player/QueuePanel';
import { UploadModal } from '../playlist/UploadModal';
import { CreatePlaylistModal } from '../playlist/CreatePlaylistModal';
import { OfflineSync } from '../offline/OfflineSync';
import { useUIStore } from '../../store/uiStore';

interface AppLayoutProps { children: React.ReactNode; }

export const AppLayout: React.FC<AppLayoutProps> = ({ children }) => {
  const { queueOpen, uploadModalOpen, createPlaylistModalOpen, setUploadModal, setCreatePlaylistModal } = useUIStore();

  return (
    <div className="flex flex-col h-screen overflow-hidden">
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-48 -left-48 w-96 h-96 rounded-full bg-pulse-500/5 blur-[128px] animate-float" />
        <div className="absolute -bottom-48 -right-48 w-96 h-96 rounded-full bg-cyan-500/5 blur-[128px] animate-float" style={{ animationDelay: '3s' }} />
      </div>

      <MobileTopBar />
      <div className="flex flex-1 overflow-hidden relative z-10">
        <Sidebar />
        <main className="flex-1 overflow-y-auto no-scrollbar">
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="min-h-full">
            {children}
            <footer className="mt-8 px-4 md:px-6 py-6 border-t border-white/[0.06] flex items-center justify-center">
              <span className="text-xs text-slate-500">PulseVault · your music, amplified</span>
            </footer>
          </motion.div>
        </main>
        {queueOpen && <QueuePanel />}
      </div>
      <MusicPlayer />
      <BottomNav />

      <UploadModal isOpen={uploadModalOpen} onClose={() => setUploadModal(false)} />
      <CreatePlaylistModal isOpen={createPlaylistModalOpen} onClose={() => setCreatePlaylistModal(false)} />
      <OfflineSync />
    </div>
  );
};
