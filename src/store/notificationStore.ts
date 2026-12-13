import { create } from 'zustand';

interface NotificationState {
  notifications: any[];
  unreadCount: number;
  add: (notification: any) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  setAll: (notifications: any[]) => void;
}

export const useNotificationStore = create<NotificationState>((set) => ({
  notifications: [],
  unreadCount: 0,
  add: (notification) =>
    set((s) => ({
      notifications: [notification, ...s.notifications].slice(0, 100),
      unreadCount: s.unreadCount + 1,
    })),
  markRead: (id) =>
    set((s) => ({
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
      unreadCount: Math.max(0, s.unreadCount - 1),
    })),
  markAllRead: () =>
    set((s) => ({
      notifications: s.notifications.map((n) => ({ ...n, isRead: true })),
      unreadCount: 0,
    })),
  setAll: (notifications) =>
    set({ notifications, unreadCount: notifications.filter((n) => !n.isRead).length }),
}));
