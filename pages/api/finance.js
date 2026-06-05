import finance from '../../lib/finance';

const BOT_WEBHOOK_URL = process.env.BOT_WEBHOOK_URL || 'http://lotusstore.duckdns.org:8080/api/finance/webhook';

async function notifyBot(type, data) {
  try {
    await fetch(BOT_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, data }),
    });
  } catch (err) {
    console.error('[Finance API] Erro ao notificar bot:', err.message);
  }
}

export default async function handler(req, res) {
  const { method } = req;

  try {
    switch (method) {
      case 'GET': {
        // /api/finance?socio_id=xxx — dashboard do sócio
        const socioId = req.query.socio_id;
        if (socioId) {
          const dash = await finance.getDashboard(socioId);
          if (!dash) return res.status(404).json({ error: 'Sócio não encontrado' });
          return res.json(dash);
        }
        // /api/finance?admin=true — dados completos
        if (req.query.admin === 'true') {
          return res.json(await finance.getFull());
        }
        return res.json(await finance.listarSocios());
      }

      case 'POST': {
        const { action, ...data } = req.body;

        switch (action) {
          case 'venda':
            return res.json(await finance.registrarVenda(data.valor, data.comprador, data.comprador_id, data.produto, data.pagamento));

          case 'ticket':
            return res.json(await finance.registrarTicket(data.usuario, data.usuario_id, data.motivo, data.canal_id));

          case 'ticket_fechar':
            return res.json(await finance.fecharTicket(data.canal_id));

          case 'socio_add':
            return res.json(await finance.addSocio(data.id, data.nome));

          case 'socio_remover':
            return res.json(await finance.removerSocio(data.id));

          case 'sacar':
            return res.json(await finance.solicitarSaque(data.socio_id, data.chave_pix, data.tipo_chave, data.valor));

          case 'aprovar_saque': {
            const result = await finance.aprovarSaque(data.saque_id);
            if (result.success) {
              notifyBot('saque_aprovado', result.saque);
            }
            return res.json(result);
          }

          default:
            return res.status(400).json({ error: 'Ação desconhecida' });
        }
      }

      default:
        res.setHeader('Allow', ['GET', 'POST']);
        return res.status(405).end(`Method ${method} Not Allowed`);
    }
  } catch (err) {
    console.error('[Finance API]', err);
    return res.status(500).json({ error: err.message });
  }
}
