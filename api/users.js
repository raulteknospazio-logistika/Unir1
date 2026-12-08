import { createClient } from '@supabase/supabase-js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_ROLES = new Set([
  'director',
  'manager',
  'seller',
  'coordinator',
  'marketing',
  'technician',
  'master_technician',
]);
const BRANCH_REQUIRED_ROLES = new Set(['manager', 'seller']);

const normName = (v) =>
  String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
const normPhone = (v) => {
  const d = String(v || '').replace(/\D/g, '');
  return /^(52|521)\d{10}$/.test(d) ? d.slice(-10) : d;
};
const normRFC = (v) => String(v || '').toUpperCase().replace(/[\s-]/g, '');

async function checkDuplicate(admin, { name, email, phone, rfc }, exclude) {
  if (rfc && !/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(rfc)) return 'RFC inválido.';
  for (let from = 0; ; from += 500) {
    const { data, error } = await admin
      .from('crm_profiles')
      .select('user_id,full_name')
      .order('user_id')
      .range(from, from + 499);
    if (error) throw error;
    if (data.some((x) => x.user_id !== exclude && normName(x.full_name) === normName(name))) {
      return 'Ya existe un colaborador con ese nombre.';
    }
    if (data.length < 500) break;
  }
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    for (const u of data.users) {
      if (u.id === exclude) continue;
      const m = u.user_metadata || {};
      if (String(u.email || '').trim().toLowerCase() === email) return 'Correo ya registrado.';
      if (normPhone(phone) && normPhone(m.crm_contact_phone || u.phone) === normPhone(phone)) {
        return 'Teléfono ya registrado.';
      }
      if (rfc && !['XAXX010101000', 'XEXX010101000'].includes(rfc) && normRFC(m.crm_rfc) === rfc) {
        return 'RFC ya registrado.';
      }
    }
    if (data.users.length < 200) break;
  }
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método no permitido.' });
  }
  const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) {
    return res.status(503).json({
      error: 'Falta configurar SUPABASE_SERVICE_ROLE_KEY en el servidor.',
    });
  }
  const customToken =
    typeof req.headers['x-supabase-auth'] === 'string'
      ? req.headers['x-supabase-auth'].trim()
      : '';
  const bearerToken = /^Bearer (\S+)$/.exec(req.headers.authorization || '')?.[1] || '';
  const token = customToken || bearerToken;
  if (!token) return res.status(401).json({ error: 'Inicia sesión nuevamente.' });

  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const {
      data: { user },
      error: authError,
    } = await admin.auth.getUser(token);
    if (authError || !user) return res.status(401).json({ error: 'Sesión no válida.' });

    const { data: actor, error: actorError } = await admin
      .from('crm_profiles')
      .select('role,active')
      .eq('user_id', user.id)
      .maybeSingle();
    if (actorError || !actor || actor.role !== 'director' || actor.active !== true) {
      return res
        .status(403)
        .json({ error: 'Solo Dirección General activa puede administrar colaboradores.' });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const action = body.action || 'create';

    if (action === 'list') {
      const { data: rows, error } = await admin
        .from('crm_profiles')
        .select('user_id,full_name,role,branch_id,active,created_at')
        .order('full_name')
        .limit(1000);
      if (error) return res.status(500).json({ error: 'No se pudo consultar el directorio.' });
      const { data: branches, error: be } = await admin
        .from('crm_branches')
        .select('id,name,address,phone,active,created_at')
        .order('id');
      if (be) return res.status(500).json({ error: 'No se pudieron consultar las sucursales.' });

      const authMetaMap = new Map();
      for (let page = 1; ; page++) {
        const { data: authList, error: ae } = await admin.auth.admin.listUsers({
          page,
          perPage: 200,
        });
        if (ae || !authList?.users?.length) break;
        for (const u of authList.users) {
          authMetaMap.set(u.id, {
            email: u.email || '',
            job_title: typeof u.user_metadata?.crm_job_title === 'string' ? u.user_metadata.crm_job_title : '',
          });
        }
        if (authList.users.length < 200) break;
      }

      return res.status(200).json({
        sellers: (rows || []).map((r) => {
          const meta = authMetaMap.get(r.user_id);
          return { ...r, email: meta?.email || '', job_title: meta?.job_title || '' };
        }),
        branches: branches || [],
      });
    }

    if (action === 'reset-password') {
      const id = body.user_id;
      const password = body.password;
      if (typeof id !== 'string' || !UUID_RE.test(id) || id.toLowerCase() === user.id.toLowerCase()) {
        return res.status(400).json({ error: 'Usuario inválido o protegido.' });
      }
      if (
        typeof password !== 'string' ||
        password.length < 12 ||
        Buffer.byteLength(password, 'utf8') > 72 ||
        !password.trim() ||
        body.confirmed !== true
      ) {
        return res.status(400).json({
          error: 'Confirma el cambio y usa una contraseña de al menos 12 caracteres y máximo 72 bytes.',
        });
      }
      const { data: target, error: te } = await admin
        .from('crm_profiles')
        .select('user_id,role')
        .eq('user_id', id)
        .maybeSingle();
      if (te || !target) return res.status(404).json({ error: 'No se encontró el perfil.' });
      if (target.role === 'director') {
        return res.status(403).json({ error: 'La cuenta de Dirección está protegida.' });
      }
      const { error: pe } = await admin.auth.admin.updateUserById(id, { password });
      if (pe) {
        return res.status(400).json({
          error: 'Supabase rechazó el cambio. Verifica las reglas de contraseña y el estado de la cuenta.',
        });
      }
      return res.status(200).json({ ok: true, user_id: id });
    }

    if (action === 'details' || action === 'edit') {
      const id = body.user_id;
      if (typeof id !== 'string' || !UUID_RE.test(id)) {
        return res.status(400).json({ error: 'Colaborador inválido.' });
      }
      const isSelf = id.toLowerCase() === user.id.toLowerCase();
      let profileQuery = admin
        .from('crm_profiles')
        .select('user_id,full_name,role,branch_id,active')
        .eq('user_id', id);
      if (!isSelf) {
        profileQuery = profileQuery.neq('role', 'director');
      }
      const { data: target, error: te } = await profileQuery.maybeSingle();
      if (te || !target) return res.status(404).json({ error: 'No se encontró un perfil editable.' });
      const { data: account, error: ae } = await admin.auth.admin.getUserById(id);
      if (ae || !account?.user) return res.status(404).json({ error: 'No se encontró la cuenta.' });
      const old = account.user;

      if (action === 'details') {
        return res.status(200).json({
          name: target.full_name,
          email: old.email || '',
          phone: old.user_metadata?.crm_contact_phone || '',
          rfc: old.user_metadata?.crm_rfc || '',
          job_title: old.user_metadata?.crm_job_title || '',
          branch_id: target.branch_id,
          role: target.role,
          active: target.active,
        });
      }

      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
      const branch = typeof body.branch === 'string' ? body.branch.trim() : '';
      const jobTitle =
        typeof body.job_title === 'string' ? body.job_title.trim().slice(0, 80) : '';
      const requestedRole = typeof body.role === 'string' ? body.role.trim() : target.role;
      const nextRole = isSelf
        ? target.role
        : VALID_ROLES.has(requestedRole)
          ? requestedRole
          : target.role;

      if (
        !name ||
        name.length > 150 ||
        email.length > 254 ||
        !/^\S+@\S+\.\S+$/.test(email) ||
        phone.length > 40 ||
        (!branch && BRANCH_REQUIRED_ROLES.has(nextRole)) ||
        (branch === 'General' && BRANCH_REQUIRED_ROLES.has(nextRole))
      ) {
        return res.status(400).json({ error: 'Revisa nombre, correo, teléfono, rol y sucursal.' });
      }

      const rfc = normRFC(body.rfc ?? old.user_metadata?.crm_rfc);
      const duplicate = await checkDuplicate(admin, { name, email, phone, rfc }, id);
      if (duplicate) return res.status(409).json({ error: duplicate });

      let branchIdValue = null;
      if (branch && branch !== 'General') {
        const { data: b, error: be } = await admin
          .from('crm_branches')
          .select('id')
          .eq('name', branch)
          .single();
        if (be || !b) return res.status(400).json({ error: 'Sucursal no disponible.' });
        branchIdValue = b.id;
      }

      const { data: changed, error: pe } = await admin
        .from('crm_profiles')
        .update({ full_name: name, branch_id: branchIdValue, role: nextRole })
        .eq('user_id', id)
        .eq('role', target.role)
        .select('user_id')
        .maybeSingle();
      if (pe || !changed) return res.status(400).json({ error: 'No se pudo actualizar el perfil.' });

      const changes = {
        user_metadata: {
          ...old.user_metadata,
          crm_contact_phone: phone,
          crm_rfc: rfc,
          crm_job_title: jobTitle,
        },
      };
      if (email !== old.email) changes.email = email;
      const { error: ue } = await admin.auth.admin.updateUserById(id, changes);
      if (ue) {
        const { error: rollback } = await admin
          .from('crm_profiles')
          .update({ full_name: target.full_name, branch_id: target.branch_id, role: target.role })
          .eq('user_id', id)
          .eq('role', nextRole);
        return res.status(400).json({
          error: rollback
            ? 'Actualización parcial: revisa el perfil antes de reintentar.'
            : 'No se pudo actualizar el correo o teléfono. Se restauró el perfil.',
        });
      }
      return res.status(200).json({ ok: true, user_id: id });
    }

    if (action === 'status') {
      const id = body.user_id;
      if (
        typeof id !== 'string' ||
        !UUID_RE.test(id) ||
        id.toLowerCase() === user.id.toLowerCase() ||
        typeof body.active !== 'boolean'
      ) {
        return res.status(400).json({ error: 'Perfil protegido o inválido' });
      }
      const { data: t, error: e } = await admin
        .from('crm_profiles')
        .select('role')
        .eq('user_id', id)
        .maybeSingle();
      if (e || !t || t.role === 'director') {
        return res.status(400).json({ error: 'Perfil protegido o inválido' });
      }
      const q = await admin
        .from('crm_profiles')
        .update({ active: body.active })
        .eq('user_id', id)
        .neq('role', 'director');
      if (q.error) throw q.error;
      return res.status(200).json({ ok: true });
    }

    if (action !== 'create') return res.status(400).json({ error: 'Acción no permitida.' });

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = body.password;
    const branch = typeof body.branch === 'string' ? body.branch.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const requestedRole = typeof body.role === 'string' ? body.role.trim() : 'seller';
    const nextRole = VALID_ROLES.has(requestedRole) ? requestedRole : 'seller';

    if (
      !name ||
      name.length > 150 ||
      email.length > 254 ||
      !/^\S+@\S+\.\S+$/.test(email) ||
      phone.length > 40 ||
      typeof password !== 'string' ||
      password.length < 12 ||
      Buffer.byteLength(password, 'utf8') > 72 ||
      (!branch && BRANCH_REQUIRED_ROLES.has(nextRole)) ||
      (branch === 'General' && BRANCH_REQUIRED_ROLES.has(nextRole))
    ) {
      return res.status(400).json({
        error: 'Revisa nombre, correo, sucursal y contraseña de 12 a 72 caracteres.',
      });
    }

    const rfc = normRFC(body.rfc);
    const jobTitle =
      typeof body.job_title === 'string' ? body.job_title.trim().slice(0, 80) : '';
    const duplicate = await checkDuplicate(admin, { name, email, phone, rfc });
    if (duplicate) return res.status(409).json({ error: duplicate });

    let branchIdValue = null;
    if (branch && branch !== 'General') {
      const { data: b, error: be } = await admin
        .from('crm_branches')
        .select('id')
        .eq('name', branch)
        .single();
      if (be || !b) return res.status(400).json({ error: 'Sucursal no disponible.' });
      branchIdValue = b.id;
    }

    const { data: newUser, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        crm_contact_phone: phone,
        crm_rfc: rfc,
        ...(jobTitle ? { crm_job_title: jobTitle } : {}),
      },
    });
    if (createError || !newUser?.user) {
      return res.status(400).json({
        error:
          'No se pudo crear la cuenta. Comprueba que el correo no esté registrado y que la contraseña cumpla las reglas de Supabase.',
      });
    }
    const id = newUser.user.id;
    const { error: pe } = await admin
      .from('crm_profiles')
      .upsert(
        { user_id: id, full_name: name, role: nextRole, branch_id: branchIdValue, active: true },
        { onConflict: 'user_id' }
      );
    if (pe) {
      const { error: rollback } = await admin.auth.admin.deleteUser(id);
      return res.status(500).json({
        error: rollback
          ? 'No se creó el perfil. Revisa la nueva cuenta en Supabase antes de reintentar.'
          : 'No se creó el perfil; se revirtió la cuenta nueva. Revisa las restricciones de crm_profiles.',
      });
    }
    return res.status(201).json({ ok: true, user_id: id });
  } catch {
    return res
      .status(500)
      .json({ error: 'No se pudo completar el alta. Verifica la configuración del servidor.' });
  }
}
