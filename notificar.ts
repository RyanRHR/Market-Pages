import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
webpush.setVapidDetails('mailto:admin@marketpages.com', Deno.env.get('VAPID_PUBLIC')!, Deno.env.get('VAPID_PRIVATE')!);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type' };
Deno.serve(async (req) => {
  if (req.method == 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { data: { user } } = await sb.auth.getUser((req.headers.get('Authorization') || '').replace('Bearer ', ''));
    if (!user) return new Response('401', { status: 401, headers: cors });
    const { data: me } = await sb.from('perfis').select('papel').eq('id', user.id).single();
    const { id, status } = await req.json();
    const { data: p } = await sb.from('pedidos').select('loja,status').eq('id', id).single();
    if (!me || !p || p.status != status) return new Response('403', { status: 403, headers: cors });
    let alvo, msg;
    if (status == 's' && me.papel == 'admin') { alvo = 'abast'; msg = { title: 'Pedido separado', body: p.loja + ': já pode retirar.' }; }
    else if (status == 'e') { alvo = 'admin'; msg = { title: 'Novo pedido', body: p.loja + ': aguardando separação.' }; }
    else return new Response('skip', { headers: cors });
    const { data: us } = await sb.from('perfis').select('id').eq('papel', alvo);
    const { data: subs } = await sb.from('push_subs').select('endpoint,sub').in('user_id', (us || []).map((u) => u.id));
    await Promise.all((subs || []).map(async (s) => {
      try { await webpush.sendNotification(s.sub, JSON.stringify(msg)); }
      catch (e) { if (e.statusCode == 404 || e.statusCode == 410) await sb.from('push_subs').delete().eq('endpoint', s.endpoint); }
    }));
    return new Response('ok', { headers: cors });
  } catch (e) { return new Response(String(e), { status: 500, headers: cors }); }
});
