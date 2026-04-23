// =========================================
// migrate-73.js
// Adiciona coluna coins na tabela users
// Todo usuário começa com 20 moedas douradas
// =========================================
require('dotenv').config();
const { pool } = require('../database');

async function migrate() {
  console.log('🔧 migrate-73: adicionando coins em users...');
  try {
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS coins INT NOT NULL DEFAULT 20;
    `);
    console.log('✅ Coluna coins adicionada. Todos os usuários existentes receberam 20 moedas.');
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro:', err.message);
    process.exit(1);
  }
}

migrate();
