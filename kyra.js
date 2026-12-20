#!/usr/bin/env node
'use strict';
// kyra — CLI para usuários da KyroCloud. Sem dependências (Node 18+).
// Usa a API pública v1 com a sua chave pessoal (kyc_...). Crie uma no painel:
// Configurações > Chaves de API. Documentação: docs/CLI.md
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const RC_PATH = path.join(os.homedir(), '.kyracloudrc');
const DEFAULT_API = 'https://privado.kyrohub.online';
const VERSION = '1.0.0';

function loadRc() { try { return JSON.parse(fs.readFileSync(RC_PATH, 'utf8')); } catch { return {}; } }
function saveRc(data) { fs.writeFileSync(RC_PATH, JSON.stringify(data, null, 2), { mode: 0o600 }); try { fs.chmodSync(RC_PATH, 0o600); } catch {} }
const rc = loadRc();
const API = String(process.env.KYRA_API_URL || rc.apiUrl || DEFAULT_API).replace(/\/+$/, '');
const KEY = process.env.KYRA_API_KEY || rc.key || '';

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const c = { dim: paint('2'), bold: paint('1'), red: paint('31'), green: paint('32'), yellow: paint('33'), cyan: paint('36') };

const HELP = `${c.bold('kyra')} — CLI da KyroCloud (v${VERSION})

${c.bold('Uso:')} kyra <comando> [argumentos] [--json]

${c.bold('Conta')}
  login [chave]               guarda sua chave de API (sem argumento, pergunta de forma oculta)
  logout                      apaga a chave guardada neste computador
  whoami                      mostra quem é você e o que a chave pode fazer
  plan                        limites e uso do seu plano

${c.bold('Apps')}
  apps                        lista seus apps
  app <app>                   detalhes do app
  start <app>                 liga          (precisa do escopo control)
  stop <app>                  desliga       (precisa do escopo control)
  restart <app>               reinicia      (precisa do escopo control)
  stats <app>                 RAM, CPU e uptime
  logs <app> [-n 100] [--error] [-f]
                              últimas linhas do log; -f acompanha ao vivo

${c.bold('Plataforma')}
  status                      saúde da KyroCloud (não precisa de chave)

<app> pode ser o id, o começo do id ou o nome do app.
${c.bold('Opções:')} --json imprime a resposta crua · --help ajuda · --version versão
${c.bold('Ambiente:')} KYRA_API_KEY, KYRA_API_URL (têm prioridade sobre ~/.kyracloudrc)`;

function die(msg, code = 1) { console.error(`${c.red('erro:')} ${msg}`); process.exit(code); }

async function request(method, route, { key = KEY, auth = true } = {}) {
  if (auth && !key) die('Você ainda não fez login. Rode "kyra login" com a chave criada no painel (Configurações > Chaves de API).');
  let res;
  try {
    res = await fetch(`${API}/api/${route.replace(/^\/+/, '')}`, {
      method,
      headers: { Accept: 'application/json', 'User-Agent': `kyra-cli/${VERSION}`, ...(auth ? { Authorization: `Bearer ${key}` } : {}) },
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) { die(`Não consegui falar com ${API}: ${e.cause?.code || e.message}`); }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || json.ok === false) {
    const code = json?.error?.code || '';
    const hint = res.status === 401 ? ' Confira a chave com "kyra login".' : res.status === 429 ? ' Espere um minuto e tente de novo.' : '';
    die(`${res.status} ${code} ${json?.error?.message || 'Falha na requisição'}.${hint}`.replace(/\.\./g, '.').trim());
  }
  return json.data !== undefined ? json.data : json;
}

const pad = (v, n) => String(v ?? '').slice(0, n).padEnd(n);
const date = (d) => (d ? new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
function table(rows, cols) {
  if (!rows.length) return console.log(c.dim('(nada por aqui)'));
  console.log(c.dim(cols.map(([h, , w]) => pad(h, w)).join('  ')));
  for (const r of rows) console.log(cols.map(([, f, w]) => pad(f(r), w)).join('  '));
}
const statusColor = (s) => ({ running: c.green, starting: c.yellow, stopping: c.yellow, error: c.red }[s] || c.dim)(s);
function uptime(sec) {
  const s = Math.floor(Number(sec) || 0);
  if (!s) return '—';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return [d && `${d}d`, h && `${h}h`, `${m}m`].filter(Boolean).join(' ');
}

// Aceita id completo, começo do id ou nome (sem diferenciar maiúsculas).
async function resolveApp(ref) {
  if (!ref) die('Diga qual app: kyra <comando> <id ou nome>');
  if (/^[a-f0-9]{24}$/i.test(ref)) return ref;
  const apps = await request('GET', 'v1/apps');
  const q = ref.toLowerCase();
  const hits = apps.filter((a) => a.id.startsWith(q) || a.name.toLowerCase() === q);
  const loose = hits.length ? hits : apps.filter((a) => a.name.toLowerCase().includes(q));
  if (loose.length === 1) return loose[0].id;
  if (!loose.length) die(`Nenhum app corresponde a "${ref}". Veja a lista com "kyra apps".`);
  die(`"${ref}" combina com mais de um app: ${loose.map((a) => a.name).join(', ')}. Use o id.`);
}

function prompt(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); else rl.output.write(''); };
    }
    rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(answer.trim()); });
  });
}

function flagValue(list, names) {
  for (const n of names) {
    const i = list.indexOf(n);
    if (i !== -1 && list[i + 1] !== undefined) return list[i + 1];
  }
  return undefined;
}

async function followLogs(id, source) {
  const seen = new Set();
  console.error(c.dim('acompanhando ao vivo — Ctrl+C para sair'));
  for (;;) {
    const lines = await request('GET', `v1/apps/${id}/logs?limit=200&source=${source}`);
    for (const l of lines) {
      const key = `${l.timestamp}|${l.type}|${l.content}`;
      if (seen.has(key)) continue;
      seen.add(key);
      printLog(l);
    }
    if (seen.size > 4000) { const keep = [...seen].slice(-2000); seen.clear(); keep.forEach((k) => seen.add(k)); }
    await new Promise((r) => setTimeout(r, 3000));
  }
}
function printLog(l) {
  if (!l.timestamp) return console.log(l.content);
  const tag = l.type === 'stderr' ? c.red(l.type) : c.dim(l.type);
  console.log(`${c.dim(`[${l.timestamp}]`)} ${tag} ${l.content}`);
}

async function main() {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const a = args.filter((x) => x !== '--json');
  const [cmd, ...r] = a;
  const out = (data, pretty) => (json ? console.log(JSON.stringify(data, null, 2)) : pretty(data));

  if (!cmd || ['help', '--help', '-h'].includes(cmd)) return console.log(HELP);
  if (['version', '--version', '-v'].includes(cmd)) return console.log(`kyra ${VERSION}`);

  switch (cmd) {
    case 'login': {
      const key = r[0] || await prompt('Cole sua chave de API (kyc_...): ', { hidden: true });
      if (!/^kyc_[a-f0-9]{48}$/.test(key)) die('Chave com formato inválido. Ela começa com kyc_ e é mostrada uma única vez ao ser criada.');
      const me = await request('GET', 'v1/me', { key });
      saveRc({ ...rc, key, ...(process.env.KYRA_API_URL ? { apiUrl: API } : {}) });
      return console.log(`${c.green('✔')} Logado como ${c.bold(me.globalName || me.username)} · plano ${me.plan} · escopos: ${me.key.scopes.join(', ')}\n${c.dim(`chave guardada em ${RC_PATH}`)}`);
    }
    case 'logout': {
      const { key, ...rest } = rc;
      if (Object.keys(rest).length) saveRc(rest); else { try { fs.unlinkSync(RC_PATH); } catch {} }
      return console.log('Chave removida deste computador. Para invalidar de vez, apague-a no painel.');
    }
    case 'whoami': return out(await request('GET', 'v1/me'), (d) => {
      console.log(`${c.bold(d.globalName || d.username)} (${d.discordId})`);
      console.log(`plano: ${d.plan}${d.planDaysLeft != null ? ` · ${d.planDaysLeft} dia(s) restantes` : ''} · conta: ${d.accountStatus}`);
      console.log(`chave: ${d.key.name} (${d.key.prefix}…) · escopos: ${d.key.scopes.join(', ')}${d.key.expiresAt ? ` · vence ${date(d.key.expiresAt)}` : ''}`);
    });
    case 'plan': return out(await request('GET', 'v1/plan'), (d) => {
      console.log(`${c.bold(`Plano ${d.plan}`)}`);
      console.log(`apps: ${d.usage.apps}/${d.limits.apps} · RAM por app: ${d.limits.ramMb} MB · disco: ${d.limits.storageMb} MB · vCPU por app: ${d.limits.vcpuPerApp}`);
      console.log(`runtimes: ${d.limits.runtimes.join(', ')}`);
    });

    case 'apps': return out(await request('GET', 'v1/apps'), (list) => table(list, [
      ['ID', (b) => b.id, 26], ['NOME', (b) => b.name, 24], ['RUNTIME', (b) => b.runtime, 8],
      ['STATUS', (b) => b.status, 9], ['RAM', (b) => `${b.ramMb}MB`, 7], ['PAPEL', (b) => b.role, 7]]));
    case 'app': {
      const id = await resolveApp(r[0]);
      return out(await request('GET', `v1/apps/${id}`), (b) => {
        console.log(`${c.bold(b.name)} (${b.id})\nstatus: ${statusColor(b.status)} · ${b.runtime} · ${b.main} · RAM ${b.ramMb}MB · cluster ${b.cluster}`);
        console.log(`reinícios: ${b.restarts} · iniciado: ${date(b.startedAt)} · última saída: ${date(b.lastExitAt)}`);
        if (b.lastError) console.log(`${c.red('último erro:')} ${b.lastError}`);
        console.log(b.github ? `github: ${b.github.repo}@${b.github.branch} · deploy: ${date(b.github.lastDeployAt)}${b.github.lastError ? ` · ${c.red(b.github.lastError)}` : ''}` : 'github: não vinculado');
      });
    }
    case 'start':
    case 'stop':
    case 'restart': {
      const id = await resolveApp(r[0]);
      return out(await request('POST', `v1/apps/${id}/${cmd}`), (d) => console.log(`${c.green('✔')} ${cmd}: ${statusColor(d.status || 'ok')}`));
    }
    case 'stats': {
      const id = await resolveApp(r[0]);
      return out(await request('GET', `v1/apps/${id}/stats`), (d) => {
        console.log(`status: ${statusColor(d.status)} · uptime: ${uptime(d.uptimeSec ?? d.uptime)}`);
        console.log(`RAM: ${d.memoryUsageMb ?? '—'}${d.ramLimitMb ? `/${d.ramLimitMb}` : ''} MB · CPU: ${d.cpuUsage ?? '—'}%${d.cpuLimit ? ` (limite ${d.cpuLimit} vCPU)` : ''} · disco: ${d.storageUsageMb ?? '—'} MB`);
      });
    }
    case 'logs': {
      const id = await resolveApp(r[0]);
      const rest = r.slice(1);
      const n = Number(flagValue(rest, ['-n', '--lines'])) > 0 ? Number(flagValue(rest, ['-n', '--lines'])) : 100;
      const source = rest.includes('--error') ? 'error' : 'combined';
      if (rest.includes('-f') || rest.includes('--follow')) return followLogs(id, source);
      return out(await request('GET', `v1/apps/${id}/logs?limit=${Math.min(n, 500)}&source=${source}`), (list) => {
        if (!list.length) return console.log(c.dim('(sem logs)'));
        list.forEach(printLog);
      });
    }

    case 'status': {
      const res = await fetch(`${API}/api/status`, { signal: AbortSignal.timeout(15000) }).then((x) => x.json()).catch((e) => die(`Não consegui falar com ${API}: ${e.message}`));
      return out(res.data || res, (d) => console.log(`banco: ${d.db === 'connected' ? c.green(d.db) : c.red(d.db)} · isolamento: ${d.isolation} · uptime: ${uptime(d.uptime)}`));
    }
    default: die(`comando desconhecido: ${cmd}. Rode "kyra --help".`);
  }
}
main().catch((e) => die(e.message));
