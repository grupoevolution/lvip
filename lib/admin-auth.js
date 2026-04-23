// =========================================
// lib/admin-auth.js - Autenticação do painel admin
// =========================================
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const db = require('../database');

const SESSION_DURATION_HOURS = 12;

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

// Sessões admin em memória
const adminSessions = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [token, session] of adminSessions.entries()) {
    if (session.expiresAt < now) {
      adminSessions.delete(token);
    }
  }
}, 60 * 60 * 1000);

async function login(email, password, req) {
  if (!email || !password) {
    return { ok: false, error: 'Preencha e-mail e senha' };
  }

  const result = await db.query(
    `SELECT * FROM admin_users WHERE email = $1 AND is_active = true LIMIT 1`,
    [email.toLowerCase().trim()]
  );

  if (result.rows.length === 0) {
    return { ok: false, error: 'E-mail ou senha incorretos' };
  }

  const admin = result.rows[0];
  const match = await bcrypt.compare(password, admin.password_hash);

  if (!match) {
    return { ok: false, error: 'E-mail ou senha incorretos' };
  }

  const token = generateToken();
  const expiresAt = Date.now() + SESSION_DURATION_HOURS * 60 * 60 * 1000;
  adminSessions.set(token, {
    adminId: admin.id,
    email: admin.email,
    role: admin.role,
    expiresAt,
  });

  const ip = req.ip || req.headers['x-forwarded-for'] || null;
  await db.query(
    `UPDATE admin_users SET last_login_at = NOW(), last_login_ip = $1 WHERE id = $2`,
    [ip, admin.id]
  );

  return { ok: true, token, admin: { id: admin.id, email: admin.email, role: admin.role } };
}

function getAdminFromToken(token) {
  if (!token) return null;
  const session = adminSessions.get(token);
  if (!session) return null;
  if (session.expiresAt < Date.now()) {
    adminSessions.delete(token);
    return null;
  }
  return session;
}

function logout(token) {
  if (token) adminSessions.delete(token);
}

function requireAdmin(req, res, next) {
  const token = req.cookies?.lvip_admin;
  const admin = getAdminFromToken(token);
  if (!admin) {
    if (req.accepts('html') && !req.path.startsWith('/api/')) {
      return res.redirect('/admin/login');
    }
    return res.status(401).json({ ok: false, error: 'Não autenticado' });
  }
  req.admin = admin;
  next();
}

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  maxAge: SESSION_DURATION_HOURS * 60 * 60 * 1000,
  path: '/',
};

module.exports = {
  login,
  logout,
  getAdminFromToken,
  requireAdmin,
  COOKIE_OPTIONS,
};
