// =========================================
// migrate-72.js
// Adiciona coluna avatar_url na tabela users
// (estava ausente no schema inicial)
// =========================================
require('dotenv').config();
const { pool } = require('../database');

async function migrate() {
  console.log('🔧 migrate-72: adicionando avatar_url em users...');
  try {
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS avatar_url TEXT DEFAULT NULL;
    `);
    console.log('✅ Coluna avatar_url adicionada com sucesso.');
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro:', err.message);
    process.exit(1);
  }
}

migrate();
