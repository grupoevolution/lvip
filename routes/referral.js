// =========================================
// routes/referral.js - Sistema de indicações
// =========================================
// TODO Fase 5: implementar sistema de referral
const express = require('express');
const router = express.Router();

// POST /api/referral/track (registra clique no link)
router.post('/track', async (req, res) => {
  res.json({ ok: true });
});

// GET /api/referral/stats
router.get('/stats', async (req, res) => {
  res.json({ ok: true, stats: {} });
});

module.exports = router;
