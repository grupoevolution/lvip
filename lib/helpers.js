// =========================================
// lib/helpers.js - Funções utilitárias
// =========================================

// Lista branca de provedores de email aceitos
const ALLOWED_EMAIL_DOMAINS = [
  // Google
  'gmail.com',
  'googlemail.com',
  // Microsoft
  'hotmail.com',
  'hotmail.com.br',
  'outlook.com',
  'outlook.com.br',
  'live.com',
  'live.com.br',
  'msn.com',
  // Yahoo
  'yahoo.com',
  'yahoo.com.br',
  'ymail.com',
  // Apple
  'icloud.com',
  'me.com',
  'mac.com',
  // Brasileiros
  'uol.com.br',
  'bol.com.br',
  'terra.com.br',
  'ig.com.br',
  'globo.com',
  'globomail.com',
  'oi.com.br',
  'zipmail.com.br',
  'r7.com',
  // Outros comuns
  'protonmail.com',
  'proton.me',
  'aol.com',
];

// Validação básica de formato de email
function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return regex.test(email);
}

// Validação completa: formato + provedor aceito
function isAcceptedEmail(email) {
  if (!isValidEmail(email)) return false;
  const domain = email.split('@')[1]?.toLowerCase();
  if (!domain) return false;
  return ALLOWED_EMAIL_DOMAINS.includes(domain);
}

// Sugestões de correção de email (gnail → gmail, etc)
function suggestEmailCorrection(email) {
  if (!email || !email.includes('@')) return null;
  const [local, domain] = email.split('@');
  const fixes = {
    // Gmail
    'gnail.com': 'gmail.com',
    'gmial.com': 'gmail.com',
    'gmai.com': 'gmail.com',
    'gmaill.com': 'gmail.com',
    'gmail.co': 'gmail.com',
    'gmail.con': 'gmail.com',
    'gmail.cm': 'gmail.com',
    'gmsil.com': 'gmail.com',
    'gmail.om': 'gmail.com',
    // Hotmail
    'hotmial.com': 'hotmail.com',
    'hotmai.com': 'hotmail.com',
    'hotmall.com': 'hotmail.com',
    'hotmail.co': 'hotmail.com',
    'hotmail.con': 'hotmail.com',
    'hotamil.com': 'hotmail.com',
    'hormail.com': 'hotmail.com',
    // Outlook
    'outlok.com': 'outlook.com',
    'outlokk.com': 'outlook.com',
    'outloook.com': 'outlook.com',
    'outlook.co': 'outlook.com',
    'outlook.con': 'outlook.com',
    // Yahoo
    'yaho.com': 'yahoo.com',
    'yahool.com': 'yahoo.com',
    'yahoo.co': 'yahoo.com',
    'yahoo.con': 'yahoo.com',
    // iCloud
    'icloud.co': 'icloud.com',
    'iclould.com': 'icloud.com',
    'iclod.com': 'icloud.com',
    // UOL
    'uol.com': 'uol.com.br',
    'uol.br': 'uol.com.br',
    'vol.com.br': 'uol.com.br',
  };
  if (fixes[domain]) {
    return `${local}@${fixes[domain]}`;
  }
  return null;
}

// Sugere o provedor mais próximo se o domínio não está na lista branca
function suggestNearestDomain(email) {
  if (!email || !email.includes('@')) return null;
  const [local, domain] = email.split('@');
  if (!domain) return null;

  // Já aceito? Não sugere nada.
  if (ALLOWED_EMAIL_DOMAINS.includes(domain.toLowerCase())) return null;

  // Tenta correção conhecida primeiro
  const fix = suggestEmailCorrection(email);
  if (fix) return fix;

  // Senão, sugere Gmail como padrão
  return `${local}@gmail.com`;
}

// Formata R$
function formatMoney(amount) {
  return `R$${parseFloat(amount).toFixed(2).replace('.', ',')}`;
}

// Formata data
function formatDate(date) {
  return new Date(date).toLocaleDateString('pt-BR');
}

// Delay (pra simular "digitando")
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Sorteia item com peso (pra frases de ação)
function weightedRandom(items) {
  const total = items.reduce((sum, item) => sum + (item.weight || 1), 0);
  let rand = Math.random() * total;
  for (const item of items) {
    rand -= item.weight || 1;
    if (rand <= 0) return item;
  }
  return items[items.length - 1];
}

// Substituir variáveis em template ({apelido}, {nome}, etc)
function renderTemplate(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? `{${key}}`);
}

module.exports = {
  isValidEmail,
  isAcceptedEmail,
  suggestEmailCorrection,
  suggestNearestDomain,
  formatMoney,
  formatDate,
  sleep,
  weightedRandom,
  renderTemplate,
  ALLOWED_EMAIL_DOMAINS,
};
