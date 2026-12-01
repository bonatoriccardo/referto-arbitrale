# Referto arbitrale

Web app per compilare il referto arbitrale FIR da telefono o PC, anche offline, e generare il PDF da inviare per l'omologazione. Il PDF è il modulo originale (esportato dal file Excel `template/referto.xlsx`) con i dati scritti sopra, quindi il layout non cambia.

- Nessun account: storico e allegati restano sul dispositivo dell'arbitro. Backup esportabile/importabile.
- Google Drive (facoltativo): storico e PDF nella cartella «Referti arbitrali» del Drive dell'arbitro, per ritrovarli su altri dispositivi. Permesso `drive.file`: l'app vede solo i file che crea. Le foto degli allegati restano sul dispositivo (sono già dentro il PDF).
- Allegati cartacei (MOD B, DAE, altri documenti): foto o PDF, uniti nello stesso PDF nell'ordine dei fogli.

## Sviluppo

```
npm test                 # logica e PDF (node:test)
node tools/e2e.mjs /tmp   # prova completa nel browser (Playwright)
node tools/e2e-drive.mjs /tmp   # sincronizzazione tra due telefoni, con Google finto
```

## Grafica

Stessa identità dell'app Quiz Arbitri (repo `quiz-arbitri-veneto`, SOP 02): navy `#002060`, blu FIR `#025FA8`, oro `#9F8946` come unico accento; Barlow e Barlow Condensed in `fonts/` (licenza OFL); logo FIR in `brand/`.

## Carattere del PDF

Il modulo Excel usa Tahoma. `fonts/` contiene il clone libero di Wine (licenza LGPL-2.1+), usato sia per scrivere i dati nel PDF sia, installato in `~/.fonts`, per generare il PDF vuoto con LibreOffice.

## Se la FIR cambia il modulo

1. Sostituisci `template/referto.xlsx`.
2. `python3 tools/make_template.py template/referto.xlsx template/referto-vuoto.xlsx`
3. `python3 tools/make_probe.py template/referto.xlsx template/`
4. Esporta in PDF (stesse impostazioni di stampa) `referto-vuoto.xlsx`, `sonda-tl.xlsx`, `sonda-br.xlsx` → stessi nomi `.pdf` in `template/`.
5. `python3 tools/extract_fields.py template/ src/fields.json`, poi `npm test`.
6. Aggiorna le celle in `src/cells.js` se sono cambiate, e `VERSION` in `sw.js`.

## Attivare Google Drive

Il pannello compare solo quando `CLIENT_ID` in `src/drive.js` è compilato. Serve una volta sola, con un account Google qualsiasi:

1. [console.cloud.google.com](https://console.cloud.google.com) → nuovo progetto (es. «Referto arbitrale»).
2. API e servizi → Libreria → **Google Drive API** → Abilita.
3. Google Auth Platform → Branding: nome app ed e-mail di assistenza. Pubblico: **Esterno**, poi **Pubblica app** (il permesso `drive.file` non richiede la verifica di Google).
4. Client → Crea client → **Applicazione web** → Origini JavaScript autorizzate: l'indirizzo dove è pubblicata l'app (es. `https://<utente>.github.io`).
5. Copia l'ID client (`….apps.googleusercontent.com`) in `CLIENT_ID` e cambia `VERSION` in `sw.js`.
