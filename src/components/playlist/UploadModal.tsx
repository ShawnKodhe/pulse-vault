import React, { useMemo, useState } from 'react';
import { useDropzone, type FileRejection } from 'react-dropzone';
import { Upload, Music, X, CheckCircle, AlertCircle, Loader, Youtube, RotateCcw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { trackApi } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { formatFileSize } from '../../utils/helpers';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { downloadTrackForOffline } from '../../utils/offlineStorage';

interface UploadModalProps { isOpen: boolean; onClose: () => void; }

type EntryStatus = 'pending' | 'uploading' | 'processing' | 'done' | 'error';
type EntryKind = 'file' | 'youtube';

interface UploadEntry {
  id: string;
  kind: EntryKind;
  file?: File;
  status: EntryStatus;
  progress: number;
  error?: string;
  title: string;
  artist: string;
  youtubeUrl?: string;
  size?: number;
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const YOUTUBE_REGEX = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|v\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;

const errorMessage = (err: unknown, fallback: string) => {
  if (err instanceof Error && err.message) return err.message;
  const message = (err as { message?: string } | null)?.message;
  return message || fallback;
};

export const UploadModal: React.FC<UploadModalProps> = ({ isOpen, onClose }) => {
  const [entries, setEntries] = useState<UploadEntry[]>([]);
  const [youtubeInput, setYoutubeInput] = useState('');
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const patch = (id: string, next: Partial<UploadEntry>) =>
    setEntries((prev) => prev.map((entry) => (entry.id === id ? { ...entry, ...next } : entry)));

  const addFiles = (accepted: File[]) => {
    if (!accepted.length) return;
    setEntries((prev) => [
      ...prev,
      ...accepted.map((file) => ({
        id: newId(),
        kind: 'file' as EntryKind,
        file,
        status: 'pending' as EntryStatus,
        progress: 0,
        title: file.name.replace(/\.[^.]+$/, ''),
        artist: '',
        size: file.size,
      })),
    ]);
  };

  const onDropRejected = (rejections: FileRejection[]) => {
    const first = rejections[0];
    const reason = first?.errors?.[0];
    if (!reason) {
      toast.error('Some files could not be added');
      return;
    }
    if (reason.code === 'file-too-large') {
      toast.error(`"${first.file.name}" is larger than 200 MB`);
    } else if (reason.code === 'file-invalid-type') {
      toast.error(`"${first.file.name}" is not a supported audio format`);
    } else {
      toast.error(reason.message || 'Some files could not be added');
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: addFiles,
    onDropRejected,
    multiple: true,
    accept: {
      'audio/mpeg': ['.mp3'],
      'audio/wav': ['.wav'],
      'audio/x-wav': ['.wav'],
      'audio/flac': ['.flac'],
      'audio/x-flac': ['.flac'],
      'audio/aac': ['.aac'],
      'audio/mp4': ['.m4a'],
      'audio/x-m4a': ['.m4a'],
      'audio/ogg': ['.ogg', '.oga'],
    },
    maxSize: 200 * 1024 * 1024,
  });

  const processYoutube = async (id: string, url: string) => {
    if (!user) {
      patch(id, { status: 'error', progress: 0, error: 'Please sign in again before adding YouTube tracks.' });
      return;
    }

    patch(id, { status: 'processing', progress: 0, error: undefined });
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error('Your session has expired. Please sign in again.');

      const response = await fetch(
        `/api/youtube-convert?url=${encodeURIComponent(url)}`,
        {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      const result = await response.json().catch(() => null);

      if (!response.ok || !result?.success) {
        throw new Error(result?.error || `Conversion failed (HTTP ${response.status})`);
      }

      const fileUrl = result.fileUrl as string | undefined;
      if (!fileUrl) throw new Error('No file URL received from conversion');

      const title = result.title || 'YouTube Track';
      const artist = result.uploader || 'Unknown Artist';
      const duration = Number(result.duration) || 0;
      const videoId = result.videoId as string | undefined;

      const { data, error } = await supabase
        .from('tracks')
        .insert({
          user_id: user.id,
          title,
          artist,
          album: '',
          duration,
          file_url: fileUrl,
          file_path: result.storagePath || '',
          thumbnail_url: videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null,
          format: result.format || 'm4a',
          file_size: Number(result.fileSize) || 0,
          source: 'youtube',
        })
        .select()
        .single();

      if (error) throw error;

      patch(id, {
        status: 'done',
        progress: 100,
        error: undefined,
        title: data.title,
        artist: data.artist || artist,
      });

      await queryClient.invalidateQueries({ queryKey: ['tracks'] });
      toast.success(`Added "${title}" from YouTube`);

      // Keep a local copy for offline playback in the background.
      void downloadTrackForOffline(data).catch((cacheError) => {
        console.warn('Could not save YouTube track offline:', cacheError);
      });
    } catch (err) {
      const message = errorMessage(err, 'YouTube processing failed');
      patch(id, { status: 'error', progress: 0, error: message });
      toast.error(message);
    }
  };

  const addYoutube = () => {
    const url = youtubeInput.trim();
    if (!user) {
      toast.error('Please sign in first');
      return;
    }
    if (!YOUTUBE_REGEX.test(url)) {
      toast.error('Please paste a valid YouTube URL');
      return;
    }

    const id = newId();
    setEntries((prev) => [
      ...prev,
      {
        id,
        kind: 'youtube',
        status: 'processing',
        progress: 0,
        title: 'YouTube Track',
        artist: '',
        youtubeUrl: url,
      },
    ]);
    setYoutubeInput('');
    void processYoutube(id, url);
  };

  const uploadOne = async (entry: UploadEntry) => {
    if (!user || !entry.file || (entry.status !== 'pending' && entry.status !== 'error')) return;
    patch(entry.id, { status: 'uploading', progress: 15, error: undefined });
    try {
      await trackApi.upload(user.id, entry.file, { title: entry.title, artist: entry.artist });
      patch(entry.id, { status: 'done', progress: 100 });
      await queryClient.invalidateQueries({ queryKey: ['tracks'] });
    } catch (err) {
      const message = errorMessage(err, 'Upload failed');
      patch(entry.id, { status: 'error', progress: 0, error: message });
      toast.error(message);
    }
  };

  const pendingFiles = useMemo(
    () => entries.filter((entry) => entry.kind === 'file' && entry.status === 'pending'),
    [entries],
  );
  const isUploading = entries.some((entry) => entry.status === 'uploading' || entry.status === 'processing');

  const uploadAll = async () => {
    for (const entry of pendingFiles) {
      await uploadOne(entry);
    }
  };

  const removeEntry = (id: string) => setEntries((prev) => prev.filter((entry) => entry.id !== id));
  const retryYoutube = (entry: UploadEntry) => {
    if (entry.youtubeUrl) void processYoutube(entry.id, entry.youtubeUrl);
  };

  const statusIcon = (entry: UploadEntry) => {
    if (entry.status === 'uploading' || entry.status === 'processing') {
      return <Loader className="w-4 h-4 text-pulse-400 animate-spin" />;
    }
    if (entry.status === 'done') return <CheckCircle className="w-4 h-4 text-green-400" />;
    if (entry.status === 'error') return <AlertCircle className="w-4 h-4 text-red-400" />;
    return null;
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add Music" size="lg">
      <div className="p-6 space-y-5">
        <div
          {...getRootProps()}
          className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-3 ${
            isDragActive ? 'border-pulse-400 bg-pulse-500/10' : 'border-white/10 hover:border-pulse-500/40 hover:bg-white/[0.02]'
          }`}
        >
          <input {...getInputProps()} />
          <Upload className="w-9 h-9 text-pulse-400" />
          <p className="text-white font-medium">{isDragActive ? 'Drop your audio files here' : 'Drag & drop audio files'}</p>
          <p className="text-slate-400 text-sm">or click to browse · MP3, WAV, FLAC, AAC, OGG · Max 200 MB per file</p>
        </div>

        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
          <h3 className="font-medium text-white mb-1 flex items-center gap-2">
            <Youtube className="w-4 h-4 text-red-400" />
            Add from YouTube
          </h3>
          <p className="text-slate-400 text-sm mb-3">
            Paste a YouTube link and we'll convert it to audio and save it to your library.
          </p>
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <Input
                placeholder="https://www.youtube.com/watch?v=..."
                value={youtubeInput}
                onChange={(e) => setYoutubeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addYoutube();
                  }
                }}
              />
            </div>
            <Button variant="outline" onClick={addYoutube} disabled={!youtubeInput.trim() || !user}>
              Add
            </Button>
          </div>
          {!user && <p className="text-xs text-amber-400 mt-2">Sign in to add YouTube tracks.</p>}
        </div>

        {entries.length > 0 && (
          <div className="max-h-80 overflow-y-auto no-scrollbar space-y-2">
            {entries.map((entry) => (
              <div key={entry.id} className="px-4 py-3 rounded-xl bg-white/[0.03] border border-white/[0.05]">
                <div className="flex items-start gap-3">
                  {entry.kind === 'youtube'
                    ? <Youtube className="w-4 h-4 text-red-400 flex-shrink-0 mt-1" />
                    : <Music className="w-4 h-4 text-pulse-400 flex-shrink-0 mt-1" />}
                  <div className="flex-1 min-w-0 space-y-2">
                    {entry.kind === 'file' ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs text-slate-500 truncate">{entry.file?.name}</p>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            {entry.size ? <span className="text-[11px] text-slate-500">{formatFileSize(entry.size)}</span> : null}
                            {statusIcon(entry)}
                            {entry.status === 'error' && (
                              <button onClick={() => uploadOne(entry)} className="text-slate-400 hover:text-pulse-300" title="Retry">
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {(entry.status === 'pending' || entry.status === 'error') && (
                              <button onClick={() => removeEntry(entry.id)} className="text-slate-400 hover:text-red-400" title="Remove">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        {entry.status === 'pending' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <Input
                              placeholder="Title"
                              value={entry.title}
                              onChange={(e) => patch(entry.id, { title: e.target.value })}
                              className="text-sm"
                            />
                            <Input
                              placeholder="Artist (optional)"
                              value={entry.artist}
                              onChange={(e) => patch(entry.id, { artist: e.target.value })}
                              className="text-sm"
                            />
                          </div>
                        )}
                        {entry.status !== 'pending' && (
                          <p className="text-sm text-white truncate">
                            {entry.title || entry.file?.name}
                            {entry.artist ? <span className="text-slate-400"> · {entry.artist}</span> : null}
                          </p>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs text-slate-500 truncate">
                            {entry.youtubeUrl?.substring(0, 46)}
                            {entry.youtubeUrl && entry.youtubeUrl.length > 46 ? '...' : ''}
                          </p>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            {statusIcon(entry)}
                            {entry.status === 'error' && (
                              <button onClick={() => retryYoutube(entry)} className="text-slate-400 hover:text-pulse-300" title="Retry">
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {(entry.status === 'error' || entry.status === 'done') && (
                              <button onClick={() => removeEntry(entry.id)} className="text-slate-400 hover:text-red-400" title="Remove">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-sm text-white truncate">
                          {entry.title}
                          {entry.artist ? <span className="text-slate-400"> · {entry.artist}</span> : null}
                        </p>
                        {entry.status === 'processing' && (
                          <p className="text-xs text-slate-400">Converting audio and saving to your library…</p>
                        )}
                      </>
                    )}

                    {(entry.status === 'uploading' || entry.status === 'processing') && (
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-pulse-500 to-cyan-400 transition-all"
                          style={{ width: entry.status === 'processing' ? '100%' : `${entry.progress}%` }}
                        />
                      </div>
                    )}

                    {entry.error && <p className="text-xs text-red-400 break-words">{entry.error}</p>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {pendingFiles.length > 0 && (
          <Button variant="neon" onClick={uploadAll} className="w-full" loading={isUploading}>
            Upload {pendingFiles.length} file{pendingFiles.length !== 1 ? 's' : ''}
          </Button>
        )}
      </div>
    </Modal>
  );
};
