import { useEffect, useState } from 'react'
import Head from 'next/head'

function formatDate(iso) { return new Date(iso).toLocaleString('pt-BR') }
function fmt(v) { return `R$ ${Number(v || 0).toFixed(2)}` }

const TABS = [
  { key: 'dashboard', label: '📊 Visão Geral' },
  { key: 'saque', label: '💰 Sacar' },
  { key: 'vendas', label: '🛒 Vendas' },
  { key: 'tickets', label: '🎫 Tickets' },
  { key: 'logs', label: '📋 Logs' },
]

export default function Home() {
  const [user, setUser] = useState(null)
  const [dash, setDash] = useState(null)
  const [tab, setTab] = useState('dashboard')
  const [token, setToken] = useState('')

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const t = params.get('token')
    const u = params.get('user')
    const err = params.get('error')

    if (err) { alert('Erro na autenticação'); window.history.replaceState({}, '', '/'); return }
    if (t && u) {
      try {
        const parsed = JSON.parse(decodeURIComponent(u))
        localStorage.setItem('lotus_token', t)
        localStorage.setItem('lotus_user', JSON.stringify(parsed))
        setUser(parsed)
        setToken(t)
        window.history.replaceState({}, '', '/')
      } catch {}
    } else {
      const stored = localStorage.getItem('lotus_user')
      const st = localStorage.getItem('lotus_token')
      if (stored && st) {
        setUser(JSON.parse(stored))
        setToken(st)
      }
    }
  }, [])

  useEffect(() => {
    if (!token) return
    fetch(`/api/finance?socio_id=${user?.id}`)
      .then(r => r.json()).then(setDash).catch(() => {})
  }, [token, user])

  const login = () => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://lotusstore.duckdns.org:8080'
    window.location.href = `${apiUrl}/auth/login?source=finance`
  }

  const logout = () => {
    localStorage.clear(); setUser(null); setDash(null); setToken('')
  }

  if (!user) {
    return (
      <div>
        <Head><title>LotusStore Finance</title></Head>
        <header className="header"><div className="container header-inner"><div className="logo">Lotus Finance</div></div></header>
        <main className="container" style={{ textAlign: 'center', marginTop: 100 }}>
          <h1 style={{ fontSize: 36, marginBottom: 16 }}>LotusStore Finance</h1>
          <p style={{ color: 'var(--text2)', marginBottom: 32, fontSize: 18 }}>Painel financeiro para sócios</p>
          <button className="btn btn-primary" onClick={login} style={{ fontSize: 18, padding: '16px 40px' }}>Entrar com Discord</button>
        </main>
      </div>
    )
  }

  return (
    <div>
      <Head><title>Lotus Finance - {user.global_name || user.username}</title></Head>
      <header className="header">
        <div className="container header-inner">
          <div className="logo">Lotus Finance</div>
          <div className="user-info">
            <img className="avatar" src={user.avatar || '/default-avatar.png'} alt="" />
            <div>
              <div style={{ fontWeight: 600 }}>{user.global_name || user.username}</div>
              <div className="tag">Sócio</div>
            </div>
            <button className="btn btn-outline" onClick={logout}>Sair</button>
          </div>
        </div>
      </header>

      <div className="container" style={{ marginTop: 24, display: 'flex', gap: 8, borderBottom: '1px solid var(--border)', paddingBottom: 12, flexWrap: 'wrap' }}>
        {TABS.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className="btn btn-outline"
            style={{
              background: tab === t.key ? 'var(--primary)' : 'transparent',
              borderColor: tab === t.key ? 'var(--primary)' : 'var(--border)'
            }}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="container" style={{ marginTop: 24 }}>
        {tab === 'dashboard' && <DashboardTab dash={dash} />}
        {tab === 'saque' && <SaqueTab dash={dash} userId={user.id} />}
        {tab === 'vendas' && <VendasTab vendas={dash?.historico_vendas || []} />}
        {tab === 'tickets' && <TicketsTab dash={dash} />}
        {tab === 'logs' && <LogsTab logs={dash?.logs || []} />}
      </div>
    </div>
  )
}

function DashboardTab({ dash }) {
  if (!dash) return <p style={{ color: 'var(--text2)' }}>Carregando...</p>
  const e = dash.estatisticas || {}
  return (
    <>
      <div className="grid grid-3" style={{ marginBottom: 24 }}>
        {[
          { label: 'Seu Saldo', value: fmt(dash.saldo), color: 'var(--green)' },
          { label: 'Total Arrecadado', value: fmt(dash.total_arrecadado), color: 'var(--primary)' },
          { label: 'Saques', value: (dash.historico_saques || []).length, color: 'var(--yellow)' },
        ].map(c => (
          <div key={c.label} className="card" style={{ textAlign: 'center' }}>
            <div style={{ color: 'var(--text2)', fontSize: 14 }}>{c.label}</div>
            <div style={{ fontSize: 28, fontWeight: 700, color: c.color, marginTop: 8 }}>{c.value}</div>
          </div>
        ))}
      </div>
      <div className="grid grid-2" style={{ marginBottom: 24 }}>
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ color: 'var(--text2)', fontSize: 14 }}>Compras Realizadas</div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 8 }}>{e.total_compras || 0}</div>
        </div>
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ color: 'var(--text2)', fontSize: 14 }}>Tickets / Resolvidos</div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 8 }}>{e.total_tickets || 0} / {e.total_tickets_resolvidos || 0}</div>
        </div>
      </div>
      <div className="card">
        <div style={{ color: 'var(--text2)', fontSize: 14 }}>Clientes Únicos</div>
        <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{e.clientes_unicos || 0}</div>
      </div>
    </>
  )
}

function SaqueTab({ dash, userId }) {
  const [chave, setChave] = useState('')
  const [tipo, setTipo] = useState('cpf')
  const [valor, setValor] = useState('')
  const [msg, setMsg] = useState('')

  const sacar = async () => {
    setMsg('')
    if (!chave || !valor) return setMsg('Preencha todos os campos')
    const res = await fetch('/api/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'sacar', socio_id: userId, chave_pix: chave, tipo_chave: tipo, valor: Number(valor) })
    })
    const json = await res.json()
    if (json.error) return setMsg(`❌ ${json.error}`)
    setMsg(`✅ Saque solicitado! ID: ${json.saque.id}`)
    setValor(''); setChave('')
  }

  return (
    <div className="card" style={{ maxWidth: 500 }}>
      <h2 style={{ marginBottom: 20 }}>Solicitar Saque</h2>
      <p style={{ color: 'var(--green)', fontSize: 24, fontWeight: 700, marginBottom: 20 }}>Saldo: {fmt(dash?.saldo)}</p>
      <div className="form-group">
        <label>Tipo de Chave</label>
        <select value={tipo} onChange={e => setTipo(e.target.value)}>
          {['cpf', 'cnpj', 'email', 'telefone', 'aleatoria'].map(o => <option key={o} value={o}>{o.charAt(0).toUpperCase() + o.slice(1)}</option>)}
        </select>
      </div>
      <div className="form-group"><label>Chave PIX</label><input placeholder="Digite sua chave PIX" value={chave} onChange={e => setChave(e.target.value)} /></div>
      <div className="form-group"><label>Valor (R$)</label><input type="number" step="0.01" placeholder="0.00" value={valor} onChange={e => setValor(e.target.value)} /></div>
      <button className="btn btn-success" onClick={sacar} style={{ width: '100%' }}>Solicitar Saque</button>
      {msg && <div style={{ marginTop: 12, padding: 12, borderRadius: 8, background: msg.includes('✅') ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)', fontSize: 14 }}>{msg}</div>}
    </div>
  )
}

function VendasTab({ vendas }) {
  return (
    <div className="card">
      <h2 style={{ marginBottom: 20 }}>Histórico de Vendas ({vendas.length})</h2>
      {vendas.length === 0 ? <p style={{ color: 'var(--text2)' }}>Nenhuma venda</p> : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead><tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text2)' }}>
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>Data</th>
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>Produto</th>
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>Comprador</th>
              <th style={{ textAlign: 'right', padding: '8px 12px' }}>Valor</th>
              <th style={{ textAlign: 'center', padding: '8px 12px' }}>Pagamento</th>
            </tr></thead>
            <tbody>{vendas.map((v, i) => (
              <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                <td style={{ padding: '8px 12px', color: 'var(--text2)', fontSize: 12 }}>{formatDate(v.data)}</td>
                <td style={{ padding: '8px 12px' }}>{v.produto}</td>
                <td style={{ padding: '8px 12px' }}>{v.comprador}</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 600, color: 'var(--green)' }}>{fmt(v.valor)}</td>
                <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                  <span style={{ padding: '2px 10px', borderRadius: 12, fontSize: 12, background: 'rgba(88,101,242,0.2)', color: 'var(--primary)' }}>{v.pagamento}</span>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function TicketsTab({ dash }) {
  const tks = dash?.historico_tickets || []
  return (
    <div className="card">
      <h2 style={{ marginBottom: 20 }}>Tickets ({tks.length})</h2>
      <div className="grid grid-3" style={{ marginBottom: 24 }}>
        {[
          { label: 'Total', value: tks.length },
          { label: 'Resolvidos', value: tks.filter(t => t.status === 'resolvido').length, color: 'var(--green)' },
          { label: 'Abertos', value: tks.filter(t => t.status === 'aberto').length, color: 'var(--yellow)' },
        ].map(c => (
          <div key={c.label} className="card" style={{ textAlign: 'center', padding: 16 }}>
            <div style={{ fontSize: 28, fontWeight: 700, color: c.color || 'inherit' }}>{c.value}</div>
            <div style={{ color: 'var(--text2)', fontSize: 12 }}>{c.label}</div>
          </div>
        ))}
      </div>
      {tks.length > 0 && tks.slice(0, 50).reverse().map((t, i) => (
        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--card2)', borderRadius: 8, fontSize: 14, marginBottom: 8 }}>
          <div>
            <div style={{ fontWeight: 600 }}>{t.usuario}</div>
            <div style={{ color: 'var(--text2)', fontSize: 12 }}>{t.motivo}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span style={{ padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600, background: t.status === 'resolvido' ? 'rgba(34,197,94,0.2)' : 'rgba(234,179,8,0.2)', color: t.status === 'resolvido' ? 'var(--green)' : 'var(--yellow)' }}>{t.status === 'resolvido' ? '✅' : '⏳'}</span>
            <div style={{ color: 'var(--text2)', fontSize: 11, marginTop: 4 }}>{formatDate(t.data)}</div>
          </div>
        </div>
      ))}
    </div>
  )
}

function LogsTab({ logs }) {
  return (
    <div className="card">
      <h2 style={{ marginBottom: 20 }}>Logs ({logs.length})</h2>
      {logs.length === 0 ? <p style={{ color: 'var(--text2)' }}>Nenhum log</p> : logs.map((l, i) => (
        <div key={i} style={{ display: 'flex', gap: 12, padding: '8px 12px', background: 'var(--card2)', borderRadius: 6, fontSize: 13, marginBottom: 4 }}>
          <span style={{ color: 'var(--text2)', whiteSpace: 'nowrap', fontSize: 12 }}>{formatDate(l.data)}</span>
          <span>{l.mensagem}</span>
        </div>
      ))}
    </div>
  )
}
