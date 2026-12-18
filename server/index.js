const express = require('express');
const cors = require('cors');
const axios = require('axios');
const cheerio = require('cheerio');
const { checkLive, detectPlatform, isLiveStatus } = require('./platforms');
const { checkNewVideo } = require('./videos');
const history = require('./history');

const app = express();
const PORT = process.env.PORT || 3000;
const CHECK_INTERVAL_MS = Number(process.env.CHECK_INTERVAL_MS) || 60000;
const REQUEST_TIMEOUT_MS = 20000;

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Accept-Language': 'pt-PT,pt;q=0.9,en;q=0.8',
};

app.use(cors());
app.use(express.json());

// Banco de dados em memória
const monitors = new Map();
const notifications = [];
let nextNotificationId = 1;
let isChecking = false;

// Playwright é opcional: se o browser não estiver instalado (ex.: no Render),
// o servidor usa automaticamente o fallback axios + cheerio.
let chromium = null;
try {
  ({ chromium } = require('playwright'));
} catch (error) {
  console.warn('Playwright indisponível — a usar fallback HTTP (axios + cheerio).');
}

async function withBrowserPage(url, handler) {
  if (!chromium) throw new Error('Playwright indisponível');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ userAgent: BROWSER_HEADERS['User-Agent'] });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: REQUEST_TIMEOUT_MS });
    return await handler(page);
  } finally {
    await browser.close().catch(() => {});
  }
}

async function fetchHtml(url) {
  const response = await axios.get(url, {
    headers: BROWSER_HEADERS,
    timeout: REQUEST_TIMEOUT_MS,
    maxRedirects: 5,
  });
  return typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
}

// ===== MONITORAMENTO PRODUTO / ANÚNCIO =====
const BUY_PATTERN =
  /add to cart|adicionar ao carrinho|comprar|buy now|comprar agora|in stock|em stock|dispon[ií]vel/i;
const OUT_OF_STOCK_PATTERN = /esgotado|out of stock|indispon[ií]vel|unavailable|sem stock/i;

async function checkProduct(url) {
  try {
    try {
      return await withBrowserPage(url, async (page) => {
        const buyButton = await page.$(
          'button:has-text("Comprar"), button:has-text("Add to Cart"), button:has-text("Adicionar ao carrinho"), button:has-text("Buy now")'
        );
        return buyButton ? 'in_stock' : 'out_of_stock';
      });
    } catch (browserError) {
      const html = await fetchHtml(url);
      const $ = cheerio.load(html);
      $('script, style, noscript').remove();
      const text = $('body').text().replace(/\s+/g, ' ').trim();
      if (OUT_OF_STOCK_PATTERN.test(text) && !/add to cart|adicionar ao carrinho|comprar agora/i.test(text)) {
        return 'out_of_stock';
      }
      const clickable = $('button, a, [role="button"]')
        .filter((_, el) => BUY_PATTERN.test($(el).text()))
        .length;
      return clickable > 0 ? 'in_stock' : 'out_of_stock';
    }
  } catch (error) {
    console.error('Produto:', error.message);
    return 'error';
  }
}

// ===== MONITORAMENTO NOTÍCIAS =====
const NEWS_TITLE_SELECTOR =
  'h1, h2, h3, .article-title, .headline, .headline a, .titleline > a, .story-title, [class*="article-title"], [class*="headline"]';

function extractTitles($, selector) {
  const titles = [];
  $(selector).each((_, el) => {
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    if (text && text.length > 8 && text.length < 220 && !titles.includes(text)) {
      titles.push(text);
    }
  });
  return titles.slice(0, 5);
}

async function checkNews(url) {
  try {
    try {
      return await withBrowserPage(url, async (page) => {
        const titles = await page.$$eval(NEWS_TITLE_SELECTOR, (els) =>
          els
            .map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim())
            .filter((text) => text.length > 8 && text.length < 220)
            .filter((text, index, list) => list.indexOf(text) === index)
            .slice(0, 5)
        );
        return { status: 'success', newsCount: titles.length, titles };
      });
    } catch (browserError) {
      const html = await fetchHtml(url);
      const $ = cheerio.load(html);
      $('script, style, noscript, nav, footer, header').remove();
      const titles = extractTitles($, NEWS_TITLE_SELECTOR);
      return { status: 'success', newsCount: titles.length, titles };
    }
  } catch (error) {
    console.error('Notícias:', error.message);
    return { status: 'error' };
  }
}

// ===== FUNÇÃO PRINCIPAL DE MONITORAMENTO =====
async function checkMonitor(id, monitor) {
  let result;

  if (monitor.tipo === 'live') {
    result = await checkLive(monitor.url);
  } else if (monitor.tipo === 'video') {
    result = await checkNewVideo(monitor.url);
  } else if (monitor.tipo === 'product') {
    result = await checkProduct(monitor.url);
  } else if (monitor.tipo === 'news') {
    result = await checkNews(monitor.url);
  } else {
    result = 'unknown';
  }

  if (monitor.tipo === 'live') {
    if (isLiveStatus(result)) {
      history.startSession(monitor, monitor.platform || detectPlatform(monitor.url));
    } else if (result === 'offline' || result === 'unknown' || result === 'login_required') {
      history.endSession(monitor);
    } else if (result === 'error') {
      history.touchOpenSession(monitor.id);
    }
  }

  const changed = JSON.stringify(monitor.lastStatus) !== JSON.stringify(result);
  monitor.lastStatus = result;
  monitor.lastCheck = new Date();

  if (changed) {
    notifications.push({
      id: nextNotificationId++,
      monitorId: id,
      url: monitor.url,
      tipo: monitor.tipo,
      novoStatus: result,
      timestamp: new Date().toISOString(),
      userId: monitor.userId,
    });

    if (notifications.length > 200) {
      notifications.splice(0, notifications.length - 200);
    }

    if (result && typeof result === 'object') {
      const detail = result.title || result.status || 'object';
      console.log(`🔔 Notificação: ${monitor.url} (${monitor.tipo}) → ${detail}`);
    } else {
      console.log(`🔔 Notificação: ${monitor.url} (${monitor.tipo}) → ${result}`);
    }
  }

  return result;
}

async function runMonitoring() {
  if (isChecking || monitors.size === 0) return;

  isChecking = true;
  console.log(`🔄 A verificar ${monitors.size} monitor(es)...`);

  try {
    for (const [id, monitor] of monitors) {
      try {
        await checkMonitor(id, monitor);
      } catch (error) {
        console.error(`Erro ao monitorar ${monitor.url}:`, error.message);
      }
    }
  } finally {
    isChecking = false;
  }
}

function historySummary(sessions) {
  const liveNow = sessions.filter((session) => !session.endedAt).length;
  const totalSeconds = sessions.reduce((total, session) => {
    if (typeof session.durationSeconds === 'number') return total + session.durationSeconds;
    if (!session.endedAt) {
      return total + Math.max(0, Math.round((Date.now() - new Date(session.startedAt).getTime()) / 1000));
    }
    return total;
  }, 0);

  return { totalSessions: sessions.length, totalSeconds, liveNow };
}

// ===== ROTAS DA API =====
app.get('/', (req, res) => {
  const sessions = history.listSessions({ limit: 300 });
  res.json({
    status: 'ok',
    service: 'MonitorApp Server',
    monitors: monitors.size,
    notifications: notifications.length,
    historySessions: sessions.length,
    liveNow: sessions.filter((session) => !session.endedAt).length,
    intervalSeconds: Math.round(CHECK_INTERVAL_MS / 1000),
  });
});

app.post('/api/add-monitor', (req, res) => {
  const { url, tipo, userId } = req.body || {};

  if (!url || !tipo) {
    return res.status(400).json({ error: 'URL e tipo são obrigatórios' });
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch (error) {
    return res.status(400).json({ error: 'URL inválida' });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return res.status(400).json({ error: 'A URL tem de começar por http:// ou https://' });
  }

  const allowedTypes = ['live', 'video', 'product', 'news'];
  if (!allowedTypes.includes(tipo)) {
    return res.status(400).json({ error: 'Tipo inválido. Usa: live, video, product ou news.' });
  }

  const id = Date.now().toString();
  const monitor = {
    id,
    url,
    tipo,
    platform: detectPlatform(url),
    userId: userId || 'default',
    criadoEm: new Date(),
    lastStatus: null,
    lastCheck: null,
  };
  monitors.set(id, monitor);

  res.json({ message: 'Monitor adicionado!', monitorId: id, platform: monitor.platform });

  setTimeout(() => {
    checkMonitor(id, monitor).catch((error) => console.error('Primeira verificação:', error.message));
  }, 100);
});

app.get('/api/monitors', (req, res) => {
  res.json({ monitors: Array.from(monitors.values()) });
});

app.get('/api/notifications', (req, res) => {
  res.json({ notifications: notifications.slice(-50) });
});

app.get('/api/history', (req, res) => {
  const monitorId = req.query.monitorId ? String(req.query.monitorId) : undefined;
  const limit = req.query.limit ? Number(req.query.limit) : 100;
  const sessions = history.listSessions({ monitorId, limit });

  res.json({ sessions, summary: historySummary(sessions) });
});

app.get('/api/monitors/:id/history', (req, res) => {
  const { id } = req.params;
  if (!monitors.has(id)) {
    return res.status(404).json({ error: 'Monitor não encontrado' });
  }

  const sessions = history.listSessions({ monitorId: id, limit: 200 });
  res.json({ sessions, summary: historySummary(sessions) });
});

app.delete('/api/history/:id', (req, res) => {
  const deleted = history.deleteSession(req.params.id);
  if (!deleted) {
    return res.status(404).json({ error: 'Sessão não encontrada' });
  }
  res.json({ message: 'Sessão apagada', deleted });
});

app.delete('/api/history', (req, res) => {
  const monitorId = req.query.monitorId ? String(req.query.monitorId) : undefined;
  const deleted = history.clearSessions({ monitorId });
  res.json({ message: 'Histórico limpo', deleted });
});

app.delete('/api/monitor/:id', (req, res) => {
  const { id } = req.params;
  const monitor = monitors.get(id);

  if (monitor) {
    history.endSession(monitor);
    monitors.delete(id);

    for (let i = notifications.length - 1; i >= 0; i--) {
      if (notifications[i].monitorId === id) notifications.splice(i, 1);
    }

    res.json({ message: 'Monitor removido' });
  } else {
    res.status(404).json({ error: 'Monitor não encontrado' });
  }
});

// Verificação periódica (e uma logo ao arrancar)
setInterval(runMonitoring, CHECK_INTERVAL_MS);

app.listen(PORT, () => {
  console.log(`🚀 Servidor rodando em http://localhost:${PORT}`);
  runMonitoring();
});
