const axios = require('axios');
const { detectPlatform } = require('./platforms');

const REQUEST_TIMEOUT_MS = 20000;

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Accept-Language': 'pt-PT,pt;q=0.9,en;q=0.8',
};

function decodeEntities(value) {
  return String(value || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => {
      try {
        return String.fromCodePoint(parseInt(code, 16));
      } catch (error) {
        return '';
      }
    })
    .replace(/&#(\d+);/g, (_, code) => {
      try {
        return String.fromCodePoint(Number(code));
      } catch (error) {
        return '';
      }
    })
    .trim();
}

function stripTags(value) {
  return decodeEntities(
    String(value || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

// ===== YOUTUBE (feed oficial RSS por canal) =====
function channelIdFromUrl(url) {
  try {
    const match = new URL(url).pathname.match(/\/channel\/(UC[\w-]+)/);
    if (match) return match[1];
  } catch (error) {
    // ignora
  }
  return null;
}

async function resolveYouTubeChannelId(url) {
  const direct = channelIdFromUrl(url);
  if (direct) return direct;

  const response = await axios.get(url, {
    headers: {
      ...BROWSER_HEADERS,
      'Accept-Language': 'en-US,en;q=0.9',
      Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+123',
    },
    timeout: REQUEST_TIMEOUT_MS,
    maxRedirects: 5,
  });

  const html = typeof response.data === 'string' ? response.data : JSON.stringify(response.data || '');
  const patterns = [
    /"externalId":"(UC[\w-]{20,})"/,
    /"channelId":"(UC[\w-]{20,})"/,
    /<meta itemprop="identifier" content="(UC[\w-]+)"/,
    /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]+)"/,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return match[1];
  }
  return null;
}

async function checkYouTubeVideos(url) {
  const channelId = await resolveYouTubeChannelId(url);
  if (!channelId) {
    return { status: 'error', message: 'Não foi possível identificar o canal do YouTube.' };
  }

  const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(
    channelId
  )}`;

  const response = await axios.get(feedUrl, {
    headers: BROWSER_HEADERS,
    timeout: REQUEST_TIMEOUT_MS,
    responseType: 'text',
  });

  const xml = typeof response.data === 'string' ? response.data : String(response.data || '');
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((match) => match[1]);

  if (entries.length === 0) {
    return { status: 'empty', channelId, totalVideos: 0 };
  }

  const latest = entries[0];
  const videoId = (latest.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1] || '';
  const title = stripTags((latest.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
  const published = (latest.match(/<published>([^<]+)<\/published>/) || [])[1] || '';

  return {
    status: 'success',
    title,
    url: videoId ? `https://www.youtube.com/watch?v=${videoId}` : url,
    videoId,
    published,
    channelId,
    totalVideos: entries.length,
  };
}

// ===== GENÉRICO (páginas com feed RSS/Atom) =====
async function checkGenericVideos(url) {
  const page = await axios.get(url, {
    headers: BROWSER_HEADERS,
    timeout: REQUEST_TIMEOUT_MS,
    maxRedirects: 5,
  });
  const html = typeof page.data === 'string' ? page.data : JSON.stringify(page.data || '');

  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((match) => match[0]);
  const feedTag = links.find((tag) =>
    /type=["']application\/(?:rss|atom)\+xml["']/i.test(tag)
  );
  const hrefMatch = feedTag && feedTag.match(/href=["']([^"']+)["']/i);
  if (!hrefMatch) {
    return { status: 'error', message: 'Esta página não tem feed de vídeos (RSS/Atom).' };
  }

  let feedUrl;
  try {
    feedUrl = new URL(hrefMatch[1], url).toString();
  } catch (error) {
    return { status: 'error', message: 'Feed inválido na página.' };
  }

  const feedResponse = await axios.get(feedUrl, {
    headers: BROWSER_HEADERS,
    timeout: REQUEST_TIMEOUT_MS,
    responseType: 'text',
  });
  const xml = String(feedResponse.data || '');
  const entries = [...xml.matchAll(/<(entry|item)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g)].map(
    (match) => match[2]
  );

  if (entries.length === 0) {
    return { status: 'empty', feedUrl, totalVideos: 0 };
  }

  const first = entries[0];
  const title = stripTags((first.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1] || '');
  const atomLink = first.match(/<link\b[^>]*href=["']([^"']+)["']/i);
  const link = atomLink
    ? atomLink[1]
    : stripTags((first.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '');
  const published = stripTags(
    (first.match(/<(?:published|pubDate|updated)>([\s\S]*?)<\/(?:published|pubDate|updated)>/) ||
      [])[1] || ''
  );
  const videoId = stripTags(
    (first.match(/<(?:id|guid)[^>]*>([\s\S]*?)<\/(?:id|guid)>/) || [])[1] || link || title
  );

  return {
    status: 'success',
    title,
    url: link || url,
    videoId,
    published,
    feedUrl,
    totalVideos: entries.length,
  };
}

async function checkNewVideo(url) {
  const platform = detectPlatform(url);

  try {
    if (platform === 'youtube') {
      return await checkYouTubeVideos(url);
    }
    return await checkGenericVideos(url);
  } catch (error) {
    console.error(`Vídeos (${platform}):`, error.message);
    return { status: 'error', message: 'Não foi possível verificar os vídeos.' };
  }
}

module.exports = {
  checkNewVideo,
  checkYouTubeVideos,
  checkGenericVideos,
};
