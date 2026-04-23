// =========================================
// routes/viewers.js - "Quem viu seu perfil"
// =========================================
// Lógica:
// - Gera eventos sob demanda (quando cliente carrega o feed)
// - Respeita intervalo configurado: só cria evento novo se passou tempo mínimo
// - Limita total por usuário
// - Mostra apenas N eventos detalhados; resto agrega em "+X viram você"
// =========================================
const express = require('express');
const router = express.Router();
const db = require('../database');
const auth = require('../lib/auth');

// Auth obrigatório em todas as rotas
router.use(async (req, res, next) => {
  const token = req.cookies?.lvip_session;
  const user = await auth.getUserFromSession(token);
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Não autenticado' });
  }
  req.user = user;
  next();
});

// Helper: pega settings
async function getSettings() {
  const r = await db.query(`SELECT * FROM viewer_settings WHERE id = 1`);
  return r.rows[0] || {
    interval_min_min: 5,
    interval_min_max: 15,
    total_max_per_user: 80,
    detailed_count: 1,
    blur_level: 4,
    feature_enabled: true,
    active_hour_start: 0,
    active_hour_end: 24,
  };
}

// Helper: horário atual tá dentro do horário ativo
function isWithinActiveHours(settings) {
  const now = new Date();
  const h = now.getHours();
  if (settings.active_hour_start === settings.active_hour_end) return true; // 24h
  if (settings.active_hour_start < settings.active_hour_end) {
    return h >= settings.active_hour_start && h < settings.active_hour_end;
  }
  // virada da meia-noite (ex: 22h às 6h)
  return h >= settings.active_hour_start || h < settings.active_hour_end;
}

// Helper: sorteia uma frase usando peso
async function pickRandomPhrase() {
  const r = await db.query(`SELECT * FROM viewer_action_phrases WHERE is_active = true`);
  if (r.rows.length === 0) return null;
  const total = r.rows.reduce((acc, p) => acc + (p.weight || 1), 0);
  let roll = Math.random() * total;
  for (const p of r.rows) {
    roll -= (p.weight || 1);
    if (roll <= 0) return p;
  }
  return r.rows[r.rows.length - 1];
}

// Helper: substitui placeholders nas frases
function renderPhrase(text, context) {
  return text
    .replace('{seconds}', context.seconds || (20 + Math.floor(Math.random() * 80)))
    .replace('{n}', context.n || (2 + Math.floor(Math.random() * 5)));
}

// Helper: gera um evento novo pra o user
async function tryGenerateEvent(userId) {
  const settings = await getSettings();
  if (!settings.feature_enabled) return null;
  if (!isWithinActiveHours(settings)) return null;

  // Conta eventos existentes desse user
  const cnt = await db.query(`SELECT COUNT(*)::int AS n FROM viewer_events WHERE user_id = $1`, [userId]);
  if (cnt.rows[0].n >= settings.total_max_per_user) return null;

  // Verifica último evento — só gera novo se passou interval_min_min
  const last = await db.query(`
    SELECT created_at FROM viewer_events
    WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1
  `, [userId]);

  if (last.rows.length > 0) {
    const lastTime = new Date(last.rows[0].created_at).getTime();
    const minGap = settings.interval_min_min * 60 * 1000;
    const maxGap = settings.interval_min_max * 60 * 1000;
    const gapSinceLast = Date.now() - lastTime;

    // Gera probabilisticamente entre min e max
    if (gapSinceLast < minGap) return null;
    if (gapSinceLast < maxGap) {
      // chance crescente entre min e max
      const prob = (gapSinceLast - minGap) / (maxGap - minGap);
      if (Math.random() > prob) return null;
    }
  }

  // Escolhe perfil ativo aleatório (priorizando sort_order menor, mas com variedade)
  const profiles = await db.query(`
    SELECT * FROM viewer_profiles WHERE is_active = true
    ORDER BY sort_order ASC, RANDOM()
  `);
  if (profiles.rows.length === 0) return null;
  const profile = profiles.rows[Math.floor(Math.random() * profiles.rows.length)];

  // Escolhe frase
  const phrase = await pickRandomPhrase();
  if (!phrase) return null;

  const action = renderPhrase(phrase.text, {});

  const ins = await db.query(`
    INSERT INTO viewer_events (user_id, viewer_id, action, is_new)
    VALUES ($1, $2, $3, true)
    RETURNING *
  `, [userId, profile.id, action]);

  return ins.rows[0];
}

// =========================================
// GET /api/viewers/feed
// Retorna feed com detalhados + contador agregado
// =========================================
router.get('/feed', async (req, res) => {
  try {
    const settings = await getSettings();

    // Tenta gerar evento novo (silencioso se não der)
    await tryGenerateEvent(req.user.id).catch(() => {});

    // Pega todos os eventos desse user
    const events = await db.query(`
      SELECT
        e.id, e.action, e.is_new, e.created_at,
        p.id AS profile_id, p.name, p.status, p.avatar_url
      FROM viewer_events e
      JOIN viewer_profiles p ON e.viewer_id = p.id
      WHERE e.user_id = $1
      ORDER BY e.created_at DESC
    `, [req.user.id]);

    const all = events.rows;
    const detailedCount = settings.detailed_count != null ? settings.detailed_count : 1;
    const detailed = all.slice(0, detailedCount);
    const aggregatedCount = Math.max(0, all.length - detailedCount);
    const newCount = all.filter(e => e.is_new).length;

    res.json({
      ok: true,
      total: all.length,
      new_count: newCount,
      detailed: detailed.map(e => ({
        id: e.id,
        profile: {
          id: e.profile_id,
          name: e.name,
          status: e.status,
          avatar_url: e.avatar_url,
        },
        action: e.action,
        is_new: e.is_new,
        created_at: e.created_at,
      })),
      aggregated_count: aggregatedCount,
      blur_level: settings.blur_level,
      feature_enabled: settings.feature_enabled,
    });
  } catch (err) {
    console.error('[viewers/feed] erro:', err);
    res.status(500).json({ ok: false, error: 'Erro ao carregar feed' });
  }
});

// POST /api/viewers/mark-seen — marca todos como vistos
router.post('/mark-seen', async (req, res) => {
  try {
    await db.query(`UPDATE viewer_events SET is_new = false WHERE user_id = $1`, [req.user.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Erro' });
  }
});

module.exports = router;
