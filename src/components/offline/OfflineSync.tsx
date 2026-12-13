import React, { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../store/authStore';
import { trackApi } from '../../services/api';
import { pruneOfflineLibrary, syncLibraryForOffline } from '../../utils/offlineStorage';

/**
 * Background sync: keeps a local copy of every track in IndexedDB so the app
 * can play the whole library on localhost without internet.
 */
export const OfflineSync: React.FC = () => {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const cancelledRef = useRef(false);
  const syncedKeyRef = useRef('');

  const { data } = useQuery({
    queryKey: ['library-offline-sync', user?.id],
    queryFn: () => trackApi.list(user!.id, { sort: 'created_at', order: 'desc' }),
    enabled: !!user?.id,
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (!data || !user?.id) return;

    const key = [
      user.id,
      data.length,
      data[0]?.id ?? '',
      data[data.length - 1]?.id ?? '',
    ].join(':');
    if (syncedKeyRef.current === key) return;
    syncedKeyRef.current = key;

    cancelledRef.current = false;
    const run = async () => {
      try {
        if (typeof navigator !== 'undefined' && navigator.onLine) {
          await pruneOfflineLibrary(new Set(data.map((track) => track.id))).catch(() => {});
        }
        if (!data.length) return;

        const result = await syncLibraryForOffline(data, {
          isCancelled: () => cancelledRef.current,
        });

        if (cancelledRef.current) return;
        if (result.downloaded > 0) {
          toast.success(
            `Saved ${result.downloaded} track${result.downloaded === 1 ? '' : 's'} for offline listening`,
            { id: 'offline-sync' },
          );
        }
        if (result.stoppedReason && /quota|storage|space|exceeded/i.test(result.stoppedReason)) {
          toast.error('Offline storage is full. Some tracks were not saved.', { id: 'offline-sync' });
        }
      } catch (err) {
        console.warn('Offline library sync failed:', err);
      }
    };

    void run();
    return () => {
      cancelledRef.current = true;
      // Let the effect start again after a StrictMode remount.
      syncedKeyRef.current = '';
    };
  }, [data, user?.id]);

  useEffect(() => {
    const onOnline = () => {
      queryClient.invalidateQueries({ queryKey: ['library-offline-sync', user?.id] });
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [queryClient, user?.id]);

  return null;
};
