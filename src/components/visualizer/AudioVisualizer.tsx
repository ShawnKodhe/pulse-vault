import React, { useRef, useEffect } from 'react';
import { usePlayerStore } from '../../store/playerStore';
import { getAnalyserNode } from '../player/AudioEngine';

interface AudioVisualizerProps {
  audioElement?: HTMLAudioElement | null; // kept for API compatibility, unused
  mode?: 'bars' | 'wave' | 'circle';
  height?: number;
  barCount?: number;
  color?: string;
  className?: string;
}

export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  mode = 'bars',
  height = 80,
  barCount = 64,
  color = '#a855f7',
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animFrameRef = useRef<number>(0);
  const { isPlaying } = usePlayerStore();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const render = () => {
      animFrameRef.current = requestAnimationFrame(render);
      canvas.width = canvas.offsetWidth;
      canvas.height = height;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Pull shared analyser each frame — it may not exist yet if audio hasn't played
      const analyser = getAnalyserNode();
      const bufferLength = analyser ? analyser.frequencyBinCount : barCount;
      const dataArray = new Uint8Array(bufferLength);

      if (analyser && isPlaying) {
        analyser.getByteFrequencyData(dataArray);
      } else {
        for (let i = 0; i < bufferLength; i++) {
          dataArray[i] = Math.floor(Math.random() * 20 + 5);
        }
      }

      if (mode === 'bars') {
        renderBars(ctx, dataArray, canvas.width, height, color, barCount);
      } else if (mode === 'wave') {
        renderWave(ctx, dataArray, canvas.width, height, color);
      } else {
        renderCircle(ctx, dataArray, canvas.width, height, color);
      }
    };

    render();

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [mode, height, color, barCount, isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      className={`w-full ${className}`}
      style={{ height }}
    />
  );
};

const renderBars = (
  ctx: CanvasRenderingContext2D,
  data: Uint8Array,
  width: number,
  height: number,
  _color: string,
  barCount: number
) => {
  const barWidth = (width / barCount) * 0.8;
  const gap = (width / barCount) * 0.2;
  const step = Math.floor(data.length / barCount);

  const gradient = ctx.createLinearGradient(0, height, 0, 0);
  gradient.addColorStop(0, '#a855f7');
  gradient.addColorStop(0.5, '#06b6d4');
  gradient.addColorStop(1, '#ec4899');

  for (let i = 0; i < barCount; i++) {
    const value = data[i * step] || 0;
    const barHeight = (value / 255) * height * 0.9 + 2;
    const x = i * (barWidth + gap);
    const y = height - barHeight;

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.roundRect(x, y, barWidth, barHeight, [2, 2, 0, 0]);
    ctx.fill();

    // Mirror
    ctx.globalAlpha = 0.15;
    ctx.fillRect(x, height, barWidth, barHeight * 0.3);
    ctx.globalAlpha = 1;
  }
};

const renderWave = (
  ctx: CanvasRenderingContext2D,
  data: Uint8Array,
  width: number,
  height: number,
  color: string
) => {
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.shadowBlur = 10;
  ctx.shadowColor = color;
  ctx.beginPath();

  const sliceWidth = width / data.length;
  let x = 0;

  for (let i = 0; i < data.length; i++) {
    const v = data[i] / 128.0;
    const y = (v * height) / 2;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
    x += sliceWidth;
  }

  ctx.lineTo(width, height / 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
};

const renderCircle = (
  ctx: CanvasRenderingContext2D,
  data: Uint8Array,
  width: number,
  height: number,
  _color: string
) => {
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(cx, cy) * 0.5;
  const barCount = 128;
  const step = Math.floor(data.length / barCount);

  for (let i = 0; i < barCount; i++) {
    const angle = (i / barCount) * Math.PI * 2 - Math.PI / 2;
    const value = (data[i * step] || 0) / 255;
    const barHeight = value * radius * 0.8 + 2;

    const x1 = cx + Math.cos(angle) * radius;
    const y1 = cy + Math.sin(angle) * radius;
    const x2 = cx + Math.cos(angle) * (radius + barHeight);
    const y2 = cy + Math.sin(angle) * (radius + barHeight);

    const hue = (i / barCount) * 360;
    ctx.strokeStyle = `hsl(${hue}, 80%, 65%)`;
    ctx.lineWidth = 2;
    ctx.shadowBlur = 4;
    ctx.shadowColor = `hsl(${hue}, 80%, 65%)`;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
};

// Simpler static waveform using track data or random
export const StaticWaveform: React.FC<{
  data?: number[];
  progress?: number;
  onSeek?: (ratio: number) => void;
  height?: number;
}> = ({ data, progress = 0, onSeek, height = 48 }) => {
  const waveData = data || Array.from({ length: 100 }, () => Math.random() * 0.8 + 0.1);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onSeek) return;
    const rect = e.currentTarget.getBoundingClientRect();
    onSeek((e.clientX - rect.left) / rect.width);
  };

  return (
    <div
      className={`flex items-end gap-px cursor-pointer`}
      style={{ height }}
      onClick={handleClick}
    >
      {waveData.map((amp, i) => {
        const barHeight = amp * height;
        const isPast = i / waveData.length < progress;
        return (
          <div
            key={i}
            className="flex-1 rounded-full transition-colors"
            style={{
              height: `${barHeight}px`,
              background: isPast
                ? 'linear-gradient(to top, #a855f7, #06b6d4)'
                : 'rgba(255,255,255,0.15)',
            }}
          />
        );
      })}
    </div>
  );
};
