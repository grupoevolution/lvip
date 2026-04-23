// =========================================
// scripts/migrate-70.js - Fase 7.0
// CORRIGE DE VEZ as tabelas de chat
//
// PROBLEMA: chat_conversations foi criada com FK para chat_models (tabela antiga/vazia)
// SOLUÇÃO: dropa a tabela e recria apontando pra viewer_profiles
//
// Obs: isso apaga todas as conversas antigas (que não funcionavam mesmo).
// =========================================
require('dotenv').config();
const { pool } = require('../database');

async function migrate() {
  console.log('🔧 Aplicando migração Fase 7.0 — Recriando tabelas de chat (fix FK)...');

  try {
    // 1. Dropa chat_messages (depende de chat_conversations)
    await pool.query(`DROP TABLE IF EXISTS chat_messages CASCADE;`);
    console.log('  ✅ chat_messages removida');

    // 2. Dropa chat_conversations (tinha FK errada pra chat_models)
    await pool.query(`DROP TABLE IF EXISTS chat_conversations CASCADE;`);
    console.log('  ✅ chat_conversations removida');

    // 3. Recria chat_conversations apontando pra viewer_profiles (CORRETO)
    await pool.query(`
      CREATE TABLE chat_conversations (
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
    await pool.query(`CREATE INDEX idx_chat_conv_user ON chat_conversations(user_id, last_message_at DESC);`);
    console.log('  ✅ chat_conversations recriada apontando pra viewer_profiles');

    // 4. Recria chat_messages com schema correto
    await pool.query(`
      CREATE TABLE chat_messages (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        conversation_id UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
        sender_type VARCHAR(10) NOT NULL,
        content TEXT NOT NULL,
        message_type VARCHAR(10) DEFAULT 'text',
        media_url TEXT,
        status VARCHAR(20) DEFAULT 'sent',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await pool.query(`CREATE INDEX idx_chat_msg_conv ON chat_messages(conversation_id, created_at DESC);`);
    console.log('  ✅ chat_messages recriada');

    // 5. Dropa também tabelas antigas que dependiam de chat_models e não são usadas
    await pool.query(`DROP TABLE IF EXISTS chat_flow_messages CASCADE;`);
    await pool.query(`DROP TABLE IF EXISTS chat_flows CASCADE;`);
    await pool.query(`DROP TABLE IF EXISTS chat_models CASCADE;`);
    console.log('  ✅ Tabelas antigas (chat_models, chat_flows) removidas — não eram usadas');

    // 6. Verifica que chat_settings continua OK
    const settingsExists = await pool.query(`
      SELECT COUNT(*)::int AS n FROM information_schema.tables
      WHERE table_name = 'chat_settings'
    `);
    if (settingsExists.rows[0].n === 0) {
      console.log('  ⚠️  chat_settings não existe — criando...');
      await pool.query(`
        CREATE TABLE chat_settings (
          id INT PRIMARY KEY DEFAULT 1,
          free_messages_limit INT DEFAULT 3,
          video_call_free_seconds INT DEFAULT 30,
          calling_duration_seconds INT DEFAULT 15,
          ringtone_url TEXT DEFAULT 'https://e-volutionn.com/wp-content/uploads/2026/04/freesound_community-ring-tone-68676.mp3',
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);
      await pool.query(`INSERT INTO chat_settings (id) VALUES (1)`);
    }

    console.log('✅ Migração Fase 7.0 aplicada com sucesso!');
    console.log('💡 Agora o chat vai funcionar — teste novamente.');
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro:', err.message);
    process.exit(1);
  }
}

migrate();
