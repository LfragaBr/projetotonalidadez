import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_REDIRECTS = 3;
const AUDIO_EXTENSIONS = /\.(mp3|wav|ogg|m4a|aac|flac|opus)(?:$|\?)/i;
const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "music.youtube.com"]);

type Validation = { ok: true; url: URL } | { ok: false; response: NextResponse };

function isPublicIPv4(address: string): boolean {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)));
}

function isPublicAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return isPublicIPv4(address);
  if (version === 6) {
    const normalized = address.toLowerCase();
    if (normalized.startsWith("::ffff:")) return isPublicIPv4(normalized.slice(7));
    return normalized !== "::" && normalized !== "::1" &&
      !normalized.startsWith("fc") && !normalized.startsWith("fd") &&
      !normalized.startsWith("fe8") && !normalized.startsWith("fe9") &&
      !normalized.startsWith("fea") && !normalized.startsWith("feb") &&
      !normalized.startsWith("ff") && !normalized.startsWith("2001:db8:");
  }
  return false;
}

async function validateUrl(raw: string): Promise<Validation> {
  let url: URL;
  try { url = new URL(raw); } catch {
    return { ok: false, response: NextResponse.json({ error: "Informe uma URL válida." }, { status: 400 }) };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, response: NextResponse.json({ error: "Somente URLs HTTP e HTTPS são aceitas." }, { status: 400 }) };
  }
  if (url.username || url.password || !url.hostname) {
    return { ok: false, response: NextResponse.json({ error: "URL com credenciais ou host inválido não é permitida." }, { status: 400 }) };
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    return { ok: false, response: NextResponse.json({ error: "Endereço de rede local não permitido." }, { status: 403 }) };
  }
  if (YOUTUBE_HOSTS.has(host)) {
    return { ok: false, response: NextResponse.json({
      error: "A extração direta de áudio do YouTube não está habilitada neste servidor.",
      code: "YOUTUBE_EXTRACTION_UNAVAILABLE",
      guidance: "Links do YouTube são reproduzidos pelo player oficial oculto na interface. Use a opção Carregar e Analisar YouTube e compartilhe o áudio desta guia quando o navegador solicitar. Este proxy aceita apenas URLs diretas de arquivos de áudio."
    }, { status: 422 }) };
  }
  try {
    const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true });
    if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) {
      return { ok: false, response: NextResponse.json({ error: "O host informado não é público ou não pôde ser validado." }, { status: 403 }) };
    }
  } catch {
    return { ok: false, response: NextResponse.json({ error: "Não foi possível resolver o host da URL." }, { status: 400 }) };
  }
  return { ok: true, url };
}

function corsHeaders(): Headers {
  return new Headers({
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Range",
    "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges, Content-Type",
    "Vary": "Origin"
  });
}

export async function OPTIONS(): Promise<NextResponse> {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400, headers: corsHeaders() });
  }
  if (!body || typeof body !== "object" || !("url" in body) || typeof body.url !== "string") {
    return NextResponse.json({ error: "O campo 'url' é obrigatório e deve ser texto." }, { status: 400, headers: corsHeaders() });
  }
  const validation = await validateUrl(body.url);
  if (!validation.ok) return validation.response;
  return NextResponse.json({
    streamUrl: `/api/extract-audio?url=${encodeURIComponent(validation.url.toString())}`,
    sourceType: "direct-audio",
    corsEnabled: true
  }, { headers: corsHeaders() });
}

export async function GET(request: NextRequest): Promise<Response> {
  const raw = request.nextUrl.searchParams.get("url");
  if (!raw) return NextResponse.json({ error: "Parâmetro 'url' obrigatório." }, { status: 400, headers: corsHeaders() });
  let target = raw;
  let upstream: Response | null = null;
  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect++) {
    const validation = await validateUrl(target);
    if (!validation.ok) return validation.response;
    const headers = new Headers();
    const range = request.headers.get("range");
    if (range) headers.set("Range", range);
    try {
      upstream = await fetch(validation.url, {
        method: "GET",
        headers,
        redirect: "manual",
        signal: request.signal,
        cache: "no-store"
      });
    } catch {
      return NextResponse.json({ error: "Falha ao conectar à origem do áudio." }, { status: 502, headers: corsHeaders() });
    }
    if ([301, 302, 303, 307, 308].includes(upstream.status)) {
      const location = upstream.headers.get("location");
      if (!location || redirect === MAX_REDIRECTS) {
        return NextResponse.json({ error: "A origem excedeu o limite de redirecionamentos." }, { status: 502, headers: corsHeaders() });
      }
      target = new URL(location, validation.url).toString();
      continue;
    }
    break;
  }
  if (!upstream) return NextResponse.json({ error: "Não foi possível obter o áudio." }, { status: 502, headers: corsHeaders() });
  if (!upstream.ok && upstream.status !== 206) {
    return NextResponse.json({ error: `A origem respondeu com HTTP ${upstream.status}.` }, { status: 502, headers: corsHeaders() });
  }
  const contentType = upstream.headers.get("content-type") ?? "application/octet-stream";
  if (!contentType.toLowerCase().startsWith("audio/") && !AUDIO_EXTENSIONS.test(new URL(target).pathname)) {
    return NextResponse.json({ error: "A URL não parece apontar para um arquivo de áudio compatível." }, { status: 415, headers: corsHeaders() });
  }
  const responseHeaders = corsHeaders();
  responseHeaders.set("Content-Type", contentType);
  responseHeaders.set("Cache-Control", "no-store");
  for (const name of ["content-length", "content-range", "accept-ranges"]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}
