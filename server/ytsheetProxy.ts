import type { Request, Response } from 'express';

export async function ytsheetProxyHandler(req: Request, res: Response): Promise<void> {
  const urlParam = String(req.query.url ?? '');
  if (!urlParam) {
    res.status(400).json({ error: 'url が必要です' });
    return;
  }

  let target: URL;
  try {
    target = new URL(urlParam);
  } catch {
    res.status(400).json({ error: 'URLが不正です' });
    return;
  }

  if (!/^https?:$/.test(target.protocol)) {
    res.status(400).json({ error: 'http(s) のみ対応しています' });
    return;
  }

  // Append mode=json if missing
  if (!target.searchParams.has('mode')) {
    target.searchParams.set('mode', 'json');
  }

  try {
    const response = await fetch(target.toString(), {
      headers: { Accept: 'application/json, text/javascript, */*' },
      signal: AbortSignal.timeout(10000),
    });
    const text = await response.text();
    // JSONP callback wrapper: callback({...})
    const jsonp = text.match(/^[^(]+\((\{[\s\S]*\})\)\s*;?\s*$/);
    const body = jsonp ? jsonp[1] : text.trim();
    if (!body.startsWith('{')) {
      res.status(502).json({ error: 'JSONを取得できませんでした' });
      return;
    }
    res.type('application/json').send(body);
  } catch (err) {
    console.error('ytsheet proxy error', err);
    res.status(502).json({ error: 'ゆとシートの取得に失敗しました' });
  }
}
