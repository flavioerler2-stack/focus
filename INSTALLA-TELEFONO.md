# Installare Focus sul telefono

I file si trovano su GitHub: repository `focus` → **Releases** → **Focus per telefoni**.

- `Focus.apk` → Android
- `Focus.ipa` → iPhone

Per creare una nuova versione: **Actions → App per telefoni → Run workflow**.

## Android

1. Sul telefono apri GitHub (app o sito), accedi e scarica `Focus.apk` dalla release.
   In alternativa scaricalo sul PC e copialo sul telefono con il cavo.
2. Apri il file. Android chiede di consentire l'installazione da questa fonte: tocca **Impostazioni → Consenti**.
3. Tocca **Installa**. Se compare Play Protect, scegli **Installa comunque**.

Gli aggiornamenti si installano sopra la versione vecchia e i dati restano.
La chiave di firma è in `C:\Users\Flavi\Focus-firma`: se la perdi, per aggiornare dovrai disinstallare l'app.

## iPhone (sideload con Sideloadly, da Windows)

Serve: il PC, il cavo dell'iPhone, un Apple ID.

1. Installa **iTunes** dal sito Apple (non dal Microsoft Store) e **Sideloadly** da https://sideloadly.io
2. Collega l'iPhone al PC e, sull'iPhone, tocca **Autorizza** questo computer.
3. Apri Sideloadly, trascina `Focus.ipa` nella finestra, scrivi il tuo Apple ID e premi **Start**.
   La password dell'Apple ID la scrivi solo tu, dentro Sideloadly.
4. Sull'iPhone: **Impostazioni → Generali → VPN e gestione dispositivi** → il tuo Apple ID → **Autorizza**.
5. Da iOS 16 in su: **Impostazioni → Privacy e sicurezza → Modalità sviluppatore** → attivala e riavvia.

Con un Apple ID gratuito l'app funziona per **7 giorni**: poi rifai il punto 3.
(Sideloadly può rinnovarla da solo se il PC e l'iPhone sono sulla stessa rete Wi-Fi.)
