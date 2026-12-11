import Image from 'next/image';
import { APP_LOGO_PATH } from '@/lib/brand';
import { futuraMdBt } from '@/lib/fonts';

type BrandLockupProps = {
  variant?: 'horizontal' | 'stacked';
};

/** Ícone em imagem e “RainMaker” em texto, na Futura Md BT. */
export function BrandLockup({ variant = 'horizontal' }: BrandLockupProps) {
  return (
    <span className={`brand-lockup brand-lockup--${variant} ${futuraMdBt.variable}`}>
      <Image
        src={APP_LOGO_PATH}
        alt=""
        width={128}
        height={128}
        priority
        unoptimized
        className="brand-lockup-mark"
      />
      <span className="brand-lockup-name">
        <span className="brand-lockup-rain">Rain</span>
        <span className="brand-lockup-maker">Maker</span>
      </span>
    </span>
  );
}
