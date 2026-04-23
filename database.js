// =========================================
// database.js - Conexão com PostgreSQL
// =========================================
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: false,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('❌ Erro no banco de dados:', err);
});

// Função helper pra fazer queries
async function query(text, params) {
  const start = Date.now();
  try {
    const result = await pool.query(text, params);
    const duration = Date.now() - start;
    if (duration > 1000) {
      console.warn(`⚠️  Query lenta (${duration}ms):`, text.substring(0, 80));
    }
    return result;
  } catch (err) {
    console.error('❌ Erro na query:', err.message);
    console.error('Query:', text);
    throw err;
  }
}

// Função pra testar conexão
async function testConnection() {
  try {
    const result = await query('SELECT NOW()');
    console.log('✅ Banco de dados conectado:', result.rows[0].now);
    return true;
  } catch (err) {
    console.error('❌ Falha ao conectar no banco:', err.message);
    return false;
  }
}

module.exports = {
  pool,
  query,
  testConnection,
};
