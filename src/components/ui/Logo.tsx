import React from 'react';
import { cn } from '../../utils/helpers';

const LOGO_SRC = `${import.meta.env.BASE_URL}logo.png`;

interface LogoProps {
  className?: string;
  alt?: string;
}

/** App brand mark. The source asset lives in `public/logo.png`. */
export const Logo: React.FC<LogoProps> = ({ className = 'w-8 h-8', alt = 'PulseVault' }) => (
  <img
    src={LOGO_SRC}
    alt={alt}
    draggable={false}
    className={cn('rounded-xl object-cover flex-shrink-0 select-none', className)}
  />
);
