// api/groq-chat.ts
// Vercel Edge Function — proxy seguro para o chat do Groq.
//
// A chave fica SOMENTE no servidor (GROQ_API_KEY). Antes o navegador usava a
// VITE_GROQ_API_KEY, que o Vite grava no JavaScript público — qualquer um lia.

export const config = { runtime: 'edge' };

declare const process: { env: { [key: string]: string | undefined } };

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const apiKey = process.env.GROQ_API_KEY || process.env.VITE_GROQ_API_KEY;
  if (!apiKey) {
    return json({ error: 'GROQ_API_KEY não configurada na Vercel (Settings → Environment Variables).' }, 501);
  }

  try {
    const body = await req.text();
    const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body,
    });
    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  } catch (err: unknown) {
    return json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
}

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}
