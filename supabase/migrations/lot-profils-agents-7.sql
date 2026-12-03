-- 15) Correctif : l'historique des charges ne doit jamais contenir de null
-- (une sauvegarde de profil sans charge ecrivait « charge: null » ; l'envoi
-- suivant archivait ce null et l'affichage plantait sur null.tasks).

create or replace function public.leader_send_charge(
  p_leader_code text,
  p_agent_id uuid,
  p_charge jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_leader public.profiles%rowtype;
  v_agent public.profiles%rowtype;
  v_history jsonb;
begin
  select * into v_leader
  from public.profiles
  where code = trim(p_leader_code) and statut = 'valide';

  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;

  select * into v_agent from public.profiles where id = p_agent_id;

  if not found then
    return jsonb_build_object('error', 'agent_introuvable');
  end if;

  if v_agent.type not in ('agent', 'leader') then
    return jsonb_build_object('error', 'pas_un_agent');
  end if;

  if p_charge is null or jsonb_typeof(p_charge) <> 'object' then
    return jsonb_build_object('error', 'charge_invalide');
  end if;

  -- Historique existant : on retire les entrées non-objet (null, etc.)
  v_history := coalesce(
    (
      select jsonb_agg(e)
      from jsonb_array_elements(coalesce(v_agent.data->'chargeHistory', '[]'::jsonb)) as e
      where jsonb_typeof(e) = 'object'
    ),
    '[]'::jsonb
  );

  -- On n'archive que la charge courante si c'est un vrai objet
  if v_agent.data->'charge' is not null
     and jsonb_typeof(v_agent.data->'charge') = 'object' then
    v_history := jsonb_build_array(v_agent.data->'charge') || v_history;
  end if;

  if jsonb_array_length(v_history) > 10 then
    v_history := (
      select coalesce(jsonb_agg(e), '[]'::jsonb)
      from (
        select e
        from jsonb_array_elements(v_history) with ordinality as t(e, ord)
        where ord <= 10
      ) s
    );
  end if;

  update public.profiles
  set data = coalesce(data, '{}'::jsonb)
             || jsonb_build_object(
                  'charge',
                  p_charge || jsonb_build_object(
                    'leaderId', v_leader.id::text,
                    'leaderName', v_leader.name,
                    'sentAt', to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS')
                  ),
                  'chargeHistory', v_history
                ),
      rev = rev + 1,
      updated_at = now()
  where id = v_agent.id;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.leader_send_charge(text, uuid, jsonb) to anon, authenticated;
