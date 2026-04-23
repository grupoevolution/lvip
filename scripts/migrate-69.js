// =========================================
// scripts/migrate-69.js - Fase 6.9
// CORRIGE colunas que estavam faltando nas tabelas de chat
// (Problema: CREATE TABLE IF NOT EXISTS pula se já existe, sem adicionar colunas novas)
// =========================================
require('dotenv').config();
const { pool } = require('../database');

const NEW_RINGTONE = 'https://e-volutionn.com/wp-content/uploads/2026/04/freesound_community-ring-tone-68676.mp3';

async function migrate() {
  console.log('🔧 Aplicando migração Fase 6.9 — Corrigindo colunas de chat...');

  try {
    // Garante as colunas que deveriam ter sido criadas na 67
    await pool.query(`ALTER TABLE chat_conversations ADD COLUMN IF NOT EXISTS last_message_text TEXT;`);
    await pool.query(`ALTER TABLE chat_conversations ADD COLUMN IF NOT EXISTS last_message_at TIMESTAMPTZ;`);
    await pool.query(`ALTER TABLE chat_conversations ADD COLUMN IF NOT EXISTS unread_count INT DEFAULT 0;`);
    await pool.query(`ALTER TABLE chat_conversations ADD COLUMN IF NOT EXISTS user_message_count INT DEFAULT 0;`);
    await pool.query(`ALTER TABLE chat_conversations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();`);
    console.log('  ✅ Colunas de chat_conversations garantidas');

    await pool.query(`ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS message_type VARCHAR(10) DEFAULT 'text';`);
    await pool.query(`ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS media_url TEXT;`);
    await pool.query(`ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'sent';`);
    console.log('  ✅ Colunas de chat_messages garantidas');

    await pool.query(`ALTER TABLE chat_settings ADD COLUMN IF NOT EXISTS free_messages_limit INT DEFAULT 3;`);
    await pool.query(`ALTER TABLE chat_settings ADD COLUMN IF NOT EXISTS video_call_free_seconds INT DEFAULT 30;`);
    await pool.query(`ALTER TABLE chat_settings ADD COLUMN IF NOT EXISTS ringtone_url TEXT;`);
    await pool.query(`ALTER TABLE chat_settings ADD COLUMN IF NOT EXISTS calling_duration_seconds INT DEFAULT 15;`);
    console.log('  ✅ Colunas de chat_settings garantidas');

    // Atualiza ringtone pro novo URL fornecido pelo cliente
    await pool.query(`
      UPDATE chat_settings SET ringtone_url = $1 WHERE id = 1
    `, [NEW_RINGTONE]);
    console.log('  ✅ Ringtone atualizado para o novo URL');

    // Garante que a linha 1 existe em chat_settings
    await pool.query(`INSERT INTO chat_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING`);

    // Garante que a linha 1 tenha calling_duration_seconds = 15
    await pool.query(`
      UPDATE chat_settings
      SET calling_duration_seconds = 15
      WHERE id = 1 AND (calling_duration_seconds IS NULL OR calling_duration_seconds = 0)
    `);
    console.log('  ✅ Duração do "Chamando..." definida como 15 segundos');

    console.log('✅ Migração Fase 6.9 aplicada com sucesso!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro:', err.message);
    process.exit(1);
  }
}

migrate();
