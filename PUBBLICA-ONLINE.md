# Mettere online il server di Focus (gratis, anche a PC spento)

Servizi usati, tutti gratuiti e senza carta di credito:

- **GitHub**: conserva il codice e ogni 10 minuti "sveglia" il server.
- **Turso**: il database nel cloud.
- **Render**: tiene acceso il server.

Le chiavi (token) **non** vanno mai scritte in chat: si incollano solo nei siti indicati o nel file `server\.env`.

## 1. GitHub

1. Crea un account su https://github.com (se non ce l'hai).
2. Crea un repository **privato** chiamato `focus` (senza README).
3. Dimmi il tuo nome utente GitHub: carico io il codice.
   Si aprirà il browser per farti accedere a GitHub: lo fai tu.

## 2. Turso (database)

1. Vai su https://turso.tech e accedi con GitHub.
2. Crea un database chiamato `focus`, regione **Europe (Frankfurt)**.
3. Copia l'indirizzo del database (inizia con `libsql://`).
4. Crea un token: Database → `focus` → **Create Token**. Copialo.
5. Crea il file `C:\Users\Flavi\Focus\server\.env` con queste due righe (servono per lo script Founder):

```
TURSO_DATABASE_URL=libsql://...
TURSO_AUTH_TOKEN=...
```

## 3. Render (server)

1. Vai su https://render.com e accedi con GitHub.
2. **New → Blueprint** → scegli il repository `focus`.
3. Quando chiede le variabili, incolla `TURSO_DATABASE_URL` e `TURSO_AUTH_TOKEN`.
4. Premi **Deploy**. Alla fine trovi l'indirizzo del server, tipo `https://focus-server-xxxx.onrender.com`.
5. Dimmi l'indirizzo (non è segreto).

## 4. Tenere il server sempre sveglio

Su GitHub, nel repository `focus`: **Settings → Secrets and variables → Actions → Variables → New variable**

- Nome: `FOCUS_SERVER_URL`
- Valore: l'indirizzo di Render (punto 3.4)

Il controllo automatico in `.github/workflows/keep-awake.yml` chiama il server ogni 10 minuti.

## 5. Poi faccio io

- Ricompilo l'app con l'indirizzo online e la provo.
- Tu crei di nuovo l'account online dall'app (Impostazioni → Account Focus).
- Io ti rendo di nuovo Founder sul database online.
