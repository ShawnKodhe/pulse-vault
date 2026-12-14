# PulseVault (React + Supabase)

A personal music vault built with **React (Vite)** and **Supabase**. Upload your tracks, organize them into playlists, and play them through a real-time **Intelligent Bass Engine** and an independent **GRIT ENGINE** (Web Audio API) with parametric low-frequency EQ, dynamic EQ, multiband compression, harmonic saturation, selectable distortion, texture, kick sidechain and limiting.

## Features
- Email/password auth (Supabase Auth)
- Upload audio files to Supabase Storage (private per-user)
- Library with search/sort, play queue, shuffle/repeat
- Playlists (create, add/remove tracks)
- Real-time Intelligent Bass Engine: 20-60 Hz sub, 60-120 Hz punch, 120-250 Hz upper bass, 150-350 Hz warmth, dynamic EQ, multiband compression, saturation, sub harmonics, kick sidechain, limiter and A/B bypass
- Independent GRIT Engine: phase-coherent low/mid/high split, bass drive, tape/tube saturation, five distortion curves, crunch, texture noise, lo-fi bandwidth, harmonic enhancement, multiband compression, dry/wet blend, output trim, limiter and A/B loudness matching
- Eight bass presets, eight grit presets, user-saved grit presets, nine live grit controls and a real-time signal analyzer
- Both engines share one AudioContext and one media source, and can run together or independently
- Offline library: every track is cached in the browser (IndexedDB) so localhost playback works without internet
- Listening stats (total plays, most played, recent)

## Setup

### 1. Create a Supabase project
1. Go to https://supabase.com and create a project.
2. In **SQL Editor**, run the contents of [`supabase/schema.sql`](supabase/schema.sql).
3. If uploading fails with **“permission denied for table tracks”**, run [`supabase/fix-permissions.sql`](supabase/fix-permissions.sql) in the SQL editor. This grants the PostgREST roles access to the tables; RLS still restricts each user to their own rows.
4. In **Storage**, create two buckets (public):
   - `tracks`
   - `covers`
   Then apply the storage policies shown in the SQL comments (or use the policies below).

#### Storage policies (run in SQL editor)
```sql
-- tracks bucket
create policy "Public read tracks" on storage.objects for select using (bucket_id = 'tracks');
create policy "Users upload own tracks" on storage.objects for insert
  with check (bucket_id = 'tracks' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "Users update own tracks" on storage.objects for update
  using (bucket_id = 'tracks' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "Users delete own tracks" on storage.objects for delete
  using (bucket_id = 'tracks' and auth.uid()::text = (storage.foldername(name))[1]);

-- covers bucket
create policy "Public read covers" on storage.objects for select using (bucket_id = 'covers');
create policy "Users upload own covers" on storage.objects for insert
  with check (bucket_id = 'covers' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "Users update own covers" on storage.objects for update
  using (bucket_id = 'covers' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "Users delete own covers" on storage.objects for delete
  using (bucket_id = 'covers' and auth.uid()::text = (storage.foldername(name))[1]);
```

### 2. Configure the frontend
```bash
cp .env.example .env
```
Edit `.env`:
```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```
Find both in Supabase: **Project Settings → API**. The same variables are read on the server by the YouTube import route, so add them to your Vercel project's environment variables for production as well (no service-role key is required).

If Home/Analytics show no listening history, also run [`supabase/add-play-history.sql`](supabase/add-play-history.sql) in the SQL editor.

### 3. Install & run
```bash
npm install
npm run dev
```
Open http://localhost:5173

## Notes
- **Intelligent Bass Engine** is processed live in the browser (Web Audio API). It never modifies your original file; the enhanced sound is what you hear during playback. Toggle it with the Waves icon in the player, or open the full control panel in **Settings → Audio** or the expanded player. Controls: Intensity, Depth (20-60 Hz), Punch (60-120 Hz), Warmth (150-350 Hz) and Tightness, plus Intelligent Bass, Kick Sidechain, Sub Harmonics and A/B Bypass. Eight presets cover Deep Subwoofer, Clean Studio Bass, Punchy Hip-Hop, Afrobeat, Amapiano Log Drum, EDM, Cinematic and Balanced listening.
- The engine splits the mix at 360 Hz and runs a real parametric bass chain: low shelf, sub and punch peaks, upper-bass and warmth EQ, a dynamic EQ that cuts excess sub/buildup, two-band compression at 120 Hz, parallel tanh saturation and an octave-up sub-harmonic generator. The main band gets presence/air instead of being scooped, a frequency-dependent sidechain ducks 110-360 Hz under kick transients, and a glue compressor plus limiter prevent clipping. Intelligent Bass analyzes the FFT in real time to detect excessive sub energy, buildup, kick/bass overlap, masking and clipping, then makes corrective moves. Bypass compares the original signal with automatic loudness matching.
- **GRIT Engine** is a second, fully independent module. Toggle it with the flame icon in the player, or open it from the **Bass / Grit** tabs in the expanded player and **Settings → Audio**. It reuses the existing AudioContext and media source, sits after the bass engine output, and can run at the same time as the bass engine. Its input is split with phase-coherent Linkwitz-Riley crossovers into low (20-180 Hz), mid (180-5200 Hz) and high (5200 Hz+) bands. The low band gets bass drive and a multiband compressor, the mid band runs tone shaping, tape/tube saturation, a selectable distortion curve (soft, hard, asymmetric, diode, fold), crunch and band-limited harmonic enhancement, and the high band gets texture, optional noise and lo-fi bandwidth control. The bands recombine into a dry/wet blend, then an output trim, limiter and soft safety curve. Oversampling on the nonlinear stages plus post-stage filtering keeps aliasing and peaks under control, and a live analyser backs off low-end saturation and midrange distortion when the mix would otherwise lose definition. Controls: Grit, Distortion, Saturation, Bass Drive, Texture, Crunch, Tone, Dry/Wet Blend and Output Level. Every control maps to live AudioParams. Eight factory profiles cover Analog Warmth, Industrial Grit, Dirty Bass, Tape Degradation, Fuzz Texture, Cinematic Dark, 808 Crunch and Controlled Lo-Fi; edits can be saved as named user presets (load/delete) and persist locally with the rest of the player settings. A/B bypass compares the unprocessed module output with automatic perceived-loudness matching.
- **Audio tests**: `npm test` runs the pure DSP tests (parameter mapping, presets, analysis, sidechain envelope, loudness matching, saturation curves, grit curve bounds and bypass loudness matching). The browser graph itself is exercised by playback, and setting either engine to Off or Bypass returns the original signal.
- **Offline playback**: tracks are automatically copied into the browser's IndexedDB as you use the app. You can see progress and manage the copies in **Settings → Offline**. Uploaded local files are cached immediately, YouTube imports are cached in the background, and the full library is synced when you are online. The audio never leaves your device after it is cached, so `npm run dev` on localhost keeps playing without internet.
- If you use a different browser, clear site data, or change the localhost port/origin, the offline cache starts fresh. Run **Settings → Offline → Download all for offline** to restore it.
- Audio files are stored in Supabase Storage under `tracks/{userId}/...` and are only listed/played for the signed-in owner (RLS enforced).
- **Adding music** opens from the sidebar/cabinet Upload button (or the Library page). You can drag in local audio files or paste a YouTube URL; both show progress and any error message inline.
- **YouTube import** downloads the audio on the server via `/api/youtube-convert`, uploads it to the `tracks` bucket, and then creates the track row from the signed-in browser session. `npm run dev` serves that API route locally through Vite; on Vercel it runs as a serverless function. YouTube can change/block streams at any time, so an occasional failed import may require updating `@distube/ytdl-core`.
- For email confirmation: in Supabase Auth settings you can disable "Confirm email" during development.

## Project structure
```
api/               Serverless YouTube import route (Vercel + Vite dev)
src/               React + Vite app
  src/lib/         Supabase client
  src/audio/       Pure DSP mapping, analysis, engine and tests (bassDsp, gritDsp, gritEngine)
  src/services/    Supabase data access (tracks, playlists, profiles)
  src/store/       Zustand stores (auth, player, ui)
  src/components/  Player (AudioEngine, BassControls, GritControls), layout, UI
  src/pages/       Home, Library, Playlists, Analytics, Settings, Auth
supabase/
  schema.sql       Database schema + RLS policies + RPC
```
