# 💈 Barbearia Agenda Pro

Sistema completo de agendamento para barbearia com **confirmação automática via WhatsApp**, lembretes e redução de faltas.

---

## 🚀 Como instalar

### 1. Instalar o backend

```bash
cd backend
npm install
```

### 2. Configurar credenciais

```bash
cp .env.example .env
```

Edite o arquivo `.env`:

```env
ZAPI_INSTANCE=sua_instancia_aqui   # Ex: 3B4C8...
ZAPI_TOKEN=seu_token_aqui          # Ex: A1F2B...
NOME_BARBEARIA=Barbearia do João
PORT=3001
```

> 💡 **Onde obter as credenciais Z-API?**
> 1. Acesse [https://z-api.io](https://z-api.io) e crie uma conta gratuita
> 2. Crie uma nova instância
> 3. Conecte seu WhatsApp via QR Code
> 4. Copie o **Instance ID** e o **Token** para o `.env`

### 3. Iniciar o servidor

```bash
npm start
# ou em modo desenvolvimento:
npm run dev
```

O servidor estará em `http://localhost:3001`

### 4. Abrir o frontend

Abra o arquivo `frontend/index.html` diretamente no navegador ou sirva com qualquer servidor HTTP.

```bash
# Exemplo rápido com Python:
cd frontend
python3 -m http.server 8080
# Acesse http://localhost:8080
```

---

## 📲 Configurar webhook (para receber respostas dos clientes)

Para que o sistema processe as respostas **SIM/NÃO** dos clientes automaticamente:

1. Seu servidor precisa ser acessível pela internet (use [ngrok](https://ngrok.com) para testes locais)
2. No painel da Z-API, configure o webhook:
   ```
   https://SEU_DOMINIO/webhook
   ```
3. Ative os eventos: **Received** (mensagens recebidas)

> Para testes locais com ngrok:
> ```bash
> ngrok http 3001
> # Use a URL gerada no painel Z-API
> ```

---

## ✨ Funcionalidades

| Recurso | Descrição |
|---|---|
| 📅 Agendamento | Cria agendamento e envia WhatsApp imediatamente |
| ✅ Confirmação automática | Cliente responde SIM/NÃO pelo próprio WhatsApp |
| ⏰ Lembrete 24h | Avisa o cliente um dia antes |
| 🔔 Lembrete 2h | Lembrete final 2h antes do horário |
| 🔓 Liberação automática | Cancela o horário se o cliente não confirmar em 4h |
| 📊 Painel de métricas | Taxa de confirmação, faltas, agenda do dia |
| 🗓️ Linha do tempo | Visualização dos horários do dia |
| ⚙️ Configurável | Horários, barbeiros, serviços, automações |

---

## 🔌 Endpoints da API

| Método | Rota | Descrição |
|---|---|---|
| GET | `/agendamentos` | Listar todos os agendamentos |
| POST | `/agendamentos` | Criar agendamento + enviar WhatsApp |
| PATCH | `/agendamentos/:id` | Atualizar status |
| DELETE | `/agendamentos/:id` | Deletar agendamento |
| GET | `/disponibilidade?data=DD/MM/AAAA` | Horários disponíveis |
| GET | `/stats` | Estatísticas gerais |
| GET | `/config` | Obter configurações |
| PUT | `/config` | Salvar configurações |
| POST | `/webhook` | Receber respostas do WhatsApp (Z-API) |

---

## 🛠️ Deploy em produção

### Railway (recomendado — gratuito)
```bash
# Instale Railway CLI
npm install -g @railway/cli

# Deploy
cd backend
railway init
railway up
```

### Render
1. Crie conta em [render.com](https://render.com)
2. Novo **Web Service** → conecte o repositório
3. Build command: `npm install`
4. Start command: `npm start`
5. Adicione as variáveis de ambiente

---

## 📦 Tecnologias

- **Backend**: Node.js + Express + node-cron
- **WhatsApp**: Z-API (https://z-api.io)
- **Banco de dados**: JSON local (simples e sem dependências)
- **Frontend**: HTML/CSS/JS puro (sem framework)

---

## 💬 Mensagens automáticas enviadas

**Ao criar agendamento:**
```
Olá, João! 👋

Seu agendamento na Barbearia do João foi criado:

📅 15/06/2025 às 10:00
✂️ Corte + Barba — 50min
💈 Carlos

Responda SIM para confirmar ou NÃO para cancelar.
```

**Lembrete 24h antes:**
```
Olá, João! ⏰

Lembrando do seu agendamento amanhã na Barbearia do João:

📅 15/06/2025 às 10:00
✂️ Corte + Barba

Responda SIM para confirmar ou NÃO para cancelar.
```
