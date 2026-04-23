// =========================================
// scripts/migrate-67.js - Migração Fase 6.7
// PERFIL DE MODELO + CHAT (Rodada B)
// =========================================
require('dotenv').config();
const { pool } = require('../database');

async function migrate() {
  console.log('🔧 Aplicando migração Fase 6.7 — Perfil modelo + Chat...');

  try {
    // ============ EXPANDE viewer_profiles ============
    // A modelo ganha campos adicionais pra ser um "perfil completo"
    await pool.query(`ALTER TABLE viewer_profiles ADD COLUMN IF NOT EXISTS age INT;`);
    await pool.query(`ALTER TABLE viewer_profiles ADD COLUMN IF NOT EXISTS city VARCHAR(100);`);
    await pool.query(`ALTER TABLE viewer_profiles ADD COLUMN IF NOT EXISTS state VARCHAR(10);`);
    await pool.query(`ALTER TABLE viewer_profiles ADD COLUMN IF NOT EXISTS bio TEXT;`);
    await pool.query(`ALTER TABLE viewer_profiles ADD COLUMN IF NOT EXISTS cover_url TEXT;`);
    await pool.query(`ALTER TABLE viewer_profiles ADD COLUMN IF NOT EXISTS interests TEXT[] DEFAULT '{}';`);
    await pool.query(`ALTER TABLE viewer_profiles ADD COLUMN IF NOT EXISTS is_online BOOLEAN DEFAULT TRUE;`);
    await pool.query(`ALTER TABLE viewer_profiles ADD COLUMN IF NOT EXISTS video_call_url TEXT;`);
    await pool.query(`ALTER TABLE viewer_profiles ADD COLUMN IF NOT EXISTS video_call_subtitles TEXT[] DEFAULT '{}';`);
    console.log('  ✅ viewer_profiles expandido (age, city, bio, cover, interests, etc)');

    // ============ CHAT CONVERSATIONS ============
    await pool.query(`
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
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_chat_conv_user ON chat_conversations(user_id, last_message_at DESC);`);
    console.log('  ✅ Tabela chat_conversations criada');

    // ============ CHAT MESSAGES ============
    await pool.query(`
      CREATE TABLE IF NOT EXISTS chat_messages (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        conversation_id UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
        sender_type VARCHAR(10) NOT NULL, -- 'user' ou 'model'
        content TEXT NOT NULL,
        message_type VARCHAR(10) DEFAULT 'text', -- 'text', 'image', 'audio', 'video'
        media_url TEXT,
        status VARCHAR(20) DEFAULT 'sent', -- 'sent', 'delivered', 'failed', 'read'
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_chat_msg_conv ON chat_messages(conversation_id, created_at DESC);`);
    console.log('  ✅ Tabela chat_messages criada');

    // ============ CHAT SETTINGS ============
    await pool.query(`
      CREATE TABLE IF NOT EXISTS chat_settings (
        id INT PRIMARY KEY DEFAULT 1,
        free_messages_limit INT DEFAULT 3,
        video_call_free_seconds INT DEFAULT 30,
        ringtone_url TEXT DEFAULT 'https://assets.mixkit.co/sfx/preview/296/296-preview.mp3',
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await pool.query(`INSERT INTO chat_settings (id) VALUES (1) ON CONFLICT DO NOTHING;`);
    console.log('  ✅ Tabela chat_settings criada');

    // ============ SEED: legendas de exemplo pros 3 perfis existentes ============
    const defaultSubs = [
      'Oi amor... tá me vendo?',
      'Tava esperando sua ligação',
      'Deixa eu te olhar melhor...',
      'Você é mais bonito do que eu imaginava',
      'Aproxima mais do celular',
      'Queria ter mais tempo com você...',
    ];
    const profiles = await pool.query(`SELECT id FROM viewer_profiles WHERE video_call_subtitles = '{}' OR video_call_subtitles IS NULL`);
    for (const p of profiles.rows) {
      await pool.query(
        `UPDATE viewer_profiles SET video_call_subtitles = $1 WHERE id = $2`,
        [defaultSubs, p.id]
      );
    }
    if (profiles.rows.length > 0) {
      console.log(`  ✅ Legendas de exemplo adicionadas em ${profiles.rows.length} perfis`);
    }

    // Bio, interesses e vídeo de demo pros 3 perfis seed (só se estiverem vazios)
    const demoData = {
      'Joyce': {
        age: 34, city: 'São Paulo', state: 'SP',
        bio: 'Casada há 10 anos, mas sinto que falta algo... Procuro alguém pra conversar e desabafar. 💋',
        interests: ['Conversa', 'Desabafo', 'Discreta', 'Hot'],
      },
      'Fernanda': {
        age: 28, city: 'Rio de Janeiro', state: 'RJ',
        bio: 'Solteira, adoro sair mas também curto uma conversa gostosa em casa. Cansei de perder tempo com quem não sabe me valorizar.',
        interests: ['Romance', 'Aventura', 'Conversa'],
      },
      'Letícia': {
        age: 31, city: 'Belo Horizonte', state: 'MG',
        bio: 'Solteira e sem tempo pra besteira. Procuro conexão de verdade — alguém que me entenda e tenha tempo pra mim.',
        interests: ['Amizade', 'Conversa', 'Romance'],
      },
    };
    for (const [name, data] of Object.entries(demoData)) {
      await pool.query(`
        UPDATE viewer_profiles
        SET age = COALESCE(age, $1),
            city = COALESCE(city, $2),
            state = COALESCE(state, $3),
            bio = COALESCE(bio, $4),
            interests = CASE WHEN interests = '{}' OR interests IS NULL THEN $5 ELSE interests END
        WHERE name = $6
      `, [data.age, data.city, data.state, data.bio, data.interests, name]);
    }
    console.log('  ✅ Bio/cidade/interesses dos 3 perfis padrão preenchidos');

    console.log('✅ Migração Fase 6.7 aplicada com sucesso!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro:', err.message);
    process.exit(1);
  }
}

migrate();
