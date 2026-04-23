// =========================================
// server.js - Servidor LVIP
// =========================================
require('dotenv').config();

const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const http = require('http');
const { Server } = require('socket.io');

const db = require('./database');
const auth = require('./lib/auth');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/user');
const videosRoutes = require('./routes/videos');
const chatRoutes = require('./routes/chat');
const viewersRoutes = require('./routes/viewers');
const paymentsRoutes = require('./routes/payments');
const pushRoutes = require('./routes/push');
const adminRoutes = require('./routes/admin');
const referralRoutes = require('./routes/referral');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// =========================================
// MIDDLEWARES
// =========================================
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', apiLimiter);

app.set('trust proxy', 1);

// =========================================
// EXPOR IO PRAS ROTAS
// =========================================
app.use((req, res, next) => {
  req.io = io;
  next();
});

// =========================================
// DETECÇÃO DE DESKTOP
// =========================================
function isDesktop(req) {
  const ua = req.headers['user-agent'] || '';
  const isMobileUA = /Android|iPhone|iPad|iPod|Mobile|BlackBerry|Opera Mini/i.test(ua);
  const devParam = req.query.dev;
  if (devParam && devParam === process.env.DEV_ACCESS_PARAM) return false;
  return !isMobileUA;
}

function blockDesktopMiddleware(req, res, next) {
  if (req.path.startsWith('/api') ||
      req.path.startsWith('/admin') ||
      req.path.startsWith('/webhooks') ||
      req.path.startsWith('/assets') ||
      req.path.startsWith('/uploads') ||
      req.path.startsWith('/socket.io') ||
      req.path === '/manifest.json' ||
      req.path === '/sw.js' ||
      req.path === '/favicon.ico') {
    return next();
  }

  if (isDesktop(req)) {
    return res.sendFile(path.join(__dirname, 'public', 'desktop.html'));
  }
  next();
}

app.use(blockDesktopMiddleware);

// =========================================
// ARQUIVOS ESTÁTICOS
// =========================================
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets')));
app.use('/uploads', express.static(path.join(__dirname, 'public', 'uploads')));
app.use('/manifest.json', express.static(path.join(__dirname, 'public', 'manifest.json')));
app.use('/sw.js', express.static(path.join(__dirname, 'public', 'sw.js')));

// =========================================
// HEALTH CHECK
// =========================================
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString(), version: '0.6.1' });
});

// =========================================
// API ROUTES
// =========================================
app.use('/api/auth', authRoutes);
app.use('/api/user', userRoutes);
app.use('/api/videos', videosRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/viewers', viewersRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/referral', referralRoutes);
app.use('/api/admin', adminRoutes);

app.use('/webhooks', paymentsRoutes);

// =========================================
// PÁGINAS HTML
// =========================================

// Admin login (público)
app.get('/admin/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin-login.html'));
});

// Admin (o guard está dentro do admin.html via fetch /api/admin/me)
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

async function getLoggedUser(req) {
  const token = req.cookies?.lvip_session;
  return await auth.getUserFromSession(token);
}

// Rota raiz
app.get('/', async (req, res) => {
  const user = await getLoggedUser(req);
  if (user) {
    // Onboarding completo = só precisa de nickname (idade virou campo opcional no perfil)
    const hasOnboarded = !!user.nickname;
    if (hasOnboarded) return res.redirect('/app');
    return res.redirect('/onboarding');
  }
  res.sendFile(path.join(__dirname, 'public', '18.html'));
});

app.get('/18', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', '18.html'));
});

app.get('/entrada', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'entrada.html'));
});

app.get('/onboarding', async (req, res) => {
  const user = await getLoggedUser(req);
  if (!user) return res.redirect('/');
  const hasOnboarded = !!user.nickname;
  if (hasOnboarded) return res.redirect('/app');
  res.sendFile(path.join(__dirname, 'public', 'onboarding.html'));
});

app.get('/match', async (req, res) => {
  const user = await getLoggedUser(req);
  if (!user) return res.redirect('/');
  res.sendFile(path.join(__dirname, 'public', 'match.html'));
});

app.get('/app', async (req, res) => {
  const user = await getLoggedUser(req);
  if (!user) return res.redirect('/');
  const hasOnboarded = !!user.nickname;
  if (!hasOnboarded) return res.redirect('/onboarding');
  res.sendFile(path.join(__dirname, 'public', 'app.html'));
});
app.get('/app/*', async (req, res) => {
  const user = await getLoggedUser(req);
  if (!user) return res.redirect('/');
  const hasOnboarded = !!user.nickname;
  if (!hasOnboarded) return res.redirect('/onboarding');
  res.sendFile(path.join(__dirname, 'public', 'app.html'));
});

app.get('/videocall', async (req, res) => {
  const user = await getLoggedUser(req);
  if (!user) return res.redirect('/');
  res.sendFile(path.join(__dirname, 'public', 'videocall.html'));
});

app.get('*', (req, res) => {
  if (req.accepts('html')) return res.redirect('/');
  res.status(404).json({ error: 'Not found' });
});

app.use((err, req, res, next) => {
  console.error('❌ Erro não tratado:', err);
  res.status(500).json({ error: 'Erro interno' });
});

// =========================================
// SOCKET.IO
// =========================================
io.on('connection', (socket) => {
  socket.on('user:identify', (userId) => {
    socket.join(`user:${userId}`);
  });
  // Canal global de catálogo (todos os apps escutam)
  socket.join('catalog');
});
app.set('io', io);

// =========================================
// START
// =========================================
const PORT = process.env.PORT || 3000;

async function start() {
  console.log('🚀 Iniciando LVIP...');

  const dbOk = await db.testConnection();
  if (!dbOk) {
    console.error('❌ Banco indisponível. Encerrando.');
    process.exit(1);
  }

  server.listen(PORT, () => {
    console.log(`✅ LVIP rodando em http://localhost:${PORT}`);
    console.log(`   Ambiente: ${process.env.NODE_ENV || 'development'}`);
    console.log(`   URL: ${process.env.APP_URL || 'http://localhost:' + PORT}`);
  });
}

start().catch((err) => {
  console.error('❌ Falha ao iniciar:', err);
  process.exit(1);
});

process.on('SIGTERM', () => {
  console.log('🛑 Encerrando...');
  server.close(() => process.exit(0));
});
