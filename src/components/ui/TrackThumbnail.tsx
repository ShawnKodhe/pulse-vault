import React from 'react';
import { Music } from 'lucide-react';
import { cn } from '../../utils/helpers';

interface TrackThumbnailProps {
  src?: string | null;
  title: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  isPlaying?: boolean;
}

const sizes = { xs: 'w-8 h-8', sm: 'w-10 h-10', md: 'w-12 h-12', lg: 'w-16 h-16', xl: 'w-24 h-24' };

export const TrackThumbnail: React.FC<TrackThumbnailProps> = ({ src, title, size = 'md', className, isPlaying }) => {
  return (
    <div className={cn('relative flex-shrink-0 rounded-xl overflow-hidden', sizes[size], className)}>
      {src ? (
        <img src={src} alt={title} className="w-full h-full object-cover" />
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-pulse-800 to-vault-600 flex items-center justify-center">
          <Music className={cn('text-pulse-400', size === 'xs' ? 'w-3 h-3' : size === 'sm' ? 'w-4 h-4' : 'w-5 h-5')} />
        </div>
      )}
      {isPlaying && (
        <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
          <div className="flex gap-0.5 items-end h-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="w-1 bg-pulse-400 rounded-full" style={{ height: '40%', animation: `equalizer 1.2s ease-in-out infinite`, animationDelay: `${i * 0.2}s` }} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
