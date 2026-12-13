import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Ytdl, chooseFormat, Quality } from '@distube/ytdl-core';
import { createClient } from '@supabase/supabase-js';
import os from 'os';
import fs from 'fs';
import path from 'path';
import { pipeline } from 'stream/promises';

const ytdl = new Ytdl();

export const config = { maxDuration: 300 };

const YOUTUBE_REGEX = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|v\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
const MAX_FILE_SIZE = 200 * 1024 * 1024;
const TIMEOUT_MS = 4 * 60 * 1000;

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer)) as Promise<T>;
}

function getSupabase(authToken: string) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      'Server is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY (or the VITE_ equivalents) in your environment.',
    );
  }
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${authToken}` } },
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { url: youtubeUrl } = req.query;
  if (!youtubeUrl || typeof youtubeUrl !== 'string') {
    return res.status(400).json({ error: 'YouTube URL is required' });
  }
  if (!YOUTUBE_REGEX.test(youtubeUrl)) {
    return res.status(400).json({ error: 'Invalid YouTube URL' });
  }

  const authHeader = req.headers.authorization || '';
  const authToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!authToken) {
    return res.status(401).json({ error: 'Please sign in again to add YouTube tracks.' });
  }

  let tempDir: string | null = null;

  try {
    const supabase = getSupabase(authToken);
    const { data: userData, error: userError } = await supabase.auth.getUser(authToken);
    const userId = userData?.user?.id;
    if (userError || !userId) {
      return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    }

    const info = await withTimeout(ytdl.getInfo(youtubeUrl), TIMEOUT_MS, 'Fetching video information timed out');
    if (!info?.videoDetails) {
      return res.status(500).json({ error: 'Could not fetch video information' });
    }

    const videoId = info.videoDetails.id;
    const title = info.videoDetails.title || 'YouTube Track';
    const uploader = info.videoDetails.author?.name || 'Unknown Artist';
    const duration = Math.floor(Number(info.videoDetails.lengthSeconds)) || 0;

    const format = chooseFormat(info.formats, {
      quality: Quality.HighestAudio,
      filter: { hasAudio: true, hasVideo: false },
    });
    const mime = (format.mimeType || 'audio/mp4').split(';')[0].trim();
    const isWebm = mime.includes('webm') || format.container === 'webm';
    const ext = isWebm ? 'webm' : 'm4a';
    const contentType = isWebm ? 'audio/webm' : 'audio/mp4';

    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pulsevault-'));
    const audioPath = path.join(tempDir, `audio.${ext}`);

    const download = ytdl.download(info, { format });
    await withTimeout(
      pipeline(download, fs.createWriteStream(audioPath)),
      TIMEOUT_MS,
      'Audio download timed out',
    );

    if (!fs.existsSync(audioPath)) {
      return res.status(500).json({ error: 'Audio download failed - file not created' });
    }

    const fileSize = fs.statSync(audioPath).size;
    if (!fileSize) {
      return res.status(500).json({ error: 'Audio download failed - file is empty' });
    }
    if (fileSize > MAX_FILE_SIZE) {
      return res.status(413).json({ error: 'This audio file is larger than the 200 MB limit' });
    }

    const fileName = `youtube-${videoId}-${Date.now()}.${ext}`;
    const storagePath = `${userId}/${fileName}`;

    const { error: storageError } = await supabase.storage
      .from('tracks')
      .upload(storagePath, fs.readFileSync(audioPath), {
        contentType,
        upsert: false,
        headers: { Authorization: `Bearer ${authToken}` },
      });

    if (storageError) {
      console.error('Supabase upload error:', storageError);
      return res.status(500).json({ error: `Failed to upload to storage: ${storageError.message}` });
    }

    const { data: urlData } = supabase.storage.from('tracks').getPublicUrl(storagePath);
    const fileUrl = urlData?.publicUrl || '';
    if (!fileUrl) {
      return res.status(500).json({ error: 'Failed to get storage URL' });
    }

    return res.json({
      success: true,
      fileUrl,
      storagePath,
      title,
      uploader,
      duration,
      videoId,
      fileSize,
      format: ext,
    });
  } catch (error: any) {
    console.error('YouTube convert error:', error);
    const message = error?.message || 'Conversion failed';
    return res.status(500).json({ error: message });
  } finally {
    if (tempDir) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup errors
      }
    }
  }
}
