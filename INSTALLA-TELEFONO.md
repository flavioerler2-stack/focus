# Installare Focus sul telefono

## iPhone: web app (gratis, non scade mai)

1. Sull'iPhone apri **Safari** (deve essere Safari) e vai su:
   **https://focus-web.onrender.com** (l'indirizzo esatto è nella dashboard di Render, servizio `focus-web`)
2. Tocca il pulsante **Condividi** (il quadrato con la freccia in su).
3. Scorri e tocca **Aggiungi alla schermata Home** → **Aggiungi**.
4. Apri Focus dall'icona nella Home: si apre a schermo intero come un'app vera.

Da sapere:
- I dati restano **sull'iPhone** (non sul PC). Il profilo dell'iPhone è separato da quello del PC.
- Per portare i dati da un dispositivo all'altro: **Altro → Account Focus** (accedi con il tuo account online),
  poi **Impostazioni → Sincronizzazione cloud** → "Salva nel cloud" su un dispositivo e "Scarica dal cloud" sull'altro.
- Funziona anche senza internet (tranne account online e sincronizzazione).
- Le notifiche del timer arrivano solo se Focus è stato aggiunto alla Home (iOS 16.4 o più recente) e gli dai il permesso.
- Se cancelli i dati di Safari o rimuovi l'icona, i dati sull'iPhone si perdono: fai prima un backup nel cloud.

## Android: app (APK)

I file si trovano su GitHub: repository `focus` → **Releases** → **Focus per telefoni** → `Focus.apk`.
Per crearne una nuova versione: **Actions → App per telefoni → Run workflow**.

1. Sul telefono apri GitHub (app o sito), accedi e scarica `Focus.apk`.
   In alternativa scaricalo sul PC e copialo sul telefono con il cavo.
2. Apri il file. Android chiede di consentire l'installazione da questa fonte: tocca **Impostazioni → Consenti**.
3. Tocca **Installa**. Se compare Play Protect, scegli **Installa comunque**.

Gli aggiornamenti si installano sopra la versione vecchia e i dati restano.
La chiave di firma è in `C:\Users\Flavi\Focus-firma`: se la perdi, per aggiornare dovrai disinstallare l'app.

(Anche su Android puoi usare la web app: Chrome → menu ⋮ → **Installa app**.)
