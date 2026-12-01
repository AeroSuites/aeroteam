import { supabase } from './supabase'

// Gère l'accès aux profils via Supabase (fonctions RPC).
// Chaque profil est identifié par un CODE secret qui sert de clé d'accès.

export async function createProfile(identifiant, code, name, aircraft, type = 'leader') {
  let { data, error } = await supabase.rpc('create_profile', {
    p_identifiant: identifiant,
    p_code: code,
    p_name: name,
    p_aircraft: aircraft,
    p_type: type,
  })
  if (error) {
    // Repli si la migration « profils agents » n'est pas encore exécutée
    const retry = await supabase.rpc('create_profile', {
      p_identifiant: identifiant,
      p_code: code,
      p_name: name,
      p_aircraft: aircraft,
    })
    data = retry.data
    error = retry.error
  }
  if (error) throw error
  if (data?.error === 'code_exists') {
    throw new Error('code_exists')
  }
  if (data?.error === 'code_too_short') {
    throw new Error('code_too_short')
  }
  if (data?.error === 'identifiant_indisponible') {
    throw new Error('identifiant_indisponible')
  }
  return data
}

export async function getProfile(identifiant, code) {
  // Profils sans identifiant (anciens) : appel par code seul
  const params = identifiant
    ? { p_identifiant: identifiant, p_code: code }
    : { p_code: code }
  const { data, error } = await supabase.rpc('get_profile', params)
  if (error) throw error
  if (data?.error === 'locked') return { locked: true }
  if (data?.error === 'pending') return { pending: true }
  if (data?.error === 'not_found') return null
  return data
}

export async function profileExists(identifiant, code) {
  const { data, error } = await supabase.rpc('profile_exists', {
    p_identifiant: identifiant,
    p_code: code,
  })
  if (error) throw error
  return data
}

export async function checkAdmin(code) {
  const { data, error } = await supabase.rpc('check_admin', { p_code: code })
  if (error) throw error
  return data
}

export async function setAdminCode(oldCode, newCode) {
  const { data, error } = await supabase.rpc('set_admin_code', {
    p_old: oldCode,
    p_new: newCode,
  })
  if (error) throw error
  return data
}

export async function listProfiles(adminCode) {
  const { data, error } = await supabase.rpc('admin_list_profiles', {
    p_admin_code: adminCode,
  })
  if (error) throw error
  return data
}

export async function adminDeleteProfile(adminCode, id) {
  const { data, error } = await supabase.rpc('admin_delete_profile', {
    p_admin_code: adminCode,
    p_id: id,
  })
  if (error) throw error
  return data
}

export async function adminUpdateProfile(adminCode, id, name, aircraft) {
  const { data, error } = await supabase.rpc('admin_update_profile', {
    p_admin_code: adminCode,
    p_id: id,
    p_name: name,
    p_aircraft: aircraft,
  })
  if (error) throw error
  return data
}

export async function adminCreateProfile(adminCode, code, name, aircraft, type = 'leader') {
  let { data, error } = await supabase.rpc('admin_create_profile', {
    p_admin_code: adminCode,
    p_code: code,
    p_name: name,
    p_aircraft: aircraft,
    p_type: type,
  })
  if (error) {
    const retry = await supabase.rpc('admin_create_profile', {
      p_admin_code: adminCode,
      p_code: code,
      p_name: name,
      p_aircraft: aircraft,
    })
    data = retry.data
    error = retry.error
  }
  if (error) throw error
  return data
}

export async function adminSetProfileType(adminCode, id, type) {
  const { data, error } = await supabase.rpc('admin_set_profile_type', {
    p_admin_code: adminCode,
    p_id: id,
    p_type: type,
  })
  if (error) throw error
  return data
}

export async function adminSetProfileAircraft(adminCode, profileCode, aircraft) {
  const { data, error } = await supabase.rpc('admin_set_profile_aircraft', {
    p_admin_code: adminCode,
    p_profile_code: profileCode,
    p_aircraft: aircraft,
  })
  if (error) throw error
  return data
}

export async function requestProfile(identifiant, code, name, managerId) {
  const { data, error } = await supabase.rpc('request_profile', {
    p_identifiant: identifiant,
    p_code: code,
    p_name: name,
    p_manager_id: managerId,
  })
  if (error) throw error
  return data
}

export async function adminListPendingProfiles(adminCode) {
  const { data, error } = await supabase.rpc('admin_list_pending_profiles', {
    p_admin_code: adminCode,
  })
  if (error) throw error
  return data
}

export async function adminValidateProfile(adminCode, profileCode, type = 'leader') {
  let { data, error } = await supabase.rpc('admin_validate_profile', {
    p_admin_code: adminCode,
    p_profile_code: profileCode,
    p_type: type,
  })
  if (error) {
    const retry = await supabase.rpc('admin_validate_profile', {
      p_admin_code: adminCode,
      p_profile_code: profileCode,
    })
    data = retry.data
    error = retry.error
  }
  if (error) throw error
  return data
}

export async function leaderListAgents(leaderCode) {
  const { data, error } = await supabase.rpc('leader_list_agents', {
    p_leader_code: leaderCode,
  })
  if (error) throw error
  return data
}

export async function leaderSendCharge(leaderCode, agentId, charge) {
  const { data, error } = await supabase.rpc('leader_send_charge', {
    p_leader_code: leaderCode,
    p_agent_id: agentId,
    p_charge: charge,
  })
  if (error) throw error
  return data
}

export async function leaderGetAgentsProgress(leaderCode) {
  const { data, error } = await supabase.rpc('leader_get_agents_progress', {
    p_leader_code: leaderCode,
  })
  if (error) throw error
  return data
}

export async function leaderClearCharge(leaderCode, agentId) {
  const { data, error } = await supabase.rpc('leader_clear_charge', {
    p_leader_code: leaderCode,
    p_agent_id: agentId,
  })
  if (error) throw error
  return data
}

// Partage des statuts entre agents d'un même binôme (même charge envoyée)
export async function agentShareChargeStatus(agentCode, entries) {
  const { data, error } = await supabase.rpc('agent_share_charge_status', {
    p_agent_code: agentCode,
    p_tasks: entries,
  })
  if (error) throw error
  return data
}

// Met à jour la charge existante d'un agent (ajoute/retire des lignes en
// conservant les statuts déjà saisis)
export async function leaderUpdateCharge(leaderCode, agentId, charge) {
  const { data, error } = await supabase.rpc('leader_update_charge', {
    p_leader_code: leaderCode,
    p_agent_id: agentId,
    p_charge: charge,
  })
  if (error) throw error
  return data
}

export async function adminRefuseProfile(adminCode, profileCode) {
  const { data, error } = await supabase.rpc('admin_refuse_profile', {
    p_admin_code: adminCode,
    p_profile_code: profileCode,
  })
  if (error) throw error
  return data
}

export async function adminGetProfileData(adminCode, id) {
  const { data, error } = await supabase.rpc('admin_get_profile_data', {
    p_admin_code: adminCode,
    p_id: id,
  })
  if (error) throw error
  return data
}

export async function adminProfileLookup(adminCode, code) {
  const { data, error } = await supabase.rpc('admin_profile_lookup', {
    p_admin_code: adminCode,
    p_code: code,
  })
  if (error) throw error
  return data
}

export async function adminSetProfileManager(adminCode, profileId, managerId) {
  const { data, error } = await supabase.rpc('admin_set_profile_manager', {
    p_admin_code: adminCode,
    p_profile_id: profileId,
    p_manager_id: managerId || null,
  })
  if (error) throw error
  return data
}

export async function adminListAdmins(adminCode) {
  const { data, error } = await supabase.rpc('admin_list_admins', {
    p_admin_code: adminCode,
  })
  if (error) throw error
  return data
}

export async function adminSetAdminListable(adminCode, targetId, listable) {
  const { data, error } = await supabase.rpc('admin_set_admin_listable', {
    p_admin_code: adminCode,
    p_target_id: targetId,
    p_listable: listable,
  })
  if (error) throw error
  return data
}

export async function adminAddAdmin(adminCode, newCode, newName) {
  const { data, error } = await supabase.rpc('admin_add_admin', {
    p_admin_code: adminCode,
    p_new_code: newCode,
    p_new_name: newName,
  })
  if (error) throw error
  return data
}

export async function adminRemoveAdmin(adminCode, targetCode) {
  const { data, error } = await supabase.rpc('admin_remove_admin', {
    p_admin_code: adminCode,
    p_target_code: targetCode,
  })
  if (error) throw error
  return data
}

// Promotion d'un profil en administrateur (sans saisir son code)
export async function adminAddAdminById(adminCode, profileId) {
  const { data, error } = await supabase.rpc('admin_add_admin_by_id', {
    p_admin_code: adminCode,
    p_profile_id: profileId,
  })
  if (error) throw error
  return data
}

// Retrait d'un administrateur par identifiant (sans son code)
export async function adminRemoveAdminById(adminCode, targetId) {
  const { data, error } = await supabase.rpc('admin_remove_admin_by_id', {
    p_admin_code: adminCode,
    p_target_id: targetId,
  })
  if (error) throw error
  return data
}

export async function adminPurgeConsignes(adminCode, profileId) {
  const { data, error } = await supabase.rpc('admin_purge_consignes', {
    p_admin_code: adminCode,
    p_id: profileId,
  })
  if (error) throw error
  return data
}

export async function adminListDeclarations(adminCode, statut = '') {
  const { data, error } = await supabase.rpc('admin_list_declarations', {
    p_admin_code: adminCode,
    p_statut: statut,
  })
  if (error) throw error
  return data
}

export async function adminValidateDeclaration(adminCode, id, categorie) {
  const { data, error } = await supabase.rpc('admin_validate_declaration', {
    p_admin_code: adminCode,
    p_id: id,
    p_categorie: categorie,
  })
  if (error) throw error
  return data
}

export async function adminRefuseDeclaration(adminCode, id, motif) {
  const { data, error } = await supabase.rpc('admin_refuse_declaration', {
    p_admin_code: adminCode,
    p_id: id,
    p_motif: motif,
  })
  if (error) throw error
  return data
}

export async function adminPendingPrimesCount(adminCode) {
  const { data, error } = await supabase.rpc('admin_pending_primes_count', {
    p_admin_code: adminCode,
  })
  if (error) throw error
  return data
}

export async function adminListAgents(adminCode) {
  const { data, error } = await supabase.rpc('admin_list_agents', {
    p_admin_code: adminCode,
  })
  if (error) throw error
  return data
}

export async function adminSetAgentActif(adminCode, identifiant, actif) {
  const { data, error } = await supabase.rpc('admin_set_agent_actif', {
    p_admin_code: adminCode,
    p_identifiant: identifiant,
    p_actif: actif,
  })
  if (error) throw error
  return data
}

export async function adminDeleteAgent(adminCode, identifiant) {
  const { data, error } = await supabase.rpc('admin_delete_agent', {
    p_admin_code: adminCode,
    p_identifiant: identifiant,
  })
  if (error) throw error
  return data
}

export async function listManagers() {
  const { data, error } = await supabase.rpc('list_managers')
  if (error) throw error
  return data
}

export async function adminSetAgentManager(adminCode, identifiant, managerId) {
  const { data, error } = await supabase.rpc('admin_set_agent_manager', {
    p_admin_code: adminCode,
    p_identifiant: identifiant,
    p_manager_id: managerId || null,
  })
  if (error) throw error
  return data
}

export async function adminGetNotifyInfo(adminCode) {
  const { data, error } = await supabase.rpc('admin_get_notify_info', {
    p_admin_code: adminCode,
  })
  if (error) throw error
  return data
}

export async function adminSetMyEmail(adminCode, email) {
  const { data, error } = await supabase.rpc('admin_set_my_email', {
    p_admin_code: adminCode,
    p_email: email,
  })
  if (error) throw error
  return data
}

export async function adminSetNotifyConfig(
  adminCode,
  serviceId,
  templateId,
  publicKey,
  privateKey
) {
  const { data, error } = await supabase.rpc('admin_set_notify_config', {
    p_admin_code: adminCode,
    p_service_id: serviceId,
    p_template_id: templateId,
    p_public_key: publicKey,
    p_private_key: privateKey,
  })
  if (error) throw error
  return data
}

export async function adminTestEmail(adminCode) {
  const { data, error } = await supabase.rpc('admin_test_email', {
    p_admin_code: adminCode,
  })
  if (error) throw error
  return data
}

export async function adminSendPrimesRecapNow(adminCode, month) {
  const { data, error } = await supabase.rpc('admin_send_primes_recap_now', {
    p_admin_code: adminCode,
    p_month: month || null,
  })
  if (error) throw error
  return data
}

// ---------- Messagerie entre profils ----------

export async function msgContacts(code) {
  const { data, error } = await supabase.rpc('msg_contacts', { p_code: code })
  if (error) throw error
  return data
}

export async function msgThreads(code) {
  const { data, error } = await supabase.rpc('msg_threads', { p_code: code })
  if (error) throw error
  return data
}

export async function msgThread(code, contactId) {
  const { data, error } = await supabase.rpc('msg_thread', {
    p_code: code,
    p_contact_id: contactId,
  })
  if (error) throw error
  return data
}

export async function msgSend(code, to, body, attachment) {
  const { data, error } = await supabase.rpc('msg_send', {
    p_code: code,
    p_to: to,
    p_body: body || '',
    p_attachment_name: attachment?.name || null,
    p_attachment_type: attachment?.type || null,
    p_attachment_data: attachment?.data || null,
  })
  if (error) throw error
  return data
}

export async function msgAttachment(code, id) {
  const { data, error } = await supabase.rpc('msg_attachment', {
    p_code: code,
    p_id: id,
  })
  if (error) throw error
  return data
}

export async function msgUnreadCount(code) {
  const { data, error } = await supabase.rpc('msg_unread_count', { p_code: code })
  if (error) throw error
  return data
}

export async function msgDelete(code, id) {
  const { data, error } = await supabase.rpc('msg_delete', {
    p_code: code,
    p_id: id,
  })
  if (error) throw error
  return data
}

export async function adminDeleteDeclaration(adminCode, id) {
  const { data, error } = await supabase.rpc('admin_delete_declaration', {
    p_admin_code: adminCode,
    p_id: id,
  })
  if (error) throw error
  return data
}

export async function adminDeleteAgentDeclarations(adminCode, ref) {
  const { data, error } = await supabase.rpc('admin_delete_agent_declarations', {
    p_admin_code: adminCode,
    p_ref: ref,
  })
  if (error) throw error
  return data
}

// Rattache les déclarations d'une personne (sans compte) à un compte AeroPrimes
export async function adminLinkAgentDeclarations(adminCode, nom, identifiant) {
  const { data, error } = await supabase.rpc('admin_link_agent_declarations', {
    p_admin_code: adminCode,
    p_nom: nom,
    p_identifiant: identifiant,
  })
  if (error) throw error
  return data
}

export async function leaderSubmitPrimes(leaderCode, managerId, items) {
  const { data, error } = await supabase.rpc('leader_submit_primes', {
    p_leader_code: leaderCode,
    p_manager_id: managerId || null,
    p_items: items,
  })
  if (error) throw error
  return data
}

export async function leaderSubmitPrime(
  leaderCode,
  beneficiaire,
  identifiant,
  element,
  trfx,
  avion,
  date,
  description,
  managerId
) {
  const { data, error } = await supabase.rpc('leader_submit_prime', {
    p_leader_code: leaderCode,
    p_beneficiaire: beneficiaire,
    p_identifiant: identifiant,
    p_element: element,
    p_trfx: trfx,
    p_avion: avion,
    p_date: date,
    p_description: description,
    p_manager_id: managerId || null,
  })
  if (error) throw error
  return data
}

export async function getConsignes() {
  const { data, error } = await supabase.rpc('get_consignes')
  if (error) throw error
  return data
}

export async function addConsigne(dossierId, titre, couleur, contenu, contenuHtml, updatedBy, auteurKey) {
  const { data, error } = await supabase.rpc('add_consigne', {
    p_dossier_id: dossierId,
    p_titre: titre,
    p_couleur: couleur,
    p_contenu: contenu,
    p_contenu_html: contenuHtml,
    p_updated_by: updatedBy,
    p_auteur_key: auteurKey,
  })
  if (error) throw error
  return data
}

export async function saveConsigne(id, titre, couleur, updatedBy) {
  const { data, error } = await supabase.rpc('save_consigne', {
    p_id: id,
    p_titre: titre,
    p_couleur: couleur,
    p_updated_by: updatedBy,
  })
  if (error) throw error
  return data
}

export async function getFolders() {
  const { data, error } = await supabase.rpc('get_folders')
  if (error) throw error
  return data
}

// Consignes [C] transmises au profil avion pour un jour × shift
// (filtrées par profil ; repli sur l'ancienne RPC + filtre local si la
// migration lot-consignes-par-profil.sql n'est pas encore exécutée)
export async function getAircraftConsignes(day, shift, profileId) {
  let { data, error } = await supabase.rpc('get_aircraft_consignes', {
    p_day: day,
    p_shift: shift,
    p_profile_id: profileId || null,
  })
  if (error) {
    const retry = await supabase.rpc('get_aircraft_consignes', {
      p_day: day,
      p_shift: shift,
    })
    data = retry.data
    error = retry.error
  }
  if (error) throw error
  return data?.consignes || []
}

// Dernière réception automatique du fichier consignes (stockage admin)
export async function getConsignesImport() {
  const { data, error } = await supabase.rpc('get_consignes_import')
  if (error) throw error
  return data?.import || null
}

// Statut de la dernière lecture automatique
export async function getLastImport() {
  const { data, error } = await supabase.rpc('get_last_import')
  if (error) throw error
  return data?.last || null
}

// Coches des lignes de consignes (partagées entre appareils)
export async function getConsigneChecks() {
  const { data, error } = await supabase.rpc('get_consigne_checks')
  if (error) throw error
  return data?.checks || {}
}

export async function setConsigneCheck(key, checked, by) {
  const { data, error } = await supabase.rpc('set_consigne_check', {
    p_key: key,
    p_checked: checked,
    p_by: by || '',
  })
  if (error) throw error
  return data
}

export async function clearConsigneChecks() {
  const { data, error } = await supabase.rpc('clear_consigne_checks')
  if (error) throw error
  return data
}

export async function addFolder(parentId, name, couleur, createdBy) {
  const { data, error } = await supabase.rpc('add_folder', {
    p_parent_id: parentId,
    p_name: name,
    p_couleur: couleur,
    p_created_by: createdBy,
  })
  if (error) throw error
  return data
}

export async function renameFolder(id, name) {
  const { data, error } = await supabase.rpc('rename_folder', {
    p_id: id,
    p_name: name,
  })
  if (error) throw error
  return data
}

export async function deleteFolder(id, adminCode) {
  const { data, error } = await supabase.rpc('delete_folder', {
    p_id: id,
    p_admin_code: adminCode,
  })
  if (error) throw error
  return data
}

export async function deleteConsigne(id) {
  const { data, error } = await supabase.rpc('delete_consigne', { p_id: id })
  if (error) throw error
  return data
}

export async function getMessages(dossierId) {
  const { data, error } = await supabase.rpc('get_messages', {
    p_dossier_id: String(dossierId),
  })
  if (error) throw error
  return data
}

export async function addMessage(dossierId, contenu, contenuHtml, images, auteur, auteurKey) {
  const { data, error } = await supabase.rpc('add_message', {
    p_dossier_id: String(dossierId),
    p_contenu: contenu,
    p_contenu_html: contenuHtml,
    p_images: images,
    p_auteur: auteur,
    p_auteur_key: auteurKey,
  })
  if (error) throw error
  return data
}

export async function updateMessage(id, contenu, contenuHtml, auteurKey, adminCode) {
  const { data, error } = await supabase.rpc('update_message', {
    p_id: id,
    p_contenu: contenu,
    p_contenu_html: contenuHtml,
    p_auteur_key: auteurKey,
    p_admin_code: adminCode || null,
  })
  if (error) throw error
  return data
}

export async function deleteMessage(id, auteurKey, adminCode) {
  const { data, error } = await supabase.rpc('delete_message', {
    p_id: id,
    p_auteur_key: auteurKey,
    p_admin_code: adminCode,
  })
  if (error) throw error
  return data
}

export async function saveProfileData(code, dataObj, rev = 0, force = false) {
  const { data, error } = await supabase.rpc('save_profile_data', {
    p_code: code,
    p_data: dataObj,
    p_rev: rev,
    p_force: force,
  })
  if (error) throw error
  return data
}

export async function updateProfileMeta(code, name, aircraft) {
  const { data, error } = await supabase.rpc('update_profile_meta', {
    p_code: code,
    p_name: name,
    p_aircraft: aircraft,
  })
  if (error) throw error
  return data
}

export async function deleteProfile(code) {
  const { data, error } = await supabase.rpc('delete_profile', { p_code: code })
  if (error) throw error
  return !!data
}

export async function listProfilesPublic() {
  const { data, error } = await supabase.rpc('list_profiles_public')
  if (error) throw error
  return data
}

export async function pocketTransferTo(fromCode, toId, pocket, prepTasks) {
  const { data, error } = await supabase.rpc('pocket_transfer_to', {
    p_from_code: fromCode,
    p_to_id: toId,
    p_pocket: pocket,
    p_prep_tasks: prepTasks,
  })
  if (error) throw error
  return data
}
