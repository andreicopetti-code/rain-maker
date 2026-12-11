import { cache } from 'react';
import type { User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase/database.types';

type OrgMembership = {
  organization_id: string;
  role: Database['public']['Enums']['user_role'];
};

function userFromClaims(claims: {
  sub?: string;
  aud?: string | string[];
  email?: string;
  user_metadata?: unknown;
}): User | null {
  if (!claims.sub) return null;
  const metadata = claims.user_metadata;
  return {
    id: claims.sub,
    aud: typeof claims.aud === 'string' ? claims.aud : 'authenticated',
    email: typeof claims.email === 'string' ? claims.email : undefined,
    user_metadata: (metadata && typeof metadata === 'object' ? metadata : {}) as User['user_metadata'],
    app_metadata: {},
    created_at: '',
  } as User;
}

/**
 * Deduplica auth + org no mesmo request RSC.
 * getClaims valida o JWT localmente (a mesma verificação do middleware).
 * getUser() só entra se o JWT não puder ser validado assim, porque essa
 * chamada vai ao servidor de Auth em toda troca de tela.
 */
export const getSessionContext = cache(async () => {
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  let user = !claimsError && claimsData?.claims
    ? userFromClaims(claimsData.claims)
    : null;

  if (!user) {
    const { data: { user: authUser } } = await supabase.auth.getUser();
    user = authUser;
  }

  if (!user) {
    return { supabase, user: null, org: null as OrgMembership | null };
  }

  const { data: orgRows } = await supabase.rpc('get_user_organization', {
    p_user_id: user.id,
  });
  const row = orgRows?.[0];
  const org: OrgMembership | null = row
    ? { organization_id: row.organization_id, role: row.role }
    : null;

  return { supabase, user, org };
});
