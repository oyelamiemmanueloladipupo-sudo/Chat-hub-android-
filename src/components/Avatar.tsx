import React, { useEffect, useState } from 'react';
import { getInitials } from '../lib/constants';

interface AvatarProps {
  name: string;
  color?: string;
  src?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  ring?: boolean;
  className?: string;
}

const SIZE_CLASSES = {
  xs: 'h-7 w-7 text-[10px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-20 w-20 text-xl',
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  color = '#2563EB',
  src,
  size = 'md',
  ring = false,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const showImg = Boolean(src) && !failed;

  return (
    <div
      className={`${SIZE_CLASSES[size]} ${
        ring ? 'ring-2 ring-blue-600 ring-offset-2 ring-offset-white dark:ring-offset-slate-950' : ''
      } rounded-full shrink-0 overflow-hidden flex items-center justify-center font-display font-bold text-white select-none ${className}`}
      style={{ backgroundColor: color }}
      aria-label={name}
    >
      {showImg ? (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        getInitials(name)
      )}
    </div>
  );
};
