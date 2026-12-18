// Strings for the admin dashboard (Admin, AdminAccess, AdminCoach).
//
// The admin screens are not part of the translated end-user surface, so they stay out of the
// twelve locale packs in src/locales/ (check-locales.mjs keeps those in lockstep). They get
// their own small dictionary instead, in the languages the operator reads: English (the keys),
// Italian, German, French and Spanish. Any other app language shows the English text.
//
// Each entry is keyed by its English source and lists the four translations together, so a
// missing one is easy to spot — admin-i18n.test.js fails if any is absent or if a ta() call in
// the admin views uses a key that is not here.
import { Fragment, createElement } from 'react'
import { getLang } from './i18n.js'
import { APP_NAME, UPSTREAM_NAME } from './brand.js'

export const ADMIN_LANGS = ['it', 'de', 'fr', 'es']

export const ADMIN_STRINGS = {
  // ---- shared ----
  'never': { it: 'mai', de: 'nie', fr: 'jamais', es: 'nunca' },
  'just now': { it: 'adesso', de: 'gerade eben', fr: "à l'instant", es: 'ahora mismo' },
  '{0}m ago': { it: '{0} min fa', de: 'vor {0} Min.', fr: 'il y a {0} min', es: 'hace {0} min' },
  '{0}h ago': { it: '{0} h fa', de: 'vor {0} Std.', fr: 'il y a {0} h', es: 'hace {0} h' },
  '{0}d ago': { it: '{0} g fa', de: 'vor {0} T.', fr: 'il y a {0} j', es: 'hace {0} d' },
  'Loading…': { it: 'Caricamento…', de: 'Wird geladen…', fr: 'Chargement…', es: 'Cargando…' },
  'Failed to load': { it: 'Caricamento non riuscito', de: 'Laden fehlgeschlagen', fr: 'Échec du chargement', es: 'No se pudo cargar' },
  'Back': { it: 'Indietro', de: 'Zurück', fr: 'Retour', es: 'Atrás' },
  'refresh': { it: 'aggiorna', de: 'aktualisieren', fr: 'actualiser', es: 'actualizar' },
  'Admin': { it: 'Amministrazione', de: 'Verwaltung', fr: 'Administration', es: 'Administración' },
  'admin': { it: 'admin', de: 'Admin', fr: 'admin', es: 'admin' },

  // ---- dashboard ----
  'All': { it: 'Tutti', de: 'Alle', fr: 'Tous', es: 'Todos' },
  'Expiring soon': { it: 'In scadenza', de: 'Läuft bald ab', fr: 'Expire bientôt', es: 'Caducan pronto' },
  'Search by name': { it: 'Cerca per nome', de: 'Nach Namen suchen', fr: 'Rechercher par nom', es: 'Buscar por nombre' },
  'Filter': { it: 'Filtro', de: 'Filter', fr: 'Filtre', es: 'Filtro' },
  'No account matches.': { it: 'Nessun account corrisponde.', de: 'Kein Konto passt.', fr: 'Aucun compte ne correspond.', es: 'Ninguna cuenta coincide.' },
  'Pick an account from the list.': { it: 'Scegli un account dalla lista.', de: 'Wähle ein Konto aus der Liste.', fr: 'Choisissez un compte dans la liste.', es: 'Elige una cuenta de la lista.' },
  '{0} users · {1} active this week': { it: '{0} utenti · {1} attivi questa settimana', de: '{0} Nutzer · {1} diese Woche aktiv', fr: '{0} utilisateurs · {1} actifs cette semaine', es: '{0} usuarios · {1} activos esta semana' },
  'Users': { it: 'Utenti', de: 'Nutzer', fr: 'Utilisateurs', es: 'Usuarios' },
  'Training now': { it: 'Si allenano ora', de: 'Trainieren gerade', fr: "En séance", es: 'Entrenando ahora' },
  'Active 7d': { it: 'Attivi 7 g', de: 'Aktiv 7 T.', fr: 'Actifs 7 j', es: 'Activos 7 d' },
  'Disabled': { it: 'Disattivati', de: 'Deaktiviert', fr: 'Désactivés', es: 'Desactivados' },
  'Trainers': { it: 'Personal trainer', de: 'Trainer', fr: 'Coachs', es: 'Entrenadores' },
  'Expired': { it: 'Scaduti', de: 'Abgelaufen', fr: 'Expirés', es: 'Caducados' },
  'Credits given': { it: 'Crediti dati', de: 'Vergebene Credits', fr: 'Crédits attribués', es: 'Créditos dados' },
  'exercise {0}/{1}': { it: 'esercizio {0}/{1}', de: 'Übung {0}/{1}', fr: 'exercice {0}/{1}', es: 'ejercicio {0}/{1}' },
  '{0}/{1} sets': { it: '{0}/{1} serie', de: '{0}/{1} Sätze', fr: '{0}/{1} séries', es: '{0}/{1} series' },
  'off': { it: 'off', de: 'aus', fr: 'désactivé', es: 'desactivado' },
  'PT': { it: 'PT', de: 'PT', fr: 'Coach', es: 'Entrenador' },
  'training now · {0}': { it: 'si allena ora · {0}', de: 'trainiert gerade · {0}', fr: 'en séance · {0}', es: 'entrenando ahora · {0}' },
  '{0} workout': { it: '{0} allenamento', de: '{0} Training', fr: '{0} séance', es: '{0} entrenamiento' },
  '{0} workouts': { it: '{0} allenamenti', de: '{0} Trainings', fr: '{0} séances', es: '{0} entrenamientos' },
  'last {0}': { it: 'ultimo {0}', de: 'zuletzt {0}', fr: 'dernière {0}', es: 'último {0}' },
  'synced {0}': { it: 'sincronizzato {0}', de: 'synchronisiert {0}', fr: 'synchronisé {0}', es: 'sincronizado {0}' },
  'access {0}': { it: 'accesso {0}', de: 'Zugang {0}', fr: 'accès {0}', es: 'acceso {0}' },
  '{0} cr': { it: '{0} cr', de: '{0} Cr.', fr: '{0} cr', es: '{0} cr' },
  'push enabled': { it: 'notifiche attive', de: 'Push aktiv', fr: 'notifications activées', es: 'notificaciones activadas' },
  'No users yet.': { it: 'Ancora nessun utente.', de: 'Noch keine Nutzer.', fr: "Pas encore d'utilisateurs.", es: 'Todavía no hay usuarios.' },

  // ---- invite codes ----
  'Invite codes': { it: 'Codici invito', de: 'Einladungscodes', fr: "Codes d'invitation", es: 'Códigos de invitación' },
  'Generate': { it: 'Genera', de: 'Erstellen', fr: 'Générer', es: 'Generar' },
  '{0} unused · {1} redeemed': { it: '{0} non usati · {1} usati', de: '{0} unbenutzt · {1} eingelöst', fr: '{0} inutilisés · {1} utilisés', es: '{0} sin usar · {1} canjeados' },
  'Invite-only is off (INVITE_ONLY): anyone can sign up without a code and gets unlimited access. Turn it on to sell access with credits.': {
    it: 'La registrazione solo su invito è disattivata (INVITE_ONLY): chiunque può registrarsi senza codice e ha accesso illimitato. Attivala per vendere l’accesso con i crediti.',
    de: 'Nur-mit-Einladung ist aus (INVITE_ONLY): Jeder kann sich ohne Code registrieren und erhält unbegrenzten Zugang. Schalte es ein, um Zugang mit Credits zu verkaufen.',
    fr: "L'inscription sur invitation est désactivée (INVITE_ONLY) : n'importe qui peut s'inscrire sans code et obtient un accès illimité. Activez-la pour vendre l'accès avec des crédits.",
    es: 'El registro solo con invitación está desactivado (INVITE_ONLY): cualquiera puede registrarse sin código y obtiene acceso ilimitado. Actívalo para vender el acceso con créditos.' },
  'Copied {0}': { it: 'Copiato {0}', de: '{0} kopiert', fr: '{0} copié', es: '{0} copiado' },
  'Code revoked': { it: 'Codice revocato', de: 'Code widerrufen', fr: 'Code révoqué', es: 'Código revocado' },
  'revoke': { it: 'revoca', de: 'widerrufen', fr: 'révoquer', es: 'revocar' },
  'trainer': { it: 'personal trainer', de: 'Trainer', fr: 'coach', es: 'entrenador' },
  'user': { it: 'utente', de: 'Nutzer', fr: 'utilisateur', es: 'usuario' },
  'used': { it: 'usato', de: 'benutzt', fr: 'utilisé', es: 'usado' },
  'No codes yet — generate one to invite someone.': { it: 'Ancora nessun codice: generane uno per invitare qualcuno.', de: 'Noch keine Codes – erstelle einen, um jemanden einzuladen.', fr: "Aucun code pour l'instant : générez-en un pour inviter quelqu'un.", es: 'Todavía no hay códigos: genera uno para invitar a alguien.' },

  // ---- user detail ----
  'personal trainer': { it: 'personal trainer', de: 'Personal Trainer', fr: 'coach personnel', es: 'entrenador personal' },
  'not activated': { it: 'non attivato', de: 'nicht aktiviert', fr: 'non activé', es: 'no activado' },
  'expired': { it: 'scaduto', de: 'abgelaufen', fr: 'expiré', es: 'caducado' },
  'disabled': { it: 'disattivato', de: 'deaktiviert', fr: 'désactivé', es: 'desactivado' },
  'invite {0}': { it: 'invito {0}', de: 'Einladung {0}', fr: 'invitation {0}', es: 'invitación {0}' },
  'joined {0}': { it: 'iscritto il {0}', de: 'dabei seit {0}', fr: 'inscrit le {0}', es: 'registrado el {0}' },
  'Workouts': { it: 'Allenamenti', de: 'Trainings', fr: 'Séances', es: 'Entrenamientos' },
  'Weigh-ins': { it: 'Pesate', de: 'Wiegungen', fr: 'Pesées', es: 'Pesajes' },
  'Routines': { it: 'Schede', de: 'Pläne', fr: 'Programmes', es: 'Rutinas' },
  'Last sync': { it: 'Ultima sincronizzazione', de: 'Letzte Synchronisierung', fr: 'Dernière synchro', es: 'Última sincronización' },
  'User disabled': { it: 'Utente disattivato', de: 'Nutzer deaktiviert', fr: 'Utilisateur désactivé', es: 'Usuario desactivado' },
  'User enabled': { it: 'Utente riattivato', de: 'Nutzer aktiviert', fr: 'Utilisateur réactivé', es: 'Usuario reactivado' },
  'Disable {0}?': { it: 'Disattivare {0}?', de: '{0} deaktivieren?', fr: 'Désactiver {0} ?', es: '¿Desactivar a {0}?' },
  'They are signed out everywhere and can no longer sync or log in until re-enabled.': {
    it: 'Viene disconnesso da tutti i dispositivi e non può più sincronizzare né accedere finché non lo riattivi.',
    de: 'Die Person wird überall abgemeldet und kann sich nicht mehr anmelden oder synchronisieren, bis du sie wieder aktivierst.',
    fr: "La personne est déconnectée partout et ne peut plus se connecter ni synchroniser tant qu'elle n'est pas réactivée.",
    es: 'Se cierra su sesión en todos los dispositivos y no puede sincronizar ni iniciar sesión hasta que lo reactives.' },
  'Disable': { it: 'Disattiva', de: 'Deaktivieren', fr: 'Désactiver', es: 'Desactivar' },
  'Enable account': { it: 'Riattiva account', de: 'Konto aktivieren', fr: 'Réactiver le compte', es: 'Reactivar cuenta' },
  'Disable account': { it: 'Disattiva account', de: 'Konto deaktivieren', fr: 'Désactiver le compte', es: 'Desactivar cuenta' },
  'Workout history': { it: 'Storico allenamenti', de: 'Trainingsverlauf', fr: 'Historique des séances', es: 'Historial de entrenamientos' },
  '{0} set': { it: '{0} serie', de: '{0} Satz', fr: '{0} série', es: '{0} serie' },
  '{0} sets': { it: '{0} serie', de: '{0} Sätze', fr: '{0} séries', es: '{0} series' },
  'No workouts logged.': { it: 'Nessun allenamento registrato.', de: 'Keine Trainings erfasst.', fr: 'Aucune séance enregistrée.', es: 'No hay entrenamientos registrados.' },

  // ---- access & credits ----
  '{0} month': { it: '{0} mese', de: '{0} Monat', fr: '{0} mois', es: '{0} mes' },
  '{0} months': { it: '{0} mesi', de: '{0} Monate', fr: '{0} mois', es: '{0} meses' },
  'none': { it: 'nessuno', de: 'keiner', fr: 'aucun', es: 'ninguno' },
  'User': { it: 'Utente', de: 'Nutzer', fr: 'Utilisateur', es: 'Usuario' },
  'Personal trainer': { it: 'Personal trainer', de: 'Personal Trainer', fr: 'Coach personnel', es: 'Entrenador personal' },
  '∞ (before credits)': { it: '∞ (prima dei crediti)', de: '∞ (vor Credits)', fr: '∞ (avant les crédits)', es: '∞ (antes de los créditos)' },
  'expired {0}': { it: 'scaduto il {0}', de: 'abgelaufen am {0}', fr: 'expiré le {0}', es: 'caducado el {0}' },
  'until {0}': { it: 'fino al {0}', de: 'bis {0}', fr: "jusqu'au {0}", es: 'hasta el {0}' },
  'Now a personal trainer': { it: 'Ora è personal trainer', de: 'Jetzt Personal Trainer', fr: 'Désormais coach personnel', es: 'Ahora es entrenador personal' },
  'Now a normal user': { it: 'Ora è un utente normale', de: 'Jetzt normaler Nutzer', fr: 'Désormais utilisateur normal', es: 'Ahora es un usuario normal' },
  'Give {0} {1}?': { it: 'Dare {1} a {0}?', de: '{0} {1} geben?', fr: 'Donner {1} à {0} ?', es: '¿Dar {1} a {0}?' },
  'unlimited access': { it: 'accesso illimitato', de: 'unbegrenzten Zugang', fr: 'un accès illimité', es: 'acceso ilimitado' },
  'No end date, recorded as 0 credits. You can still disable the account at any time.': {
    it: 'Nessuna scadenza, registrato come 0 crediti. Puoi comunque disattivare l’account in qualsiasi momento.',
    de: 'Kein Enddatum, als 0 Credits erfasst. Du kannst das Konto trotzdem jederzeit deaktivieren.',
    fr: "Pas de date de fin, enregistré comme 0 crédit. Vous pouvez toujours désactiver le compte à tout moment.",
    es: 'Sin fecha de fin, registrado como 0 créditos. Puedes desactivar la cuenta en cualquier momento.' },
  '{0} credits (personal trainer: 10 per month).': { it: '{0} crediti (personal trainer: 10 al mese).', de: '{0} Credits (Personal Trainer: 10 pro Monat).', fr: '{0} crédits (coach personnel : 10 par mois).', es: '{0} créditos (entrenador personal: 10 al mes).' },
  '1 credit (1 per month).': { it: '1 credito (1 al mese).', de: '1 Credit (1 pro Monat).', fr: '1 crédit (1 par mois).', es: '1 crédito (1 al mes).' },
  '{0} credits (1 per month).': { it: '{0} crediti (1 al mese).', de: '{0} Credits (1 pro Monat).', fr: '{0} crédits (1 par mois).', es: '{0} créditos (1 al mes).' },
  'Added after the time still left.': { it: 'Si aggiunge al tempo che resta.', de: 'Wird an die verbleibende Zeit angehängt.', fr: "S'ajoute au temps restant.", es: 'Se suma al tiempo que queda.' },
  'Starts today.': { it: 'Parte da oggi.', de: 'Beginnt heute.', fr: "Commence aujourd'hui.", es: 'Empieza hoy.' },
  'Give': { it: 'Dai', de: 'Geben', fr: 'Donner', es: 'Dar' },
  'Access: {0}': { it: 'Accesso: {0}', de: 'Zugang: {0}', fr: 'Accès : {0}', es: 'Acceso: {0}' },
  'Undo this grant?': { it: 'Annullare questa assegnazione?', de: 'Diese Vergabe rückgängig machen?', fr: 'Annuler cette attribution ?', es: '¿Deshacer esta asignación?' },
  '{0} on {1}, 1 credit. The account goes back to what it had before.': {
    it: '{0} del {1}, 1 credito. L’account torna com’era prima.',
    de: '{0} am {1}, 1 Credit. Das Konto kehrt zum vorherigen Stand zurück.',
    fr: '{0} le {1}, 1 crédit. Le compte revient à son état précédent.',
    es: '{0} el {1}, 1 crédito. La cuenta vuelve a como estaba antes.' },
  '{0} on {1}, {2} credits. The account goes back to what it had before.': {
    it: '{0} del {1}, {2} crediti. L’account torna com’era prima.',
    de: '{0} am {1}, {2} Credits. Das Konto kehrt zum vorherigen Stand zurück.',
    fr: '{0} le {1}, {2} crédits. Le compte revient à son état précédent.',
    es: '{0} el {1}, {2} créditos. La cuenta vuelve a como estaba antes.' },
  'Undo': { it: 'Annulla', de: 'Rückgängig', fr: 'Annuler', es: 'Deshacer' },
  'Undone — access: {0}': { it: 'Annullato. Accesso: {0}', de: 'Rückgängig gemacht – Zugang: {0}', fr: 'Annulé — accès : {0}', es: 'Deshecho. Acceso: {0}' },
  'Access': { it: 'Accesso', de: 'Zugang', fr: 'Accès', es: 'Acceso' },
  '1 credit given in total': { it: '1 credito dato in totale', de: '1 Credit insgesamt vergeben', fr: '1 crédit attribué au total', es: '1 crédito dado en total' },
  '{0} credits given in total': { it: '{0} crediti dati in totale', de: '{0} Credits insgesamt vergeben', fr: '{0} crédits attribués au total', es: '{0} créditos dados en total' },
  'A trainer month costs 10 credits.': { it: 'Un mese da personal trainer costa 10 crediti.', de: 'Ein Trainer-Monat kostet 10 Credits.', fr: 'Un mois de coach coûte 10 crédits.', es: 'Un mes de entrenador cuesta 10 créditos.' },
  'A month costs 1 credit.': { it: 'Un mese costa 1 credito.', de: 'Ein Monat kostet 1 Credit.', fr: 'Un mois coûte 1 crédit.', es: 'Un mes cuesta 1 crédito.' },
  'A role change prices future grants only.': { it: 'Cambiare ruolo cambia il prezzo solo delle prossime assegnazioni.', de: 'Ein Rollenwechsel gilt nur für künftige Vergaben.', fr: "Un changement de rôle ne s'applique qu'aux prochaines attributions.", es: 'Cambiar el rol solo afecta al precio de las próximas asignaciones.' },
  '∞ unlimited': { it: '∞ illimitato', de: '∞ unbegrenzt', fr: '∞ illimité', es: '∞ ilimitado' },
  'Credit history': { it: 'Storico crediti', de: 'Credit-Verlauf', fr: 'Historique des crédits', es: 'Historial de créditos' },
  '(trainer)': { it: '(personal trainer)', de: '(Trainer)', fr: '(coach)', es: '(entrenador)' },
  '→ until {0}': { it: '→ fino al {0}', de: '→ bis {0}', fr: "→ jusqu'au {0}", es: '→ hasta el {0}' },
  '→ unlimited': { it: '→ illimitato', de: '→ unbegrenzt', fr: '→ illimité', es: '→ ilimitado' },
  'undone': { it: 'annullato', de: 'rückgängig gemacht', fr: 'annulé', es: 'deshecho' },
  'New invite': { it: 'Nuovo invito', de: 'Neue Einladung', fr: 'Nouvelle invitation', es: 'Nueva invitación' },
  'The account that signs up with this code gets this role and this much time.': {
    it: 'L’account che si registra con questo codice riceve questo ruolo e questo tempo.',
    de: 'Das Konto, das sich mit diesem Code registriert, erhält diese Rolle und diese Zeit.',
    fr: 'Le compte qui s’inscrit avec ce code reçoit ce rôle et cette durée.',
    es: 'La cuenta que se registre con este código recibe este rol y este tiempo.' },
  'Starting access': { it: 'Accesso iniziale', de: 'Anfangszugang', fr: 'Accès initial', es: 'Acceso inicial' },
  'none (activate later)': { it: 'nessuno (attiva dopo)', de: 'keiner (später aktivieren)', fr: 'aucun (activer plus tard)', es: 'ninguno (activar después)' },
  'The account is created locked; give it time from its detail page.': {
    it: 'L’account nasce bloccato: dagli tempo dalla sua pagina di dettaglio.',
    de: 'Das Konto wird gesperrt angelegt; gib ihm Zeit über seine Detailseite.',
    fr: 'Le compte est créé verrouillé ; donnez-lui du temps depuis sa page de détail.',
    es: 'La cuenta se crea bloqueada; dale tiempo desde su página de detalle.' },
  '1 credit is recorded when the code is used.': { it: '1 credito viene registrato quando il codice viene usato.', de: '1 Credit wird erfasst, wenn der Code eingelöst wird.', fr: '1 crédit est enregistré quand le code est utilisé.', es: 'Se registra 1 crédito cuando se usa el código.' },
  '{0} credits are recorded when the code is used.': { it: '{0} crediti vengono registrati quando il codice viene usato.', de: '{0} Credits werden erfasst, wenn der Code eingelöst wird.', fr: "{0} crédits sont enregistrés quand le code est utilisé.", es: 'Se registran {0} créditos cuando se usa el código.' },
  'Create code': { it: 'Crea codice', de: 'Code erstellen', fr: 'Créer le code', es: 'Crear código' },
  'Code {0} created & copied': { it: 'Codice {0} creato e copiato', de: 'Code {0} erstellt und kopiert', fr: 'Code {0} créé et copié', es: 'Código {0} creado y copiado' },

  // ---- personal trainers and clients ----
  'client of {0}': { it: 'cliente di {0}', de: 'Kunde von {0}', fr: 'client de {0}', es: 'cliente de {0}' },
  'paused by the trainer': { it: 'sospeso dal personal trainer', de: 'vom Trainer pausiert', fr: 'mis en pause par le coach', es: 'pausado por el entrenador' },
  'trainer not active': { it: 'personal trainer non attivo', de: 'Trainer nicht aktiv', fr: 'coach inactif', es: 'entrenador no activo' },
  "trainer's grace period until {0}": { it: 'tolleranza del personal trainer fino al {0}', de: 'Kulanzzeit des Trainers bis {0}', fr: "délai de grâce du coach jusqu'au {0}", es: 'periodo de gracia del entrenador hasta el {0}' },
  'active': { it: 'attivo', de: 'aktiv', fr: 'actif', es: 'activo' },
  'paused': { it: 'sospeso', de: 'pausiert', fr: 'en pause', es: 'pausado' },
  'Clients': { it: 'Clienti', de: 'Kunden', fr: 'Clients', es: 'Clientes' },
  '{0} clients': { it: '{0} clienti', de: '{0} Kunden', fr: '{0} clients', es: '{0} clientes' },
  '1 client': { it: '1 cliente', de: '1 Kunde', fr: '1 client', es: '1 cliente' },
  '{0}/{1} active clients': { it: '{0}/{1} clienti attivi', de: '{0}/{1} aktive Kunden', fr: '{0}/{1} clients actifs', es: '{0}/{1} clientes activos' },
  "A client's access follows its trainer's and uses no credits. The trainer can pause it.": {
    it: 'L’accesso di un cliente segue quello del suo personal trainer e non usa crediti. Il personal trainer può sospenderlo.',
    de: 'Der Zugang eines Kunden folgt dem seines Trainers und verbraucht keine Credits. Der Trainer kann ihn pausieren.',
    fr: "L'accès d'un client suit celui de son coach et n'utilise aucun crédit. Le coach peut le mettre en pause.",
    es: 'El acceso de un cliente sigue al de su entrenador y no usa créditos. El entrenador puede pausarlo.' },
  'Detach from the trainer': { it: 'Sgancia dal personal trainer', de: 'Vom Trainer lösen', fr: 'Détacher du coach', es: 'Separar del entrenador' },
  'Detach {0} from {1}?': { it: 'Sganciare {0} da {1}?', de: '{0} von {1} lösen?', fr: 'Détacher {0} de {1} ?', es: '¿Separar a {0} de {1}?' },
  'It becomes a normal account with no access time: give it some afterwards. Its data stays.': {
    it: 'Diventa un account normale senza tempo di accesso: dagli tu del tempo dopo. I suoi dati restano.',
    de: 'Es wird ein normales Konto ohne Zugangszeit: Gib ihm danach Zeit. Seine Daten bleiben erhalten.',
    fr: "Il devient un compte normal sans durée d'accès : attribuez-lui du temps ensuite. Ses données restent.",
    es: 'Pasa a ser una cuenta normal sin tiempo de acceso: dale tiempo después. Sus datos se conservan.' },
  'Detach': { it: 'Sgancia', de: 'Lösen', fr: 'Détacher', es: 'Separar' },
  'Detached': { it: 'Sganciato', de: 'Gelöst', fr: 'Détaché', es: 'Separado' },
  'Client limit': { it: 'Limite clienti', de: 'Kundenlimit', fr: 'Limite de clients', es: 'Límite de clientes' },
  'No limit': { it: 'Nessun limite', de: 'Kein Limit', fr: 'Aucune limite', es: 'Sin límite' },
  'Save': { it: 'Salva', de: 'Speichern', fr: 'Enregistrer', es: 'Guardar' },
  'Limit saved': { it: 'Limite salvato', de: 'Limit gespeichert', fr: 'Limite enregistrée', es: 'Límite guardado' },
  'Active clients count toward the limit; paused ones do not. Existing clients are never removed by a lower limit.': {
    it: 'Contano nel limite i clienti attivi, non quelli sospesi. Abbassare il limite non toglie mai i clienti che ci sono già.',
    de: 'Aktive Kunden zählen zum Limit, pausierte nicht. Ein niedrigeres Limit entfernt nie bestehende Kunden.',
    fr: 'Les clients actifs comptent dans la limite, pas ceux en pause. Une limite plus basse ne retire jamais les clients existants.',
    es: 'Cuentan para el límite los clientes activos, no los pausados. Bajar el límite nunca quita clientes existentes.' },
  'No clients yet.': { it: 'Ancora nessun cliente.', de: 'Noch keine Kunden.', fr: 'Pas encore de clients.', es: 'Todavía no hay clientes.' },

  // ---- AI Coach ----
  'Coach test passed ✅': { it: 'Test del Coach superato ✅', de: 'Coach-Test bestanden ✅', fr: 'Test du Coach réussi ✅', es: 'Prueba del Coach superada ✅' },
  'Test failed: {0}': { it: 'Test non riuscito: {0}', de: 'Test fehlgeschlagen: {0}', fr: 'Échec du test : {0}', es: 'La prueba falló: {0}' },
  'unknown': { it: 'sconosciuto', de: 'unbekannt', fr: 'inconnu', es: 'desconocido' },
  'Disconnected': { it: 'Disconnesso', de: 'Getrennt', fr: 'Déconnecté', es: 'Desconectado' },
  'Loading Coach status…': { it: 'Caricamento stato del Coach…', de: 'Coach-Status wird geladen…', fr: 'Chargement de l’état du Coach…', es: 'Cargando el estado del Coach…' },
  'AI Coach': { it: 'Coach AI', de: 'KI-Coach', fr: 'Coach IA', es: 'Coach IA' },
  'Force-disabled by {0} in the environment. Remove it to configure the Coach here.': {
    it: 'Disattivato forzatamente da {0} nell’ambiente. Rimuovilo per configurare qui il Coach.',
    de: 'Durch {0} in der Umgebung zwangsweise deaktiviert. Entferne es, um den Coach hier einzurichten.',
    fr: "Désactivé de force par {0} dans l'environnement. Supprimez-le pour configurer le Coach ici.",
    es: 'Desactivado a la fuerza por {0} en el entorno. Quítalo para configurar el Coach aquí.' },
  'Off. Users see no Coach anywhere in the app.': { it: 'Spento. Gli utenti non vedono il Coach da nessuna parte nell’app.', de: 'Aus. Nutzer sehen den Coach nirgends in der App.', fr: "Désactivé. Les utilisateurs ne voient le Coach nulle part dans l'app.", es: 'Apagado. Los usuarios no ven el Coach en ninguna parte de la app.' },
  'Runtime': { it: 'Runtime', de: 'Laufzeit', fr: 'Environnement', es: 'Entorno' },
  'ready': { it: 'pronto', de: 'bereit', fr: 'prêt', es: 'listo' },
  'missing': { it: 'mancante', de: 'fehlt', fr: 'manquant', es: 'falta' },
  'Credential': { it: 'Credenziale', de: 'Zugangsdaten', fr: 'Identifiant', es: 'Credencial' },
  'Jobs today': { it: 'Analisi oggi', de: 'Jobs heute', fr: "Tâches aujourd'hui", es: 'Tareas hoy' },
  'Last run': { it: 'Ultima esecuzione', de: 'Letzter Lauf', fr: 'Dernière exécution', es: 'Última ejecución' },
  'Provider': { it: 'Provider', de: 'Anbieter', fr: 'Fournisseur', es: 'Proveedor' },
  'Connected via {0} · {1}': { it: 'Collegato tramite {0} · {1}', de: 'Verbunden über {0} · {1}', fr: 'Connecté via {0} · {1}', es: 'Conectado mediante {0} · {1}' },
  'Connected as {0} via {1} · {2}': { it: 'Collegato come {0} tramite {1} · {2}', de: 'Verbunden als {0} über {1} · {2}', fr: 'Connecté en tant que {0} via {1} · {2}', es: 'Conectado como {0} mediante {1} · {2}' },
  'Test the Coach': { it: 'Prova il Coach', de: 'Coach testen', fr: 'Tester le Coach', es: 'Probar el Coach' },
  'Disconnect': { it: 'Disconnetti', de: 'Trennen', fr: 'Déconnecter', es: 'Desconectar' },
  'The stored credential expired — connect again.': { it: 'La credenziale salvata è scaduta: collegati di nuovo.', de: 'Die gespeicherten Zugangsdaten sind abgelaufen – verbinde dich erneut.', fr: "L'identifiant enregistré a expiré : reconnectez-vous.", es: 'La credencial guardada caducó: vuelve a conectarte.' },
  'The old Claude credential is no longer used. Add a Claude Code setup token instead.': {
    it: 'La vecchia credenziale Claude non si usa più. Aggiungi invece un setup token di Claude Code.',
    de: 'Die alten Claude-Zugangsdaten werden nicht mehr verwendet. Füge stattdessen ein Claude Code Setup-Token hinzu.',
    fr: "L'ancien identifiant Claude n'est plus utilisé. Ajoutez plutôt un jeton de configuration Claude Code.",
    es: 'La credencial antigua de Claude ya no se usa. Añade en su lugar un token de configuración de Claude Code.' },
  "The stored credential can't be decrypted — this usually means ./data was restored without its {0} file. Connect again.": {
    it: 'Non riesco a decifrare la credenziale salvata: di solito vuol dire che ./data è stata ripristinata senza il suo file {0}. Collegati di nuovo.',
    de: 'Die gespeicherten Zugangsdaten lassen sich nicht entschlüsseln – meist wurde ./data ohne die Datei {0} wiederhergestellt. Verbinde dich erneut.',
    fr: "Impossible de déchiffrer l'identifiant enregistré : en général, ./data a été restauré sans son fichier {0}. Reconnectez-vous.",
    es: 'No se puede descifrar la credencial guardada: normalmente significa que ./data se restauró sin su archivo {0}. Vuelve a conectarte.' },
  'Add CLI token': { it: 'Aggiungi token CLI', de: 'CLI-Token hinzufügen', fr: 'Ajouter un jeton CLI', es: 'Añadir token CLI' },
  'Sign in with ChatGPT': { it: 'Accedi con ChatGPT', de: 'Mit ChatGPT anmelden', fr: 'Se connecter avec ChatGPT', es: 'Iniciar sesión con ChatGPT' },
  'Use an API key': { it: 'Usa una chiave API', de: 'API-Schlüssel verwenden', fr: 'Utiliser une clé API', es: 'Usar una clave API' },
  'Who can use it': { it: 'Chi può usarlo', de: 'Wer ihn nutzen darf', fr: 'Qui peut l’utiliser', es: 'Quién puede usarlo' },
  'Only me (admin)': { it: 'Solo io (admin)', de: 'Nur ich (Admin)', fr: 'Moi seul (admin)', es: 'Solo yo (admin)' },
  'Everyone': { it: 'Tutti', de: 'Alle', fr: 'Tout le monde', es: 'Todos' },
  'Users, trainers and clients do not see the Coach anywhere in the app.': { it: 'Utenti, trainer e clienti non vedono il Coach da nessuna parte nell’app.', de: 'Nutzer, Trainer und Kunden sehen den Coach nirgends in der App.', fr: 'Utilisateurs, coachs et clients ne voient le Coach nulle part dans l’app.', es: 'Usuarios, entrenadores y clientes no ven el Coach en ninguna parte de la app.' },
  'Every account can turn the Coach on for itself. Each request runs on your provider account.': { it: 'Ogni account può attivare il Coach per sé. Ogni richiesta usa il tuo account del provider.', de: 'Jedes Konto kann den Coach für sich einschalten. Jede Anfrage läuft über dein Anbieter-Konto.', fr: 'Chaque compte peut activer le Coach pour lui-même. Chaque requête passe par ton compte fournisseur.', es: 'Cada cuenta puede activar el Coach para sí misma. Cada petición usa tu cuenta del proveedor.' },
  'Limits': { it: 'Limiti', de: 'Limits', fr: 'Limites', es: 'Límites' },
  'Per user / day': { it: 'Per utente / giorno', de: 'Pro Nutzer / Tag', fr: 'Par utilisateur / jour', es: 'Por usuario / día' },
  'Whole instance / day': { it: 'Intero server / giorno', de: 'Ganze Instanz / Tag', fr: 'Toute l’instance / jour', es: 'Todo el servidor / día' },
  '0 = no limit. Every job is one session on your provider account.': { it: '0 = nessun limite. Ogni analisi è una sessione sul tuo account del provider.', de: '0 = kein Limit. Jeder Job ist eine Sitzung auf deinem Anbieterkonto.', fr: '0 = aucune limite. Chaque tâche est une session sur votre compte du fournisseur.', es: '0 = sin límite. Cada tarea es una sesión en tu cuenta del proveedor.' },
  'Model': { it: 'Modello', de: 'Modell', fr: 'Modèle', es: 'Modelo' },
  '(the provider default)': { it: '(predefinito del provider)', de: '(Standard des Anbieters)', fr: '(par défaut du fournisseur)', es: '(predeterminado del proveedor)' },
  'Last failure': { it: 'Ultimo errore', de: 'Letzter Fehler', fr: 'Dernier échec', es: 'Último fallo' },
  'Recent jobs': { it: 'Analisi recenti', de: 'Letzte Jobs', fr: 'Tâches récentes', es: 'Tareas recientes' },
  'scheduled': { it: 'programmata', de: 'geplant', fr: 'planifiée', es: 'programada' },
  'connected': { it: 'collegato', de: 'verbunden', fr: 'connecté', es: 'conectado' },
  'n/a': { it: 'n/d', de: 'k. A.', fr: 'n/a', es: 'n/d' },
  'needed': { it: 'richiesta', de: 'nötig', fr: 'requis', es: 'necesaria' },
  'unreadable': { it: 'illeggibile', de: 'unlesbar', fr: 'illisible', es: 'ilegible' },
  'replace': { it: 'da sostituire', de: 'ersetzen', fr: 'à remplacer', es: 'reemplazar' },
  'Claude Code setup token': { it: 'setup token di Claude Code', de: 'Claude Code Setup-Token', fr: 'jeton de configuration Claude Code', es: 'token de configuración de Claude Code' },
  'ChatGPT CLI login': { it: 'accesso ChatGPT da CLI', de: 'ChatGPT-CLI-Anmeldung', fr: 'connexion ChatGPT en CLI', es: 'inicio de sesión de ChatGPT por CLI' },
  'legacy token': { it: 'token vecchio', de: 'altes Token', fr: 'ancien jeton', es: 'token antiguo' },
  'API key': { it: 'chiave API', de: 'API-Schlüssel', fr: 'clé API', es: 'clave API' },
  'credential': { it: 'credenziale', de: 'Zugangsdaten', fr: 'identifiant', es: 'credencial' },
  'Connected ✅': { it: 'Collegato ✅', de: 'Verbunden ✅', fr: 'Connecté ✅', es: 'Conectado ✅' },
  'Saved, but the test failed: {0}': { it: 'Salvato, ma il test non è riuscito: {0}', de: 'Gespeichert, aber der Test ist fehlgeschlagen: {0}', fr: 'Enregistré, mais le test a échoué : {0}', es: 'Guardado, pero la prueba falló: {0}' },
  'Connect {0}': { it: 'Collega {0}', de: '{0} verbinden', fr: 'Connecter {0}', es: 'Conectar {0}' },
  "On a trusted computer where you use Claude Code, run {0}, complete its normal browser sign-in, then paste the token it prints here. This app never opens or handles Claude's authorization flow.": {
    it: 'Su un computer fidato dove usi Claude Code, esegui {0}, completa il normale accesso dal browser, poi incolla qui il token che stampa. Questa app non apre né gestisce mai il flusso di autorizzazione di Claude.',
    de: 'Führe auf einem vertrauenswürdigen Computer, auf dem du Claude Code nutzt, {0} aus, schließe die normale Anmeldung im Browser ab und füge dann das ausgegebene Token hier ein. Diese App öffnet oder verarbeitet niemals Claudes Autorisierungsablauf.',
    fr: "Sur un ordinateur de confiance où vous utilisez Claude Code, lancez {0}, terminez la connexion habituelle dans le navigateur, puis collez ici le jeton affiché. Cette app n'ouvre ni ne gère jamais le processus d'autorisation de Claude.",
    es: 'En un ordenador de confianza donde uses Claude Code, ejecuta {0}, completa el inicio de sesión normal en el navegador y pega aquí el token que muestra. Esta app nunca abre ni gestiona el proceso de autorización de Claude.' },
  'paste setup token': { it: 'incolla il setup token', de: 'Setup-Token einfügen', fr: 'collez le jeton de configuration', es: 'pega el token de configuración' },
  'Save and test': { it: 'Salva e prova', de: 'Speichern und testen', fr: 'Enregistrer et tester', es: 'Guardar y probar' },
  'ChatGPT connected ✅': { it: 'ChatGPT collegato ✅', de: 'ChatGPT verbunden ✅', fr: 'ChatGPT connecté ✅', es: 'ChatGPT conectado ✅' },
  "This starts Codex's official ChatGPT device-code sign-in inside the private Coach runtime. On your iPad or another trusted browser, open the link and enter the one-time code it shows. No API key is used or stored by {0}.": {
    it: 'Avvia l’accesso ufficiale a ChatGPT di Codex con codice dispositivo, dentro il runtime privato del Coach. Sul tuo iPad o su un altro browser fidato apri il link e inserisci il codice monouso che mostra. {0} non usa né salva nessuna chiave API.',
    de: 'Startet die offizielle ChatGPT-Anmeldung von Codex per Gerätecode in der privaten Coach-Laufzeit. Öffne auf deinem iPad oder einem anderen vertrauenswürdigen Browser den Link und gib den angezeigten Einmalcode ein. {0} verwendet oder speichert keinen API-Schlüssel.',
    fr: "Lance la connexion ChatGPT officielle de Codex par code d'appareil dans l'environnement privé du Coach. Sur votre iPad ou un autre navigateur de confiance, ouvrez le lien et saisissez le code à usage unique affiché. {0} n'utilise ni ne stocke aucune clé API.",
    es: 'Inicia el acceso oficial de Codex a ChatGPT con código de dispositivo dentro del entorno privado del Coach. En tu iPad u otro navegador de confianza, abre el enlace e introduce el código de un solo uso que muestra. {0} no usa ni guarda ninguna clave API.' },
  'Start device sign-in': { it: 'Avvia accesso con codice', de: 'Geräteanmeldung starten', fr: "Démarrer la connexion par code", es: 'Iniciar acceso con código' },
  'Waiting for ChatGPT sign-in…': { it: 'In attesa dell’accesso a ChatGPT…', de: 'Warte auf ChatGPT-Anmeldung…', fr: 'En attente de la connexion ChatGPT…', es: 'Esperando el inicio de sesión de ChatGPT…' },
  'ChatGPT sign-in did not complete. Start it again.': { it: 'L’accesso a ChatGPT non si è concluso. Riprova.', de: 'Die ChatGPT-Anmeldung wurde nicht abgeschlossen. Starte sie erneut.', fr: "La connexion ChatGPT n'a pas abouti. Relancez-la.", es: 'El inicio de sesión de ChatGPT no se completó. Vuelve a empezar.' },
  "Codex stores its refreshable CLI login cache in this server's private Coach volume. It is treated like a password and is never shown in this app.": {
    it: 'Codex salva la sua sessione CLI rinnovabile nel volume privato del Coach su questo server. È trattata come una password e non viene mai mostrata in questa app.',
    de: 'Codex speichert seinen erneuerbaren CLI-Anmeldecache im privaten Coach-Volume dieses Servers. Er wird wie ein Passwort behandelt und in dieser App nie angezeigt.',
    fr: "Codex enregistre son cache de connexion CLI renouvelable dans le volume privé du Coach sur ce serveur. Il est traité comme un mot de passe et n'est jamais affiché dans cette app.",
    es: 'Codex guarda su caché de inicio de sesión CLI renovable en el volumen privado del Coach de este servidor. Se trata como una contraseña y nunca se muestra en esta app.' },
  'Key saved ✅': { it: 'Chiave salvata ✅', de: 'Schlüssel gespeichert ✅', fr: 'Clé enregistrée ✅', es: 'Clave guardada ✅' },
  '{0} API key': { it: 'Chiave API {0}', de: '{0}-API-Schlüssel', fr: 'Clé API {0}', es: 'Clave API de {0}' },
  'Stored encrypted on this server and passed to the provider runtime only while a job runs. It is never shown again and never leaves the server.': {
    it: 'Salvata cifrata su questo server e passata al runtime del provider solo mentre un’analisi è in corso. Non viene più mostrata e non lascia mai il server.',
    de: 'Verschlüsselt auf diesem Server gespeichert und nur während eines Jobs an die Laufzeit des Anbieters übergeben. Er wird nie wieder angezeigt und verlässt nie den Server.',
    fr: "Stockée chiffrée sur ce serveur et transmise à l'environnement du fournisseur uniquement pendant une tâche. Elle n'est plus jamais affichée et ne quitte jamais le serveur.",
    es: 'Se guarda cifrada en este servidor y se pasa al entorno del proveedor solo mientras se ejecuta una tarea. No se vuelve a mostrar y nunca sale del servidor.' },
  'Save key': { it: 'Salva chiave', de: 'Schlüssel speichern', fr: 'Enregistrer la clé', es: 'Guardar clave' },

  // ---- account: passkeys, recovery, deletion ----
  'Account': { it: 'Account', de: 'Konto', fr: 'Compte', es: 'Cuenta' },
  '{0} passkey': { it: '{0} passkey', de: '{0} Passkey', fr: '{0} passkey', es: '{0} passkey' },
  '{0} passkeys': { it: '{0} passkey', de: '{0} Passkeys', fr: '{0} passkeys', es: '{0} passkeys' },
  'Recovery code': { it: 'Codice di recupero', de: 'Wiederherstellungscode', fr: 'Code de récupération', es: 'Código de recuperación' },
  'New recovery code': { it: 'Nuovo codice di recupero', de: 'Neuer Wiederherstellungscode', fr: 'Nouveau code de récupération', es: 'Nuevo código de recuperación' },
  'Code active until {0}': { it: 'Codice attivo fino al {0}', de: 'Code gültig bis {0}', fr: 'Code valable jusqu’au {0}', es: 'Código válido hasta el {0}' },
  '{0} opens the app, taps “Lost your passkey?” and enters this code. It works once, for 48 hours; their old passkeys then stop working and every device is signed out.': {
    it: '{0} apre l’app, tocca “Hai perso la passkey?” e inserisce questo codice. Funziona una volta sola, per 48 ore; poi le vecchie passkey smettono di funzionare e tutti i dispositivi vengono disconnessi.',
    de: '{0} öffnet die App, tippt auf „Passkey verloren?“ und gibt diesen Code ein. Er funktioniert einmal, 48 Stunden lang; danach funktionieren die alten Passkeys nicht mehr und alle Geräte werden abgemeldet.',
    fr: '{0} ouvre l’app, touche « Passkey perdue ? » et saisit ce code. Il fonctionne une seule fois, pendant 48 heures ; ensuite les anciennes passkeys ne fonctionnent plus et tous les appareils sont déconnectés.',
    es: '{0} abre la app, toca «¿Perdiste tu passkey?» e introduce este código. Funciona una sola vez, durante 48 horas; después las passkeys antiguas dejan de funcionar y se cierra la sesión en todos los dispositivos.' },
  'Copy': { it: 'Copia', de: 'Kopieren', fr: 'Copier', es: 'Copiar' },
  'Done': { it: 'Fatto', de: 'Fertig', fr: 'Terminé', es: 'Hecho' },
  'Delete account': { it: 'Elimina account', de: 'Konto löschen', fr: 'Supprimer le compte', es: 'Eliminar cuenta' },
  'Delete {0}?': { it: 'Eliminare {0}?', de: '{0} löschen?', fr: 'Supprimer {0} ?', es: '¿Eliminar a {0}?' },
  'Removes the profile, passkeys, workouts, routines and body data from the server. This cannot be undone. The credit history stays.': {
    it: 'Rimuove dal server profilo, passkey, allenamenti, schede e dati del corpo. Non si può annullare. Lo storico dei crediti resta.',
    de: 'Entfernt Profil, Passkeys, Trainings, Pläne und Körperdaten vom Server. Das kann nicht rückgängig gemacht werden. Der Credit-Verlauf bleibt erhalten.',
    fr: 'Supprime du serveur le profil, les passkeys, les séances, les programmes et les données corporelles. Action irréversible. L’historique des crédits est conservé.',
    es: 'Elimina del servidor el perfil, las passkeys, los entrenamientos, las rutinas y los datos corporales. No se puede deshacer. El historial de créditos se conserva.' },
  'Delete': { it: 'Elimina', de: 'Löschen', fr: 'Supprimer', es: 'Eliminar' },
  'Account deleted': { it: 'Account eliminato', de: 'Konto gelöscht', fr: 'Compte supprimé', es: 'Cuenta eliminada' },
  'Detach or delete its clients first.': { it: 'Prima stacca o elimina i suoi clienti.', de: 'Zuerst seine Kunden lösen oder löschen.', fr: 'Détachez ou supprimez d’abord ses clients.', es: 'Primero desvincula o elimina a sus clientes.' },
  // ---- backup ----
  "Backup": { it: "Backup", de: "Backup", fr: "Sauvegarde", es: "Copia de seguridad" },
  "Backups OK · off the server {0}": { it: "Backup OK · fuori dal server {0}", de: "Backups OK · außerhalb des Servers {0}", fr: "Sauvegardes OK · hors du serveur {0}", es: "Copias OK · fuera del servidor {0}" },
  "No backup recorded yet. On the server run {0} once.": { it: "Nessun backup registrato. Sul server lancia {0} una volta.", de: "Noch kein Backup erfasst. Führe auf dem Server einmal {0} aus.", fr: "Aucune sauvegarde enregistrée. Sur le serveur, lancez {0} une fois.", es: "Aún no hay ninguna copia registrada. En el servidor ejecuta {0} una vez." },
  "On the server: {0} · {1}": { it: "Sul server: {0} · {1}", de: "Auf dem Server: {0} · {1}", fr: "Sur le serveur : {0} · {1}", es: "En el servidor: {0} · {1}" },
  "more than a day old": { it: "più vecchio di un giorno", de: "älter als ein Tag", fr: "date de plus d’un jour", es: "de hace más de un día" },
  "Off the server: not set up. Without it, losing the server loses every account. See {0}.": { it: "Fuori dal server: non configurato. Senza, se perdi il server perdi tutti gli account. Vedi {0}.", de: "Außerhalb des Servers: nicht eingerichtet. Ohne sie gehen bei einem Serververlust alle Konten verloren. Siehe {0}.", fr: "Hors du serveur : non configuré. Sans elle, perdre le serveur fait perdre tous les comptes. Voir {0}.", es: "Fuera del servidor: sin configurar. Sin ella, si pierdes el servidor pierdes todas las cuentas. Consulta {0}." },
  "Off the server: {0}": { it: "Fuori dal server: {0}", de: "Außerhalb des Servers: {0}", fr: "Hors du serveur : {0}", es: "Fuera del servidor: {0}" },
  "Off the server: last copy {0}, more than a day old": { it: "Fuori dal server: ultima copia {0}, più vecchia di un giorno", de: "Außerhalb des Servers: letzte Kopie {0}, älter als ein Tag", fr: "Hors du serveur : dernière copie {0}, date de plus d’un jour", es: "Fuera del servidor: última copia {0}, de hace más de un día" },
  "Off the server: the last upload failed. Last good copy {0}.": { it: "Fuori dal server: l’ultimo caricamento non è riuscito. Ultima copia buona {0}.", de: "Außerhalb des Servers: der letzte Upload ist fehlgeschlagen. Letzte gute Kopie {0}.", fr: "Hors du serveur : le dernier envoi a échoué. Dernière copie valide {0}.", es: "Fuera del servidor: la última subida falló. Última copia buena {0}." },
  "Off the server: the upload failed.": { it: "Fuori dal server: il caricamento non è riuscito.", de: "Außerhalb des Servers: der Upload ist fehlgeschlagen.", fr: "Hors du serveur : l’envoi a échoué.", es: "Fuera del servidor: la subida falló." },
}

const fill = (v, args) => {
  for (let i = 0; i < args.length; i++) v = v.replaceAll('{' + i + '}', args[i])
  return v.includes(UPSTREAM_NAME) ? v.replaceAll(UPSTREAM_NAME, APP_NAME) : v
}

/** Admin translation: the current app language if it is one of ADMIN_LANGS, else English. */
export function ta(s, ...args) {
  const l = getLang()
  const v = (ADMIN_LANGS.includes(l) && ADMIN_STRINGS[s]?.[l]) || s
  return fill(v, args)
}

/** Like ta(), but {0}, {1}… may be React nodes (e.g. <code>…</code>) — returns children. */
export function taNode(s, ...nodes) {
  const l = getLang()
  const v = (ADMIN_LANGS.includes(l) && ADMIN_STRINGS[s]?.[l]) || s
  return v.split(/(\{\d\})/).map((part, i) => {
    const m = /^\{(\d)\}$/.exec(part)
    return createElement(Fragment, { key: i }, m ? nodes[+m[1]] : part)
  })
}

/** ta() with a singular key for 1 and a plural key otherwise: plural(n, '{0} set', '{0} sets'). */
export const plural = (n, one, many, ...rest) => ta(n === 1 ? one : many, n, ...rest)

/** "just now", "5 min fa", "vor 3 Std."… from a timestamp (ms or ISO). */
export function relTime(ts) {
  if (!ts) return ta('never')
  const s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000)
  if (s < 60) return ta('just now')
  if (s < 3600) return ta('{0}m ago', Math.floor(s / 60))
  if (s < 86400) return ta('{0}h ago', Math.floor(s / 3600))
  return ta('{0}d ago', Math.floor(s / 86400))
}
