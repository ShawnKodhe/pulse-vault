import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useMutation } from '@tanstack/react-query';
import { User as UserIcon, LogOut, Camera, Waves, HardDriveDownload, Download, Trash2, Flame } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { profileApi, trackApi } from '../services/api';
import { Avatar } from '../components/ui/Avatar';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { BassControls } from '../components/player/BassControls';
import { GritControls } from '../components/player/GritControls';
import { formatFileSize } from '../utils/helpers';
import {
  clearOfflineAudio,
  getOfflineStats,
  syncLibraryForOffline,
} from '../utils/offlineStorage';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';

type Section = 'profile' | 'audio' | 'offline';

export const SettingsPage: React.FC = () => {
  const [section, setSection] = useState<Section>('profile');
  const { user, updateUser, logout } = useAuthStore();
  const navigate = useNavigate();

  const handleLogout = async () => { await logout(); navigate('/login'); };

  return (
    <div className="p-4 md:p-6">
      <h1 className="text-3xl font-display font-bold text-white mb-6">Settings</h1>
      <div className="flex flex-col md:flex-row gap-6">
        <div className="md:w-52 flex-shrink-0 space-y-0.5">
          {[
            { id: 'profile', label: 'Profile', icon: UserIcon },
            { id: 'audio', label: 'Audio', icon: Waves },
            { id: 'offline', label: 'Offline', icon: HardDriveDownload },
          ].map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setSection(id as Section)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all ${section === id ? 'bg-pulse-500/15 text-pulse-300 border border-pulse-500/20' : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'}`}>
              <Icon className="w-4 h-4" />{label}
            </button>
          ))}
          <div className="pt-4 border-t border-white/[0.06]">
            <button onClick={handleLogout} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-red-400 hover:bg-red-500/10 transition-all">
              <LogOut className="w-4 h-4" />Sign Out
            </button>
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <motion.div key={section} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="glass-card p-6">
            {section === 'profile' && <ProfileSection user={user} updateUser={updateUser} />}
            {section === 'audio' && <AudioSection />}
            {section === 'offline' && <OfflineSection />}
          </motion.div>
        </div>
      </div>
    </div>
  );
};

const ProfileSection: React.FC<{ user: any; updateUser: any }> = ({ user, updateUser }) => {
  const [username, setUsername] = useState(user?.username || '');
  const [bio, setBio] = useState(user?.bio || '');

  const mutation = useMutation({
    mutationFn: () => profileApi.update(user.id, { username, bio }),
    onSuccess: (data) => { updateUser(data); toast.success('Profile updated'); },
    onError: (e: any) => toast.error(e.message || 'Update failed'),
  });

  const avatarMutation = useMutation({
    mutationFn: (file: File) => profileApi.uploadAvatar(user.id, file),
    onSuccess: (data) => { updateUser(data); toast.success('Avatar updated'); },
    onError: (e: any) => toast.error(e.message || 'Avatar upload failed'),
  });

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold text-white">Profile</h2>
      <div className="flex items-center gap-4">
        <div className="relative">
          <Avatar src={user?.avatar_url || undefined} username={user?.username || ''} size="xl" />
          <label className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-pulse-500 flex items-center justify-center shadow-lg cursor-pointer">
            <Camera className="w-3.5 h-3.5 text-white" />
            <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) avatarMutation.mutate(f); }} />
          </label>
        </div>
        <div>
          <p className="font-medium text-white">{user?.username}</p>
          <p className="text-sm text-slate-400">{user?.email}</p>
        </div>
      </div>
      <div className="space-y-4 max-w-md">
        <Input label="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-slate-300">Bio</label>
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={3} maxLength={500} className="input-field resize-none" placeholder="Tell the world about yourself..." />
          <p className="text-xs text-slate-500 text-right">{bio.length}/500</p>
        </div>
        <Button variant="neon" loading={mutation.isPending} onClick={() => mutation.mutate()}>Save Changes</Button>
      </div>
    </div>
  );
};

const AudioSection: React.FC = () => {
  const [engine, setEngine] = useState<'bass' | 'grit'>('bass');

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-white">Audio</h2>
        <p className="text-sm text-slate-400 mt-1">Two independent engines: clean bass enhancement and the GRIT saturation / distortion module.</p>
      </div>

      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-white/[0.03] border border-white/[0.06]">
        <button
          type="button"
          onClick={() => setEngine('bass')}
          className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${engine === 'bass' ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-400/25' : 'text-slate-400 hover:text-white border border-transparent'}`}
        >
          <Waves className="w-4 h-4" /> Clean Bass Engine
        </button>
        <button
          type="button"
          onClick={() => setEngine('grit')}
          className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${engine === 'grit' ? 'bg-amber-500/15 text-amber-200 border border-amber-400/25' : 'text-slate-400 hover:text-white border border-transparent'}`}
        >
          <Flame className="w-4 h-4" /> GRIT Engine
        </button>
      </div>

      {engine === 'bass' ? <BassControls /> : <GritControls />}

      <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06] text-sm text-slate-400">
        <p className="text-white font-medium mb-1">How it works</p>
        {engine === 'bass' ? (
          <p>
            The mix is split at 360 Hz into a bass band and a vocal band. The bass band runs through a
            parametric low-frequency EQ (20-60 Hz sub, 60-120 Hz punch, 120-250 Hz upper bass, 150-350 Hz
            warmth), a dynamic EQ that cuts only when the signal has too much sub or buildup, and two-band
            compression. A parallel saturated path and octave-up sub harmonics add audible weight on small
            speakers. The kick sidechain ducks 110-360 Hz so the kick transient stays intact, the vocal band
            gets presence and air instead of being scooped out, and a glue compressor plus limiter keep the
            result loud without clipping. Bypass compares against the original and matches perceived loudness.
          </p>
        ) : (
          <p>
            GRIT is a separate parallel engine. Its input is split with phase-coherent Linkwitz-Riley
            crossovers into low (20-180 Hz), mid (180-5200 Hz) and high (5200 Hz+) bands. The low band gets
            independent bass drive and a multiband compressor, the mid band runs through tape or tube
            saturation, a selectable distortion curve and a crunch stage, and the high band gets harmonic
            texture, optional noise and lo-fi bandwidth control. Everything recombines into a full-band
            dry/wet blend, then an output trim, limiter and soft safety curve. Oversampling tames aliasing.
            The bass engine does not need to be on for GRIT to work, and both can run simultaneously.
          </p>
        )}
      </div>
    </div>
  );
};

const OfflineSection: React.FC = () => {
  const { user } = useAuthStore();
  const [stats, setStats] = useState({ trackCount: 0, audioCount: 0, bytes: 0 });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const refresh = async () => {
    try { setStats(await getOfflineStats()); } catch { /* ignore */ }
  };

  useEffect(() => {
    void refresh();
    const handler = () => { void refresh(); };
    window.addEventListener('pulsevault-offline-changed', handler);
    return () => window.removeEventListener('pulsevault-offline-changed', handler);
  }, []);

  const downloadAll = async () => {
    if (!user || busy) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      toast.error('You are offline. Connect to the internet to download your library.');
      return;
    }
    setBusy(true);
    setProgress({ done: 0, total: 0 });
    try {
      const tracks = await trackApi.list(user.id);
      const result = await syncLibraryForOffline(tracks, {
        onProgress: ({ done, total }) => setProgress({ done, total }),
      });
      await refresh();
      if (result.downloaded > 0) {
        toast.success(`Saved ${result.downloaded} track${result.downloaded === 1 ? '' : 's'} offline`);
      }
      if (result.downloaded === 0 && result.failed === 0 && result.cached > 0) {
        toast.success('Your whole library is already saved offline');
      }
      if (result.failed > 0) {
        toast.error(`${result.failed} track${result.failed === 1 ? '' : 's'} could not be saved`);
      }
      if (result.stoppedReason && /quota|storage|space|exceeded/i.test(result.stoppedReason)) {
        toast.error('Offline storage is full.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Could not download music for offline use');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const clear = async () => {
    if (busy) return;
    if (!confirm('Remove all offline audio from this browser? Your music stays safe in Supabase.')) return;
    setBusy(true);
    try {
      await clearOfflineAudio();
      await refresh();
      toast.success('Offline audio removed');
    } catch {
      toast.error('Could not clear offline audio');
    } finally {
      setBusy(false);
    }
  };

  const pct = progress?.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold text-white">Offline Library</h2>
      <div className="space-y-4 max-w-lg">
        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 flex items-center justify-center">
              <HardDriveDownload className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <p className="text-white font-medium">{stats.audioCount} of {stats.trackCount} tracks saved on this device</p>
              <p className="text-sm text-slate-400">{formatFileSize(stats.bytes)} stored locally</p>
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-3">
            Copies live in this browser's IndexedDB, so localhost playback keeps working with no internet connection.
            Clearing browser site data removes them.
          </p>
        </div>

        {progress && (
          <div className="space-y-2">
            <div className="flex justify-between text-xs text-slate-400">
              <span>Saving tracks…</span>
              <span>{progress.done} / {progress.total || '?'}</span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button variant="neon" icon={<Download className="w-4 h-4" />} onClick={downloadAll} loading={busy && !!progress}>
            Download all for offline
          </Button>
          <Button variant="outline" icon={<Trash2 className="w-4 h-4" />} onClick={clear} disabled={busy || stats.audioCount === 0}>
            Remove offline audio
          </Button>
        </div>
      </div>
    </div>
  );
};
