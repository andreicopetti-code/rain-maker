import Image from 'next/image';
import { APP_LOGO_VERTICAL_PATH, APP_NAME } from '@/lib/brand';

/** Logo vertical da marca (ícone RM + RainMaker). */
export function AuthBrandMark() {
  return (
    <Image
      src={APP_LOGO_VERTICAL_PATH}
      alt={APP_NAME}
      width={1000}
      height={640}
      priority
      sizes="(max-width: 640px) 168px, 196px"
      className="auth-brand-logo"
      quality={100}
    />
  );
}
