// Supabase Edge Function: admin-manage-user
// Secure server-side user provisioning & password reset for WorkLog Team.
// ONLY authenticated active admins can invoke actions on this endpoint.
//
// Deploy via Supabase CLI:
//   supabase functions deploy admin-manage-user
// Or paste directly into Supabase Dashboard -> Edge Functions -> New Function -> "admin-manage-user".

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
  // Handle CORS preflight before reading body or auth headers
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

    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return json({ error: 'Missing Authorization header.' }, 401);
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return json({ error: 'Invalid Authorization token.' }, 401);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    // Verify caller identity server-side
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
    if (userErr || !userData?.user) {
      return json({ error: 'Unauthorized: invalid or expired session.' }, 401);
    }

    // Verify caller is an active admin in public.profiles (never trust user_metadata)
    const { data: callerProfile, error: profErr } = await supabaseAdmin
      .from('profiles')
      .select('id, role, is_active')
      .eq('id', userData.user.id)
      .single();

    if (profErr || !callerProfile || callerProfile.role !== 'admin' || !callerProfile.is_active) {
      return json({ error: 'Forbidden: only active admins can manage team accounts.' }, 403);
    }

    const body = await req.json();
    const action = String(body?.action ?? 'create');

    // -------- Action: Create a new Team Member (or Admin) account --------
    if (action === 'create') {
      const email = String(body?.email ?? '').trim().toLowerCase();
      const password = String(body?.password ?? '');
      const fullName = String(body?.fullName ?? '').trim().slice(0, 120);
      const department = String(body?.department ?? '').trim().slice(0, 80);
      const phone = String(body?.phone ?? '').trim().slice(0, 30);
      const dobRaw = String(body?.dob ?? '').trim();
      const dob = /^\d{4}-\d{2}-\d{2}$/.test(dobRaw) ? dobRaw : null;
      const role = body?.role === 'admin' ? 'admin' : 'member';

      if (!fullName) {
        return json({ error: 'Full name is required.' }, 400);
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return json({ error: 'Please enter a valid email address.' }, 400);
      }
      if (password.length < 6 || password.length > 128) {
        return json({ error: 'Password must be between 6 and 128 characters.' }, 400);
      }

      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          department,
          phone,
          dob: dob ?? '',
        },
      });

      if (createErr || !created?.user) {
        return json({ error: createErr?.message ?? 'Could not create account.' }, 400);
      }

      // Ensure profile row matches the admin-chosen name, department, and role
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
            role,
            is_active: true,
            approval_status: 'approved',
          },
          { onConflict: 'id' },
        );

      if (upsertErr) {
        return json({ error: `Account created, but profile update failed: ${upsertErr.message}` }, 500);
      }

      return json({
        user: {
          id: created.user.id,
          email,
          full_name: fullName,
          department,
          phone,
          dob,
          role,
          is_active: true,
          approval_status: 'approved',
        },
      });
    }

    // -------- Action: Approve a pending member join request --------
    if (action === 'approve') {
      const targetUserId = String(body?.userId ?? '').trim();
      if (!targetUserId) {
        return json({ error: 'Target user ID is required.' }, 400);
      }

      const { error: unbanErr } = await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
        ban_duration: 'none',
      });
      if (unbanErr) {
        return json({ error: unbanErr.message ?? 'Could not approve user.' }, 400);
      }

      const { error: updErr } = await supabaseAdmin
        .from('profiles')
        .update({ is_active: true, approval_status: 'approved' })
        .eq('id', targetUserId);

      if (updErr) {
        return json({ error: updErr.message ?? 'Could not update approval status.' }, 400);
      }

      return json({ ok: true, approval_status: 'approved' });
    }

    // -------- Action: Reject (and remove) a pending member join request --------
    if (action === 'reject') {
      const targetUserId = String(body?.userId ?? '').trim();
      if (!targetUserId) {
        return json({ error: 'Target user ID is required.' }, 400);
      }
      if (targetUserId === callerProfile.id) {
        return json({ error: 'You cannot reject your own admin account.' }, 400);
      }

      const { data: targetRow } = await supabaseAdmin
        .from('profiles')
        .select('id, approval_status')
        .eq('id', targetUserId)
        .single();

      if (!targetRow || targetRow.approval_status !== 'pending') {
        return json({ error: 'Only pending requests can be rejected here.' }, 400);
      }

      const { error: delErr } = await supabaseAdmin.auth.admin.deleteUser(targetUserId);
      if (delErr) {
        return json({ error: delErr.message ?? 'Could not delete rejected request.' }, 400);
      }

      return json({ ok: true, rejected: true });
    }

    // -------- Action: Reset a team member's password --------
    if (action === 'reset_password') {
      const targetUserId = String(body?.userId ?? '').trim();
      const password = String(body?.password ?? '');

      if (!targetUserId) {
        return json({ error: 'Target user ID is required.' }, 400);
      }
      if (password.length < 6 || password.length > 128) {
        return json({ error: 'New password must be between 6 and 128 characters.' }, 400);
      }

      const { error: resetErr } = await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
        password,
      });

      if (resetErr) {
        return json({ error: resetErr.message ?? 'Could not reset password.' }, 400);
      }

      return json({ ok: true });
    }

    // -------- Action: Activate / Deactivate a member --------
    if (action === 'set_active') {
      const targetUserId = String(body?.userId ?? '').trim();
      const isActive = Boolean(body?.isActive);

      if (!targetUserId) {
        return json({ error: 'Target user ID is required.' }, 400);
      }
      if (!isActive && targetUserId === callerProfile.id) {
        return json({ error: 'You cannot deactivate your own admin account.' }, 400);
      }

      if (!isActive) {
        const { count } = await supabaseAdmin
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'admin')
          .eq('is_active', true)
          .neq('id', targetUserId);

        const { data: targetRow } = await supabaseAdmin
          .from('profiles')
          .select('role')
          .eq('id', targetUserId)
          .single();

        if (targetRow?.role === 'admin' && (count ?? 0) === 0) {
          return json({ error: 'At least one active admin is required.' }, 400);
        }
      }

      // Ban/unban in Supabase Auth so deactivated users cannot sign in
      const { error: authErr } = await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
        ban_duration: isActive ? 'none' : '876000h',
      });
      if (authErr) {
        return json({ error: authErr.message ?? 'Could not update auth status.' }, 400);
      }

      const { error: updErr } = await supabaseAdmin
        .from('profiles')
        .update({ is_active: isActive })
        .eq('id', targetUserId);

      if (updErr) {
        return json({ error: updErr.message ?? 'Could not update profile status.' }, 400);
      }

      return json({ ok: true, is_active: isActive });
    }

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    console.error(err);
    return json({ error: err instanceof Error ? err.message : 'Unexpected server error.' }, 500);
  }
});
