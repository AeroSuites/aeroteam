-- 13) Mise a jour de la charge d'un agent (sans perte des statuts)
-- Ajoute les nouvelles lignes, retire celles qui ne sont plus dans la charge
-- de l'equipe, et CONSERVE les statuts / notes deja saisis par l'agent.
-- La charge existante doit appartenir au meme leader et a la meme equipe.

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

  if v_agent.type <> 'agent' then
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

  -- Clés de contenu des nouvelles lignes (seq|description|bloc|zone)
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

  -- Conserver les lignes existantes encore présentes (statuts compris)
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
      v_new_map := v_new_map - v_old_key; -- ligne traitée
    else
      v_removed := v_removed + 1;
    end if;
  end loop;

  -- Ajouter les nouvelles lignes (jamais présentes dans la copie de l'agent)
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
