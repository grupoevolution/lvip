// =========================================
// scripts/migrate-64.js - Migração Fase 6.4
// - Adiciona avatar_url em users
// - Adiciona compat_base em videos (pra match oscilante)
// =========================================
require('dotenv').config();
const { pool } = require('../database');

async function migrate() {
  console.log('🔧 Aplicando migração Fase 6.4...');

  try {
    await pool.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
    `);
    console.log('  ✅ Coluna avatar_url adicionada em users');

    await pool.query(`
      ALTER TABLE videos ADD COLUMN IF NOT EXISTS compat_base INT DEFAULT 72;
    `);
    console.log('  ✅ Coluna compat_base adicionada em videos');

    await pool.query(`
      ALTER TABLE videos ADD COLUMN IF NOT EXISTS compat_variance INT DEFAULT 3;
    `);
    console.log('  ✅ Coluna compat_variance adicionada em videos');

    console.log('✅ Migração Fase 6.4 aplicada com sucesso!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro:', err.message);
    process.exit(1);
  }
}

migrate();
