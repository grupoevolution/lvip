// =========================================
// routes/user.js - Perfil, onboarding, tracking, avatar
// =========================================
const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');

const db = require('../database');
const auth = require('../lib/auth');

// =========================================
// UPLOAD DIR
// =========================================
// Os avatares vão pra public/uploads/avatars/
// Já que /public é servido estaticamente, a URL final é /uploads/avatars/xxx.jpg
const AVATAR_DIR = path.join(__dirname, '..', 'public', 'uploads', 'avatars');
try { fs.mkdirSync(AVATAR_DIR, { recursive: true }); } catch {}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, AVATAR_DIR),
  filename: (req, file, cb) => {
    const ext = (path.extname(file.originalname) || '.jpg').toLowerCase();
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
    const random = crypto.randomBytes(8).toString('hex');
    cb(null, `${Date.now()}-${random}${safeExt}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      return cb(new Error('Só imagens são permitidas'));
    }
    cb(null, true);
  },
});

// =========================================
// MIDDLEWARE DE AUTH
// =========================================
router.use(async (req, res, next) => {
  const token = req.cookies?.lvip_session;
  const user = await auth.getUserFromSession(token);
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Não autenticado' });
  }
  req.user = user;
  next();
});

// =========================================
// GET /api/user/me
// =========================================
router.get('/me', async (req, res) => {
  const user = req.user;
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
      avatar_url: user.avatar_url || null,
      status: user.status,
      coins: user.coins ?? 20,
      time_watched_sec: user.time_watched_sec,
      referral_code: user.referral_code,
      vip_expires_at: user.vip_expires_at,
    },
  });
});

// =========================================
// PATCH /api/user/profile — texto (tudo menos foto)
// Aceita valores vazios (permite limpar bio, etc)
// =========================================
router.patch('/profile', async (req, res) => {
  try {
    const {
      nickname,
      age,
      city,
      state,
      marital_status,
      interest,
      age_range_min,
      age_range_max,
      preferences,
      bio,
    } = req.body;

    // Validações
    if (nickname !== undefined && nickname !== null) {
      if (typeof nickname !== 'string' || nickname.length > 80) {
        return res.status(400).json({ ok: false, error: 'Apelido inválido' });
      }
      if (!nickname.trim()) {
        return res.status(400).json({ ok: false, error: 'Apelido não pode ser vazio' });
      }
    }
    if (age !== undefined && age !== null && age !== '') {
      const a = parseInt(age);
      if (isNaN(a) || a < 18 || a > 120) {
        return res.status(400).json({ ok: false, error: 'Idade inválida (18-120)' });
      }
    }

    const fields = [];
    const values = [];
    let idx = 1;

    // Aceita '' ou null explícito pra limpar; undefined = não mexe
    const setField = (name, value, transform) => {
      if (value === undefined) return;
      fields.push(`${name} = $${idx++}`);
      if (value === '' || value === null) values.push(null);
      else values.push(transform ? transform(value) : value);
    };

    setField('nickname', nickname, v => String(v).trim());
    setField('age', age, v => parseInt(v));
    setField('city', city, v => String(v).trim());
    setField('state', state, v => String(v).trim());
    setField('marital_status', marital_status);
    setField('interest', interest);
    setField('age_range_min', age_range_min, v => parseInt(v));
    setField('age_range_max', age_range_max, v => parseInt(v));
    setField('bio', bio, v => String(v).trim());

    if (preferences !== undefined) {
      fields.push(`preferences = $${idx++}`);
      values.push(Array.isArray(preferences) ? preferences : []);
    }

    if (fields.length === 0) {
      return res.status(400).json({ ok: false, error: 'Nenhum campo pra atualizar' });
    }

    fields.push(`updated_at = NOW()`);
    values.push(req.user.id);

    await db.query(
      `UPDATE users SET ${fields.join(', ')} WHERE id = $${idx}`,
      values
    );

    res.json({ ok: true });
  } catch (err) {
    console.error('[user/profile] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro interno' });
  }
});

// =========================================
// POST /api/user/avatar — upload da foto
// =========================================
router.post('/avatar', (req, res, next) => {
  upload.single('avatar')(req, res, (err) => {
    if (err) {
      console.error('[user/avatar upload] erro:', err);
      return res.status(400).json({ ok: false, error: err.message || 'Erro no upload' });
    }
    next();
  });
}, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ ok: false, error: 'Nenhum arquivo enviado' });
    }
    const urlPath = `/uploads/avatars/${req.file.filename}`;

    // Remove avatar antigo (se houver e for upload nosso)
    if (req.user.avatar_url && req.user.avatar_url.startsWith('/uploads/avatars/')) {
      const oldPath = path.join(__dirname, '..', 'public', req.user.avatar_url);
      fs.unlink(oldPath, () => {});
    }

    await db.query(
      `UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2`,
      [urlPath, req.user.id]
    );

    res.json({ ok: true, avatar_url: urlPath });
  } catch (err) {
    console.error('[user/avatar] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao salvar avatar' });
  }
});

// =========================================
// DELETE /api/user/avatar — remove foto
// =========================================
router.delete('/avatar', async (req, res) => {
  try {
    if (req.user.avatar_url && req.user.avatar_url.startsWith('/uploads/avatars/')) {
      const oldPath = path.join(__dirname, '..', 'public', req.user.avatar_url);
      fs.unlink(oldPath, () => {});
    }
    await db.query(
      `UPDATE users SET avatar_url = NULL, updated_at = NOW() WHERE id = $1`,
      [req.user.id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('[user/avatar DELETE] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// =========================================
// POST /api/user/time (tracking)
// =========================================
router.post('/time', async (req, res) => {
  try {
    const { delta } = req.body;
    if (!delta || delta < 0 || delta > 60) {
      return res.status(400).json({ ok: false, error: 'Delta inválido' });
    }

    const result = await db.query(`
      UPDATE users
      SET time_watched_sec = time_watched_sec + $1, last_access_at = NOW()
      WHERE id = $2
      RETURNING time_watched_sec
    `, [delta, req.user.id]);

    const totalSec = result.rows[0]?.time_watched_sec || 0;

    const settingsResult = await db.query(
      `SELECT free_time_minutes FROM system_settings WHERE id = 1`
    );
    const limitSec = (settingsResult.rows[0]?.free_time_minutes || 6) * 60;

    res.json({
      ok: true,
      total_seconds: totalSec,
      limit_seconds: limitSec,
      paywall: req.user.status !== 'VIP' && totalSec >= limitSec,
    });
  } catch (err) {
    console.error('[user/time] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro interno' });
  }
});

module.exports = router;
