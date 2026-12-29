// Supabase Edge Function: member-request
// Public endpoint allowing a new team member to submit a join request
// (Full Name, Mobile Number, Email, DOB, Department, Password).
//
// Security design:
// - NEVER stores plaintext passwords in Postgres.
// - Creates the auth user via Supabase Auth (bcrypt-hashed) with ban_duration = '876000h'
//   and profiles.is_active = false, approval_status = 'pending'.
// - The user CANNOT sign in until an Admin approves the request in WorkLog.
// - Always forces role = 'member' (never trusts client-supplied role).
//
// Deploy in Supabase Dashboard -> Edge Functions -> New Function -> "member-request"
// Note: Keep "Verify JWT with legacy secret" / JWT verification OFF for this public form endpoint
// (or call it with the anon/publishable key header, which supabase.functions.invoke sends automatically).

import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed.' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceRoleKey) {
      return json({ error: 'Server configuration missing.' }, 500);
    }

    const body = await req.json();
    const fullName = String(body?.fullName ?? '').trim().slice(0, 120);
    const department = String(body?.department ?? '').trim().slice(0, 80);
    const phone = String(body?.phone ?? '').trim().slice(0, 30);
    const email = String(body?.email ?? '').trim().toLowerCase();
    const dob = String(body?.dob ?? '').trim();
    const password = String(body?.password ?? '');

    if (!fullName) {
      return json({ error: 'Please enter your full name.' }, 400);
    }
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      return json({ error: 'Please enter a valid mobile number (8–15 digits).' }, 400);
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: 'Please enter a valid email address.' }, 400);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
      return json({ error: 'Please select your Date of Birth.' }, 400);
    }
    const dobDate = new Date(`${dob}T00:00:00Z`);
    const now = new Date();
    if (Number.isNaN(dobDate.getTime()) || dobDate >= now || dobDate.getUTCFullYear() < 1920) {
      return json({ error: 'Please enter a valid Date of Birth.' }, 400);
    }
    if (password.length < 6 || password.length > 128) {
      return json({ error: 'Password must be between 6 and 128 characters.' }, 400);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    // Check if an account/request already exists with this email
    const { data: existingProfile } = await supabaseAdmin
      .from('profiles')
      .select('id, approval_status, is_active')
      .eq('email', email)
      .maybeSingle();

    if (existingProfile) {
      if (existingProfile.approval_status === 'pending') {
        return json({ error: 'Your request is already pending Admin approval. Please wait for approval.' }, 409);
      }
      return json({ error: 'An account with this email already exists. Try signing in.' }, 409);
    }

    // Create banned Auth user immediately so password is safely hashed (zero plaintext stored!)
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      ban_duration: '876000h', // ~100 years until Admin approves
      user_metadata: {
        full_name: fullName,
        department,
        phone,
        dob,
      },
    });

    if (createErr || !created?.user) {
      return json({ error: createErr?.message ?? 'Could not submit request.' }, 400);
    }

    // Mark profile explicitly as pending member (never admin)
    const { error: upsertErr } = await supabaseAdmin
      .from('profiles')
      .upsert(
        {
          id: created.user.id,
          email,
          full_name: fullName,
          department,
          phone,
          dob,
          role: 'member',
          is_active: false,
          approval_status: 'pending',
        },
        { onConflict: 'id' },
      );

    if (upsertErr) {
      // Clean up auth user if profile failed
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      return json({ error: `Could not save request details: ${upsertErr.message}` }, 500);
    }

    return json({
      ok: true,
      message: 'Request submitted! Once Admin approves your account, you can sign in with this email and password.',
    });
  } catch (err) {
    console.error(err);
    return json({ error: err instanceof Error ? err.message : 'Unexpected server error.' }, 500);
  }
});
