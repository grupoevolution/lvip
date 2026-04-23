// =========================================
// routes/auth.js - Autenticação (entrada sem senha)
// =========================================
const express = require('express');
const router = express.Router();

const db = require('../database');
const auth = require('../lib/auth');
const helpers = require('../lib/helpers');

// POST /api/auth/enter
router.post('/enter', async (req, res) => {
  try {
    const { email: rawEmail } = req.body;

    if (!rawEmail || typeof rawEmail !== 'string') {
      return res.status(400).json({ ok: false, error: 'Digite seu e-mail' });
    }

    const email = rawEmail.trim().toLowerCase();

    // 1) Valida formato
    if (!helpers.isValidEmail(email)) {
      const suggestion = helpers.suggestEmailCorrection(email);
      return res.status(400).json({
        ok: false,
        error: 'E-mail inválido',
        suggestion,
      });
    }

    // 2) Valida se o provedor é aceito (Gmail, Hotmail, etc)
    if (!helpers.isAcceptedEmail(email)) {
      const suggestion = helpers.suggestNearestDomain(email);
      return res.status(400).json({
        ok: false,
        error: 'Use um e-mail conhecido (Gmail, Hotmail, Outlook, Yahoo...)',
        suggestion,
      });
    }

    // Busca user
    let userResult = await db.query(
      `SELECT * FROM users WHERE email = $1 LIMIT 1`,
      [email]
    );

    let user;
    let isNew = false;

    if (userResult.rows.length === 0) {
      const referralCode = auth.generateReferralCode();
      const ip = req.ip || req.headers['x-forwarded-for'] || null;
      const userAgent = req.headers['user-agent'] || null;

      const insertResult = await db.query(`
        INSERT INTO users (email, referral_code, first_ip, last_ip, user_agent, status)
        VALUES ($1, $2, $3, $3, $4, 'FREE')
        RETURNING *
      `, [email, referralCode, ip, userAgent]);

      user = insertResult.rows[0];
      isNew = true;
      console.log(`[auth] Novo usuário: ${email}`);
    } else {
      user = userResult.rows[0];
      await db.query(`
        UPDATE users SET last_access_at = NOW(), last_ip = $1 WHERE id = $2
      `, [req.ip || null, user.id]);
    }

    if (user.is_banned) {
      return res.status(403).json({ ok: false, error: 'Acesso bloqueado' });
    }

    const token = await auth.createSession(user.id, req);
    res.cookie('lvip_session', token, auth.COOKIE_OPTIONS);

    const hasOnboarded = !!user.nickname;

    res.json({
      ok: true,
      isNew,
      hasOnboarded,
      redirect: hasOnboarded ? '/app' : '/onboarding',
    });
  } catch (err) {
    console.error('[auth/enter] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro interno' });
  }
});

// GET /api/auth/me
router.get('/me', async (req, res) => {
  const token = req.cookies?.lvip_session;
  const user = await auth.getUserFromSession(token);

  if (!user) {
    return res.status(401).json({ ok: false, error: 'Não autenticado' });
  }

  const hasOnboarded = !!user.nickname;

  res.json({
    ok: true,
    hasOnboarded,
    user: {
      id: user.id,
      email: user.email,
      nickname: user.nickname,
      age: user.age,
      city: user.city,
      state: user.state,
      marital_status: user.marital_status,
      interest: user.interest,
      age_range_min: user.age_range_min,
      age_range_max: user.age_range_max,
      preferences: user.preferences,
      bio: user.bio,
      status: user.status,
      coins: user.coins ?? 20,
      time_watched_sec: user.time_watched_sec,
      referral_code: user.referral_code,
      vip_expires_at: user.vip_expires_at,
    },
  });
});

// POST /api/auth/logout
router.post('/logout', async (req, res) => {
  const token = req.cookies?.lvip_session;
  if (token) {
    await auth.destroySession(token);
  }
  res.clearCookie('lvip_session');
  res.json({ ok: true });
});

module.exports = router;
