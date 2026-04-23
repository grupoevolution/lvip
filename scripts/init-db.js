// =========================================
// scripts/init-db.js
// Executa o db-schema.sql pra criar todas as tabelas
// =========================================
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pool } = require('../database');

async function initDatabase() {
  console.log('🔧 Inicializando banco de dados...');

  try {
    const schemaPath = path.join(__dirname, '..', 'db-schema.sql');
    const schema = fs.readFileSync(schemaPath, 'utf8');

    await pool.query(schema);

    console.log('✅ Schema aplicado com sucesso!');
    console.log('   Tabelas criadas (ou já existentes):');
    console.log('   - users, user_sessions');
    console.log('   - videos, video_watch_logs');
    console.log('   - chat_models, chat_flows, chat_flow_messages');
    console.log('   - chat_conversations, chat_messages');
    console.log('   - viewer_profiles, viewer_events, viewer_action_phrases');
    console.log('   - notification_templates, notification_triggers, notification_logs');
    console.log('   - payment_events, referrals');
    console.log('   - admin_users, admin_audit_logs, system_logs');
    console.log('   - system_settings, viewer_settings');

    // Criar admin inicial se configurado via env
    if (process.env.ADMIN_EMAIL && process.env.ADMIN_INITIAL_PASSWORD) {
      const bcrypt = require('bcrypt');
      const hash = await bcrypt.hash(process.env.ADMIN_INITIAL_PASSWORD, 12);

      await pool.query(`
        INSERT INTO admin_users (email, password_hash, role)
        VALUES ($1, $2, 'admin')
        ON CONFLICT (email) DO NOTHING
      `, [process.env.ADMIN_EMAIL, hash]);

      console.log(`✅ Admin criado: ${process.env.ADMIN_EMAIL}`);
    }

    process.exit(0);
  } catch (err) {
    console.error('❌ Erro ao inicializar banco:', err.message);
    process.exit(1);
  }
}

initDatabase();
