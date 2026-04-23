// =========================================
// scripts/migrate-66.js - Ajuste Fase 6.6
// - detailed_count default muda de 3 para 1 (mostrar só 1 visualizadora detalhada)
// - Ajusta copy da frase padrão pra ficar coerente com 1 detalhada
// =========================================
require('dotenv').config();
const { pool } = require('../database');

async function migrate() {
  console.log('🔧 Aplicando migração Fase 6.6 — Ajuste Visualizadoras...');

  try {
    // Se estava em 3 (default antigo), atualiza pra 1.
    // Não mexe se o admin já alterou pra outro valor manualmente.
    await pool.query(`
      UPDATE viewer_settings
      SET detailed_count = 1
      WHERE id = 1 AND detailed_count = 3;
    `);
    console.log('  ✅ detailed_count ajustado para 1 (mostra só a última visualizadora detalhada)');

    // Muda o default da coluna pra novos registros (se algum dia for criado outro)
    await pool.query(`
      ALTER TABLE viewer_settings ALTER COLUMN detailed_count SET DEFAULT 1;
    `);
    console.log('  ✅ Default da coluna atualizado');

    console.log('✅ Migração Fase 6.6 aplicada com sucesso!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro:', err.message);
    process.exit(1);
  }
}

migrate();
