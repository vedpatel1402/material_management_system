import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.117.2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return json({ error: 'User provisioning is not configured.' }, 500);

  const authorization = request.headers.get('Authorization');
  const token = authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Sign in as an administrator.' }, 401);

  const verifier = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userResult, error: authError } = await verifier.auth.getUser(token);
  if (authError || !userResult.user) return json({ error: 'Your session is invalid or expired.' }, 401);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: caller, error: callerError } = await admin
    .from('profiles').select('role,is_active').eq('id', userResult.user.id).maybeSingle();
  if (callerError || caller?.role !== 'admin' || caller.is_active !== true) {
    return json({ error: 'Only active administrators can create accounts.' }, 403);
  }

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json({ error: 'Request body must be JSON.' }, 400); }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const displayName = typeof body.display_name === 'string' ? body.display_name.trim() : '';
  const department = typeof body.department === 'string' ? body.department.trim() : '';
  const role = body.role === 'admin' ? 'admin' : body.role === 'user' ? 'user' : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Enter a valid work email.' }, 400);
  if (password.length < 12 || password.length > 128) return json({ error: 'Password must contain 12 to 128 characters.' }, 400);
  if (!displayName || displayName.length > 100 || !role || department.length > 80) {
    return json({ error: 'Name, role, or department is invalid.' }, 400);
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName },
  });
  if (createError || !created.user) return json({ error: createError?.message || 'Account creation failed.' }, 400);

  // Write the profile with the caller's administrator JWT so database triggers
  // can attribute and authorize the role change to that administrator.
  const { error: profileError } = await verifier.from('profiles')
    .update({ role, department, is_active: true }).eq('id', created.user.id);
  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return json({ error: 'Account profile could not be created; the Auth account was rolled back.' }, 500);
  }
  return json({ id: created.user.id, email, display_name: displayName, role, is_active: true }, 201);
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
