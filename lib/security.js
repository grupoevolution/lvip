// =========================================
// lib/security.js - Helpers de segurança
// =========================================
const crypto = require('crypto');

// Valida assinatura HMAC (pra webhooks)
function verifyHmac(payload, signature, secret) {
  const computed = crypto
    .createHmac('sha256', secret)
    .update(typeof payload === 'string' ? payload : JSON.stringify(payload))
    .digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(signature || '', 'hex'),
    Buffer.from(computed, 'hex')
  );
}

// Gera token aleatório seguro
function generateToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

// Mascarar email pra logs (joao@gmail.com → j***@gmail.com)
function maskEmail(email) {
  if (!email) return '';
  const [local, domain] = email.split('@');
  if (!domain) return email;
  const masked = local.charAt(0) + '***' + local.charAt(local.length - 1);
  return `${masked}@${domain}`;
}

// Fingerprint básico do device
function generateFingerprint(req) {
  const parts = [
    req.headers['user-agent'] || '',
    req.headers['accept-language'] || '',
    req.headers['accept-encoding'] || '',
    req.ip || '',
  ];
  return crypto.createHash('md5').update(parts.join('|')).digest('hex');
}

module.exports = {
  verifyHmac,
  generateToken,
  maskEmail,
  generateFingerprint,
};
