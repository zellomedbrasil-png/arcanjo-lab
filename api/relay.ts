// api/relay.ts
// Vercel Edge Function — ponte do pareamento celular ↔ computador pelo próprio site.
//
// O pareamento usa o ntfy.sh (relay público). Chamado direto do navegador, ele
// falha quando a rede da clínica bloqueia o ntfy.sh ou quando o endereço de
// internet da clínica estoura o limite diário de mensagens do relay (429). Por
// aqui, o navegador só fala com arcanjo-lab.vercel.app e quem fala com o ntfy.sh
// é o servidor da Vercel — outro endereço, fora do limite da clínica.
//
//   GET  /api/relay?room=123456  → stream SSE das mensagens da sala
//   POST /api/relay?room=123456  → publica uma mensagem na sala

export const config = { runtime: 'edge' };

const NTFY = 'https://ntfy.sh/arcanjo-lab-room-';

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const room = (url.searchParams.get('room') || '').trim().toLowerCase();
  if (!/^[a-z0-9-]{3,40}$/.test(room)) {
    return new Response('sala inválida', { status: 400 });
  }
  const topic = `${NTFY}${room}`;

  try {
    if (req.method === 'POST') {
      const body = await req.text();
      if (body.length > 200_000) return new Response('mensagem grande demais', { status: 413 });
      const upstream = await fetch(topic, { method: 'POST', body });
      return new Response(null, { status: upstream.ok ? 204 : upstream.status, headers: { 'cache-control': 'no-store' } });
    }

    if (req.method === 'GET') {
      // Repassa o Last-Event-ID para o ntfy.sh reenviar o que chegou durante
      // uma reconexão do EventSource — nada se perde entre um stream e outro.
      const headers: Record<string, string> = {};
      const lastId = req.headers.get('last-event-id');
      if (lastId) headers['Last-Event-ID'] = lastId;
      const upstream = await fetch(`${topic}/sse`, { headers, signal: req.signal });
      if (!upstream.ok || !upstream.body) {
        return new Response('relay indisponível', { status: upstream.status || 502 });
      }
      return new Response(upstream.body, {
        headers: {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          'x-accel-buffering': 'no',
        },
      });
    }

    return new Response('Method not allowed', { status: 405 });
  } catch (err: unknown) {
    return new Response(err instanceof Error ? err.message : 'erro', { status: 502 });
  }
}
