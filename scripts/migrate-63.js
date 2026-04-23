// =========================================
// scripts/migrate-63.js - Migração Fase 6.3
// - Adiciona loop_enabled, base_viewers, viewers_variance em videos
// - Cria tabela viewer_avatars (pool global)
// - Seed inicial de 15 avatares (UI-Avatars gerados)
// =========================================
require('dotenv').config();
const { pool } = require('../database');

async function migrate() {
  console.log('🔧 Aplicando migração Fase 6.3...');

  try {
    await pool.query(`
      ALTER TABLE videos ADD COLUMN IF NOT EXISTS loop_enabled BOOLEAN DEFAULT FALSE;
    `);
    console.log('  ✅ Coluna loop_enabled adicionada');

    await pool.query(`
      ALTER TABLE videos ADD COLUMN IF NOT EXISTS base_viewers INT DEFAULT 100;
    `);
    console.log('  ✅ Coluna base_viewers adicionada');

    await pool.query(`
      ALTER TABLE videos ADD COLUMN IF NOT EXISTS viewers_variance INT DEFAULT 5;
    `);
    console.log('  ✅ Coluna viewers_variance adicionada');

    await pool.query(`
      CREATE TABLE IF NOT EXISTS viewer_avatars (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        url TEXT NOT NULL,
        label VARCHAR(80),
        is_active BOOLEAN DEFAULT TRUE,
        sort_order INT DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    console.log('  ✅ Tabela viewer_avatars criada');

    // Seed de 15 avatares iniciais (UI-Avatars é serviço gratuito, gera avatares com iniciais)
    const count = await pool.query(`SELECT COUNT(*)::int AS n FROM viewer_avatars`);
    if (count.rows[0].n === 0) {
      const nomes = [
        { nome: 'João', cor: '6366f1' },
        { nome: 'Maria', cor: 'ec4899' },
        { nome: 'Pedro', cor: '14b8a6' },
        { nome: 'Ana', cor: 'f59e0b' },
        { nome: 'Carlos', cor: '8b5cf6' },
        { nome: 'Julia', cor: 'ef4444' },
        { nome: 'Lucas', cor: '06b6d4' },
        { nome: 'Mariana', cor: 'f43f5e' },
        { nome: 'Rafael', cor: '10b981' },
        { nome: 'Beatriz', cor: 'a855f7' },
        { nome: 'Felipe', cor: '3b82f6' },
        { nome: 'Camila', cor: 'd946ef' },
        { nome: 'Thiago', cor: '22c55e' },
        { nome: 'Larissa', cor: 'f97316' },
        { nome: 'Bruno', cor: '0ea5e9' },
      ];
      for (let i = 0; i < nomes.length; i++) {
        const n = nomes[i];
        const url = `https://ui-avatars.com/api/?name=${encodeURIComponent(n.nome)}&background=${n.cor}&color=fff&size=128&bold=true`;
        await pool.query(
          `INSERT INTO viewer_avatars (url, label, sort_order) VALUES ($1, $2, $3)`,
          [url, n.nome, i]
        );
      }
      console.log('  ✅ 15 avatares pré-cadastrados');
    } else {
      console.log('  ℹ️  Avatares já cadastrados, pulando seed');
    }

    console.log('✅ Migração Fase 6.3 aplicada com sucesso!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro:', err.message);
    process.exit(1);
  }
}

migrate();
