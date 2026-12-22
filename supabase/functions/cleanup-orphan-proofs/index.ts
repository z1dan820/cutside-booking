// supabase/functions/cleanup-orphan-proofs/index.ts
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req) => {
  // Optional: verify Authorization Bearer CRON_SECRET header
  const cronSecret = Deno.env.get('CRON_SECRET');
  if (cronSecret && req.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  const { data: orphans, error } = await supabase.rpc('list_orphaned_payment_proofs', {
    p_older_than_minutes: 60,
  });
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const paths = (orphans ?? []).map((r: { object_name: string }) => r.object_name);
  if (paths.length === 0) return Response.json({ deleted: 0 });

  const { error: removeError } = await supabase.storage.from('payment-proofs').remove(paths);
  if (removeError) return Response.json({ error: removeError.message }, { status: 500 });

  return Response.json({ deleted: paths.length, paths });
});
