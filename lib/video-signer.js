// =========================================
// lib/video-signer.js - URLs assinadas de vídeo
// =========================================
// Gera URLs com token que expira em 5 minutos
// Protege contra hotlinking e compartilhamento direto
const crypto = require('crypto');

function signVideoUrl(videoId, userId, ttlSeconds = 300) {
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${videoId}:${userId}:${expires}`;
  const signature = crypto
    .createHmac('sha256', process.env.VIDEO_SIGNING_SECRET || 'dev-secret-change-me')
    .update(payload)
    .digest('hex');
  return `/videos/${videoId}?u=${userId}&e=${expires}&s=${signature}`;
}

function verifyVideoUrl(videoId, userId, expires, signature) {
  // Verifica se expirou
  if (parseInt(expires) < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const payload = `${videoId}:${userId}:${expires}`;
  const computed = crypto
    .createHmac('sha256', process.env.VIDEO_SIGNING_SECRET || 'dev-secret-change-me')
    .update(payload)
    .digest('hex');
  try {
    return crypto.timingSafeEqual(
      Buffer.from(signature, 'hex'),
      Buffer.from(computed, 'hex')
    );
  } catch {
    return false;
  }
}

module.exports = {
  signVideoUrl,
  verifyVideoUrl,
};
