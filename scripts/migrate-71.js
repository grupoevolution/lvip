// =========================================
// scripts/migrate-71.js - Fase 7.1
// Atualiza a foto de perfil da Fernanda
// =========================================
require('dotenv').config();
const { pool } = require('../database');

const NEW_FERNANDA_PHOTO = 'https://e-volutionn.com/wp-content/uploads/2025/11/WhatsApp-Image-2025-11-05-at-18.58.37-1.jpeg';

async function migrate() {
  console.log('🔧 Aplicando migração Fase 7.1 — Foto da Fernanda...');

  try {
    const result = await pool.query(`
      UPDATE viewer_profiles
      SET avatar_url = $1, updated_at = NOW()
      WHERE name = 'Fernanda'
      RETURNING name, avatar_url;
    `, [NEW_FERNANDA_PHOTO]);

    if (result.rows.length > 0) {
      console.log(`  ✅ Foto da Fernanda atualizada`);
    } else {
      console.log('  ⚠️  Perfil Fernanda não encontrado');
    }

    console.log('✅ Migração Fase 7.1 aplicada com sucesso!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro:', err.message);
    process.exit(1);
  }
}

migrate();
