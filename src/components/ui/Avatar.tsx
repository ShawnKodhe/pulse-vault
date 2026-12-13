import React from 'react';
import { cn, getInitials, getAvatarColor } from '../../utils/helpers';

interface AvatarProps {
  src?: string;
  username: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  onClick?: () => void;
}

const sizes = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

export const Avatar: React.FC<AvatarProps> = ({
  src,
  username,
  size = 'md',
  className,
  onClick,
}) => {
  if (src) {
    return (
      <img
        src={src}
        alt={username}
        onClick={onClick}
        className={cn(
          'rounded-full object-cover flex-shrink-0',
          sizes[size],
          onClick && 'cursor-pointer hover:ring-2 hover:ring-pulse-500',
          className
        )}
      />
    );
  }

  return (
    <div
      onClick={onClick}
      className={cn(
        `flex-shrink-0 rounded-full bg-gradient-to-br ${getAvatarColor(username)} flex items-center justify-center font-bold text-white`,
        sizes[size],
        onClick && 'cursor-pointer hover:ring-2 hover:ring-pulse-500',
        className
      )}
    >
      {getInitials(username)}
    </div>
  );
};
