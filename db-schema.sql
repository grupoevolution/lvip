-- =========================================
-- LVIP · Schema do banco de dados (PostgreSQL)
-- =========================================
-- Rodar esse arquivo no PostgreSQL pra criar todas as tabelas.
-- Na primeira execução, ele cria. Nas próximas, só atualiza se mudou algo.

-- Extensões
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =========================================
-- USUÁRIOS (clientes)
-- =========================================
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email VARCHAR(255) UNIQUE NOT NULL,
  nickname VARCHAR(80),
  age INT,
  city VARCHAR(100),
  state VARCHAR(10),
  marital_status VARCHAR(20),
  interest VARCHAR(20),
  age_range_min INT,
  age_range_max INT,
  preferences TEXT[] DEFAULT '{}',
  bio TEXT,

  status VARCHAR(20) DEFAULT 'FREE',
  vip_started_at TIMESTAMPTZ,
  vip_expires_at TIMESTAMPTZ,
  time_watched_sec INT DEFAULT 0,

  device_fingerprint VARCHAR(64),
  first_ip VARCHAR(45),
  last_ip VARCHAR(45),
  user_agent TEXT,
  country VARCHAR(10),
  is_banned BOOLEAN DEFAULT FALSE,
  is_suspect BOOLEAN DEFAULT FALSE,

  referral_code VARCHAR(20) UNIQUE NOT NULL,
  referred_by UUID REFERENCES users(id),

  pwa_installed BOOLEAN DEFAULT FALSE,
  push_subscription JSONB,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  last_access_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
CREATE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code);

-- =========================================
-- SESSÕES
-- =========================================
CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token VARCHAR(128) UNIQUE NOT NULL,
  ip VARCHAR(45),
  user_agent TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_used_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_token ON user_sessions(token);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id);

-- =========================================
-- VÍDEOS
-- =========================================
CREATE TABLE IF NOT EXISTS videos (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title VARCHAR(200) NOT NULL,
  display_handle VARCHAR(80),
  thumbnail_url TEXT,
  preview_video_url TEXT NOT NULL,
  free_video_url TEXT,
  full_video_url TEXT,

  duration_sec INT DEFAULT 0,
  description TEXT,

  sort_order INT DEFAULT 0,
  tags TEXT[] DEFAULT '{}',
  is_active BOOLEAN DEFAULT TRUE,
  is_featured BOOLEAN DEFAULT FALSE,
  is_new BOOLEAN DEFAULT TRUE,
  is_draft BOOLEAN DEFAULT FALSE,

  -- Novos campos (Fase 6.3)
  loop_enabled BOOLEAN DEFAULT FALSE,
  base_viewers INT DEFAULT 100,
  viewers_variance INT DEFAULT 5,

  scheduled_at TIMESTAMPTZ,

  base_views INT DEFAULT 0,
  real_views INT DEFAULT 0,
  total_likes INT DEFAULT 0,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  published_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_videos_active ON videos(is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_videos_featured ON videos(is_featured);

-- Pool de avatares (usado pra mostrar fotinhos de viewers simultâneos)
CREATE TABLE IF NOT EXISTS viewer_avatars (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  url TEXT NOT NULL,
  label VARCHAR(80),
  is_active BOOLEAN DEFAULT TRUE,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Watch logs
CREATE TABLE IF NOT EXISTS video_watch_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  seconds_watched INT DEFAULT 0,
  completed BOOLEAN DEFAULT FALSE,
  is_vip_at_time BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_watch_user_video ON video_watch_logs(user_id, video_id);

-- =========================================
-- VISUALIZADORAS (deve vir antes do chat pois chat referencia viewer_profiles)
-- =========================================
CREATE TABLE IF NOT EXISTS viewer_profiles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(100) NOT NULL,
  status VARCHAR(50),
  avatar_url TEXT NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================
-- CHAT (usa viewer_profiles como "modelos")
-- =========================================

-- Conversas entre usuário e modelo (viewer_profile)
CREATE TABLE IF NOT EXISTS chat_conversations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  model_id UUID NOT NULL REFERENCES viewer_profiles(id) ON DELETE CASCADE,
  last_message_text TEXT,
  last_message_at TIMESTAMPTZ,
  unread_count INT DEFAULT 0,
  user_message_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, model_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_conv_user ON chat_conversations(user_id, last_message_at DESC);

-- Mensagens da conversa
CREATE TABLE IF NOT EXISTS chat_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  conversation_id UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  sender_type VARCHAR(10) NOT NULL,
  content TEXT NOT NULL,
  message_type VARCHAR(10) DEFAULT 'text',
  media_url TEXT,
  status VARCHAR(20) DEFAULT 'sent',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_msg_conv ON chat_messages(conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON chat_messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS viewer_action_phrases (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  text TEXT NOT NULL,
  weight INT DEFAULT 10,
  category VARCHAR(20),
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS viewer_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewer_id UUID NOT NULL REFERENCES viewer_profiles(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  is_new BOOLEAN DEFAULT TRUE,
  was_aggregated BOOLEAN DEFAULT FALSE,
  notified BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_viewer_events ON viewer_events(user_id, is_new, created_at);

CREATE TABLE IF NOT EXISTS viewer_settings (
  id INT PRIMARY KEY DEFAULT 1,
  interval_min_min INT DEFAULT 5,
  interval_min_max INT DEFAULT 15,
  total_max_per_user INT DEFAULT 80,
  blur_level INT DEFAULT 4,
  in_app_notif_enabled BOOLEAN DEFAULT TRUE,
  push_notif_enabled BOOLEAN DEFAULT TRUE,
  feature_enabled BOOLEAN DEFAULT TRUE
);

-- =========================================
-- NOTIFICAÇÕES
-- =========================================
CREATE TABLE IF NOT EXISTS notification_templates (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(100) NOT NULL,
  category VARCHAR(50),
  channel TEXT[] DEFAULT '{}',
  title_template TEXT,
  body_template TEXT NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  usage_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_triggers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(100) NOT NULL,
  condition_json JSONB NOT NULL,
  template_id UUID NOT NULL REFERENCES notification_templates(id),
  channels TEXT[] DEFAULT '{}',
  is_active BOOLEAN DEFAULT TRUE,
  fired_count INT DEFAULT 0,
  opened_count INT DEFAULT 0,
  converted_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trigger_id UUID REFERENCES notification_triggers(id),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel VARCHAR(20),
  title TEXT,
  body TEXT,
  status VARCHAR(20),
  error TEXT,
  opened_at TIMESTAMPTZ,
  clicked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notif_logs ON notification_logs(user_id, created_at);

-- =========================================
-- PAGAMENTOS
-- =========================================
CREATE TABLE IF NOT EXISTS payment_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id),
  gateway VARCHAR(30) NOT NULL,
  gateway_event_id VARCHAR(100) UNIQUE,
  gateway_event_type VARCHAR(50) NOT NULL,
  email VARCHAR(255),
  amount NUMERIC(10,2),
  method VARCHAR(30),
  status VARCHAR(30),
  has_orderbump BOOLEAN DEFAULT FALSE,
  raw_payload JSONB,
  processed_at TIMESTAMPTZ,
  processing_error TEXT,
  retry_count INT DEFAULT 0,
  next_retry_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_gateway ON payment_events(gateway, gateway_event_id);
CREATE INDEX IF NOT EXISTS idx_payment_email ON payment_events(email);
CREATE INDEX IF NOT EXISTS idx_payment_status ON payment_events(status);

-- =========================================
-- REFERRALS
-- =========================================
CREATE TABLE IF NOT EXISTS referrals (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  referrer_id UUID NOT NULL REFERENCES users(id),
  referred_id UUID REFERENCES users(id),
  code VARCHAR(20) NOT NULL,
  clicked BOOLEAN DEFAULT TRUE,
  signed_up BOOLEAN DEFAULT FALSE,
  became_vip BOOLEAN DEFAULT FALSE,
  bonus_given BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ref_referrer ON referrals(referrer_id);

-- =========================================
-- ADMIN
-- =========================================
CREATE TABLE IF NOT EXISTS admin_users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(30) DEFAULT 'admin',
  two_factor_secret VARCHAR(100),
  is_active BOOLEAN DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  last_login_ip VARCHAR(45),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  admin_id UUID REFERENCES admin_users(id),
  action VARCHAR(100) NOT NULL,
  resource_type VARCHAR(50),
  resource_id UUID,
  changes JSONB,
  ip VARCHAR(45),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_admin ON admin_audit_logs(admin_id, created_at);

CREATE TABLE IF NOT EXISTS system_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  level VARCHAR(20),
  category VARCHAR(50),
  message TEXT NOT NULL,
  meta JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_syslog_level ON system_logs(level, created_at);

-- =========================================
-- CONFIGURAÇÕES
-- =========================================
CREATE TABLE IF NOT EXISTS system_settings (
  id INT PRIMARY KEY DEFAULT 1,

  product_name VARCHAR(100) DEFAULT 'LVIP',
  domain VARCHAR(100) DEFAULT 'lvip.app',
  free_time_minutes INT DEFAULT 6,
  age_gate_enabled BOOLEAN DEFAULT TRUE,
  desktop_block_enabled BOOLEAN DEFAULT TRUE,
  maintenance_mode BOOLEAN DEFAULT FALSE,
  emergency_freeze BOOLEAN DEFAULT FALSE,

  main_price NUMERIC(10,2) DEFAULT 19.90,
  promo_price NUMERIC(10,2) DEFAULT 29.90,
  offer_timer_minutes INT DEFAULT 15,
  kirvano_checkout_url TEXT,
  perfectpay_checkout_url TEXT,
  orderbump_enabled BOOLEAN DEFAULT TRUE,
  orderbump_price NUMERIC(10,2) DEFAULT 9.90,

  block_international_ips BOOLEAN DEFAULT TRUE,
  block_vpns BOOLEAN DEFAULT TRUE,
  devtools_detection BOOLEAN DEFAULT TRUE,

  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insere linha única de configurações (se não existir)
INSERT INTO system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
INSERT INTO viewer_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- =========================================
-- FIM DO SCHEMA
-- =========================================
