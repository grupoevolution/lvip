// =========================================
// scripts/migrate-65.js - Migração Fase 6.5
// VISUALIZADORAS ("quem viu seu perfil")
// - Garante que as tabelas viewer_* existem
// - Popula com frases e configuração padrão
// - Seed de exemplo com 3 perfis (Joyce, Fernanda, Letícia)
// =========================================
require('dotenv').config();
const { pool } = require('../database');

async function migrate() {
  console.log('🔧 Aplicando migração Fase 6.5 — Visualizadoras...');

  try {
    // Garante uuid-ossp
    await pool.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`);

    // ========== viewer_profiles ==========
    await pool.query(`
      CREATE TABLE IF NOT EXISTS viewer_profiles (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        name VARCHAR(100) NOT NULL,
        status VARCHAR(50),
        avatar_url TEXT NOT NULL,
        is_active BOOLEAN DEFAULT TRUE,
        sort_order INT DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    // Adiciona sort_order caso tabela antiga não tenha
    await pool.query(`ALTER TABLE viewer_profiles ADD COLUMN IF NOT EXISTS sort_order INT DEFAULT 0;`);
    console.log('  ✅ Tabela viewer_profiles OK');

    // ========== viewer_action_phrases ==========
    await pool.query(`
      CREATE TABLE IF NOT EXISTS viewer_action_phrases (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        text TEXT NOT NULL,
        weight INT DEFAULT 10,
        category VARCHAR(20),
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    console.log('  ✅ Tabela viewer_action_phrases OK');

    // ========== viewer_events ==========
    await pool.query(`
      CREATE TABLE IF NOT EXISTS viewer_events (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        viewer_id UUID NOT NULL REFERENCES viewer_profiles(id) ON DELETE CASCADE,
        action TEXT NOT NULL,
        is_new BOOLEAN DEFAULT TRUE,
        was_aggregated BOOLEAN DEFAULT FALSE,
        notified BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_viewer_events ON viewer_events(user_id, is_new, created_at);`);
    console.log('  ✅ Tabela viewer_events OK');

    // ========== viewer_settings ==========
    await pool.query(`
      CREATE TABLE IF NOT EXISTS viewer_settings (
        id INT PRIMARY KEY DEFAULT 1,
        interval_min_min INT DEFAULT 5,
        interval_min_max INT DEFAULT 15,
        total_max_per_user INT DEFAULT 80,
        detailed_count INT DEFAULT 3,
        blur_level INT DEFAULT 4,
        feature_enabled BOOLEAN DEFAULT TRUE,
        in_app_notif_enabled BOOLEAN DEFAULT TRUE,
        push_notif_enabled BOOLEAN DEFAULT TRUE,
        active_hour_start INT DEFAULT 0,
        active_hour_end INT DEFAULT 24,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    // Colunas novas (caso migrando de versão antiga)
    await pool.query(`ALTER TABLE viewer_settings ADD COLUMN IF NOT EXISTS detailed_count INT DEFAULT 3;`);
    await pool.query(`ALTER TABLE viewer_settings ADD COLUMN IF NOT EXISTS feature_enabled BOOLEAN DEFAULT TRUE;`);
    await pool.query(`ALTER TABLE viewer_settings ADD COLUMN IF NOT EXISTS active_hour_start INT DEFAULT 0;`);
    await pool.query(`ALTER TABLE viewer_settings ADD COLUMN IF NOT EXISTS active_hour_end INT DEFAULT 24;`);

    // Garante uma linha de configuração
    await pool.query(`
      INSERT INTO viewer_settings (id) VALUES (1)
      ON CONFLICT (id) DO NOTHING;
    `);
    console.log('  ✅ Tabela viewer_settings OK (configuração padrão inserida)');

    // ========== SEED DE FRASES ==========
    const phrasesCount = await pool.query(`SELECT COUNT(*)::int AS n FROM viewer_action_phrases`);
    if (phrasesCount.rows[0].n === 0) {
      const phrases = [
        { text: 'passou {seconds} segundos no seu perfil', weight: 20, category: 'behavior' },
        { text: 'viu seu perfil agora', weight: 15, category: 'simple' },
        { text: 'voltou pra ver seu perfil de novo', weight: 18, category: 'return' },
        { text: 'e +{n} mulheres viram seu perfil', weight: 12, category: 'aggregate' },
        { text: 'viu seu perfil {n} vezes hoje', weight: 14, category: 'return' },
        { text: 'te adicionou aos favoritos', weight: 16, category: 'action' },
        { text: 'está interessada em você', weight: 14, category: 'interest' },
        { text: 'olhou suas informações', weight: 10, category: 'simple' },
        { text: 'leu sua bio', weight: 10, category: 'behavior' },
        { text: 'demorou no seu perfil', weight: 12, category: 'behavior' },
        { text: 'te achou compatível', weight: 17, category: 'interest' },
        { text: 'olhou sua foto de perfil', weight: 10, category: 'simple' },
      ];
      for (const p of phrases) {
        await pool.query(
          `INSERT INTO viewer_action_phrases (text, weight, category) VALUES ($1, $2, $3)`,
          [p.text, p.weight, p.category]
        );
      }
      console.log(`  ✅ ${phrases.length} frases pré-cadastradas`);
    } else {
      console.log('  ℹ️  Frases já cadastradas, pulando seed');
    }

    // ========== SEED DE PERFIS DE EXEMPLO ==========
    const profilesCount = await pool.query(`SELECT COUNT(*)::int AS n FROM viewer_profiles`);
    if (profilesCount.rows[0].n === 0) {
      const seed = [
        { name: 'Joyce', status: 'Casada', color: 'f43f5e', order: 0 },
        { name: 'Fernanda', status: '28', color: 'ec4899', order: 1 },
        { name: 'Letícia', status: 'Solteira', color: 'a855f7', order: 2 },
      ];
      for (const s of seed) {
        const url = `https://ui-avatars.com/api/?name=${encodeURIComponent(s.name)}&background=${s.color}&color=fff&size=256&bold=true`;
        await pool.query(
          `INSERT INTO viewer_profiles (name, status, avatar_url, sort_order) VALUES ($1, $2, $3, $4)`,
          [s.name, s.status, url, s.order]
        );
      }
      console.log(`  ✅ ${seed.length} perfis de exemplo cadastrados`);
    } else {
      console.log('  ℹ️  Perfis já cadastrados, pulando seed');
    }

    console.log('✅ Migração Fase 6.5 aplicada com sucesso!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro:', err.message);
    process.exit(1);
  }
}

migrate();
