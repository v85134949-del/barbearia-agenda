const express = require('express');
const cors = require('cors');
const cron = require('node-cron');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

// ─── CONFIGURAÇÃO ────────────────────────────────────────────────────────────
// Preencha com suas credenciais da Z-API (https://z-api.io)
const ZAPI_INSTANCE = process.env.ZAPI_INSTANCE || 'SUA_INSTANCIA';
const ZAPI_TOKEN    = process.env.ZAPI_TOKEN    || 'SEU_TOKEN';
const ZAPI_URL      = `https://api.z-api.io/instances/${ZAPI_INSTANCE}/token/${ZAPI_TOKEN}`;
const NOME_BARBEARIA = process.env.NOME_BARBEARIA || 'Barbearia';
const PORT = process.env.PORT || 3001;

// ─── PERSISTÊNCIA SIMPLES (JSON) ─────────────────────────────────────────────
const DB_PATH = path.join(__dirname, 'data.json');

function lerDB() {
  if (!fs.existsSync(DB_PATH)) return { agendamentos: [], config: defaultConfig() };
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function salvarDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

function defaultConfig() {
  return {
    abertura: '09:00',
    fechamento: '18:00',
    slotMinutos: 30,
    lembretes: { confirmacao: true, h24: true, h2: true, liberarSemConfirmacao: true, listaEspera: false },
    barbeiros: ['Carlos', 'Marco'],
    servicos: [
      { nome: 'Corte', duracao: 30, preco: 35 },
      { nome: 'Barba', duracao: 20, preco: 25 },
      { nome: 'Corte + Barba', duracao: 50, preco: 55 },
      { nome: 'Corte Infantil', duracao: 25, preco: 30 },
      { nome: 'Degradê', duracao: 40, preco: 45 },
    ]
  };
}

// ─── WHATSAPP ─────────────────────────────────────────────────────────────────
async function enviarWhatsApp(telefone, mensagem) {
  // Normaliza número: remove tudo exceto dígitos e adiciona 55 se necessário
  let num = telefone.replace(/\D/g, '');
  if (!num.startsWith('55')) num = '55' + num;

  try {
    const res = await axios.post(`${ZAPI_URL}/send-text`, {
      phone: num,
      message: mensagem,
    }, { timeout: 10000 });
    console.log(`[WhatsApp] Enviado para ${num}:`, res.data);
    return { ok: true, data: res.data };
  } catch (err) {
    console.error(`[WhatsApp] Erro ao enviar para ${num}:`, err.response?.data || err.message);
    return { ok: false, erro: err.message };
  }
}

function mensagemConfirmacao(ag) {
  return `Olá, ${ag.nome}! 👋\n\nSeu agendamento na *${NOME_BARBEARIA}* foi criado:\n\n📅 *${ag.data}* às *${ag.hora}*\n✂️ ${ag.servico}\n💈 ${ag.barbeiro}\n\nResponda *SIM* para confirmar ou *NÃO* para cancelar.\n\nSe não responder em 4h, o horário será liberado automaticamente. 😊`;
}

function mensagemLembrete24h(ag) {
  return `Olá, ${ag.nome}! ⏰\n\nLembrando do seu agendamento *amanhã* na *${NOME_BARBEARIA}*:\n\n📅 *${ag.data}* às *${ag.hora}*\n✂️ ${ag.servico}\n\nResponda *SIM* para confirmar ou *NÃO* para cancelar. Até lá! 💈`;
}

function mensagemLembrete2h(ag) {
  return `Olá, ${ag.nome}! 🔔\n\nSeu agendamento na *${NOME_BARBEARIA}* é em *2 horas*:\n\n⏰ *${ag.hora}* — ${ag.servico}\n\nNos vemos logo! Se precisar cancelar, responda *NÃO*. 💈`;
}

function mensagemCancelamento(ag) {
  return `Olá, ${ag.nome}.\n\nSeu agendamento das *${ag.hora}* na *${NOME_BARBEARIA}* foi cancelado conforme solicitado.\n\nPara remarcar, entre em contato conosco. 😊`;
}

// ─── ROTAS: AGENDAMENTOS ─────────────────────────────────────────────────────
app.get('/agendamentos', (req, res) => {
  const db = lerDB();
  res.json(db.agendamentos);
});

app.post('/agendamentos', async (req, res) => {
  const db = lerDB();
  const { nome, telefone, data, hora, servico, barbeiro } = req.body;

  if (!nome || !telefone || !data || !hora || !servico || !barbeiro) {
    return res.status(400).json({ erro: 'Campos obrigatórios: nome, telefone, data, hora, servico, barbeiro' });
  }

  const id = Date.now().toString();
  const ag = { id, nome, telefone, data, hora, servico, barbeiro, status: 'pendente', criadoEm: new Date().toISOString() };
  db.agendamentos.push(ag);
  salvarDB(db);

  // Envia confirmação via WhatsApp
  const config = db.config || defaultConfig();
  let whatsappStatus = { ok: false, msg: 'Desabilitado' };
  if (config.lembretes?.confirmacao !== false) {
    whatsappStatus = await enviarWhatsApp(telefone, mensagemConfirmacao(ag));
  }

  res.status(201).json({ agendamento: ag, whatsapp: whatsappStatus });
});

app.patch('/agendamentos/:id', async (req, res) => {
  const db = lerDB();
  const idx = db.agendamentos.findIndex(a => a.id === req.params.id);
  if (idx === -1) return res.status(404).json({ erro: 'Agendamento não encontrado' });

  const ag = db.agendamentos[idx];
  const { status } = req.body;
  ag.status = status;
  ag.atualizadoEm = new Date().toISOString();
  salvarDB(db);

  if (status === 'cancelado') {
    await enviarWhatsApp(ag.telefone, mensagemCancelamento(ag));
  }

  res.json(ag);
});

app.delete('/agendamentos/:id', (req, res) => {
  const db = lerDB();
  db.agendamentos = db.agendamentos.filter(a => a.id !== req.params.id);
  salvarDB(db);
  res.json({ ok: true });
});

// ─── WEBHOOK: respostas do cliente via WhatsApp ───────────────────────────────
app.post('/webhook', async (req, res) => {
  const payload = req.body;
  console.log('[Webhook]', JSON.stringify(payload));

  // Z-API envia `phone` e `text.message`
  const numero = payload?.phone?.replace(/\D/g, '') || '';
  const texto  = (payload?.text?.message || '').trim().toUpperCase();

  if (!numero || !texto) return res.sendStatus(200);

  const db = lerDB();
  // Encontra agendamento pendente mais próximo desse número
  const ag = db.agendamentos
    .filter(a => a.telefone.replace(/\D/g, '').endsWith(numero.slice(-8)) && a.status === 'pendente')
    .sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora))[0];

  if (!ag) return res.sendStatus(200);

  if (texto === 'SIM' || texto === 'S') {
    ag.status = 'confirmado';
    ag.confirmadoEm = new Date().toISOString();
    salvarDB(db);
    await enviarWhatsApp(ag.telefone, `✅ Confirmado, ${ag.nome}! Te esperamos às *${ag.hora}* do dia *${ag.data}*. 💈`);
  } else if (texto === 'NAO' || texto === 'NÃO' || texto === 'N' || texto === 'NÃO') {
    ag.status = 'cancelado';
    ag.canceladoEm = new Date().toISOString();
    salvarDB(db);
    await enviarWhatsApp(ag.telefone, `Agendamento cancelado. Obrigado por avisar, ${ag.nome}! 😊`);
  }

  res.sendStatus(200);
});

// ─── ROTAS: CONFIGURAÇÃO ─────────────────────────────────────────────────────
app.get('/config', (req, res) => {
  const db = lerDB();
  res.json(db.config || defaultConfig());
});

app.put('/config', (req, res) => {
  const db = lerDB();
  db.config = { ...defaultConfig(), ...req.body };
  salvarDB(db);
  res.json(db.config);
});

// ─── ROTAS: HORÁRIOS DISPONÍVEIS ─────────────────────────────────────────────
app.get('/disponibilidade', (req, res) => {
  const { data, barbeiro } = req.query;
  if (!data) return res.status(400).json({ erro: 'Informe a data' });

  const db = lerDB();
  const config = db.config || defaultConfig();
  const [hAb, mAb] = config.abertura.split(':').map(Number);
  const [hFe, mFe] = config.fechamento.split(':').map(Number);
  const slot = config.slotMinutos || 30;

  const slots = [];
  let cur = hAb * 60 + mAb;
  const fim = hFe * 60 + mFe;
  while (cur + slot <= fim) {
    const h = String(Math.floor(cur / 60)).padStart(2, '0');
    const m = String(cur % 60).padStart(2, '0');
    slots.push(`${h}:${m}`);
    cur += slot;
  }

  const ocupados = db.agendamentos
    .filter(a => a.data === data && ['pendente', 'confirmado'].includes(a.status) && (!barbeiro || a.barbeiro === barbeiro))
    .map(a => a.hora);

  const disponiveis = slots.filter(s => !ocupados.includes(s));
  res.json({ slots, ocupados, disponiveis });
});

// ─── CRON: LEMBRETES AUTOMÁTICOS ─────────────────────────────────────────────
// Roda a cada 15 minutos
cron.schedule('*/15 * * * *', async () => {
  const db = lerDB();
  const config = db.config || defaultConfig();
  const agora = new Date();

  for (const ag of db.agendamentos) {
    if (!['pendente', 'confirmado'].includes(ag.status)) continue;

    // Converte data/hora do agendamento para Date
    const [d, m, a] = ag.data.split('/').map(Number);
    const [h, min] = ag.hora.split(':').map(Number);
    const dtAg = new Date(a, m - 1, d, h, min);
    const diffMs = dtAg - agora;
    const diffH = diffMs / 3600000;

    // Lembrete 24h (janela: entre 23.5h e 24.5h)
    if (config.lembretes?.h24 && !ag.lembrete24h && diffH >= 23.5 && diffH <= 24.5) {
      await enviarWhatsApp(ag.telefone, mensagemLembrete24h(ag));
      ag.lembrete24h = true;
    }

    // Lembrete 2h (janela: entre 1.75h e 2.25h)
    if (config.lembretes?.h2 && !ag.lembrete2h && diffH >= 1.75 && diffH <= 2.25) {
      await enviarWhatsApp(ag.telefone, mensagemLembrete2h(ag));
      ag.lembrete2h = true;
    }

    // Liberar horário sem confirmação (4h após criação, se ainda pendente)
    if (config.lembretes?.liberarSemConfirmacao && ag.status === 'pendente') {
      const criadoHa = (agora - new Date(ag.criadoEm)) / 3600000;
      if (criadoHa > 4) {
        ag.status = 'cancelado_automatico';
        ag.canceladoEm = new Date().toISOString();
        await enviarWhatsApp(ag.telefone, `⚠️ Olá, ${ag.nome}. Seu horário das *${ag.hora}* foi liberado por falta de confirmação. Para remarcar, entre em contato! 💈`);
        console.log(`[Cron] Horário liberado: ${ag.nome} ${ag.hora}`);
      }
    }
  }

  salvarDB(db);
});

// ─── ESTATÍSTICAS ─────────────────────────────────────────────────────────────
app.get('/stats', (req, res) => {
  const db = lerDB();
  const ags = db.agendamentos;
  const hoje = new Date().toLocaleDateString('pt-BR');

  const total = ags.length;
  const confirmados = ags.filter(a => a.status === 'confirmado').length;
  const cancelados = ags.filter(a => ['cancelado', 'cancelado_automatico'].includes(a.status)).length;
  const pendentes = ags.filter(a => a.status === 'pendente').length;
  const hoje_count = ags.filter(a => a.data === hoje).length;
  const semana = ags.filter(a => {
    const [d, m, a2] = a.data.split('/').map(Number);
    const dt = new Date(a2, m - 1, d);
    const diff = (new Date() - dt) / 86400000;
    return diff >= 0 && diff < 7;
  }).length;

  res.json({
    total, confirmados, cancelados, pendentes, hoje: hoje_count, semana,
    taxaConfirmacao: total ? Math.round((confirmados / total) * 100) : 0,
    taxaFalta: total ? Math.round((cancelados / total) * 100) : 0,
  });
});

app.listen(PORT, () => console.log(`\n🚀 Servidor rodando em http://localhost:${PORT}\n`));
