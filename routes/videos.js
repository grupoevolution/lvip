// =========================================
// routes/videos.js - Catálogo público (consumido pelo app)
// =========================================
const express = require('express');
const router = express.Router();
const db = require('../database');
const auth = require('../lib/auth');

async function getUser(req) {
  const token = req.cookies?.lvip_session;
  if (!token) return null;
  try {
    return await auth.getUserFromSession(token);
  } catch {
    return null;
  }
}

// Helper: pega N avatares aleatórios do pool ativo
async function pickRandomAvatars(n = 2) {
  try {
    const res = await db.query(`
      SELECT id, url, label FROM viewer_avatars WHERE is_active = true
      ORDER BY RANDOM() LIMIT $1
    `, [n]);
    return res.rows;
  } catch {
    return [];
  }
}

// =========================================
// GET /api/videos/list
// =========================================
router.get('/list', async (req, res) => {
  try {
    const user = await getUser(req);
    const isVip = user && user.status === 'VIP' && user.vip_expires_at && new Date(user.vip_expires_at) > new Date();

    const result = await db.query(`
      SELECT
        id, title, thumbnail_url, preview_video_url, full_video_url,
        duration_sec, description, tags, is_featured, is_new,
        sort_order, real_views, base_views, total_likes,
        loop_enabled, base_viewers, viewers_variance,
        created_at
      FROM videos
      WHERE is_active = true
        AND is_draft = false
        AND (scheduled_at IS NULL OR scheduled_at <= NOW())
      ORDER BY is_featured DESC, sort_order ASC, created_at DESC
    `);

    const videos = result.rows.map(v => ({
      id: v.id,
      title: v.title,
      thumbnail_url: v.thumbnail_url || null,
      preview_url: v.preview_video_url,
      duration_sec: v.duration_sec || 0,
      description: v.description || '',
      tags: v.tags || [],
      is_featured: !!v.is_featured,
      is_new: !!v.is_new,
      loop_enabled: !!v.loop_enabled,
      base_viewers: v.base_viewers || 100,
      viewers_variance: v.viewers_variance || 5,
      created_at: v.created_at,
    }));

    res.json({
      ok: true,
      videos,
      is_vip: !!isVip,
    });
  } catch (err) {
    console.error('[videos/list] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao listar vídeos' });
  }
});

// =========================================
// GET /api/videos/avatars-pool
// Retorna pool de avatares (usado pelo frontend pra escolher 2 aleatórios)
// =========================================
router.get('/avatars-pool', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT id, url, label FROM viewer_avatars
      WHERE is_active = true
      ORDER BY sort_order ASC, created_at DESC
    `);
    res.json({ ok: true, avatars: result.rows });
  } catch (err) {
    console.error('[videos/avatars-pool] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// =========================================
// GET /api/videos/:id
// =========================================
router.get('/:id', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT
        id, title, thumbnail_url, preview_video_url,
        duration_sec, description, tags, is_featured, is_new,
        loop_enabled, base_viewers, viewers_variance
      FROM videos
      WHERE id = $1 AND is_active = true AND is_draft = false
      LIMIT 1
    `, [req.params.id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Vídeo não encontrado' });
    }

    const v = result.rows[0];
    res.json({
      ok: true,
      video: {
        id: v.id,
        title: v.title,
        thumbnail_url: v.thumbnail_url || null,
        preview_url: v.preview_video_url,
        duration_sec: v.duration_sec || 0,
        description: v.description || '',
        tags: v.tags || [],
        is_featured: !!v.is_featured,
        is_new: !!v.is_new,
        loop_enabled: !!v.loop_enabled,
        base_viewers: v.base_viewers || 100,
        viewers_variance: v.viewers_variance || 5,
      },
    });
  } catch (err) {
    console.error('[videos/:id] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// =========================================
// GET /api/videos/:id/signed-url
// Retorna URL do completo (se VIP) ou preview
// =========================================
router.get('/:id/signed-url', async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Não autenticado' });

    const isVip = user.status === 'VIP' && user.vip_expires_at && new Date(user.vip_expires_at) > new Date();

    const result = await db.query(`
      SELECT preview_video_url, full_video_url FROM videos
      WHERE id = $1 AND is_active = true AND is_draft = false LIMIT 1
    `, [req.params.id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Vídeo não encontrado' });
    }

    const v = result.rows[0];
    const url = isVip && v.full_video_url ? v.full_video_url : v.preview_video_url;
    res.json({ ok: true, url, is_vip: !!isVip });
  } catch (err) {
    console.error('[videos/:id/signed-url] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// =========================================
// POST /api/videos/:id/view
// =========================================
router.post('/:id/view', async (req, res) => {
  try {
    const user = await getUser(req);
    await db.query(`UPDATE videos SET real_views = real_views + 1 WHERE id = $1`, [req.params.id]);

    if (user) {
      await db.query(`
        INSERT INTO video_watch_logs (user_id, video_id, is_vip_at_time)
        VALUES ($1, $2, $3)
      `, [user.id, req.params.id, user.status === 'VIP']);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[videos/:id/view] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// =========================================
// POST /api/videos/:id/like
// =========================================
router.post('/:id/like', async (req, res) => {
  try {
    await db.query(`UPDATE videos SET total_likes = total_likes + 1 WHERE id = $1`, [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[videos/:id/like] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

module.exports = router;
