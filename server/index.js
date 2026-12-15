const express = require('express');
const cors = require('cors');
const axios = require('axios');
const { chromium } = require('playwright');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Banco de dados em memória
const monitors = new Map();
const notifications = [];

// ===== MONITORAMENTO TWITCH =====
async function checkTwitch(url) {
  try {
    const streamer = url.split('/').pop();
    const response = await axios.get(`https://api.twitch.tv/helix/streams?user_login=${streamer}`, {
      headers: { 'Client-ID': 'twitch_client_id' }
    });
    return response.data.data.length > 0 ? 'online' : 'offline';
  } catch (error) {
    return 'error';
  }
}

// ===== MONITORAMENTO YOUTUBE (via Playwright) =====
async function checkYouTube(url) {
  try {
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: 'networkidle' });
    
    const liveBadge = await page.$('span#thumbnail-badge');
    await browser.close();
    
    return liveBadge ? 'live' : 'offline';
  } catch (error) {
    return 'error';
  }
}

// ===== MONITORAMENTO PRODUTO (via Playwright) =====
async function checkProduct(url) {
  try {
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: 'networkidle' });
    
    const buyButton = await page.$('button:has-text("Comprar"), button:has-text("Add to Cart"), button:has-text("Adicionar ao carrinho")');
    await browser.close();
    
    return buyButton ? 'in_stock' : 'out_of_stock';
  } catch (error) {
    return 'error';
  }
}

// ===== MONITORAMENTO NOTÍCIAS (via Playwright) =====
async function checkNews(url) {
  try {
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: 'networkidle' });
    
    const titles = await page.$$eval('h1, h2, h3, .article-title', els => els.map(e => e.innerText).slice(0, 5));
    await browser.close();
    
    return { status: 'success', newsCount: titles.length, titles };
  } catch (error) {
    return { status: 'error' };
  }
}

// ===== FUNÇÃO PRINCIPAL DE MONITORAMENTO =====
async function runMonitoring() {
  console.log('🔄 Iniciando verificação...');
  
  for (const [id, monitor] of monitors) {
    try {
      let result;
      
      if (monitor.tipo === 'live') {
        if (monitor.url.includes('twitch')) {
          result = await checkTwitch(monitor.url);
        } else if (monitor.url.includes('youtube') || monitor.url.includes('youtu.be')) {
          result = await checkYouTube(monitor.url);
        } else {
          result = 'unknown';
        }
      } else if (monitor.tipo === 'product') {
        result = await checkProduct(monitor.url);
      } else if (monitor.tipo === 'news') {
        result = await checkNews(monitor.url);
      } else {
        result = 'unknown';
      }
      
      if (JSON.stringify(monitor.lastStatus) !== JSON.stringify(result)) {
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
        console.log(`🔔 Notificação: ${monitor.url} → ${result}`);
      }
      
    } catch (error) {
      console.error(`Erro ao monitorar ${monitor.url}:`, error.message);
    }
  }
}

// ===== ROTAS DA API =====
app.post('/api/add-monitor', (req, res) => {
  const { url, tipo, userId } = req.body;
  if (!url || !tipo) {
    return res.status(400).json({ error: 'URL e tipo são obrigatórios' });
  }
  
  const id = Date.now().toString();
  monitors.set(id, {
    id, url, tipo,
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

// Monitoramento a cada 5 minutos
setInterval(runMonitoring, 300000);

app.listen(PORT, () => {
  console.log(`🚀 Servidor rodando em http://localhost:${PORT}`);
});