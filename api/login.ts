// api/login.ts
// Vercel Edge Function — confere a senha de acesso NO SERVIDOR.
//
// Antes a senha ficava escrita no JavaScript público do site (qualquer um a lia
// pelo navegador). Agora o navegador só envia o que foi digitado e recebe sim/não.
//
// Configure APP_PASSWORD na Vercel (Settings → Environment Variables) com uma
// senha NOVA. Enquanto ela não existir, vale a senha antiga, conferida pelo hash
// abaixo (o repositório é público, então troque a senha assim que puder).

export const config = { runtime: 'edge' };

declare const process: { env: { [key: string]: string | undefined } };

// SHA-256 da senha antiga — só usado se APP_PASSWORD não estiver configurada.
const LEGACY_HASH = 'aa5d8c0e1f7c4b60586c1d45d7f7f5a6beb301181f6fb7de4408106011ef8d0b';

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ ok: false }, 405);
  let password: string;
  try {
    const body = (await req.json()) as { password?: unknown };
    password = typeof body.password === 'string' ? body.password.trim() : '';
  } catch {
    return json({ ok: false }, 400);
  }
  if (!password) return json({ ok: false }, 400);

  const configured = (process.env.APP_PASSWORD || '').trim();
  const ok = configured
    ? safeEqual(await sha256(password), await sha256(configured))
    : safeEqual(await sha256(password), LEGACY_HASH);

  // Pequena espera em erro: atrasa tentativas de adivinhar a senha.
  if (!ok) await new Promise((r) => setTimeout(r, 700));
  return json({ ok }, ok ? 200 : 401);
}

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}
