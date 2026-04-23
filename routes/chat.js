// =========================================
// routes/chat.js - Perfil de modelo + Chat (FREE/VIP)
// =========================================
const express = require('express');
const router = express.Router();
const db = require('../database');
const auth = require('../lib/auth');

// Middleware de autenticação
router.use(async (req, res, next) => {
  const token = req.cookies?.lvip_session;
  const user = await auth.getUserFromSession(token);
  if (!user) return res.status(401).json({ ok: false, error: 'Não autenticado' });
  req.user = user;
  next();
});

// Helper: cliente é VIP?
function isVip(user) {
  return user.status === 'VIP' && user.vip_expires_at && new Date(user.vip_expires_at) > new Date();
}

// Helper: pega settings
async function getChatSettings() {
  const r = await db.query(`SELECT * FROM chat_settings WHERE id = 1`);
  return r.rows[0] || {
    free_messages_limit: 3,
    video_call_free_seconds: 30,
    calling_duration_seconds: 15,
    ringtone_url: 'https://e-volutionn.com/wp-content/uploads/2026/04/freesound_community-ring-tone-68676.mp3',
  };
}

// Helper: garante conversa entre user e model
async function getOrCreateConversation(userId, modelId) {
  const existing = await db.query(`
    SELECT * FROM chat_conversations WHERE user_id = $1 AND model_id = $2 LIMIT 1
  `, [userId, modelId]);
  if (existing.rows.length > 0) return existing.rows[0];
  const ins = await db.query(`
    INSERT INTO chat_conversations (user_id, model_id) VALUES ($1, $2) RETURNING *
  `, [userId, modelId]);
  return ins.rows[0];
}

// =========================================
// GET /api/chat/model/:id — perfil completo da modelo
// =========================================
router.get('/model/:id', async (req, res) => {
  try {
    const r = await db.query(`
      SELECT id, name, status, age, city, state, bio,
             avatar_url, cover_url, interests, is_online,
             video_call_url, video_call_subtitles
      FROM viewer_profiles
      WHERE id = $1 AND is_active = true LIMIT 1
    `, [req.params.id]);
    if (r.rows.length === 0) return res.status(404).json({ ok: false, error: 'Modelo não encontrada' });
    const p = r.rows[0];
    res.json({
      ok: true,
      model: {
        id: p.id,
        name: p.name,
        status: p.status,
        age: p.age,
        city: p.city,
        state: p.state,
        bio: p.bio || '',
        avatar_url: p.avatar_url,
        cover_url: p.cover_url || p.avatar_url,
        interests: p.interests || [],
        is_online: p.is_online !== false,
      },
      is_vip: isVip(req.user),
    });
  } catch (err) {
    console.error('[chat/model/:id]', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// =========================================
// GET /api/chat/videocall/:id — dados da videochamada
// Retorna info necessária pra tela de chamada
// =========================================
router.get('/videocall/:id', async (req, res) => {
  try {
    const r = await db.query(`
      SELECT id, name, avatar_url, video_call_url, video_call_subtitles
      FROM viewer_profiles WHERE id = $1 AND is_active = true LIMIT 1
    `, [req.params.id]);
    if (r.rows.length === 0) return res.status(404).json({ ok: false, error: 'Modelo não encontrada' });
    const p = r.rows[0];
    const settings = await getChatSettings();

    res.json({
      ok: true,
      model: {
        id: p.id,
        name: p.name,
        avatar_url: p.avatar_url,
        video_url: p.video_call_url || null,
        subtitles: p.video_call_subtitles || [],
      },
      ringtone_url: settings.ringtone_url,
      free_seconds: settings.video_call_free_seconds || 30,
      calling_duration: settings.calling_duration_seconds || 15,
      is_vip: isVip(req.user),
    });
  } catch (err) {
    console.error('[chat/videocall/:id]', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// =========================================
// GET /api/chat/conversations — lista de conversas (aba Chat)
// =========================================
router.get('/conversations', async (req, res) => {
  try {
    const r = await db.query(`
      SELECT
        c.id, c.last_message_text, c.last_message_at, c.unread_count,
        c.user_message_count,
        p.id AS model_id, p.name AS model_name, p.status AS model_status,
        p.avatar_url AS model_avatar, p.is_online
      FROM chat_conversations c
      JOIN viewer_profiles p ON c.model_id = p.id
      WHERE c.user_id = $1
      ORDER BY c.last_message_at DESC NULLS LAST
    `, [req.user.id]);
    res.json({ ok: true, conversations: r.rows });
  } catch (err) {
    console.error('[chat/conversations]', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// =========================================
// GET /api/chat/conversation/:modelId — mensagens de uma conversa
// =========================================
router.get('/conversation/:modelId', async (req, res) => {
  try {
    console.log('[chat/conv] GET user=', req.user.id, 'model=', req.params.modelId);
    const conv = await getOrCreateConversation(req.user.id, req.params.modelId);
    console.log('[chat/conv] conversation id:', conv.id, 'msgCount:', conv.user_message_count);

    const msgs = await db.query(`
      SELECT id, sender_type, content, message_type, media_url, status, created_at
      FROM chat_messages
      WHERE conversation_id = $1
      ORDER BY created_at ASC
    `, [conv.id]);
    console.log('[chat/conv] mensagens carregadas:', msgs.rows.length);

    const settings = await getChatSettings();
    const vipNow = isVip(req.user);

    res.json({
      ok: true,
      conversation_id: conv.id,
      messages: msgs.rows,
      user_message_count: conv.user_message_count || 0,
      free_limit: settings.free_messages_limit || 3,
      is_vip: vipNow,
      can_send: vipNow || (conv.user_message_count || 0) < (settings.free_messages_limit || 3),
    });
  } catch (err) {
    console.error('[chat/conversation/:modelId]', err);
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

// =========================================
// POST /api/chat/send — enviar mensagem
// FREE: até N msgs, todas com status 'failed'
// VIP: envia normal
// =========================================
router.post('/send', async (req, res) => {
  try {
    const { model_id, content } = req.body;
    if (!model_id || !content || !content.trim()) {
      return res.status(400).json({ ok: false, error: 'Dados inválidos' });
    }
    if (content.length > 1000) {
      return res.status(400).json({ ok: false, error: 'Mensagem muito longa' });
    }

    const conv = await getOrCreateConversation(req.user.id, model_id);
    const settings = await getChatSettings();
    const vipNow = isVip(req.user);
    const limit = settings.free_messages_limit || 3;

    // FREE atingiu o limite — bloqueia totalmente
    if (!vipNow && conv.user_message_count >= limit) {
      return res.status(403).json({
        ok: false,
        error: 'limit_reached',
        message: 'Torne-se VIP pra continuar conversando',
      });
    }

    // Determina status: FREE sempre 'failed'; VIP 'delivered'
    const status = vipNow ? 'delivered' : 'failed';

    const ins = await db.query(`
      INSERT INTO chat_messages (conversation_id, sender_type, content, status)
      VALUES ($1, 'user', $2, $3)
      RETURNING *
    `, [conv.id, content.trim(), status]);

    // Atualiza conversation
    await db.query(`
      UPDATE chat_conversations
      SET user_message_count = user_message_count + 1,
          last_message_text = $1,
          last_message_at = NOW(),
          updated_at = NOW()
      WHERE id = $2
    `, [content.trim().substring(0, 100), conv.id]);

    const newCount = (conv.user_message_count || 0) + 1;

    res.json({
      ok: true,
      message: ins.rows[0],
      user_message_count: newCount,
      free_limit: limit,
      remaining: Math.max(0, limit - newCount),
      is_vip: vipNow,
      show_paywall: !vipNow && newCount >= limit,
    });
  } catch (err) {
    console.error('[chat/send]', err);
    res.status(500).json({ ok: false, error: 'Erro ao enviar' });
  }
});

module.exports = router;
