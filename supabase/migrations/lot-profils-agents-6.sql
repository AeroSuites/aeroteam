-- 14) Envoi de charge aux profils LEADER (comme aux agents)
-- Un leader peut recevoir une charge (il la consulte dans "My workload").
-- Les fonctions acceptent desormais les destinataires de type agent OU leader.

-- 1) Liste des destinataires possibles (agents + leaders)
create or replace function public.leader_list_agents(p_leader_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  list jsonb;
begin
  if not exists (
    select 1 from public.profiles
    where code = trim(p_leader_code) and statut = 'valide'
  ) then
    return jsonb_build_object('error', 'not_found');
  end if;

  select coalesce(jsonb_agg(t order by t.name), '[]'::jsonb)
  into list
  from (
    select id::text as id, name, aircraft
    from public.profiles
    where type in ('agent', 'leader') and statut = 'valide'
  ) t;

  return jsonb_build_object('ok', true, 'agents', list);
end;
$$;

grant execute on function public.leader_list_agents(text) to anon, authenticated;

-- 2) Envoi d'une charge (la charge precedente part dans l'historique, 10 max)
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

  v_history := coalesce(v_agent.data->'chargeHistory', '[]'::jsonb);

  if v_agent.data ? 'charge' then
    v_history := jsonb_build_array(v_agent.data->'charge') || v_history;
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

-- 3) Mise a jour de la charge existante (ajoute/retire des lignes en
--    conservant les statuts deja saisis) - leaders acceptes comme agents
create or replace function public.leader_update_charge(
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
  v_current jsonb;
  v_new_map jsonb := '{}'::jsonb;
  v_item jsonb;
  v_key text;
  v_tasks jsonb := '[]'::jsonb;
  v_kept int := 0;
  v_added int := 0;
  v_removed int := 0;
  v_old jsonb;
  v_old_key text;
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

  if p_charge is null
     or jsonb_typeof(p_charge) <> 'object'
     or jsonb_typeof(coalesce(p_charge->'tasks', 'null'::jsonb)) <> 'array' then
    return jsonb_build_object('error', 'charge_invalide');
  end if;

  v_current := v_agent.data->'charge';

  if v_current is null
     or jsonb_typeof(v_current) <> 'object'
     or v_current->>'leaderId' is distinct from v_leader.id::text
     or coalesce(v_current->>'teamName', '') <> coalesce(p_charge->>'teamName', '') then
    return jsonb_build_object('error', 'charge_absente');
  end if;

  for v_item in select value from jsonb_array_elements(p_charge->'tasks') loop
    v_key := concat_ws(
      '|',
      coalesce(v_item->>'seq', ''),
      lower(btrim(coalesce(v_item->>'description', ''))),
      coalesce(v_item->>'taskType', ''),
      coalesce(v_item->>'workArea', '')
    );
    if not (v_new_map ? v_key) then
      v_new_map := jsonb_set(v_new_map, array[v_key], 'true'::jsonb, true);
    end if;
  end loop;

  for v_old in select value from jsonb_array_elements(coalesce(v_current->'tasks', '[]'::jsonb)) loop
    v_old_key := concat_ws(
      '|',
      coalesce(v_old->>'seq', ''),
      lower(btrim(coalesce(v_old->>'description', ''))),
      coalesce(v_old->>'taskType', ''),
      coalesce(v_old->>'workArea', '')
    );
    if v_new_map ? v_old_key then
      v_tasks := v_tasks || jsonb_build_array(v_old);
      v_kept := v_kept + 1;
      v_new_map := v_new_map - v_old_key;
    else
      v_removed := v_removed + 1;
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(p_charge->'tasks') loop
    v_key := concat_ws(
      '|',
      coalesce(v_item->>'seq', ''),
      lower(btrim(coalesce(v_item->>'description', ''))),
      coalesce(v_item->>'taskType', ''),
      coalesce(v_item->>'workArea', '')
    );
    if v_new_map ? v_key then
      v_tasks := v_tasks || jsonb_build_array(v_item);
      v_added := v_added + 1;
      v_new_map := v_new_map - v_key;
    end if;
  end loop;

  update public.profiles
  set data = jsonb_set(
        data,
        '{charge}',
        (data->'charge') || p_charge || jsonb_build_object(
          'leaderId', v_leader.id::text,
          'leaderName', v_leader.name,
          'tasks', v_tasks,
          'updatedAt', to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS')
        )
      ),
      rev = rev + 1,
      updated_at = now()
  where id = v_agent.id;

  return jsonb_build_object(
    'ok', true,
    'kept', v_kept,
    'added', v_added,
    'removed', v_removed
  );
end;
$$;

grant execute on function public.leader_update_charge(text, uuid, jsonb) to anon, authenticated;

-- 4) Suivi : charges envoyees aux agents ET aux leaders (+ historique)
create or replace function public.leader_get_agents_progress(p_leader_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_leader_id uuid;
  list jsonb;
begin
  select id into v_leader_id
  from public.profiles
  where code = trim(p_leader_code) and statut = 'valide';

  if v_leader_id is null then
    return jsonb_build_object('error', 'not_found');
  end if;

  select coalesce(jsonb_agg(t order by t.name), '[]'::jsonb)
  into list
  from (
    select
      p.id::text as id,
      p.name,
      p.updated_at,
      p.data->'charge'->>'date' as date,
      p.data->'charge'->>'aircraft' as aircraft,
      p.data->'charge'->>'teamName' as "teamName",
      p.data->'charge'->>'sentAt' as "sentAt",
      coalesce(p.data->'charge'->'tasks', '[]'::jsonb) as tasks,
      coalesce(p.data->'chargeHistory', '[]'::jsonb) as "chargeHistory"
    from public.profiles p
    where p.type in ('agent', 'leader')
      and p.statut = 'valide'
      and (
        p.data->'charge'->>'leaderId' = v_leader_id::text
        or exists (
          select 1
          from jsonb_array_elements(coalesce(p.data->'chargeHistory', '[]'::jsonb)) as h
          where h->>'leaderId' = v_leader_id::text
        )
      )
  ) t;

  return jsonb_build_object('ok', true, 'agents', list);
end;
$$;

grant execute on function public.leader_get_agents_progress(text) to anon, authenticated;

-- 5) Partage des statuts entre binomes : agents ET leaders
create or replace function public.agent_share_charge_status(
  p_agent_code text,
  p_tasks jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agent public.profiles%rowtype;
  v_charge jsonb;
  v_peer record;
  v_map jsonb := '{}'::jsonb;
  v_task jsonb;
  v_key text;
  v_status text;
  v_peer_tasks jsonb;
  v_new_tasks jsonb;
  v_updated int := 0;
begin
  select * into v_agent
  from public.profiles
  where code = trim(coalesce(p_agent_code, '')) and statut = 'valide';

  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;

  v_charge := v_agent.data->'charge';
  if v_charge is null or jsonb_typeof(v_charge) <> 'object' then
    return jsonb_build_object('error', 'charge_vide');
  end if;

  if p_tasks is null or jsonb_typeof(p_tasks) <> 'array' then
    return jsonb_build_object('error', 'charge_invalide');
  end if;

  for v_task in select value from jsonb_array_elements(p_tasks) loop
    v_key := coalesce(v_task->>'key', '');
    v_status := coalesce(v_task->>'mtxStatus', '');
    if v_key <> '' and v_status <> '' then
      v_map := jsonb_set(v_map, array[v_key], to_jsonb(v_status), true);
    end if;
  end loop;

  for v_peer in
    select id, data
    from public.profiles
    where type in ('agent', 'leader')
      and statut = 'valide'
      and id <> v_agent.id
      and data->'charge'->>'leaderId' = v_charge->>'leaderId'
      and data->'charge'->>'date' is not distinct from v_charge->>'date'
      and coalesce(data->'charge'->>'aircraft', '') = coalesce(v_charge->>'aircraft', '')
      and coalesce(data->'charge'->>'teamName', '') = coalesce(v_charge->>'teamName', '')
  loop
    v_peer_tasks := coalesce(v_peer.data->'charge'->'tasks', '[]'::jsonb);
    if jsonb_typeof(v_peer_tasks) <> 'array' then
      v_peer_tasks := '[]'::jsonb;
    end if;

    select coalesce(
      jsonb_agg(
        case
          when v_map ? concat_ws(
            '|',
            coalesce(t->>'seq', ''),
            lower(btrim(coalesce(t->>'description', ''))),
            coalesce(t->>'taskType', ''),
            coalesce(t->>'workArea', '')
          )
          then t || jsonb_build_object(
            'mtxStatus',
            v_map ->> concat_ws(
              '|',
              coalesce(t->>'seq', ''),
              lower(btrim(coalesce(t->>'description', ''))),
              coalesce(t->>'taskType', ''),
              coalesce(t->>'workArea', '')
            )
          )
          else t
        end
      ),
      '[]'::jsonb
    )
    into v_new_tasks
    from jsonb_array_elements(v_peer_tasks) as t;

    update public.profiles
    set data = jsonb_set(data, '{charge,tasks}', v_new_tasks),
        rev = rev + 1,
        updated_at = now()
    where id = v_peer.id;

    v_updated := v_updated + 1;
  end loop;

  return jsonb_build_object('ok', true, 'updated', v_updated);
end;
$$;

grant execute on function public.agent_share_charge_status(text, jsonb) to anon, authenticated;
