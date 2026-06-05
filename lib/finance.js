// Storage backend — usa Vercel KV em produção, fallback local em dev
let kv;
try {
  kv = require('@vercel/kv');
} catch {
  kv = null;
}

const isVercel = !!process.env.VERCEL;
const LOCAL_FILE = '/tmp/finance.json';
const fs = require('fs');

const DEFAULT = {
  socios: [],
  total_arrecadado: 0,
  saldo_por_socio: {},
  historico_vendas: [],
  historico_saques: [],
  historico_tickets: [],
  logs: [],
  estatisticas: { total_compras: 0, total_tickets: 0, total_tickets_resolvidos: 0, clientes_unicos: 0, clientes_ids: [] },
  config: { porcentagem_socio: 33.33, pix_ativo: false, pix_chave: '', pix_nome: '', cartao_ativo: false, cartao_public_key: '', cartao_secret_key: '', paypal_ativo: false, paypal_client_id: '', paypal_secret: '' }
};

const KEY = 'lotus_finance';

async function read() {
  if (kv) {
    const data = await kv.get(KEY);
    return data || DEFAULT;
  }
  try {
    if (fs.existsSync(LOCAL_FILE)) {
      return JSON.parse(fs.readFileSync(LOCAL_FILE, 'utf-8'));
    }
  } catch {}
  return JSON.parse(JSON.stringify(DEFAULT));
}

async function save(data) {
  if (kv) {
    await kv.set(KEY, data);
  } else {
    fs.writeFileSync(LOCAL_FILE, JSON.stringify(data, null, 2));
  }
}

async function addLog(db, msg) {
  db.logs.push({ mensagem: msg, data: new Date().toISOString() });
  if (db.logs.length > 500) db.logs = db.logs.slice(-500);
}

export default {
  async init() {
    if (!kv && !isVercel) {
      const d = await read();
      if (!d.socios) {
        await save(JSON.parse(JSON.stringify(DEFAULT)));
      }
    }
  },

  async listarSocios() { const db = await read(); return db.socios || []; },

  async addSocio(discordId, nome) {
    const db = await read();
    if (db.socios.length >= 3) return { error: 'Limite de 3 sócios atingido' };
    if (db.socios.find(s => s.id === discordId)) return { error: 'Sócio já existe' };
    db.socios.push({ id: discordId, nome, chave_pix: '', tipo_chave: '', added_em: new Date().toISOString() });
    db.saldo_por_socio[discordId] = 0;
    await addLog(db, `Sócio ${nome} adicionado`);
    await save(db);
    return { success: true };
  },

  async removerSocio(discordId) {
    const db = await read();
    const s = db.socios.find(x => x.id === discordId);
    db.socios = db.socios.filter(x => x.id !== discordId);
    delete db.saldo_por_socio[discordId];
    if (s) await addLog(db, `Sócio ${s.nome} removido`);
    await save(db);
    return { success: true };
  },

  async registrarVenda(valor, comprador, compradorId, produto, pagamento) {
    const db = await read();
    const parte = valor / 3;
    db.total_arrecadado += valor;
    db.estatisticas.total_compras++;
    if (compradorId && !db.estatisticas.clientes_ids.includes(compradorId)) {
      db.estatisticas.clientes_ids.push(compradorId);
      db.estatisticas.clientes_unicos = db.estatisticas.clientes_ids.length;
    }
    db.historico_vendas.push({ valor, comprador, comprador_id: compradorId, produto, pagamento, parte_cada: parte, data: new Date().toISOString() });
    for (const socio of db.socios) {
      db.saldo_por_socio[socio.id] = (db.saldo_por_socio[socio.id] || 0) + parte;
    }
    await addLog(db, `Venda: R$ ${valor.toFixed(2)} - ${produto} - ${comprador} (${pagamento})`);
    await save(db);
    return { success: true, parte };
  },

  async registrarTicket(usuario, usuarioId, motivo, canalId) {
    const db = await read();
    db.estatisticas.total_tickets++;
    db.historico_tickets.push({ usuario, usuario_id: usuarioId, motivo, canal_id: canalId, status: 'aberto', data: new Date().toISOString() });
    await addLog(db, `Ticket aberto: ${usuario} - ${motivo}`);
    await save(db);
    return { success: true };
  },

  async fecharTicket(canalId) {
    const db = await read();
    const t = db.historico_tickets.find(x => x.canal_id === canalId && x.status === 'aberto');
    if (t) { t.status = 'resolvido'; t.fechado_em = new Date().toISOString(); db.estatisticas.total_tickets_resolvidos++; }
    await save(db);
    return { success: true };
  },

  async saldoSocio(discordId) {
    const db = await read();
    return db.saldo_por_socio[discordId] || 0;
  },

  async solicitarSaque(discordId, chavePix, tipoChave, valor) {
    const db = await read();
    const socio = db.socios.find(s => s.id === discordId);
    if (!socio) return { error: 'Você não é um sócio' };
    const saldo = db.saldo_por_socio[discordId] || 0;
    if (valor > saldo) return { error: `Saldo insuficiente. Saldo: R$ ${saldo.toFixed(2)}` };
    if (valor <= 0) return { error: 'Valor inválido' };
    db.saldo_por_socio[discordId] -= valor;
    socio.chave_pix = chavePix; socio.tipo_chave = tipoChave;
    const saque = { id: Date.now().toString(36), socio_id: discordId, socio_nome: socio.nome, valor, chave_pix: chavePix, tipo_chave: tipoChave, status: 'pendente', data: new Date().toISOString() };
    db.historico_saques.push(saque);
    await addLog(db, `Saque solicitado: ${socio.nome} - R$ ${valor.toFixed(2)}`);
    await save(db);
    return { success: true, saque };
  },

  async aprovarSaque(saqueId) {
    const db = await read();
    const saque = db.historico_saques.find(s => s.id === saqueId);
    if (!saque) return { error: 'Saque não encontrado' };
    if (saque.status !== 'pendente') return { error: 'Saque já processado' };
    saque.status = 'aprovado'; saque.aprovado_em = new Date().toISOString();
    await addLog(db, `Saque aprovado: ${saque.socio_nome} - R$ ${saque.valor.toFixed(2)}`);
    await save(db);
    return { success: true, saque };
  },

  async getLogs(limite = 100) {
    const db = await read(); return db.logs.slice(-limite).reverse();
  },

  async getDashboard(discordId) {
    const db = await read();
    const socio = db.socios.find(s => s.id === discordId);
    if (!socio) return null;
    return {
      socio: { id: socio.id, nome: socio.nome },
      saldo: db.saldo_por_socio[discordId] || 0,
      total_arrecadado: db.total_arrecadado,
      historico_saques: db.historico_saques.filter(s => s.socio_id === discordId).slice(-50).reverse(),
      historico_vendas: db.historico_vendas.slice(-100).reverse(),
      historico_tickets: db.historico_tickets.slice(-100).reverse(),
      estatisticas: db.estatisticas,
      logs: db.logs.slice(-30).reverse()
    };
  },

  async getFull() { return await read(); },
};
