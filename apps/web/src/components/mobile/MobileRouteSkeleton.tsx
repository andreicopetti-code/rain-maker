import type { ReactNode } from 'react';
import type { MainNavHref } from '@/lib/nav/main-nav';

type Variant = 'funil' | 'ceo' | 'emails' | 'agenda' | 'dashboard' | 'list' | 'generic';

const VARIANT_BY_ROUTE: Partial<Record<MainNavHref, Variant>> = {
  '/funil': 'funil',
  '/ceo': 'ceo',
  '/emails': 'emails',
  '/agenda': 'agenda',
  '/dashboard': 'dashboard',
  '/contatos': 'list',
  '/empresas': 'list',
};

function CardSkel() {
  return (
    <div className="mobile-route-skel-card" aria-hidden>
      <div className="skel mobile-route-skel-line mobile-route-skel-line--lg" />
      <div className="skel mobile-route-skel-line mobile-route-skel-line--md" />
      <div className="skel mobile-route-skel-line mobile-route-skel-line--sm" />
    </div>
  );
}

function FunilSkeleton() {
  return (
    <div className="mobile-route-skel mobile-route-skel--funil">
      <div className="mobile-route-skel-stage">
        <div className="skel mobile-route-skel-pill" />
        <div className="skel mobile-route-skel-line mobile-route-skel-line--xs" />
      </div>
      <div className="mobile-route-skel-stack">
        <CardSkel />
        <CardSkel />
        <CardSkel />
        <CardSkel />
      </div>
    </div>
  );
}

function CeoSkeleton() {
  return (
    <div className="mobile-route-skel mobile-route-skel--ceo">
      <div className="mobile-route-skel-msgs">
        <div className="skel mobile-route-skel-bubble mobile-route-skel-bubble--left" />
        <div className="skel mobile-route-skel-bubble mobile-route-skel-bubble--right" />
        <div className="skel mobile-route-skel-bubble mobile-route-skel-bubble--left" />
      </div>
      <div className="skel mobile-route-skel-composer" />
    </div>
  );
}

function EmailsSkeleton() {
  return (
    <div className="mobile-route-skel mobile-route-skel--list">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="mobile-route-skel-row" aria-hidden>
          <div className="skel mobile-route-skel-avatar" />
          <div className="mobile-route-skel-row-text">
            <div className="skel mobile-route-skel-line mobile-route-skel-line--md" />
            <div className="skel mobile-route-skel-line mobile-route-skel-line--sm" />
          </div>
        </div>
      ))}
    </div>
  );
}

function AgendaSkeleton() {
  return (
    <div className="mobile-route-skel mobile-route-skel--agenda">
      <div className="skel mobile-route-skel-toolbar" />
      <div className="mobile-route-skel-stack">
        <CardSkel />
        <CardSkel />
        <CardSkel />
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="mobile-route-skel mobile-route-skel--dash">
      <div className="mobile-route-skel-dash-grid">
        <div className="skel mobile-route-skel-dash-tile" />
        <div className="skel mobile-route-skel-dash-tile" />
        <div className="skel mobile-route-skel-dash-tile" />
        <div className="skel mobile-route-skel-dash-tile" />
      </div>
      <div className="skel mobile-route-skel-dash-block" />
    </div>
  );
}

function ListSkeleton() {
  return <EmailsSkeleton />;
}

function GenericSkeleton() {
  return (
    <div className="mobile-route-skel">
      <div className="skel mobile-route-skel-toolbar" />
      <div className="mobile-route-skel-stack">
        <CardSkel />
        <CardSkel />
      </div>
    </div>
  );
}

const BY_VARIANT: Record<Variant, () => ReactNode> = {
  funil: FunilSkeleton,
  ceo: CeoSkeleton,
  emails: EmailsSkeleton,
  agenda: AgendaSkeleton,
  dashboard: DashboardSkeleton,
  list: ListSkeleton,
  generic: GenericSkeleton,
};

type Props = {
  route?: MainNavHref | string | null;
  variant?: Variant;
  label?: string;
};

export function MobileRouteSkeleton({ route, variant, label }: Props) {
  const resolved: Variant =
    variant ??
    (route && route in VARIANT_BY_ROUTE
      ? VARIANT_BY_ROUTE[route as MainNavHref]!
      : 'generic');
  const Body = BY_VARIANT[resolved];
  const title =
    label ??
    (resolved === 'funil'
      ? 'Carregando funil…'
      : resolved === 'ceo'
        ? 'Carregando RM IA…'
        : resolved === 'emails'
          ? 'Carregando e-mails…'
          : 'Carregando…');

  return (
    <div className="mobile-route-skel-root" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{title}</span>
      <Body />
    </div>
  );
}
