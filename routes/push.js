// =========================================
// routes/push.js - Notificações push (PWA)
// =========================================
// TODO Fase 7: implementar web push
const express = require('express');
const router = express.Router();

// POST /api/push/subscribe
router.post('/subscribe', async (req, res) => {
  res.json({ ok: true, message: 'Endpoint em desenvolvimento' });
});

module.exports = router;
