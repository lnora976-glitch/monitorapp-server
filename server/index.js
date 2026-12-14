const express = require('express');
const cors = require('cors');
const app = express();
const PORT = 3000;

// Adicionar CORS e leitura de JSON
app.use(cors());
app.use(express.json());

// Banco de dados em memória
const monitors = new Map();
const notifications = [];

// ===== FUNÇÕES DE MONITORAMENTO =====

async function checkLiveStatus(url) {
  return 'checking';
}

async function checkProductStock(url) {
  return 'checking';
}

async function checkNews(siteUrl) {
  return { status: 'success', newsCount: 0 };
}

async function runMonitoring() {
  console.log('🔄 Iniciando verificação...');
  for (const [id, monitor] of monitors) {
    let result;
    switch (monitor.tipo) {
      case 'live':
        result = await checkLiveStatus(monitor.url);
        break;
      case 'product':
        result = await checkProductStock(monitor.url);
        break;
      case 'news':
        result = await checkNews(monitor.url);
        break;
      default:
        result = 'unknown';
    }
    if (monitor.lastStatus !== result) {
      notifications.push({
        id: Date.now(),
        monitorId: id,
        url: monitor.url,
        tipo: monitor.tipo,
        novoStatus: result,
        timestamp: new Date().toISOString(),
        userId: monitor.userId
      });
      monitor.lastStatus = result;
      monitor.lastCheck = new Date();
    }
  }
}

// ===== ROTAS DA API =====

app.post('/api/add-monitor', (req, res) => {
  console.log('Recebido:', req.body);
  const { url, tipo, userId } = req.body;
  
  if (!url || !tipo) {
    return res.status(400).json({ error: 'URL e tipo são obrigatórios' });
  }
  
  const id = Date.now().toString();
  monitors.set(id, {
    id,
    url,
    tipo,
    userId: userId || 'default',
    criadoEm: new Date(),
    lastStatus: null,
    lastCheck: null
  });
  
  res.json({ message: 'Monitor adicionado!', monitorId: id });
});

app.get('/api/monitors', (req, res) => {
  res.json({ monitors: Array.from(monitors.values()) });
});

app.get('/api/notifications', (req, res) => {
  res.json({ notifications: notifications.slice(-50) });
});

app.delete('/api/monitor/:id', (req, res) => {
  const { id } = req.params;
  if (monitors.has(id)) {
    monitors.delete(id);
    res.json({ message: 'Monitor removido' });
  } else {
    res.status(404).json({ error: 'Monitor não encontrado' });
  }
});

// ===== INICIAR =====
setInterval(runMonitoring, 300000);

app.listen(PORT, () => {
  console.log(`🚀 Servidor rodando em http://localhost:${PORT}`);
});