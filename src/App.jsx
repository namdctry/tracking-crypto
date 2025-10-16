import React, { useEffect, useState } from 'react'
import { Table, Input, Typography, Space, Image, Layout, Row, Col, Button } from 'antd'
import { ThunderboltOutlined, SearchOutlined, GithubOutlined } from '@ant-design/icons'
import 'antd/dist/reset.css'
import './App.css'

function useMockRealtime(initial = 100, variance = 3, interval = 1500) {
  const [value, setValue] = useState(initial)
  useEffect(() => {
    const id = setInterval(() => {
      setValue(v => {
        const delta = (Math.random() - 0.5) * variance * 2
        const next = Math.max(0, +(v + delta).toFixed(2))
        return next
      })
    }, interval)
    return () => clearInterval(id)
  }, [variance, interval])
  return [value, setValue]
}

function Sparkline({ history }) {
  const data = history.map((v, i) => ({ x: i, y: v }))
  return (
    <ResponsiveContainer width="100%" height={60}>
      <AreaChart data={data}>
        <defs>
          <linearGradient id="color" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#8884d8" stopOpacity={0.8} />
            <stop offset="95%" stopColor="#8884d8" stopOpacity={0.05} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey="y" stroke="#8884d8" fill="url(#color)" />
      </AreaChart>
    </ResponsiveContainer>
  )
}

function DataCard({ title, unit, value, history, color = '#22c55e' }) {
  return (
    <div className="card">
      <div className="card-head">
        <div className="card-title">{title}</div>
        <div className="card-value" style={{ color }}>
          {value} {unit}
        </div>
      </div>
      <div className="card-body">
        <Sparkline history={history} />
      </div>
    </div>
  )
}

export default function App() {
  const [coins, setCoins] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")

  useEffect(() => {
    let isMounted = true
    const fetchCoins = async () => {
      setLoading(true)
      try {
        const res = await fetch(
          'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=50&page=1&sparkline=false&price_change_percentage=24h'
        )
        const data = await res.json()
        if (isMounted) setCoins(data)
      } catch (e) {
        // ignore error
      }
      setLoading(false)
    }
    fetchCoins()
    const id = setInterval(fetchCoins, 40000)
    return () => { isMounted = false; clearInterval(id) }
  }, [])

  // WebSocket: Binance all-mini-ticker stream for realtime prices
  useEffect(() => {
    let ws
    let stopped = false

    const startWS = () => {
      try {
        ws = new WebSocket('wss://stream.binance.com:9443/ws/!miniTicker@arr')

        ws.onopen = () => {
          // console.log('Binance WS connected')
        }

        ws.onmessage = (evt) => {
          try {
            const payload = JSON.parse(evt.data)
            // payload can be an array of miniTicker objects or a single object
            const items = Array.isArray(payload) ? payload : (payload.data && Array.isArray(payload.data) ? payload.data : [payload])
            if (!items || items.length === 0) return

            // Build a quick map from symbol -> { last, open, pct }
            const updates = {}
            for (const it of items) {
              // Binance miniTicker fields: e, E, s, c(last), o(open), h, l, v, q
              const sym = it.s // e.g. BTCUSDT
              const last = it.c ? Number(it.c) : undefined
              const open = it.o ? Number(it.o) : undefined
              const pct = (open && last) ? ((last - open) / open) * 100 : undefined
              updates[sym] = { last, pct, time: it.E }
            }

            // Merge into coins state
            setCoins(prev => {
              if (!prev || prev.length === 0) return prev
              return prev.map(c => {
                const base = c.symbol ? c.symbol.toUpperCase() : '' // e.g. BTC
                // try common quote suffixes
                const candidates = [base + 'USDT', base + 'BUSD', base + 'USDC', base + 'USD', base]
                let found = null
                for (const cand of candidates) {
                  if (updates[cand]) { found = updates[cand]; break }
                }
                if (found && found.last !== undefined) {
                  return { ...c, current_price: found.last, price_change_percentage_24h: found.pct }
                }
                return c
              })
            })
          } catch (err) {
            // ignore parse errors
          }
        }

        ws.onclose = () => {
          if (stopped) return
          // reconnect after short delay
          setTimeout(() => startWS(), 2000)
        }

        ws.onerror = () => {
          if (ws) ws.close()
        }
      } catch (err) {
        // ignore
      }
    }

    startWS()

    return () => { stopped = true; if (ws) ws.close() }
  }, [])

  const filteredCoins = coins.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.symbol.toLowerCase().includes(search.toLowerCase())
  )

  const columns = [
    {
      title: '#',
      dataIndex: 'market_cap_rank',
      width: 60,
      align: 'center',
      render: v => <span style={{ fontWeight: 500 }}>{v}</span>
    },
    {
      title: 'Coin',
      dataIndex: 'name',
      render: (_, record) => (
        <Space>
          <Image src={record.image} alt={record.symbol} width={28} height={28} preview={false} style={{ borderRadius: '50%' }} />
          <span style={{ fontWeight: 500 }}>{record.name}</span>
          <span style={{ color: '#888', textTransform: 'uppercase', fontSize: 13 }}>{record.symbol}</span>
        </Space>
      )
    },
    {
      title: 'Price',
      dataIndex: 'current_price',
      align: 'right',
      render: v => <span style={{ fontWeight: 500 }}>${v.toLocaleString()}</span>
    },
    {
      title: '24h %',
      dataIndex: 'price_change_percentage_24h',
      align: 'right',
      render: v => <span style={{ color: v >= 0 ? '#22c55e' : '#ef4444' }}>{v?.toFixed(2)}%</span>
    },
    {
      title: 'Market Cap',
      dataIndex: 'market_cap',
      align: 'right',
      render: v => `$${v.toLocaleString()}`
    },
    {
      title: 'Volume',
      dataIndex: 'total_volume',
      align: 'right',
      render: v => `$${v.toLocaleString()}`
    }
  ]

  return (
    <Layout style={{ minHeight: '100vh', background: 'linear-gradient(135deg, #0f2027 0%, #2c5364 100%)' }}>
      <Layout.Header style={{ background: 'transparent', padding: 0 }}>
        <Row align="middle" justify="space-between" style={{ maxWidth: 1200, margin: '0 auto', padding: '16px 0' }}>
          <Col>
            <Space size={8}>
              <ThunderboltOutlined style={{ fontSize: 32, color: '#7dd3fc' }} />
              <Typography.Title level={3} style={{ color: '#fff', margin: 0, letterSpacing: 1 }}>CryptoBoard</Typography.Title>
            </Space>
          </Col>
          <Col>
            <Button type="link" href="https://www.coingecko.com/" target="_blank" icon={<GithubOutlined />} style={{ color: '#7dd3fc', fontWeight: 500 }}>CoinGecko</Button>
          </Col>
        </Row>
      </Layout.Header>
      <Layout.Content style={{ maxWidth: 1200, margin: '0 auto', width: '100%' }}>
        <div className="hero">
          <div className="glass" style={{ display: 'inline-block', padding: '36px 48px 32px 48px', marginBottom: 24 }}>
            <div className="hero-title">🚀 Real-time Crypto Market</div>
            <div className="hero-desc">Track top cryptocurrencies, prices, market cap and more.<br /> Powered by CoinGecko API.</div>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 28 }}>
          <Input
            prefix={<SearchOutlined style={{ color: '#7dd3fc' }} />}
            placeholder="Search coin..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ width: 360, background: 'rgba(30,41,59,0.92)', color: '#fff', borderRadius: 12, border: '1.5px solid #7dd3fc22', fontSize: 18, boxShadow: '0 2px 8px #7dd3fc11' }}
            size="large"
            allowClear
          />
        </div>
        <div className="glass" style={{ padding: 24, marginBottom: 32 }}>
          <Table
            columns={columns}
            dataSource={filteredCoins}
            loading={loading}
            rowKey="id"
            pagination={{ pageSize: 20 }}
            bordered
            size="middle"
            style={{ background: 'transparent', borderRadius: 24 }}
          />
        </div>
      </Layout.Content>
      <Layout.Footer style={{ background: 'transparent', textAlign: 'center', color: '#b6c6e3', fontSize: 15, marginTop: 32 }}>
        Data from <a href="https://www.coingecko.com/" target="_blank" rel="noopener noreferrer" style={{ color: '#7dd3fc' }}>CoinGecko.com</a> &copy; {new Date().getFullYear()}
      </Layout.Footer>
    </Layout>
  )
}
