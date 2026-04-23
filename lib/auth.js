// =========================================
// lib/auth.js - Autenticação de cliente (sessões)
// =========================================
const crypto = require('crypto');
const db = require('../database');

const SESSION_DURATION_DAYS = 30;

// Gera token aleatório seguro
function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

// Cria uma sessão no banco e retorna o token
async function createSession(userId, req) {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000);
  const ip = req.ip || req.headers['x-forwarded-for'] || null;
  const userAgent = req.headers['user-agent'] || null;

  await db.query(`
    INSERT INTO user_sessions (user_id, token, ip, user_agent, expires_at)
    VALUES ($1, $2, $3, $4, $5)
  `, [userId, token, ip, userAgent, expiresAt]);

  return token;
}

// Valida token de sessão e retorna user (ou null)
async function getUserFromSession(token) {
  if (!token) return null;

  const result = await db.query(`
    SELECT u.*
    FROM users u
    INNER JOIN user_sessions s ON s.user_id = u.id
    WHERE s.token = $1
      AND s.expires_at > NOW()
      AND u.is_banned = false
    LIMIT 1
  `, [token]);

  if (result.rows.length === 0) return null;

  // Atualiza last_used_at da sessão
  await db.query(`UPDATE user_sessions SET last_used_at = NOW() WHERE token = $1`, [token]);

  return result.rows[0];
}

// Remove sessão (logout)
async function destroySession(token) {
  if (!token) return;
  await db.query(`DELETE FROM user_sessions WHERE token = $1`, [token]);
}

// Middleware Express que carrega user da sessão
async function sessionMiddleware(req, res, next) {
  const token = req.cookies?.lvip_session;
  if (token) {
    try {
      const user = await getUserFromSession(token);
      if (user) {
        req.user = user;
      }
    } catch (err) {
      console.error('[auth] Erro ao carregar sessão:', err.message);
    }
  }
  next();
}

// Middleware que EXIGE login
function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ ok: false, error: 'Não autenticado' });
  }
  next();
}

// Gera código de referral único
function generateReferralCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

// Cookie options
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  maxAge: SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000,
  path: '/',
};

module.exports = {
  generateToken,
  createSession,
  getUserFromSession,
  destroySession,
  sessionMiddleware,
  requireAuth,
  generateReferralCode,
  COOKIE_OPTIONS,
};
