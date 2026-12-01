# Referto arbitrale

Web app per compilare il referto arbitrale FIR da telefono o PC, anche offline, e generare il PDF da inviare per l'omologazione. Il PDF è il modulo originale (esportato dal file Excel `template/referto.xlsx`) con i dati scritti sopra, quindi il layout non cambia.

- Nessun account: storico e allegati restano sul dispositivo dell'arbitro. Backup esportabile/importabile.
- Allegati cartacei (MOD B, DAE, altri documenti): foto o PDF, uniti nello stesso PDF nell'ordine dei fogli.

## Sviluppo

```
npm test                 # logica e PDF (node:test)
node tools/e2e.mjs /tmp   # prova completa nel browser (Playwright)
```

## Carattere

Il modulo Excel usa Tahoma. `fonts/` contiene il clone libero di Wine (licenza LGPL-2.1+), usato sia per scrivere i dati nel PDF sia, installato in `~/.fonts`, per generare il PDF vuoto con LibreOffice.

## Se la FIR cambia il modulo

1. Sostituisci `template/referto.xlsx`.
2. `python3 tools/make_template.py template/referto.xlsx template/referto-vuoto.xlsx`
3. `python3 tools/make_probe.py template/referto.xlsx template/`
4. Esporta in PDF (stesse impostazioni di stampa) `referto-vuoto.xlsx`, `sonda-tl.xlsx`, `sonda-br.xlsx` → stessi nomi `.pdf` in `template/`.
5. `python3 tools/extract_fields.py template/ src/fields.json`, poi `npm test`.
6. Aggiorna le celle in `src/cells.js` se sono cambiate, e `VERSION` in `sw.js`.
