import React, { useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Lock, Globe } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { playlistApi } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import toast from 'react-hot-toast';

interface CreatePlaylistModalProps { isOpen: boolean; onClose: () => void; }

export const CreatePlaylistModal: React.FC<CreatePlaylistModalProps> = ({ isOpen, onClose }) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [cover, setCover] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const { getRootProps, getInputProps } = useDropzone({
    accept: { 'image/*': [] }, maxFiles: 1, maxSize: 10 * 1024 * 1024,
    onDrop: ([file]) => { if (!file) return; setCover(file); setCoverPreview(URL.createObjectURL(file)); },
  });

  const mutation = useMutation({
    mutationFn: () => playlistApi.create(user!.id, { title, description, is_public: isPublic, coverFile: cover }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['playlists'] }); toast.success('Playlist created!'); handleClose(); },
    onError: (e: any) => toast.error(e.message || 'Failed to create playlist'),
  });

  const handleClose = () => { setTitle(''); setDescription(''); setIsPublic(false); setCover(null); setCoverPreview(null); onClose(); };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Create Playlist" size="md">
      <div className="p-6 space-y-5">
        <div className="flex gap-4">
          <div {...getRootProps()} className="w-28 h-28 rounded-2xl border-2 border-dashed border-white/10 hover:border-pulse-500/50 cursor-pointer transition-all flex-shrink-0 overflow-hidden">
            <input {...getInputProps()} />
            {coverPreview ? <img src={coverPreview} alt="Cover" className="w-full h-full object-cover" /> : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-slate-500">
                <ImagePlus className="w-6 h-6" /><span className="text-[10px]">Add Cover</span>
              </div>
            )}
          </div>
          <div className="flex-1 space-y-3">
            <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="My awesome playlist" />
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description (optional)" rows={2} className="input-field resize-none" />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-slate-300">Visibility</label>
          <div className="grid grid-cols-2 gap-2">
            {[{ value: false, label: 'Private', icon: Lock, desc: 'Only you' }, { value: true, label: 'Public', icon: Globe, desc: 'Everyone can see' }].map(({ value, label, icon: Icon, desc }) => (
              <button key={String(value)} onClick={() => setIsPublic(value)} className={`p-3 rounded-xl border text-left transition-all ${isPublic === value ? 'border-pulse-500/50 bg-pulse-500/10' : 'border-white/[0.06] hover:border-white/20'}`}>
                <Icon className={`w-4 h-4 mb-1.5 ${isPublic === value ? 'text-pulse-400' : 'text-slate-400'}`} />
                <p className={`text-xs font-medium ${isPublic === value ? 'text-pulse-300' : 'text-white'}`}>{label}</p>
                <p className="text-[10px] text-slate-500 mt-0.5">{desc}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-3 pt-2">
          <Button variant="ghost" className="flex-1" onClick={handleClose}>Cancel</Button>
          <Button variant="neon" className="flex-1" loading={mutation.isPending} disabled={!title.trim()} onClick={() => mutation.mutate()}>Create Playlist</Button>
        </div>
      </div>
    </Modal>
  );
};
