// =========================================
// routes/payments.js - Pagamentos e webhooks
// =========================================
// TODO Fase 8: implementar Kirvano e Perfect Pay
const express = require('express');
const router = express.Router();

// POST /webhooks/kirvano (webhook da Kirvano)
router.post('/kirvano', async (req, res) => {
  // TODO: validar HMAC, processar evento
  console.log('📥 Webhook Kirvano recebido:', req.body);
  res.json({ ok: true });
});

// POST /webhooks/perfectpay (backup)
router.post('/perfectpay', async (req, res) => {
  console.log('📥 Webhook Perfect Pay recebido:', req.body);
  res.json({ ok: true });
});

module.exports = router;
