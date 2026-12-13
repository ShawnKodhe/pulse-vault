import React from 'react';
import { cn } from '../../utils/helpers';

interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizes = { sm: 'w-4 h-4', md: 'w-8 h-8', lg: 'w-12 h-12' };

export const Spinner: React.FC<SpinnerProps> = ({ size = 'md', className }) => (
  <div
    className={cn(
      'border-2 border-white/10 border-t-pulse-500 rounded-full animate-spin',
      sizes[size],
      className
    )}
  />
);

export const PageLoader: React.FC = () => (
  <div className="flex flex-col items-center justify-center h-full gap-4">
    <div className="relative">
      <div className="w-16 h-16 rounded-full border-4 border-pulse-500/20 border-t-pulse-500 animate-spin" />
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-4 border-cyan-500/20 border-t-cyan-500 animate-spin" style={{ animationDirection: 'reverse', animationDuration: '0.8s' }} />
      </div>
    </div>
    <p className="text-slate-500 text-sm animate-pulse">Loading PulseVault...</p>
  </div>
);
