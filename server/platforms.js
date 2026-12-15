const axios = require('axios');
const cheerio = require('cheerio');

const REQUEST_TIMEOUT_MS = 20000;

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Accept-Language': 'pt-PT,pt;q=0.9,en;q=0.8',
};

const PLATFORM_PATTERNS = [
  ['twitch', /(^|\.)twitch\.tv$/i],
  ['youtube', /(^|\.)(youtube\.com|youtu\.be)$/i],
  ['kick', /(^|\.)kick\.com$/i],
  ['trovo', /(^|\.)trovo\.live$/i],
  ['rumble', /(^|\.)rumble\.com$/i],
  ['dlive', /(^|\.)dlive\.tv$/i],
  ['nimo', /(^|\.)nimo\.tv$/i],
  ['facebook', /(^|\.)(facebook\.com|fb\.watch)$/i],
  ['tiktok', /(^|\.)tiktok\.com$/i],
  ['instagram', /(^|\.)instagram\.com$/i],
  ['onlyfans', /(^|\.)onlyfans\.com$/i],
  ['bilibili', /(^|\.)live\.bilibili\.com$/i],
  ['vk', /(^|\.)(vk\.com|vkvideo\.ru)$/i],
  ['okru', /(^|\.)ok\.ru$/i],
  ['x', /(^|\.)(x\.com|twitter\.com)$/i],
  ['afreeca', /(^|\.)(afreecatv\.com|sooplive\.co\.kr)$/i],
  ['bigo', /(^|\.)bigo\.tv$/i],
];

const LOGIN_ONLY_PLATFORMS = new Set(['onlyfans', 'instagram']);

function detectPlatform(url) {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    for (const [key, pattern] of PLATFORM_PATTERNS) {
      if (pattern.test(hostname)) return key;
    }
    return 'generic';
  } catch (error) {
    return 'generic';
  }
}

function getPathParts(url) {
  try {
    return new URL(url).pathname.split('/').filter(Boolean);
  } catch (error) {
    return [];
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

// ===== TWITCH =====
const TWITCH_CLIENT_ID = process.env.TWITCH_CLIENT_ID || 'kimne78kx3ncx6brgo4mv6wki5h1ko';

async function checkTwitch(url) {
  const parts = getPathParts(url);
  const streamer = (parts[0] || '').toLowerCase();
  if (!streamer) return 'error';

  const response = await axios.post(
    'https://gql.twitch.tv/gql',
    {
      query: 'query($login: String!) { user(login: $login) { stream { id } } }',
      variables: { login: streamer },
    },
    {
      headers: { 'Client-ID': TWITCH_CLIENT_ID, 'Content-Type': 'application/json' },
      timeout: REQUEST_TIMEOUT_MS,
    }
  );

  const user = response.data && response.data.data && response.data.data.user;
  if (!user) return 'offline';
  return user.stream ? 'live' : 'offline';
}

// ===== YOUTUBE =====
async function checkYouTube(url) {
  const html = await fetchHtml(url);

  if (/"liveBroadcastDetails"\s*:\s*\{(?:"[^"]*"\s*:\s*[^,}]+,\s*)*"isLiveNow"\s*:\s*true/i.test(html)) {
    return 'live';
  }
  if (/"isLive"\s*:\s*true/i.test(html)) {
    return 'live';
  }
  // Página de canal/vídeo em direto inclui o manifesto HLS só quando está live.
  if (/"hlsManifestUrl"\s*:\s*"https?:\/\//i.test(html)) {
    return 'live';
  }
  return 'offline';
}

// ===== KICK =====
async function checkKick(url) {
  const parts = getPathParts(url);
  const slug = (parts[0] || '').toLowerCase();
  if (!slug || ['video', 'clip', 'category'].includes(slug)) {
    return checkGeneric(url, 'kick');
  }

  const response = await axios.get(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`, {
    headers: { ...BROWSER_HEADERS, Accept: 'application/json' },
    timeout: REQUEST_TIMEOUT_MS,
  });

  const channel = response.data;
  if (!channel) return 'offline';
  return channel.livestream ? 'live' : 'offline';
}

// ===== DLIVE =====
async function checkDlive(url) {
  const parts = getPathParts(url);
  const username = (parts[0] || '').toLowerCase();
  if (!username) return 'error';

  const response = await axios.post(
    'https://graphigo.prd.dlive.tv/',
    { query: `query { user(username: "${username.replace(/"/g, '')}") { livestream { id } } }` },
    { headers: { 'Content-Type': 'application/json', ...BROWSER_HEADERS }, timeout: REQUEST_TIMEOUT_MS }
  );

  const user = response.data && response.data.data && response.data.data.user;
  if (!user) return 'offline';
  return user.livestream ? 'live' : 'offline';
}

// ===== BILIBILI =====
async function checkBilibili(url) {
  const parts = getPathParts(url);
  const roomId = parts.find((part) => /^\d+$/.test(part));
  if (!roomId) return checkGeneric(url, 'bilibili');

  const response = await axios.get(
    `https://api.live.bilibili.com/room/v1/Room/get_info?room_id=${encodeURIComponent(roomId)}`,
    {
      headers: { ...BROWSER_HEADERS, Referer: 'https://live.bilibili.com/', Accept: 'application/json' },
      timeout: REQUEST_TIMEOUT_MS,
    }
  );

  const data = response.data && response.data.data;
  if (!data) return 'offline';
  return Number(data.live_status) === 1 ? 'live' : 'offline';
}

// ===== SOOP / AFREECA =====
async function checkSoop(url) {
  const parts = getPathParts(url);

  let bjId = '';
  if (parts[0] === 'station' && parts[1]) {
    bjId = parts[1];
  } else if (parts.length === 1) {
    bjId = parts[0];
  } else if (parts.length > 1) {
    bjId = parts[parts.length - 1];
  }

  bjId = String(bjId || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (!bjId) return checkGeneric(url, 'afreeca');

  const body = new URLSearchParams({
    bj_id: bjId,
    type: 'live',
    channel: '',
    player_type: 'html5',
    stream_type: 'both',
    lang: 'ko_KR',
    quality: 'HD',
  });

  const response = await axios.post(
    'https://live.sooplive.co.kr/afreeca/player_live_api.php',
    body.toString(),
    {
      headers: {
        ...BROWSER_HEADERS,
        'Content-Type': 'application/x-www-form-urlencoded',
        Referer: `https://play.sooplive.co.kr/${bjId}`,
      },
      timeout: REQUEST_TIMEOUT_MS,
    }
  );

  const channel = response.data && response.data.CHANNEL;
  if (!channel) return 'offline';
  return Number(channel.RESULT) === 1 ? 'live' : 'offline';
}

// ===== DETEÇÃO GENÉRICA =====
const LIVE_PATTERNS = [
  /"isLive"\s*:\s*true/i,
  /"isLiveNow"\s*:\s*true/i,
  /"isLiveStream"\s*:\s*true/i,
  /"is_live_stream"\s*:\s*true/i,
  /"isLiveBroadcast"\s*:\s*true/i,
  /"liveBroadcastDetails"\s*:\s*\{[^}]*"isLiveNow"\s*:\s*true/is,
  /"broadcastStatus"\s*:\s*"live"/i,
  /"broadcast_status"\s*:\s*"live"/i,
  /"live_status"\s*:\s*1\b/,
  /"roomStatus"\s*:\s*1\b/,
  /"status"\s*:\s*"LIVE"/,
  /itemprop=["']isLiveBroadcast["']/i,
  /"@type"\s*:\s*"BroadcastEvent"/i,
  /<meta[^>]+property=["']og:type["'][^>]+content=["']video\.live["']/i,
];

const LOGIN_PATTERNS = [
  /verify you are human/i,
  /captcha/i,
  /log in to continue/i,
  /entrar para continuar/i,
  /inicia sessão para continuar/i,
  /"login_required"\s*:\s*true/i,
  /loginForm|login_form/i,
];

function hasLiveMetadata(html) {
  if (LIVE_PATTERNS.some((pattern) => pattern.test(html))) return true;

  // JSON-LD com BroadcastEvent
  const $ = cheerio.load(html);
  const jsonLd = $('script[type="application/ld+json"]')
    .map((_, element) => $(element).contents().text())
    .get()
    .join('\n');

  if (/"@type"\s*:\s*"BroadcastEvent"/i.test(jsonLd)) {
    if (/"isLiveBroadcast"\s*:\s*true/i.test(jsonLd)) return true;
    if (/"eventStatus"\s*:\s*"[^"]*EventScheduled"/i.test(jsonLd) && /live/i.test(jsonLd)) return true;
  }

  return false;
}

function looksLoginRequired(html) {
  return LOGIN_PATTERNS.some((pattern) => pattern.test(html));
}

async function checkGeneric(url, platform) {
  if (LOGIN_ONLY_PLATFORMS.has(platform)) {
    return 'login_required';
  }

  const html = await fetchHtml(url);
  if (hasLiveMetadata(html)) return 'live';

  // Facebook/TikTok bloqueiam visitantes sem sessão com frequência.
  if ((platform === 'facebook' || platform === 'tiktok') && looksLoginRequired(html)) {
    return 'login_required';
  }

  return 'offline';
}

function isLiveStatus(status) {
  return status === 'live' || status === 'online';
}

async function checkLive(url) {
  const platform = detectPlatform(url);

  try {
    switch (platform) {
      case 'twitch':
        return await checkTwitch(url);
      case 'youtube':
        return await checkYouTube(url);
      case 'kick':
        return await checkKick(url);
      case 'dlive':
        return await checkDlive(url);
      case 'bilibili':
        return await checkBilibili(url);
      case 'afreeca':
        return await checkSoop(url);
      default:
        return await checkGeneric(url, platform);
    }
  } catch (error) {
    // Se o adaptador falhar (API bloqueada, mudança de HTML...), tenta a deteção genérica.
    try {
      return await checkGeneric(url, platform);
    } catch (fallbackError) {
      console.error(`Live (${platform}):`, error.message);
      return 'error';
    }
  }
}

module.exports = {
  checkLive,
  detectPlatform,
  isLiveStatus,
};
