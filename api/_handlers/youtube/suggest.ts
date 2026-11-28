import type { IncomingMessage, ServerResponse } from 'http';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const q = url.searchParams.get('q') || '';

  res.setHeader('Content-Type', 'application/json');

  if (!q.trim()) {
    res.statusCode = 200;
    res.end(JSON.stringify({ suggestions: [] }));
    return;
  }

  try {
    const suggestRes = await fetch(
      `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(q.trim())}`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
      }
    );

    if (suggestRes.ok) {
      const data = await suggestRes.json();
      const suggestions: string[] = Array.isArray(data[1]) ? data[1] : [];
      res.statusCode = 200;
      res.end(JSON.stringify({ suggestions: suggestions.slice(0, 8) }));
      return;
    }

    res.statusCode = 200;
    res.end(JSON.stringify({ suggestions: [] }));
  } catch {
    res.statusCode = 200;
    res.end(JSON.stringify({ suggestions: [] }));
  }
}

