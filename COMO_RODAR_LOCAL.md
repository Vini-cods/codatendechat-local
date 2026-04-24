# 🚀 Como Rodar o CodAtendechat Localmente

## Pré-requisitos

Antes de começar, instale:

- **Node.js v20.x** → https://nodejs.org/
- **Docker Desktop** → https://www.docker.com/products/docker-desktop/
- **Git** (opcional) → https://git-scm.com/

---

## Passo 1 — Subir o banco de dados e Redis com Docker

Na raiz do projeto (onde está o `docker-compose.local.yml`), rode:

```bash
docker compose -f docker-compose.local.yml up -d
```

Isso sobe automaticamente:
- **PostgreSQL** na porta `5432` (usuário: `atendechat`, senha: `atendechat123`, banco: `atendechat_db`)
- **Redis** na porta `6379` (senha: `redis123`)

Verifique se os containers estão rodando:

```bash
docker ps
```

---

## Passo 2 — Configurar e rodar o Backend

### 2.1 — Instalar dependências

```bash
cd backend
npm install
```

### 2.2 — Verificar o arquivo `.env`

O arquivo `backend/.env` já está criado e pronto para uso local. Se quiser personalizar, edite as variáveis nele.

### 2.3 — Rodar as migrations do banco

```bash
npm run db:migrate
```

### 2.4 — Popular o banco com dados iniciais (seed)

```bash
npm run db:seed
```

### 2.5 — Iniciar o backend em modo desenvolvimento

```bash
npm run dev:server
```

O backend estará disponível em: **http://localhost:8080**

---

## Passo 3 — Configurar e rodar o Frontend

Abra um **novo terminal** e:

### 3.1 — Instalar dependências

```bash
cd frontend
npm install
```

### 3.2 — Verificar o arquivo `.env`

O arquivo `frontend/.env` já está criado com:
```
REACT_APP_BACKEND_URL=http://localhost:8080
```

### 3.3 — Iniciar o frontend

```bash
npm start
```

O frontend estará disponível em: **http://localhost:3000**

---

## Estrutura de portas local

| Serviço    | Porta  | URL                      |
|------------|--------|--------------------------|
| Frontend   | 3000   | http://localhost:3000    |
| Backend    | 8080   | http://localhost:8080    |
| PostgreSQL | 5432   | localhost:5432           |
| Redis      | 6379   | localhost:6379           |

---

## Login padrão (após seed)

Verifique nos seeders em `backend/src/database/seeds/` quais credenciais são criadas. Normalmente:
- **Email:** admin@admin.com  
- **Senha:** 123456

---

## Comandos úteis

### Parar o banco/redis
```bash
docker compose -f docker-compose.local.yml down
```

### Derrubar tudo e apagar os dados
```bash
docker compose -f docker-compose.local.yml down -v
```

### Ver logs do banco
```bash
docker logs atendechat_postgres
docker logs atendechat_redis
```

### Refazer migrations do zero
```bash
cd backend
npm run db:migrate:undo:all  # (se disponível)
npm run db:migrate
npm run db:seed
```

---

## Problemas comuns

### ❌ Erro: `ECONNREFUSED 127.0.0.1:5432`
- O banco não está rodando → rode `docker compose -f docker-compose.local.yml up -d`

### ❌ Erro: `password authentication failed`
- Confira as variáveis `DB_PASS` no `backend/.env` — deve ser `atendechat123`

### ❌ Erro: `ECONNREFUSED 127.0.0.1:6379`
- O Redis não está rodando → verifique com `docker ps`

### ❌ Frontend não conecta no backend (CORS)
- Certifique-se que o `FRONTEND_URL` no `backend/.env` está como `http://localhost:3000`

### ❌ Erro de OpenSSL no frontend (Node v18+)
- O script `npm start` já inclui `NODE_OPTIONS=--openssl-legacy-provider`, então deve funcionar automaticamente com Node 20.

---

## Resumo dos arquivos criados/modificados

```
codatendechat/
├── docker-compose.local.yml   ← NOVO: banco + redis para dev local
├── backend/
│   └── .env                   ← NOVO: configuração pronta para local
└── frontend/
    └── .env                   ← NOVO: REACT_APP_BACKEND_URL configurado
```
