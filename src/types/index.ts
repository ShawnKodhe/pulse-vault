import type { BassSettings } from './bass';

export interface User {
  id: string;
  email: string;
  username: string;
  avatar_url?: string | null;
  bio?: string | null;
  role?: string;
  created_at?: string;
}

export interface Track {
  id: string;
  user_id: string;
  title: string;
  artist: string;
  album: string;
  genre: string[];
  duration: number;
  file_url: string;
  file_path: string;
  thumbnail_url?: string | null;
  cover_path?: string | null;
  file_size?: number | null;
  mime_type?: string | null;
  format?: string | null;
  source?: 'upload' | 'youtube' | string | null;
  play_count: number;
  is_favorite: boolean;
  created_at: string;
}

export interface PlaylistTrack {
  id: string;
  position: number;
  added_at: string;
  track: Track;
}

export interface Playlist {
  id: string;
  user_id: string;
  title: string;
  description?: string | null;
  cover_url?: string | null;
  cover_path?: string | null;
  is_public: boolean;
  track_count?: number;
  total_duration?: number;
  created_at: string;
  updated_at?: string;
  tracks?: PlaylistTrack[];
}

export interface PlayHistoryItem {
  id: string;
  played_at: string;
  duration_listened: number;
  track: Track | null;
}

export interface PlayerState {
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
  isPlaying: boolean;
  volume: number;
  isMuted: boolean;
  isShuffled: boolean;
  repeatMode: 'off' | 'all' | 'one';
  currentTime: number;
  duration: number;
  bass: BassSettings;
}

export interface UploadProgress {
  fileId: string;
  fileName: string;
  progress: number;
  status: 'pending' | 'uploading' | 'processing' | 'done' | 'error';
  error?: string;
  trackId?: string;
}
