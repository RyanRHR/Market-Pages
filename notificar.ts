import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
webpush.setVapidDetails('mailto:admin@marketpages.com', Deno.env.get('VAPID_PUBLIC')!, Deno.env.get('VAPID_PRIVATE')!);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type' };
// Etapa 37: título curto, quantidade de itens, quem enviou/retirou, botão "Abrir pedido" (abre o pedido no app)
Deno.serve(async (req) => {
  if (req.method == 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { data: { user } } = await sb.auth.getUser((req.headers.get('Authorization') || '').replace('Bearer ', ''));
    if (!user) return new Response('401', { status: 401, headers: cors });
    const { data: me } = await sb.from('perfis').select('papel,nome').eq('id', user.id).single();
    const { id, status } = await req.json();
    const { data: p } = await sb.from('pedidos').select('loja,status,retirado_por,separado_por,itens').eq('id', id).single();
    if (!me || !p || p.status != status) return new Response('403', { status: 403, headers: cors });
    const it: any[] = Array.isArray(p.itens) ? p.itens : [], n = it.length, nf = it.filter((x) => x && x.s == 'f').length;
    const ni = n + (n == 1 ? ' item' : ' itens');
    const por = [...new Set(it.map((x) => x && x.por).filter(Boolean))].join(', ') || me.nome || '';
    let alvo, msg;
    if (status == 's' && me.papel == 'admin') { alvo = 'abast'; msg = { title: '✅ Pedido separado · ' + p.loja, body: (n - nf) + ' de ' + ni + ' prontos' + (nf ? ' · ' + nf + ' em falta' : '') + '\nJá pode retirar.' }; }
    else if (status == 'e') { alvo = 'admin'; msg = { title: '🛒 Novo pedido · ' + p.loja, body: ni + (por ? ' · enviado por ' + por : '') + '\nAguardando separação.' }; }
    else if (status == 'd' && me.papel == 'abast') { alvo = 'admin'; msg = { title: '📦 Pedido retirado · ' + p.loja, body: ni + '\nRetirado por ' + (p.retirado_por || me.nome || 'abastecedor') + '.' }; }
    else return new Response('skip', { headers: cors });
    const { data: us } = await sb.from('perfis').select('id').eq('papel', alvo);
    const { data: subs } = await sb.from('push_subs').select('endpoint,sub,user_id').in('user_id', (us || []).map((u) => u.id));
    // Etapa 10: abastecedores em horário de silêncio -> fila (entregue às 04:30 pela rotina 'vencimentos'); falha temporária -> fila de reenvio
    let sil = false;
    if (alvo == 'abast') { const { data: kv } = await sb.from('kv').select('value').eq('key', 'rotina'); const c = kv && kv[0] && kv[0].value && kv[0].value.silencio || {}; const hm = (x, d) => { const m = /^(\d{1,2}):(\d{2})$/.exec(x || ''); return m ? +m[1] * 60 + +m[2] : d; }; const pp = {}; new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).forEach((x) => pp[x.type] = x.value); const mn = +pp.hour * 60 + +pp.minute; sil = mn < hm(c.ini, 270) || mn >= hm(c.fim, 720); }
    const pl = Object.assign({ tag: 'ped-' + id, url: './#ped=' + encodeURIComponent(id), icon: 'icon-192.png', act: [{ action: 'abrir', title: 'Abrir pedido' }] }, msg);
    await Promise.all((subs || []).map(async (s) => {
      if (sil) { await sb.from('push_fila').insert({ endpoint: s.endpoint, user_id: s.user_id, payload: pl, tipo: 'silencio' }); return; }
      try { await webpush.sendNotification(s.sub, JSON.stringify(pl)); }
      catch (e) { if (e.statusCode == 404 || e.statusCode == 410) await sb.from('push_subs').delete().eq('endpoint', s.endpoint); else await sb.from('push_fila').insert({ endpoint: s.endpoint, user_id: s.user_id, payload: pl, tipo: 'retry', tentativas: 1, proxima_em: new Date(Date.now() + 3600e3).toISOString() }); }
    }));
    if (sil) return new Response('silencio', { headers: cors });
    return new Response('ok', { headers: cors });
  } catch (e) { return new Response(String(e), { status: 500, headers: cors }); }
});
