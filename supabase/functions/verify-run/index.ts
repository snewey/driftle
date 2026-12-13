// Edge Function `verify-run`: replays a finished run on the server before it may be posted to the leaderboard.
// The player sends { day, timeMs, inputs }. We rebuild that day's track, feed the recorded key presses through the game's
// own physics (src/verify.js, imported from the repo at a pinned commit) and only if the run really finishes with
// (about) that time do we record it as verified. The ghost that gets stored is built HERE from the replay, never taken
// from the browser. The service-role key is supplied by Supabase to the function at run time; it is not in the repo.
import { createClient } from 'npm:@supabase/supabase-js@2';
// Pin to the commit whose physics the live game runs. After changing sim.js / track.js, update this and redeploy.
import { verifyRun } from 'https://raw.githubusercontent.com/snewey/driftle/__COMMIT__/src/verify.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function sha256Hex(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false },
    });
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data, error } = await admin.auth.getUser(token);
    const user = data?.user;
    if (error || !user || user.is_anonymous) return json(401, { error: 'sign in first' });

    const body = await req.json().catch(() => null);
    if (!body || typeof body.day !== 'string' || typeof body.inputs !== 'string') return json(400, { error: 'bad request' });
    const claimed = Number(body.timeMs);

    const v = verifyRun(body.day, body.inputs, claimed);
    if (!v.ok) {
      await admin.from('rejected_runs').insert({ user_id: user.id, day: body.day, claimed_ms: Number.isFinite(claimed) ? Math.round(claimed) : null, reason: v.reason });
      return json(422, { error: v.reason });
    }
    const digest = await sha256Hex(v.ghost + '|' + body.inputs);
    const { error: insErr } = await admin.from('verified_runs').upsert(
      { user_id: user.id, day: body.day, time_ms: v.timeMs, digest, expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString() },
      { onConflict: 'user_id,day,digest' },
    );
    if (insErr) return json(500, { error: 'could not record' });
    return json(200, { ghost: v.ghost, timeMs: v.timeMs, laps: v.laps, boosts: v.boosts });
  } catch (e) {
    return json(500, { error: 'verify failed' });
  }
});
