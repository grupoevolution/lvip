// =========================================
// scripts/migrate-68.js - Fase 6.8
// Configura video_call_url nos 3 perfis seed (Joyce, Fernanda, Letícia)
// Usa o vídeo padrão fornecido pelo cliente
// =========================================
require('dotenv').config();
const { pool } = require('../database');

const DEFAULT_VIDEO_URL = 'https://e-volutionn.com/wp-content/uploads/2026/03/WhatsApp-Video-2026-01-28-at-13.53.11.mp4';

async function migrate() {
  console.log('🔧 Aplicando migração Fase 6.8 — Configurando vídeo padrão da chamada...');

  try {
    // Só atualiza os perfis que ainda não têm vídeo configurado
    const result = await pool.query(`
      UPDATE viewer_profiles
      SET video_call_url = $1
      WHERE (video_call_url IS NULL OR video_call_url = '')
        AND name IN ('Joyce', 'Fernanda', 'Letícia')
      RETURNING name;
    `, [DEFAULT_VIDEO_URL]);

    if (result.rows.length > 0) {
      console.log(`  ✅ Vídeo configurado em ${result.rows.length} perfil(s): ${result.rows.map(r => r.name).join(', ')}`);
    } else {
      console.log('  ℹ️  Todos os perfis já tinham vídeo configurado ou não foram encontrados');
    }

    console.log('✅ Migração Fase 6.8 aplicada com sucesso!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro:', err.message);
    process.exit(1);
  }
}

migrate();
