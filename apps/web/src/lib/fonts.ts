import localFont from 'next/font/local';

/** Futura Md BT, corte Bold (FuturaBT-Bold). É o peso da palavra na logo. */
export const futuraMdBt = localFont({
  src: '../fonts/futura-md-bt-bold.woff2',
  weight: '700',
  style: 'normal',
  display: 'swap',
  variable: '--font-futura',
  fallback: ['Futura', 'Avenir Next', 'Avenir', 'Century Gothic', 'sans-serif'],
  adjustFontFallback: false,
});
