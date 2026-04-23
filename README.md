# LVIP

App mobile de acesso exclusivo.

## Status

- **Fase atual:** 2 — Autenticação e Cadastro
- **Próximas fases:** catálogo real, chat, visualizadoras, admin, PWA, pagamentos

## Stack

- Node.js 20 + Express
- PostgreSQL 16
- HTML/CSS/JS puro
- Docker + EasyPanel

## Rotas do app cliente

| Rota | Descrição |
|------|-----------|
| `/` | Decide automaticamente pra onde mandar (18+ ou onboarding ou app) |
| `/18` | Confirmação de maioridade |
| `/entrada` | Captura o email |
| `/onboarding` | 8 etapas de cadastro |
| `/match` | Tela animada de match score |
| `/app` | App principal (catálogo + chat + perfil) |
| `/admin` | Painel admin parte 1 |
| `/admin/b2` | Painel admin parte 2 |

## Fluxo do cliente

```
/ → /18 → /entrada → [POST /api/auth/enter] → /onboarding → /match → /app
```

## Variáveis de ambiente

Ver `.env.example`. As principais:

- `DATABASE_URL` — conexão PostgreSQL
- `SESSION_SECRET`, `JWT_SECRET`, `VIDEO_SIGNING_SECRET` — segredos
- `ADMIN_EMAIL`, `ADMIN_INITIAL_PASSWORD` — admin inicial
- `APP_URL` — URL pública da aplicação
- `DEV_ACCESS_PARAM` — pra bypass do bloqueio desktop

## Deploy no EasyPanel

1. Criar serviço "App" conectado ao GitHub
2. Criar serviço "Postgres" (nome sugerido: `lvip-db`)
3. Configurar variáveis de ambiente
4. Implantar
5. Rodar `node scripts/init-db.js` no terminal do serviço pra criar as tabelas

---

*Projeto privado.*
