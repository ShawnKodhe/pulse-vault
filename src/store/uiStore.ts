import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UIState {
  sidebarOpen: boolean;
  sidebarCollapsed: boolean;
  playerExpanded: boolean;
  queueOpen: boolean;
  uploadModalOpen: boolean;
  createPlaylistModalOpen: boolean;
  theme: 'dark' | 'light';
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  togglePlayerExpanded: () => void;
  toggleQueue: () => void;
  setUploadModal: (open: boolean) => void;
  setCreatePlaylistModal: (open: boolean) => void;
  toggleTheme: () => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      sidebarOpen: false,
      sidebarCollapsed: false,
      playerExpanded: false,
      queueOpen: false,
      uploadModalOpen: false,
      createPlaylistModalOpen: false,
      theme: 'dark',
      toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      togglePlayerExpanded: () => set((s) => ({ playerExpanded: !s.playerExpanded })),
      toggleQueue: () => set((s) => ({ queueOpen: !s.queueOpen })),
      setUploadModal: (uploadModalOpen) => set({ uploadModalOpen }),
      setCreatePlaylistModal: (createPlaylistModalOpen) => set({ createPlaylistModalOpen }),
      toggleTheme: () => set((s) => {
        const theme = s.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.classList.toggle('dark', theme === 'dark');
        return { theme };
      }),
    }),
    { name: 'pulsevault-ui', partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed, theme: s.theme }) }
  )
);
