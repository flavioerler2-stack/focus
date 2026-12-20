# Focus Server

Account online, ruoli, abbonamenti Stripe e funzioni Premium di Focus.

## Avvio

```powershell
cd C:\Users\Flavi\Focus\server
npm install
npm start          # http://localhost:8787
npm test           # test di ruoli, permessi e webhook
```

## Ruoli

| Ruolo    | Come si ottiene                                              | Premium |
|----------|--------------------------------------------------------------|---------|
| Free     | Ogni nuovo account                                            | No      |
| Premium  | Solo da un abbonamento Stripe attivo (aggiornato dai webhook) | Sì      |
| Friends  | Solo il Founder, dal Pannello Founder                         | Sì      |
| Founder  | Solo con lo script qui sotto, sulla macchina del server       | Sì + admin |

Il ruolo viene calcolato dal server a ogni richiesta. Nessuna API permette di
assegnarsi un ruolo: `/me` ignora il campo `role`, e `/admin/*` risponde 403 a chi non è Founder.

## Diventare Founder (procedura amministrativa)

1. Nell'app: Impostazioni → Account Focus → crea l'account online.
2. Sul PC del server:

```powershell
cd C:\Users\Flavi\Focus\server
npm run founder -- IL_TUO_NOME_UTENTE
```

Lo script chiede di riscrivere il nome utente per conferma. `npm run founder -- --list` mostra i Founder.

## Pagamenti Stripe (modalità test)

Stripe richiede che il titolare dell'account sia maggiorenne: se non lo sei, fallo aprire a un genitore.

1. Crea un account su stripe.com e resta in **modalità test**.
2. Copia `.env.example` in `.env` e incolla la chiave segreta di test (`sk_test_...`).
3. Installa la Stripe CLI e inoltra i webhook al server:

```powershell
stripe login
stripe listen --forward-to localhost:8787/webhooks/stripe
```

   La CLI stampa un segreto `whsec_...`: mettilo in `STRIPE_WEBHOOK_SECRET` nel file `.env` e riavvia il server.
4. In Stripe (test) attiva il Customer Portal: Impostazioni → Billing → Customer portal.
5. Nell'app: Premium → "Passa a Premium". Carta di test: `4242 4242 4242 4242`, data futura, CVC qualsiasi.
   Per provare un pagamento fallito: `4000 0000 0000 0341`.

Il prezzo da 4,99 €/mese viene creato automaticamente al primo checkout (lookup key `focus_premium_monthly`).

Eventi gestiti: `checkout.session.completed`, `customer.subscription.created/updated/deleted/paused/resumed`,
`invoice.paid`, `invoice.payment_succeeded`, `invoice.payment_failed`. Ogni evento viene verificato con la firma
Stripe e applicato una sola volta.

## Pubblicazione

Per gli utenti reali il server deve stare online (es. un VPS o Render/Railway con disco persistente),
con HTTPS. Poi ricompila l'app con l'indirizzo del server:

```powershell
$env:VITE_API_URL = "https://api.tuodominio.it"; npx tauri build
```
