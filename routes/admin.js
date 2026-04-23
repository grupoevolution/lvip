// =========================================
// routes/admin.js - Rotas do painel admin
// Fase 6.2 — inclui CRUD de vídeos
// Fase 7.0 — inclui upload de fotos de modelo/capa
// =========================================
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const db = require('../database');
const adminAuth = require('../lib/admin-auth');

// =========================================
// UPLOAD: fotos de modelo (avatar + capa)
// =========================================
const MODEL_PHOTO_DIR = path.join(__dirname, '..', 'public', 'uploads', 'models');
try { fs.mkdirSync(MODEL_PHOTO_DIR, { recursive: true }); } catch {}

const modelPhotoStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, MODEL_PHOTO_DIR),
  filename: (req, file, cb) => {
    const ext = (path.extname(file.originalname) || '.jpg').toLowerCase();
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
    const random = crypto.randomBytes(8).toString('hex');
    cb(null, `${Date.now()}-${random}${safeExt}`);
  },
});
const modelPhotoUpload = multer({
  storage: modelPhotoStorage,
  limits: { fileSize: 8 * 1024 * 1024 }, // 8MB (capa pode ser maior)
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      return cb(new Error('Só imagens são permitidas'));
    }
    cb(null, true);
  },
});

// =========================================
// LOGIN / LOGOUT (públicos)
// =========================================
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const result = await adminAuth.login(email, password, req);
    if (!result.ok) {
      return res.status(401).json({ ok: false, error: result.error });
    }
    res.cookie('lvip_admin', result.token, adminAuth.COOKIE_OPTIONS);
    res.json({ ok: true, admin: result.admin });
  } catch (err) {
    console.error('[admin/login] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro interno' });
  }
});

router.post('/logout', async (req, res) => {
  const token = req.cookies?.lvip_admin;
  adminAuth.logout(token);
  res.clearCookie('lvip_admin');
  res.json({ ok: true });
});

router.get('/me', async (req, res) => {
  const token = req.cookies?.lvip_admin;
  const admin = adminAuth.getAdminFromToken(token);
  if (!admin) {
    return res.status(401).json({ ok: false, error: 'Não autenticado' });
  }
  res.json({ ok: true, admin: { email: admin.email, role: admin.role } });
});

// Daqui pra baixo: tudo protegido
router.use(adminAuth.requireAdmin);

// =========================================
// DASHBOARD
// =========================================
function getDateRange(period, customStart, customEnd) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(today);

  if (period === 'custom' && customStart && customEnd) {
    return {
      start: new Date(customStart),
      end: new Date(customEnd + 'T23:59:59'),
    };
  }

  switch (period) {
    case 'today': return { start: today, end: now };
    case 'yesterday': {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      return { start: y, end: today };
    }
    case '7d':
      start.setDate(start.getDate() - 7);
      return { start, end: now };
    case 'this_month':
      return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: now };
    case 'last_month': {
      const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const e = new Date(now.getFullYear(), now.getMonth(), 1);
      return { start: s, end: e };
    }
    default: return { start: today, end: now };
  }
}

router.get('/stats', async (req, res) => {
  try {
    const period = req.query.period || 'today';
    const { start, end } = getDateRange(period, req.query.start, req.query.end);

    const signupsRes = await db.query(
      `SELECT COUNT(*)::int AS n FROM users WHERE created_at >= $1 AND created_at < $2`,
      [start, end]
    );
    const newSignups = signupsRes.rows[0]?.n || 0;

    const totalRes = await db.query(`SELECT COUNT(*)::int AS n FROM users`);
    const totalUsers = totalRes.rows[0]?.n || 0;

    const vipRes = await db.query(`
      SELECT COUNT(*)::int AS n FROM users
      WHERE status = 'VIP' AND (vip_expires_at IS NULL OR vip_expires_at > NOW())
    `);
    const vipActive = vipRes.rows[0]?.n || 0;

    const onlineRes = await db.query(`
      SELECT COUNT(DISTINCT user_id)::int AS n
      FROM user_sessions
      WHERE last_used_at > NOW() - INTERVAL '5 minutes'
        AND expires_at > NOW()
    `);
    const onlineNow = onlineRes.rows[0]?.n || 0;

    const peakRes = await db.query(`
      SELECT COALESCE(MAX(cnt), 0)::int AS peak FROM (
        SELECT COUNT(DISTINCT user_id) AS cnt
        FROM user_sessions
        WHERE last_used_at > NOW() - INTERVAL '24 hours'
        GROUP BY DATE_TRUNC('minute', last_used_at)
      ) x
    `);
    const peakToday = peakRes.rows[0]?.peak || onlineNow;

    const funnelRes = await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE created_at >= $1 AND created_at < $2)::int AS signed_up,
        COUNT(*) FILTER (WHERE created_at >= $1 AND created_at < $2 AND nickname IS NOT NULL AND age IS NOT NULL)::int AS onboarded,
        COUNT(*) FILTER (WHERE created_at >= $1 AND created_at < $2 AND status = 'VIP')::int AS became_vip
      FROM users
    `, [start, end]);
    const funnel = funnelRes.rows[0];

    const revenueRes = await db.query(`
      SELECT
        COALESCE(SUM(amount), 0)::numeric AS total,
        COUNT(*)::int AS sales
      FROM payment_events
      WHERE status = 'approved'
        AND created_at >= $1 AND created_at < $2
    `, [start, end]);
    const revenue = parseFloat(revenueRes.rows[0]?.total || 0);
    const sales = revenueRes.rows[0]?.sales || 0;

    const settingsRes = await db.query(`SELECT main_price FROM system_settings WHERE id = 1`);
    const price = parseFloat(settingsRes.rows[0]?.main_price || 19.90);
    const mrr = vipActive * price;
    const convRate = totalUsers > 0 ? (vipActive / totalUsers) * 100 : 0;

    res.json({
      ok: true, period, revenue, sales, mrr,
      conv_rate: convRate,
      vip_active: vipActive,
      total_users: totalUsers,
      new_signups: newSignups,
      online_now: onlineNow,
      peak_today: peakToday,
      funnel: {
        signed_up: funnel.signed_up,
        onboarded: funnel.onboarded,
        became_vip: funnel.became_vip,
      },
    });
  } catch (err) {
    console.error('[admin/stats] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao carregar métricas' });
  }
});

function maskEmail(email) {
  if (!email) return '';
  const [local, domain] = email.split('@');
  if (!domain) return email;
  const start = local.substring(0, Math.min(4, local.length));
  return `${start}****@${domain}`;
}

router.get('/activity', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 15, 50);
    const signupsRes = await db.query(`
      SELECT id, email, nickname, created_at, status
      FROM users
      ORDER BY created_at DESC
      LIMIT $1
    `, [limit]);
    const events = signupsRes.rows.map(u => ({
      type: u.status === 'VIP' ? 'vip_active' : 'signup',
      email: maskEmail(u.email),
      nickname: u.nickname,
      status: u.status,
      created_at: u.created_at,
    }));
    res.json({ ok: true, events });
  } catch (err) {
    console.error('[admin/activity] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// =========================================
// VIDEOS - CRUD COMPLETO
// =========================================

// GET /api/admin/videos — listar
router.get('/videos', async (req, res) => {
  try {
    const { status, tag, search } = req.query;

    let where = [];
    const params = [];
    let idx = 1;

    // Status filter
    if (status === 'active') {
      where.push(`is_active = true AND is_draft = false`);
    } else if (status === 'draft') {
      where.push(`is_draft = true`);
    } else if (status === 'archived') {
      where.push(`is_active = false AND is_draft = false`);
    }

    if (tag) {
      where.push(`$${idx} = ANY(tags)`);
      params.push(tag);
      idx++;
    }

    if (search) {
      where.push(`title ILIKE $${idx}`);
      params.push(`%${search}%`);
      idx++;
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const result = await db.query(`
      SELECT
        id, title, thumbnail_url, preview_video_url, full_video_url,
        sort_order, tags, is_active, is_draft, is_featured, is_new,
        duration_sec, description, real_views, base_views,
        created_at, updated_at
      FROM videos
      ${whereClause}
      ORDER BY sort_order ASC, created_at DESC
    `, params);

    // Stats de contagem
    const countsRes = await db.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE is_active = true AND is_draft = false)::int AS active,
        COUNT(*) FILTER (WHERE is_draft = true)::int AS draft,
        COUNT(*) FILTER (WHERE is_active = false AND is_draft = false)::int AS archived
      FROM videos
    `);

    // Tags únicas
    const tagsRes = await db.query(`
      SELECT DISTINCT unnest(tags) AS tag FROM videos ORDER BY tag
    `);

    res.json({
      ok: true,
      videos: result.rows,
      counts: countsRes.rows[0],
      tags: tagsRes.rows.map(r => r.tag),
    });
  } catch (err) {
    console.error('[admin/videos GET] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao listar vídeos' });
  }
});

// GET /api/admin/videos/:id — buscar um
router.get('/videos/:id', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT * FROM videos WHERE id = $1 LIMIT 1`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Vídeo não encontrado' });
    }
    res.json({ ok: true, video: result.rows[0] });
  } catch (err) {
    console.error('[admin/videos/:id] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// POST /api/admin/videos — criar
router.post('/videos', async (req, res) => {
  try {
    const {
      title, preview_video_url, full_video_url, thumbnail_url,
      duration_sec, description, tags, status,
      loop_enabled, base_viewers, viewers_variance,
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ ok: false, error: 'Título é obrigatório' });
    }
    if (!preview_video_url || !preview_video_url.trim()) {
      return res.status(400).json({ ok: false, error: 'URL do preview é obrigatória' });
    }

    // Parse tags
    let tagsArr = [];
    if (Array.isArray(tags)) {
      tagsArr = tags.map(t => String(t).trim().toLowerCase()).filter(Boolean);
    } else if (typeof tags === 'string') {
      tagsArr = tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
    }

    const is_active = status === 'active';
    const is_draft = status === 'draft' || !status;

    const maxRes = await db.query(`SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM videos`);
    const sort_order = maxRes.rows[0].next;

    let durationSec = 0;
    if (typeof duration_sec === 'string' && duration_sec.includes(':')) {
      const parts = duration_sec.split(':').map(n => parseInt(n) || 0);
      if (parts.length === 2) durationSec = parts[0] * 60 + parts[1];
      else if (parts.length === 3) durationSec = parts[0] * 3600 + parts[1] * 60 + parts[2];
    } else {
      durationSec = parseInt(duration_sec) || 0;
    }

    // Novos campos com defaults sensatos
    const loop = loop_enabled === true || loop_enabled === 'true' || loop_enabled === 'on';
    const bv = Math.max(0, parseInt(base_viewers) || 100);
    const vv = Math.max(0, parseInt(viewers_variance) || 5);

    const insertRes = await db.query(`
      INSERT INTO videos (
        title, preview_video_url, full_video_url, thumbnail_url,
        free_video_url, duration_sec, description, tags,
        is_active, is_draft, is_new, sort_order, published_at,
        loop_enabled, base_viewers, viewers_variance
      ) VALUES (
        $1, $2, $3, $4,
        $2, $5, $6, $7,
        $8, $9, true, $10, CASE WHEN $8 THEN NOW() ELSE NULL END,
        $11, $12, $13
      )
      RETURNING *
    `, [
      title.trim(),
      preview_video_url.trim(),
      full_video_url ? full_video_url.trim() : null,
      thumbnail_url ? thumbnail_url.trim() : null,
      durationSec,
      description ? description.trim() : null,
      tagsArr,
      is_active,
      is_draft,
      sort_order,
      loop,
      bv,
      vv,
    ]);

    const video = insertRes.rows[0];

    // Se foi criado já ATIVO, notifica o app em tempo real
    if (is_active && req.io) {
      req.io.to('catalog').emit('video:published', { id: video.id });
    }

    res.json({ ok: true, video });
  } catch (err) {
    console.error('[admin/videos POST] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao criar vídeo' });
  }
});

// PATCH /api/admin/videos/:id — atualizar
router.patch('/videos/:id', async (req, res) => {
  try {
    const {
      title, preview_video_url, full_video_url, thumbnail_url,
      duration_sec, description, tags, status,
      loop_enabled, base_viewers, viewers_variance,
    } = req.body;

    // Estado anterior pra saber se "mudou pra ativo"
    const prev = await db.query(`SELECT is_active, is_draft FROM videos WHERE id = $1 LIMIT 1`, [req.params.id]);
    if (prev.rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Vídeo não encontrado' });
    }
    const wasActive = prev.rows[0].is_active === true && prev.rows[0].is_draft === false;

    const fields = [];
    const values = [];
    let idx = 1;

    if (title !== undefined) { fields.push(`title = $${idx++}`); values.push(title.trim()); }
    if (preview_video_url !== undefined) {
      fields.push(`preview_video_url = $${idx++}`);
      fields.push(`free_video_url = $${idx++}`);
      values.push(preview_video_url.trim());
      values.push(preview_video_url.trim());
    }
    if (full_video_url !== undefined) {
      fields.push(`full_video_url = $${idx++}`);
      values.push(full_video_url ? full_video_url.trim() : null);
    }
    if (thumbnail_url !== undefined) {
      fields.push(`thumbnail_url = $${idx++}`);
      values.push(thumbnail_url ? thumbnail_url.trim() : null);
    }
    if (description !== undefined) {
      fields.push(`description = $${idx++}`);
      values.push(description ? description.trim() : null);
    }

    if (duration_sec !== undefined) {
      let durationSec = 0;
      if (typeof duration_sec === 'string' && duration_sec.includes(':')) {
        const parts = duration_sec.split(':').map(n => parseInt(n) || 0);
        if (parts.length === 2) durationSec = parts[0] * 60 + parts[1];
        else if (parts.length === 3) durationSec = parts[0] * 3600 + parts[1] * 60 + parts[2];
      } else {
        durationSec = parseInt(duration_sec) || 0;
      }
      fields.push(`duration_sec = $${idx++}`);
      values.push(durationSec);
    }

    if (tags !== undefined) {
      let tagsArr = [];
      if (Array.isArray(tags)) {
        tagsArr = tags.map(t => String(t).trim().toLowerCase()).filter(Boolean);
      } else if (typeof tags === 'string') {
        tagsArr = tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
      }
      fields.push(`tags = $${idx++}`);
      values.push(tagsArr);
    }

    if (loop_enabled !== undefined) {
      const loop = loop_enabled === true || loop_enabled === 'true' || loop_enabled === 'on';
      fields.push(`loop_enabled = $${idx++}`);
      values.push(loop);
    }

    if (base_viewers !== undefined) {
      fields.push(`base_viewers = $${idx++}`);
      values.push(Math.max(0, parseInt(base_viewers) || 100));
    }

    if (viewers_variance !== undefined) {
      fields.push(`viewers_variance = $${idx++}`);
      values.push(Math.max(0, parseInt(viewers_variance) || 5));
    }

    let becameActive = false;
    if (status !== undefined) {
      const is_active = status === 'active';
      const is_draft = status === 'draft';
      fields.push(`is_active = $${idx++}`);
      fields.push(`is_draft = $${idx++}`);
      values.push(is_active);
      values.push(is_draft);

      if (is_active) {
        fields.push(`published_at = COALESCE(published_at, NOW())`);
      }

      // Se não estava ativo e agora vai estar, dispara evento
      becameActive = !wasActive && is_active && !is_draft;
    }

    if (fields.length === 0) {
      return res.status(400).json({ ok: false, error: 'Nada pra atualizar' });
    }

    fields.push(`updated_at = NOW()`);
    values.push(req.params.id);

    const result = await db.query(
      `UPDATE videos SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Vídeo não encontrado' });
    }

    // Notifica app em tempo real
    if (req.io) {
      if (becameActive) {
        req.io.to('catalog').emit('video:published', { id: req.params.id });
      } else {
        // Qualquer outra alteração em vídeo já ativo → pede refresh
        req.io.to('catalog').emit('video:updated', { id: req.params.id });
      }
    }

    res.json({ ok: true, video: result.rows[0] });
  } catch (err) {
    console.error('[admin/videos PATCH] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao atualizar' });
  }
});

// DELETE /api/admin/videos/:id — deletar
router.delete('/videos/:id', async (req, res) => {
  try {
    const result = await db.query(
      `DELETE FROM videos WHERE id = $1 RETURNING id`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Vídeo não encontrado' });
    }
    // Notifica app em tempo real
    if (req.io) {
      req.io.to('catalog').emit('video:removed', { id: req.params.id });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/videos DELETE] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao excluir' });
  }
});

// =========================================
// CRUD DE AVATARES DE VIEWERS (pool global)
// =========================================

// GET /api/admin/viewer-avatars — lista
router.get('/viewer-avatars', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT id, url, label, is_active, sort_order, created_at
      FROM viewer_avatars
      ORDER BY sort_order ASC, created_at DESC
    `);
    res.json({ ok: true, avatars: result.rows });
  } catch (err) {
    console.error('[admin/viewer-avatars GET] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao listar avatares' });
  }
});

// POST /api/admin/viewer-avatars — criar
router.post('/viewer-avatars', async (req, res) => {
  try {
    const { url, label } = req.body;
    if (!url || !url.trim()) {
      return res.status(400).json({ ok: false, error: 'URL é obrigatória' });
    }
    const maxRes = await db.query(`SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM viewer_avatars`);
    const sort_order = maxRes.rows[0].next;

    const ins = await db.query(`
      INSERT INTO viewer_avatars (url, label, sort_order)
      VALUES ($1, $2, $3) RETURNING *
    `, [url.trim(), (label || '').trim() || null, sort_order]);

    res.json({ ok: true, avatar: ins.rows[0] });
  } catch (err) {
    console.error('[admin/viewer-avatars POST] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao criar avatar' });
  }
});

// PATCH /api/admin/viewer-avatars/:id — editar
router.patch('/viewer-avatars/:id', async (req, res) => {
  try {
    const { url, label, is_active } = req.body;
    const fields = [];
    const values = [];
    let idx = 1;

    if (url !== undefined) {
      fields.push(`url = $${idx++}`); values.push(url.trim());
    }
    if (label !== undefined) {
      fields.push(`label = $${idx++}`); values.push((label || '').trim() || null);
    }
    if (is_active !== undefined) {
      fields.push(`is_active = $${idx++}`); values.push(!!is_active);
    }
    if (fields.length === 0) {
      return res.status(400).json({ ok: false, error: 'Nada pra atualizar' });
    }
    values.push(req.params.id);

    const result = await db.query(
      `UPDATE viewer_avatars SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Avatar não encontrado' });
    }
    res.json({ ok: true, avatar: result.rows[0] });
  } catch (err) {
    console.error('[admin/viewer-avatars PATCH] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao atualizar' });
  }
});

// DELETE /api/admin/viewer-avatars/:id
router.delete('/viewer-avatars/:id', async (req, res) => {
  try {
    const result = await db.query(
      `DELETE FROM viewer_avatars WHERE id = $1 RETURNING id`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Avatar não encontrado' });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/viewer-avatars DELETE] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao excluir' });
  }
});

// POST /api/admin/videos/:id/duplicate
router.post('/videos/:id/duplicate', async (req, res) => {
  try {
    const orig = await db.query(`SELECT * FROM videos WHERE id = $1 LIMIT 1`, [req.params.id]);
    if (orig.rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Vídeo não encontrado' });
    }
    const v = orig.rows[0];

    const maxRes = await db.query(`SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM videos`);
    const sort_order = maxRes.rows[0].next;

    const ins = await db.query(`
      INSERT INTO videos (
        title, preview_video_url, full_video_url, thumbnail_url, free_video_url,
        duration_sec, description, tags, is_active, is_draft, is_new, sort_order
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, false, true, true, $9
      )
      RETURNING *
    `, [
      v.title + ' (cópia)',
      v.preview_video_url, v.full_video_url, v.thumbnail_url, v.free_video_url,
      v.duration_sec, v.description, v.tags, sort_order,
    ]);
    res.json({ ok: true, video: ins.rows[0] });
  } catch (err) {
    console.error('[admin/videos duplicate] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao duplicar' });
  }
});

// POST /api/admin/videos/reorder — recebe array de ids na nova ordem
router.post('/videos/reorder', async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ ok: false, error: 'IDs inválidos' });
    }

    // Atualiza em batch
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      for (let i = 0; i < ids.length; i++) {
        await client.query(
          `UPDATE videos SET sort_order = $1 WHERE id = $2`,
          [i + 1, ids[i]]
        );
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/videos/reorder] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao reordenar' });
  }
});

// =========================================
// Placeholders Fase 6.3 / 6.4
// =========================================
router.get('/models', async (req, res) => {
  res.json({ ok: true, models: [], message: 'Em desenvolvimento (Fase 6.3)' });
});
router.get('/users', async (req, res) => {
  res.json({ ok: true, users: [], message: 'Em desenvolvimento (Fase 6.4)' });
});
router.get('/settings', async (req, res) => {
  try {
    const result = await db.query(`SELECT * FROM system_settings WHERE id = 1`);
    res.json({ ok: true, settings: result.rows[0] || {} });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// =========================================
// CRUD DE VISUALIZADORAS (perfis de mulheres que "viram o perfil")
// =========================================

// GET /api/admin/viewers/profiles — lista com TODOS os campos
router.get('/viewers/profiles', async (req, res) => {
  try {
    const r = await db.query(`
      SELECT
        id, name, status, age, city, state, bio,
        avatar_url, cover_url, interests, is_online,
        video_call_url, is_active, sort_order, created_at
      FROM viewer_profiles
      ORDER BY sort_order ASC, created_at DESC
    `);
    console.log(`[admin/viewers/profiles GET] ${r.rows.length} perfis encontrados`);
    res.json({ ok: true, profiles: r.rows });
  } catch (err) {
    console.error('[admin/viewers/profiles GET] erro:', err.message);
    console.error(err);
    res.status(500).json({ ok: false, error: 'Erro: ' + err.message });
  }
});

// GET /api/admin/viewers/profiles/:id — um perfil específico
router.get('/viewers/profiles/:id', async (req, res) => {
  try {
    const r = await db.query(`
      SELECT
        id, name, status, age, city, state, bio,
        avatar_url, cover_url, interests, is_online,
        video_call_url, is_active, sort_order
      FROM viewer_profiles WHERE id = $1
    `, [req.params.id]);
    if (r.rows.length === 0) return res.status(404).json({ ok: false, error: 'Não encontrado' });
    res.json({ ok: true, profile: r.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// POST /api/admin/viewers/profiles — criar modelo
router.post('/viewers/profiles', async (req, res) => {
  try {
    const {
      name, status, age, city, state, bio,
      avatar_url, cover_url, interests,
      is_online, video_call_url
    } = req.body;

    if (!name || !name.trim()) return res.status(400).json({ ok: false, error: 'Nome obrigatório' });
    if (!avatar_url || !avatar_url.trim()) return res.status(400).json({ ok: false, error: 'Foto de perfil obrigatória' });

    const ageNum = age ? parseInt(age) : null;
    if (ageNum !== null && (ageNum < 18 || ageNum > 99)) {
      return res.status(400).json({ ok: false, error: 'Idade inválida' });
    }

    const interestsArr = Array.isArray(interests) ? interests.filter(i => i && i.trim()) : [];

    const maxR = await db.query(`SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM viewer_profiles`);
    const ins = await db.query(`
      INSERT INTO viewer_profiles (
        name, status, age, city, state, bio,
        avatar_url, cover_url, interests,
        is_online, video_call_url, sort_order
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING *
    `, [
      name.trim(),
      (status || '').trim() || null,
      ageNum,
      (city || '').trim() || null,
      (state || '').trim() || null,
      (bio || '').trim() || null,
      avatar_url.trim(),
      (cover_url || '').trim() || null,
      interestsArr,
      is_online !== false,
      (video_call_url || '').trim() || null,
      maxR.rows[0].next
    ]);
    res.json({ ok: true, profile: ins.rows[0] });
  } catch (err) {
    console.error('[admin/viewers/profiles POST] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao criar: ' + err.message });
  }
});

// PATCH — atualizar modelo (todos campos opcionais)
router.patch('/viewers/profiles/:id', async (req, res) => {
  try {
    const allowed = ['name', 'status', 'age', 'city', 'state', 'bio',
                     'avatar_url', 'cover_url', 'interests',
                     'is_online', 'video_call_url', 'is_active', 'sort_order'];
    const fields = [], values = []; let idx = 1;

    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        fields.push(`${key} = $${idx++}`);
        let val = req.body[key];
        // Tratamentos específicos
        if (key === 'age') {
          val = val ? parseInt(val) : null;
        } else if (key === 'interests') {
          val = Array.isArray(val) ? val.filter(i => i && i.trim()) : [];
        } else if (key === 'sort_order') {
          val = parseInt(val) || 0;
        } else if (['is_online', 'is_active'].includes(key)) {
          val = !!val;
        } else if (typeof val === 'string') {
          val = val.trim() || null;
        }
        values.push(val);
      }
    }

    if (fields.length === 0) return res.status(400).json({ ok: false, error: 'Nada pra atualizar' });
    fields.push(`updated_at = NOW()`);
    values.push(req.params.id);
    const r = await db.query(
      `UPDATE viewer_profiles SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    if (r.rows.length === 0) return res.status(404).json({ ok: false, error: 'Não encontrado' });
    res.json({ ok: true, profile: r.rows[0] });
  } catch (err) {
    console.error('[admin/viewers/profiles PATCH] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// DELETE — SOFT DELETE (só desativa, mantém histórico)
router.delete('/viewers/profiles/:id', async (req, res) => {
  try {
    const r = await db.query(`
      UPDATE viewer_profiles
      SET is_active = false, updated_at = NOW()
      WHERE id = $1 RETURNING id
    `, [req.params.id]);
    if (r.rows.length === 0) return res.status(404).json({ ok: false, error: 'Não encontrado' });
    res.json({ ok: true, message: 'Perfil desativado (histórico preservado)' });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// POST /api/admin/viewers/upload-photo — upload de foto (avatar ou capa)
router.post('/viewers/upload-photo', (req, res, next) => {
  modelPhotoUpload.single('photo')(req, res, (err) => {
    if (err) {
      console.error('[admin/viewers/upload-photo] erro:', err);
      return res.status(400).json({ ok: false, error: err.message || 'Erro no upload' });
    }
    if (!req.file) {
      return res.status(400).json({ ok: false, error: 'Nenhum arquivo enviado' });
    }
    const url = `/uploads/models/${req.file.filename}`;
    res.json({ ok: true, url });
  });
});

// =========================================
// FRASES
// =========================================
router.get('/viewers/phrases', async (req, res) => {
  try {
    const r = await db.query(`
      SELECT id, text, weight, category, is_active, created_at
      FROM viewer_action_phrases ORDER BY created_at ASC
    `);
    res.json({ ok: true, phrases: r.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

router.post('/viewers/phrases', async (req, res) => {
  try {
    const { text, weight, category } = req.body;
    if (!text || !text.trim()) return res.status(400).json({ ok: false, error: 'Frase obrigatória' });
    const w = Math.max(1, parseInt(weight) || 10);
    const ins = await db.query(`
      INSERT INTO viewer_action_phrases (text, weight, category) VALUES ($1, $2, $3) RETURNING *
    `, [text.trim(), w, (category || '').trim() || null]);
    res.json({ ok: true, phrase: ins.rows[0] });
  } catch (err) {
    console.error('[admin/viewers/phrases POST] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

router.patch('/viewers/phrases/:id', async (req, res) => {
  try {
    const { text, weight, category, is_active } = req.body;
    const fields = [], values = []; let idx = 1;
    if (text !== undefined) { fields.push(`text = $${idx++}`); values.push(text.trim()); }
    if (weight !== undefined) { fields.push(`weight = $${idx++}`); values.push(Math.max(1, parseInt(weight) || 10)); }
    if (category !== undefined) { fields.push(`category = $${idx++}`); values.push((category || '').trim() || null); }
    if (is_active !== undefined) { fields.push(`is_active = $${idx++}`); values.push(!!is_active); }
    if (fields.length === 0) return res.status(400).json({ ok: false, error: 'Nada pra atualizar' });
    values.push(req.params.id);
    const r = await db.query(
      `UPDATE viewer_action_phrases SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    if (r.rows.length === 0) return res.status(404).json({ ok: false, error: 'Não encontrado' });
    res.json({ ok: true, phrase: r.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

router.delete('/viewers/phrases/:id', async (req, res) => {
  try {
    const r = await db.query(`DELETE FROM viewer_action_phrases WHERE id = $1 RETURNING id`, [req.params.id]);
    if (r.rows.length === 0) return res.status(404).json({ ok: false, error: 'Não encontrado' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// =========================================
// CONFIGURAÇÃO
// =========================================
router.get('/viewers/settings', async (req, res) => {
  try {
    const r = await db.query(`SELECT * FROM viewer_settings WHERE id = 1`);
    if (r.rows.length === 0) {
      await db.query(`INSERT INTO viewer_settings (id) VALUES (1) ON CONFLICT DO NOTHING`);
      const r2 = await db.query(`SELECT * FROM viewer_settings WHERE id = 1`);
      return res.json({ ok: true, settings: r2.rows[0] });
    }
    res.json({ ok: true, settings: r.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

router.patch('/viewers/settings', async (req, res) => {
  try {
    const allowed = ['interval_min_min', 'interval_min_max', 'total_max_per_user', 'detailed_count',
                     'blur_level', 'feature_enabled', 'in_app_notif_enabled', 'push_notif_enabled',
                     'active_hour_start', 'active_hour_end'];
    const fields = [], values = []; let idx = 1;
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        fields.push(`${key} = $${idx++}`);
        if (typeof req.body[key] === 'boolean') values.push(req.body[key]);
        else values.push(parseInt(req.body[key]) || 0);
      }
    }
    if (fields.length === 0) return res.status(400).json({ ok: false, error: 'Nada pra atualizar' });
    fields.push(`updated_at = NOW()`);
    // Garante a row 1
    await db.query(`INSERT INTO viewer_settings (id) VALUES (1) ON CONFLICT DO NOTHING`);
    await db.query(`UPDATE viewer_settings SET ${fields.join(', ')} WHERE id = 1`, values);
    const r = await db.query(`SELECT * FROM viewer_settings WHERE id = 1`);
    res.json({ ok: true, settings: r.rows[0] });
  } catch (err) {
    console.error('[admin/viewers/settings PATCH] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

module.exports = router;
