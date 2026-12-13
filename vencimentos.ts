// Alertas automáticos de vencimento (Etapas 9/10). Chamado pelo pg_cron via pg_net com o segredo do Vault.
// Deduplicação: unique(lote_id, faixa, chave). Silêncio dos abastecedores e reenvio: tabela push_fila.
// Etapa 28: lotes do Depósito (loja_id 'dep') avisam só os admins, sem texto de rotina, e não entram no resumo das lojas.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
webpush.setVapidDetails('mailto:admin@marketpages.com', Deno.env.get('VAPID_PUBLIC')!, Deno.env.get('VAPID_PRIVATE')!);
const TZ = 'America/Sao_Paulo', DAY = 864e5, MAXI = 6, MAXT = 3;
const partsSP = (d = new Date()) => { const o: Record<string, string> = {}; new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).forEach((p) => o[p.type] = p.value); return o; };
const hojeSP = () => { const p = partsSP(); return p.year + '-' + p.month + '-' + p.day; };
const minSP = () => { const p = partsSP(); return +p.hour * 60 + +p.minute; };
const hm = (s: string, d: number) => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : d; };
const dn = (s: string) => { const p = s.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]) / DAY; };
const addD = (s: string, n: number) => new Date((dn(s) + n) * DAY).toISOString().slice(0, 10);
const wd = (s: string) => new Date(dn(s) * DAY).getUTCDay();
const fd = (s: string) => s.split('-').reverse().join('/');
const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const SEV: Record<string, number> = { venc: 0, d0: 1, d1: 2, d2: 3 };
type Lote = { id: string; loja_id: string; loja_nome: string; produto_i: number; produto_n: string; validade: string; qtd: number };
// Etapa 37: layout das notificações (título curto com cor por gravidade, ícone colorido, foto do produto, botão de ação)
const ICO: Record<string, string> = { d2: 'venc-2dias.png', d1: 'venc-amanha.png', d0: 'venc-hoje.png', venc: 'venc-vencido.png' };
const ACT = [{ action: 'abrir', title: 'Abrir Vencimentos' }];
const WDc = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const fdc = (s: string) => s.slice(8, 10) + '/' + s.slice(5, 7);
let FOTO: Record<string, string> = {};
type Sub = { endpoint: string; sub: any; user_id: string; papel: string };
function visitas(rot: any, loja: string, hoje: string, n = 2) { const r: string[] = []; const D = rot && rot.dias; if (!D) return r; for (let k = 0; k < 21 && r.length < n; k++) { const d = addD(hoje, k); if ((D[String(wd(d))] || []).includes(loja)) r.push(d); } return r; }
function faixa(d: number): [string, string] | null {
  if (d === 2) return ['d2', '0']; if (d === 1) return ['d1', '0']; if (d === 0) return ['d0', '0'];
  if (d < 0) { const a = -d; return ['venc', a <= 15 ? 'c' + Math.floor((a - 1) / 3) : 's' + Math.floor(a / 7)]; }
  return null;
}
function ret(l: Lote, rot: any, hoje: string) { const d = dn(l.validade) - dn(hoje); if (d < 0) return 'ja'; const v = visitas(rot, l.loja_id, hoje); if (!v.length) return d <= 7 ? 'sem' : ''; if (l.validade < v[0]) return 'ant'; if (!v[1] || l.validade < v[1]) return v[0] === hoje ? 'hj' : 'nv'; return ''; }
function msg(l: Lote, f: string, d: number, rot: any, hoje: string) {
  const dep = l.loja_id === 'dep', M = dep ? 'Depósito' : l.loja_nome;
  const title = f === 'd2' ? '🟡 Vence em 2 dias · ' + M : f === 'd1' ? '🟠 Vence amanhã · ' + M : f === 'd0' ? '🔴 Vence hoje · ' + M : '⛔ Vencido há ' + (-d) + (d === -1 ? ' dia' : ' dias') + ' · ' + M;
  let acao = '';
  if (dep) acao = f === 'venc' ? 'Ainda sem baixa. Verifique o lote no depósito.' : 'Verifique o lote no depósito.';
  else if (f === 'venc') acao = 'Ainda sem baixa. Retire da prateleira.';
  else {
    const [v1] = visitas(rot, l.loja_id, hoje, 1);
    if (!v1) acao = 'Loja sem visita na rotina: retire assim que possível.';
    else if (v1 === hoje) acao = 'Retire na visita de hoje.';
    else if (v1 > l.validade) acao = 'Próxima visita (' + WDc[wd(v1)] + ' ' + fdc(v1) + ') é depois do vencimento: antecipe.';
    else acao = 'Retire na próxima visita: ' + WD[wd(v1)] + ', ' + fdc(v1) + '.';
  }
  const body = l.produto_n + ' · ' + l.qtd + ' un · val. ' + fdc(l.validade) + '\n' + acao;
  const m: any = { title, body, tag: 'venc-' + l.id, url: './#venc', icon: ICO[f], act: ACT, req: f === 'd0' || f === 'venc' };
  const ft = FOTO[String(l.produto_i)]; if (ft) m.image = ft;
  return m;
}
function resumo(L: Lote[], rot: any, hoje: string, lojas: any[]) {
  const nm = (id: string) => (lojas.find((x) => x.id === id) || {}).n || id;
  const hojeL: string[] = (rot && rot.dias && rot.dias[String(wd(hoje))]) || [];
  const linhas: string[] = [];
  const cont = (id: string) => { const A = L.filter((l) => l.loja_id === id); const v = A.filter((l) => dn(l.validade) < dn(hoje)).length, h = A.filter((l) => l.validade === hoje).length, r = A.filter((l) => ['ja', 'hj', 'nv', 'ant'].includes(ret(l, rot, hoje))).length; return { v, h, r }; };
  let title: string;
  if (hojeL.length) {
    title = '📋 Rota de hoje · ' + WD[wd(hoje)] + ' (' + hojeL.length + (hojeL.length === 1 ? ' loja)' : ' lojas)');
    hojeL.forEach((id) => { const c = cont(id); linhas.push((c.r ? (c.v || c.h ? '🔴 ' : '🟠 ') : '🟢 ') + nm(id) + ': ' + (c.r ? c.r + ' para retirar' + (c.v ? ' (' + c.v + ' vencido' + (c.v > 1 ? 's' : '') + ')' : '') + (c.h ? ' · ' + c.h + ' vence hoje' : '') : 'nada a retirar')); });
  } else {
    let k = 1, prox: string[] = []; for (; k < 8; k++) { prox = (rot && rot.dias && rot.dias[String(wd(addD(hoje, k)))]) || []; if (prox.length) break; }
    title = '📋 Hoje sem visita programada';
    if (prox.length) linhas.push('Próxima visita: ' + WD[wd(addD(hoje, k))] + ' (' + prox.map(nm).join(', ') + ').');
  }
  const ant = L.filter((l) => !hojeL.includes(l.loja_id) && ['ja', 'ant'].includes(ret(l, rot, hoje)));
  if (ant.length) { const lj = [...new Set(ant.map((l) => l.loja_nome))]; linhas.push('⚠️ Fora da rota: ' + ant.length + ' lote(s) vencido(s) ou que vencem antes da próxima visita (' + lj.join(', ') + ').'); }
  if (!L.length) linhas.push('Nenhum lote ativo cadastrado.');
  return { title, body: linhas.join('\n'), tag: 'venc-resumo-' + hoje, url: './#venc', icon: 'icon-192.png', act: ACT };
}
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });
Deno.serve(async (req) => {
  try {
    const { data: ok } = await sb.rpc('venc_cron_ok', { s: req.headers.get('x-cron-secret') || '' });
    if (ok !== true) return json({ erro: 'nao autorizado' }, 401);
    let b: any = {}; try { b = await req.json(); } catch (_) { b = {}; }
    const dry = b.dry === true, teste = b.teste === true, isRes = b.resumo === true;
    const hoje = (dry || teste) && /^\d{4}-\d{2}-\d{2}$/.test(b.hoje || '') ? b.hoje : hojeSP();
    const { data: kv } = await sb.from('kv').select('key,value').in('key', ['rotina', 'lojas', 'imgmap']);
    { const im = (kv || []).find((r: any) => r.key === 'imgmap')?.value || {}; FOTO = {}; for (const k in im) if (typeof im[k] === 'string' && /^https:/.test(im[k])) FOTO[k] = im[k]; }
    const rot = (kv || []).find((r: any) => r.key === 'rotina')?.value || null, lojas = (kv || []).find((r: any) => r.key === 'lojas')?.value || [];
    const mnow = (dry || teste) && typeof b.min === 'number' ? b.min : minSP();
    const silencio = mnow < hm(rot?.silencio?.ini, 270) || mnow >= hm(rot?.silencio?.fim, 720);
    let q = sb.from('lotes').select('id,loja_id,loja_nome,produto_i,produto_n,validade,qtd').is('baixado_em', null);
    if (teste) q = q.like('produto_n', '[TESTE]%');
    const { data: L0, error: e1 } = await q;
    if (e1) throw e1;
    const L = (L0 || []) as Lote[];
    const LL = L.filter((l) => l.loja_id !== 'dep'); // resumo da rota: só lojas
    const lim = addD(hoje, 2);
    const cand = L.filter((l) => l.validade <= lim).map((l) => { const d = dn(l.validade) - dn(hoje), f = faixa(d); return f ? { l, d, f: f[0], c: l.validade + ':' + f[1] } : null; }).filter(Boolean) as { l: Lote; d: number; f: string; c: string }[];
    cand.sort((a, b) => SEV[a.f] - SEV[b.f] || a.l.validade.localeCompare(b.l.validade));
    if (dry) return json({ hoje, silencio, candidatos: cand.map((x) => ({ lote: x.l.id, faixa: x.f, chave: x.c, so_admin: x.l.loja_id === 'dep', ...msg(x.l, x.f, x.d, rot, hoje) })), resumo: resumo(LL, rot, hoje, lojas) });
    // destinatários
    const { data: us } = await sb.from('perfis').select('id,papel').in('papel', ['admin', 'abast']);
    const pap = new Map((us || []).map((u: any) => [u.id, u.papel]));
    const { data: s0 } = teste ? { data: [] } : await sb.from('push_subs').select('endpoint,sub,user_id').in('user_id', [...pap.keys()]);
    const subs: Sub[] = (s0 || []).map((s: any) => ({ ...s, papel: pap.get(s.user_id) }));
    let env = 0, fila = 0, falhas = 0;
    const filaIns = async (rows: any[]) => { if (rows.length) { await sb.from('push_fila').insert(rows); fila += rows.length; } };
    const send = async (s: Sub, m: any, tent = 0) => {
      try { await webpush.sendNotification(s.sub, JSON.stringify(m)); env++; return true; }
      catch (e: any) {
        if (e.statusCode == 404 || e.statusCode == 410) { await sb.from('push_subs').delete().eq('endpoint', s.endpoint); return true; }
        falhas++; if (tent + 1 < MAXT) await filaIns([{ endpoint: s.endpoint, user_id: s.user_id, payload: m, tipo: 'retry', tentativas: tent + 1, proxima_em: new Date(Date.now() + 3600e3).toISOString() }]);
        return false;
      }
    };
    const entregar = async (m: any, soAdm = false) => { for (const s of subs) { if (soAdm && s.papel !== 'admin') continue; if (s.papel === 'abast' && silencio) await filaIns([{ endpoint: s.endpoint, user_id: s.user_id, payload: m, tipo: 'silencio', tentativas: 0, proxima_em: null }]); else await send(s, m); } };
    // 1) fila pendente: reenvios vencidos e itens segurados pelo silêncio (quando o silêncio acabou)
    let filaEnv = 0;
    if (!teste) {
      const agora = new Date().toISOString();
      const { data: F } = await sb.from('push_fila').select('*').or('and(tipo.eq.retry,proxima_em.lte."' + agora + '")' + (silencio ? '' : ',tipo.eq.silencio')).order('id').limit(300);
      for (const r of (F || []) as any[]) {
        await sb.from('push_fila').delete().eq('id', r.id);
        const s = subs.find((x) => x.endpoint === r.endpoint); if (!s) continue;
        if (r.tipo === 'silencio' && isRes && String(r.payload?.tag || '').startsWith('venc-')) continue; // coberto pelo resumo das 04:30
        if (await send(s, r.payload, r.tentativas)) filaEnv++;
      }
    }
    // 2) resumo diário (04:30), 1 por dia
    let resEnv = 0;
    if (isRes && !teste) {
      const { data: ri } = await sb.from('alertas_resumo').upsert([{ dia: hoje }], { onConflict: 'dia', ignoreDuplicates: true }).select('dia');
      if (ri && ri.length) { const m = resumo(LL, rot, hoje, lojas); for (const s of subs) if (await send(s, m)) resEnv++; }
    }
    // 3) alertas por lote (deduplicados no banco)
    const rows = cand.map((x) => ({ lote_id: x.l.id, faixa: x.f, chave: x.c, loja_id: x.l.loja_id, loja_nome: x.l.loja_nome, produto_n: x.l.produto_n, validade: x.l.validade, qtd: x.l.qtd, dias: x.d, destinos: x.l.loja_id === 'dep' ? subs.filter((s) => s.papel === 'admin').length : subs.length, teste }));
    let novos: typeof cand = [];
    if (rows.length) {
      const { data: ins, error: e2 } = await sb.from('lotes_alertas').upsert(rows, { onConflict: 'lote_id,faixa,chave', ignoreDuplicates: true }).select('lote_id,faixa');
      if (e2) throw e2;
      novos = cand.filter((x) => (ins || []).some((r: any) => r.lote_id === x.l.id && r.faixa === x.f));
    }
    if (novos.length && subs.length) {
      for (const grp of [novos.filter((x) => x.l.loja_id !== 'dep'), novos.filter((x) => x.l.loja_id === 'dep')]) {
        if (!grp.length) continue;
        const dep = grp[0].l.loja_id === 'dep';
        const msgs = grp.slice(0, MAXI).map((x) => msg(x.l, x.f, x.d, rot, hoje));
        if (grp.length > MAXI) { const r = grp.slice(MAXI), lj = dep ? ['Depósito'] : [...new Set(r.map((x) => x.l.loja_nome))]; msgs.push({ title: '📋 Mais ' + r.length + ' lote(s) para verificar' + (dep ? ' no depósito' : ''), body: (dep ? 'Local: ' : 'Mercados: ') + lj.join(', ') + '.\nAbra Vencimentos para ver todos.', tag: dep ? 'venc-mais-dep' : 'venc-mais', url: './#venc', icon: 'icon-192.png', act: ACT }); }
        for (const m of msgs) await entregar(m, dep);
      }
    }
    return json({ hoje, silencio, novos: novos.length, enviados: env, fila_nova: fila, fila_enviados: filaEnv, resumo_enviados: resEnv, falhas, destinos: subs.length });
  } catch (e) { return json({ erro: String((e as any)?.message || e) }, 500); }
});
