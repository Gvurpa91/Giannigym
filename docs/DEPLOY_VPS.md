# Mettere G-Gym online su un VPS

Alla fine di questa guida hai l'app raggiungibile a `https://gym.tuodominio.it`, con login
tramite passkey (Face ID, Touch ID, impronta) e dati sincronizzati tra telefono e computer.
Tempo richiesto: circa mezz'ora, più l'attesa del DNS.

Cosa serve:

- **Un VPS Linux** sempre acceso. Basta 1 vCPU, 2 GB di RAM, 20 GB di disco. Ubuntu 24.04 è
  la scelta più semplice. Fornitori comuni: Hetzner, Contabo, OVH, DigitalOcean, Netcup. I
  prezzi partono da pochi euro al mese; controllali sul sito del fornitore.
- **Un nome a dominio** che puoi configurare, oppure un sottodominio gratuito (DuckDNS,
  FreeDNS). Le passkey sono legate al nome esatto: sceglilo prima di creare i profili, perché
  cambiarlo dopo invalida tutti i login.
- Un computer da cui collegarti in SSH al VPS.

> Tutto quello che segue va eseguito **sul VPS**, dopo esserti collegato con
> `ssh root@IP_DEL_VPS`.

## 0. Se usi Oracle Cloud "Always Free" (0 €)

Oracle regala a tempo indefinito una macchina ARM (shape Ampere A1). Nel 2026 il limite gratuito
è di 2 OCPU e 12 GB di RAM in totale: una istanza da **1 OCPU e 6 GB** è più che sufficiente.
Differenze rispetto a un VPS normale, da tenere presenti mentre segui la guida:

- **Registrazione**: https://www.oracle.com/cloud/free/. Chiede una carta ma non addebita
  nulla finché resti nei limiti gratuiti. La "home region" (scegli **Milan** o **Frankfurt**) non
  si cambia più dopo.
- **Creazione**: Compute → Instances → Create instance. Image **Ubuntu 24.04** (aarch64),
  shape **Ampere → VM.Standard.A1.Flex** con 1 OCPU e 6 GB, IP pubblico assegnato. In "Add SSH
  keys" scegli **Generate a key pair** e scarica la chiave privata: è l'unico modo per entrare.
  Se compare "Out of host capacity", riprova più tardi o cambia availability domain.
- **Accesso**: l'utente è `ubuntu`, non `root`, con la chiave scaricata:
  `ssh -i ~/Downloads/ssh-key-XXXX.key ubuntu@IP` (su Windows funziona uguale in PowerShell;
  se la chiave viene rifiutata per permessi troppo aperti, su Mac/Linux `chmod 600` sul file).
  Tutti i comandi della guida vanno preceduti da `sudo`, oppure entra una volta con `sudo -i`.
- **Firewall, due livelli.** Oracle blocca tutto tranne SSH sia nella rete virtuale sia dentro
  la macchina, e `ufw` non basta:
  1. Nel pannello: Networking → Virtual cloud networks → la tua VCN → Security Lists →
     Default Security List → **Add Ingress Rules**. Aggiungi tre regole con Source
     `0.0.0.0/0`: TCP porta 80, TCP porta 443, UDP porta 443.
  2. Dentro la macchina, al posto dei comandi `ufw` della sezione 2:
     ```bash
     sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
     sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
     sudo iptables -I INPUT 6 -m state --state NEW -p udp --dport 443 -j ACCEPT
     sudo netfilter-persistent save
     ```
- **Inattività**: Oracle si riserva di recuperare le istanze gratuite inattive. Usare l'app
  regolarmente basta; in ogni caso tieni il backup della cartella `data` (sezione 7): con quello
  ricrei tutto altrove in dieci minuti, mantenendo lo stesso dominio e quindi le stesse passkey.

## 1. DNS

Nel pannello del tuo dominio crea un record **A** che punti `gym.tuodominio.it` all'indirizzo
IPv4 del VPS (e un record **AAAA** se il VPS ha anche IPv6). Fallo subito, così mentre installi
il resto il DNS si propaga. Verifica da qualsiasi computer:

```bash
nslookup gym.tuodominio.it
```

Deve rispondere con l'IP del VPS.

## 2. Docker

```bash
apt update && apt upgrade -y
curl -fsSL https://get.docker.com | sh
docker compose version      # deve stampare una versione 2.x o superiore
```

Apri le porte necessarie se il VPS ha un firewall (Ubuntu usa `ufw`; molti fornitori hanno
anche un firewall nel pannello web, da aprire allo stesso modo; su Oracle vedi la sezione 0):

```bash
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw enable
```

## 3. Scarica G-Gym

```bash
git clone https://github.com/Gvurpa91/Giannigym /opt/giannigym
cd /opt/giannigym
cp .env.example .env
nano .env
```

Nel file `.env` imposta queste righe (sostituisci il dominio con il tuo; le altre righe
puoi lasciarle come sono):

```ini
RP_ID=gym.tuodominio.it
ORIGIN=https://gym.tuodominio.it
WEB_PORT=8080
WEB_BIND=127.0.0.1
DOMAIN=gym.tuodominio.it
RP_NAME=G-Gym
```

`WEB_BIND=127.0.0.1` fa sì che la porta 8080 senza HTTPS sia raggiungibile solo dall'interno
del server: dall'esterno si passa unicamente da Caddy, sulla 443.

## 4. Avvia

```bash
docker compose -f docker-compose.yml -f docker-compose.caddy.yml up -d --build
```

La prima volta impiega qualche minuto: compila il frontend, scarica le immagini degli
esercizi (circa 140 MB) e Caddy richiede il certificato a Let's Encrypt. Controlla:

```bash
docker compose -f docker-compose.yml -f docker-compose.caddy.yml ps
docker compose -f docker-compose.yml -f docker-compose.caddy.yml logs caddy | tail -20
curl -s https://gym.tuodominio.it/api/health
```

L'ultimo comando deve rispondere `{"ok":true,...}`. Se Caddy segnala errori sul certificato,
quasi sempre il DNS non è ancora propagato o le porte 80 e 443 sono chiuse: sistema e riavvia
con `docker compose ... restart caddy`.

## 5. Primo profilo e installazione sul telefono

1. Apri `https://gym.tuodominio.it` da Safari sull'iPhone.
2. Tocca **Crea profilo**, scegli un nome e conferma con Face ID. Quella è la tua passkey.
3. Condividi → **Aggiungi alla schermata Home**: da lì in poi si apre come un'app.
4. Sul computer apri lo stesso indirizzo e accedi con la stessa passkey (tramite iCloud
   Keychain compare da sola, oppure scansioni il QR con il telefono). Vedrai gli stessi
   allenamenti.

Come funziona la sincronizzazione: ogni modifica parte verso il server dopo circa un secondo
e mezzo e viene scaricata all'apertura dell'app su un altro dispositivo. Se sei offline resta
in attesa e parte alla riconnessione. Vince l'ultimo salvataggio.

## 6. Chiudi le iscrizioni e diventa amministratore (consigliato)

Finché non lo fai, chiunque trovi l'indirizzo può crearsi un profilo. Dopo aver creato il tuo:

```bash
grep -o '"id":"[^"]*"' /opt/giannigym/data/db.json | head
```

Copia il tuo id, poi in `.env` aggiungi:

```ini
ADMIN_UIDS=il_tuo_id
INVITE_ONLY=1
```

e riavvia:

```bash
docker compose -f docker-compose.yml -f docker-compose.caddy.yml up -d
```

Da quel momento in Impostazioni compare la **dashboard admin**, da cui generi i codici invito
per far entrare chi vuoi tu. I profili già creati continuano a funzionare.

## 7. Backup

Tutto sta nella cartella `/opt/giannigym/data`: profili, chiavi pubbliche delle passkey,
allenamenti di ciascun utente, chiave di sessione. Ci sono tre livelli di protezione.

1. **Copia notturna sul server.** `scripts/backup.sh` crea un archivio compresso di `data`,
   ne verifica la leggibilità e tiene gli ultimi 14 in `/opt/giannigym/backups`, con un link
   `latest.tgz` al più recente. Lo pianifica ogni notte `scripts/server-setup.sh` (sezione 8);
   a mano:
   ```bash
   giannigym-backup
   ```
   Protegge da un aggiornamento andato male o da un file rovinato, **non** dalla perdita
   dell'intero server.
2. **Copia fuori dal server, automatica.** Ogni notte, dopo la copia locale, lo stesso script
   cifra l'archivio (AES-256) e lo carica in un bucket di Oracle Object Storage. Se il server si
   rompe o viene cancellato, gli account si recuperano da lì. Si configura una volta sola
   (sezione 7.1). Lo stato dell'ultimo backup compare in cima al pannello di amministrazione:
   in rosso se il caricamento non è riuscito o se l'ultima copia ha più di un giorno.
3. **Backup dall'app.** Ogni utente può esportare i propri dati da Impostazioni → Esporta backup.
   Su iPhone si apre il foglio di condivisione: scegli "Salva in File" o iCloud. Se non esporti
   da 30 giorni, la Home lo ricorda con una scheda.

### 7.1 Configurare la copia fuori dal server (una volta)

Nella console Oracle (cloud.oracle.com). I nomi delle voci possono cambiare leggermente.

1. **Crea il bucket.** Menu ☰ → *Storage* → *Buckets* (sotto Object Storage). Controlla di
   essere nel compartment giusto, poi *Create Bucket*: nome `ggym-backup`, il resto com'è
   (privato, cifratura gestita da Oracle).
2. **Pulizia automatica.** Nel bucket: *Lifecycle Policy Rules* → *Create Rule*: azione
   *Delete*, oggetti più vecchi di **30** giorni. Senza questa regola le copie si accumulano.
   Lo spazio gratuito Always Free è di 20 GB in totale.
3. **Link di caricamento.** Nel bucket: *Pre-Authenticated Requests* → *Create*:
   - target: **Bucket** (non un singolo oggetto);
   - accesso: **Permit object writes** (solo scrittura);
   - scadenza: lontana, per esempio fra 5 anni. Quando scade il pannello admin lo segnala.

   Copia subito l'URL: Oracle lo mostra **una sola volta**. Finisce con `/o/`.
4. **Sul server** (da Termius o dal PC):
   ```bash
   giannigym-backup --setup-offsite
   ```
   Incolla l'URL e premi Invio. Il comando crea la chiave di cifratura, la stampa e fa subito
   un backup di prova.
5. **Salva la chiave fuori dal server**, per esempio nell'app Password dell'iPhone. Senza la
   chiave le copie non si aprono. Finché il server esiste la ristampi con
   `giannigym-backup --show-key`.

Il link permette solo di caricare file: non può leggere né elencare le copie già nel bucket.
L'URL e la chiave stanno in `/etc/giannigym/`, leggibili solo da root.

`giannigym-update` fa la copia locale ma non la carica: la copia fuori dal server parte con
il backup notturno, o a mano con `giannigym-backup`.

### 7.2 Avviso via email se il backup non riesce (una volta)

Il pannello admin mostra lo stato del backup solo quando lo apri. Se il server è spento o il
backup notturno non parte, nessuno lo nota. Un servizio esterno gratuito risolve: ogni backup
gli manda un segnale e, se il segnale è "fallito" o non arriva in tempo, ti manda un'email.

1. Registrati su **healthchecks.io** (piano gratuito).
2. *Add Check*: nome `G-Gym backup`, *Period* **1 day**, *Grace* **2 hours**.
3. Copia il *ping URL* del check (`https://hc-ping.com/…`). Le email vanno all'indirizzo con
   cui ti sei registrato; in *Integrations* puoi aggiungere altri canali.
4. Sul server:
   ```bash
   giannigym-backup --setup-alert
   ```
   Incolla l'URL e premi Invio. Il comando fa subito un backup: su healthchecks.io il check
   diventa verde.

Funziona anche con altri servizi che accettano un segnale all'URL e un errore all'URL con
`/fail` in fondo. `giannigym-update` non manda segnali.

### 7.3 Ripristinare

Per ripristinare un archivio: ferma l'app, sostituisci `data`, riavvia.
```bash
cd /opt/giannigym && sudo docker compose -f docker-compose.yml -f docker-compose.caddy.yml down
sudo mv data data.old && sudo tar -xzf backups/latest.tgz
sudo docker compose -f docker-compose.yml -f docker-compose.caddy.yml up -d
```

**Da una copia fuori dal server** (per esempio su un server nuovo):
1. Nel bucket, accanto alla copia più recente (`giannigym-AAAA-MM-GG_HHMM.tgz.enc`), crea una
   *Pre-Authenticated Request* sull'oggetto con accesso in lettura e scadenza breve, poi
   scaricala sul server:
   ```bash
   curl -fo /tmp/copia.tgz.enc "URL-DI-LETTURA"
   ```
2. Decifrala con la chiave salvata (al posto di `CHIAVE`):
   ```bash
   printf '%s\n' 'CHIAVE' | sudo openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass stdin -in /tmp/copia.tgz.enc -out /opt/giannigym/backups/ripristino.tgz
   ```
3. Ripeti i comandi qui sopra usando `backups/ripristino.tgz` al posto di `backups/latest.tgz`,
   poi cancella `/tmp/copia.tgz.enc` e la richiesta di lettura dalla console.

## 8. Aggiornare

**Una volta sola**, dopo aver scaricato una versione che contiene `scripts/server-setup.sh`:

```bash
cd /opt/giannigym && git pull
sudo sh scripts/server-setup.sh
```

Lo script installa due comandi, pianifica il backup notturno alle 03:17 (recuperato al riavvio
se il server era spento) e attiva gli aggiornamenti di sicurezza automatici del sistema
operativo: `dnf-automatic` su Oracle Linux, `unattended-upgrades` su Ubuntu. Si può rilanciare
senza problemi.

**Da quel momento**, per aggiornare G-Gym basta:

```bash
giannigym-update
```

Senza `sudo` davanti: il comando chiede da solo i permessi. Su Oracle Linux `sudo giannigym-update`
risponde "command not found", perché lì `sudo` non cerca nella cartella `/usr/local/bin`.

Il comando fa nell'ordine:
1. un backup di `data/`;
2. scarica il codice nuovo;
3. ricostruisce e riavvia l'app, con Caddy se nel `.env` c'è `DOMAIN`;
4. aspetta che l'API risponda;
5. cancella le immagini Docker vecchie per non riempire il disco.

Se non c'è niente di nuovo si ferma subito. `giannigym-update --force` ricostruisce comunque.
`giannigym-backup` fa solo il backup.

Gli aggiornamenti del kernel diventano attivi solo al riavvio: ogni tanto esegui `sudo reboot`.
L'app ripartirà da sola.

I dati in `data/` e i certificati nel volume di Caddy non vengono toccati.

## 9. Sapere se l'app è giù

Un servizio esterno gratuito chiama ogni pochi minuti `/api/health` e ti avvisa se l'app non
risponde. Per esempio con **UptimeRobot** (anche app per iPhone, con notifiche push):
*New monitor* → tipo **HTTP(s)**, URL `https://IL-TUO-DOMINIO/api/health` (senza dominio:
`http://IP-DEL-SERVER:8080/api/health`), intervallo 5 minuti, avviso alla tua email.
Il backup notturno ha il suo avviso, nella sezione 7.2.

## Problemi frequenti

| Sintomo | Causa probabile | Rimedio |
|---|---|---|
| Il browser dice "connessione non sicura" | Caddy non ha ancora il certificato | DNS non propagato o porte 80/443 chiuse: controlla `logs caddy` |
| Il pulsante passkey non compare o fallisce | `RP_ID`/`ORIGIN` diversi dall'indirizzo nel browser | Devono coincidere esattamente con il dominio in barra, con `https://` in `ORIGIN` |
| Dal telefono vedi solo la modalità ospite | Stai aprendo `http://IP:8080` | Usa sempre `https://gym.tuodominio.it` |
| Le animazioni degli esercizi mancano | Download dei media fallito al primo avvio | `docker compose ... up media` e poi riavvia `web` |
| Un utente ha perso la passkey (telefono perso o cambiato) | La passkey stava solo su quel dispositivo | Pannello admin → l'utente → **Nuovo codice di recupero**. L'utente tocca "Hai perso la passkey?" nella schermata di accesso e inserisce il codice: crea una passkey nuova e i dati restano. Il codice vale 48 ore e una volta sola |
| Hai cambiato dominio e nessuno riesce a entrare | Le passkey erano legate al vecchio nome | Prima del cambio, genera dal pannello admin un codice di recupero per ogni profilo (valgono 48 ore): sul nuovo dominio ognuno crea una passkey nuova e i dati restano. Il tuo account admin non ha chi gli generi un codice: tienilo per ultimo o scegli il dominio prima |

Per il resto (notifiche, Coach AI opzionale, più utenti) vale la guida generale in
[SELF_HOSTING.md](SELF_HOSTING.md).
