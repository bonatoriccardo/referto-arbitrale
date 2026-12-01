# Referto Arbitrale Web App — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Una web app offline (telefono e PC), usabile da qualunque arbitro con il proprio storico dei referti, che guida l'arbitro nella compilazione del referto FIR e produce un PDF **visivamente identico** a quello che oggi esce dal file Excel `00_Referto_Arbitrale_8.xlsx`.

**Architecture:** Il layout non viene ricostruito: il PDF vuoto esportato una volta dall'Excel è lo sfondo, e l'app ci scrive sopra i valori alle coordinate delle celle (pdf-lib). Le coordinate si ricavano in automatico: uno script scrive un'etichetta unica in ogni cella di input dell'Excel, esporta il PDF e legge le posizioni delle etichette (`pdftotext -bbox`). Il modulo dell'app tiene uno stato JSON; una funzione pura replica le formule Excel e trasforma lo stato in `{ "Foglio!Cella": "testo" }`.

**Tech Stack:** HTML + JS vanilla (ES modules, nessun build), pdf-lib 1.17.1 vendorizzato, service worker per l'offline, `node:test` per i test della logica, Python 3 + openpyxl + poppler-utils per lo script di mappatura, GitHub Pages per l'hosting.

**Spec:** questa analisi (sezione "Cosa fa oggi l'Excel" qui sotto) + file sorgente `uploads/hearth/` (copia in `template/referto.xlsx`).

## Cosa fa oggi l'Excel (spec)

Fogli visibili e stampati (area di stampa A4 verticale): `Mail` (A1:M46), `CARTELLINO` = MOD F (A1:AN51), `MOD A` (A1:AB51), `MOD C` (A1:X56), `MOD C1` (A1:X56), `MOD D` (A1:W48). `DatiReferto` è solo input. Nascosti: `CAMPIONATI` (10 voci), `Comitati` (20 comitati con via, CAP, comune, tel1, tel2, e-mail). Nessuna macro: solo formule, convalide e fogli protetti (le celle sbloccate sono gli input: 728 in tutto).

Formule da replicare (tutte in `src/cells.js`):
- Comitato → via/CAP/comune/telefoni/e-mail (VLOOKUP su `Comitati`). Intestazione Mail H12 = `UPPER(comitato) + " Ufficio del Giudice Sportivo"`, tranne per "Ufficio Giudice Sportivo C.O.".
- Nome arbitro = `nome cognome` (Mail, CARTELLINO F43, MOD A D7); firma = `cognome nome` (MOD A S43, C/C1 P53, D L44, CARTELLINO M48).
- Gara = `campionato: casa   -   ospite` (Mail C17, MOD D E1). Data/ora/campo/località copiate su tutti i fogli.
- Giudici di linea: DatiReferto B24/B25 (nomi) e I24/I25 (tessere) → CARTELLINO A19/I19/A22/I22, MOD A D8/D9/Y8/Y9.
- Punteggio MOD A: per ogni squadra e tempo conta le caselle non vuote del cartellino (mete A9:E11 / H9:L11, trasf. righe 12-14, puniz. 15-16, drop 17-18; 2° tempo righe 32-41). Punti = mete×5 + trasf×2 + puniz×3 + drop×3.
- Inizio/fine tempi MOD A D11/G11/N11/Q11 = CARTELLINO G5/J5/G28/J28.
- Sostituzioni temporanee MOD A: ogni riga inserita (righe pari 24-34) genera la riga di rientro speculare sotto (esce↔entra).
- MOD A J36 "X" se c'è almeno un giallo; T36 "X" se c'è un 2° giallo o rosso; AB37 "X" se DOC > 0.
- Mail fogli allegati: A=1, B=2, C=1 se MOD C ha dati, C1=1 se MOD C1 ha dati, D=1, D/AA=0, F=1, DAE=1, DOC=0 (B, D/AA, DAE, DOC modificabili). Totale fogli J13 = somma+1.
- Numero foglio: MOD C = A+B+C... cioè `SUM(Mail!C25:E25)+1`, C1 = `SUM(C25:F25)+1`, D = `SUM(C25:G25)+1`, CARTELLINO = `SUM(C25:J25)+1`; "di" = totale.
- Istruzione 6 dell'Excel: inviare un solo PDF con solo i fogli compilati, sempre Mail e MOD D.

Difetti dell'Excel da NON replicare: data vuota stampata come 30/12/1899, `#N/A` senza comitato, `DatiReferto!B26:B30/I26:I30` puntano a B8/B20 (celle vuote) invece di B7, quindi 4° uomo/TMO/tutor non vengono mai compilati in automatico.

## Global Constraints

- Il PDF finale usa **come sfondo il PDF esportato da Excel da Riccardo** (`template/referto-vuoto.pdf`), mai un layout ricostruito in HTML.
- Font del testo sovrapposto: Helvetica (standard pdf-lib), dimensione 9 pt, ridotta fino a 6 pt se il testo non sta nella cella; mai fuori dal riquadro.
- Ordine pagine nel PDF = numerazione fogli dell'Excel: Mail (1), MOD A, allegati MOD B, MOD C, MOD C1, MOD D, allegati D/AA, CARTELLINO (MOD F), allegati DAE, allegati DOC. Mail, MOD A, MOD D e CARTELLINO sempre; C e C1 solo se hanno dati; gli allegati solo se caricati.
- Allegati esterni (MOD B delle squadre, MOD D integrativo dell'assistente, DAE, altri documenti): foto da fotocamera/galleria (JPEG/PNG/HEIC convertito dal browser) o PDF. Ogni foto diventa una pagina A4 verticale, immagine ridimensionata a max 1600 px lato lungo, effetto "scansione" (canvas `filter = 'grayscale(1) contrast(1.4)'`, disattivabile per singola foto), JPEG qualità 0,8, centrata con margine 20 pt. Tutti gli allegati sono cartacei (confermato da Riccardo): la foto è il caso principale, il PDF caricato il caso secondario. Se il PDF finale supera 15 MB l'app avvisa prima dell'invio (limite tipico degli allegati e-mail). I conteggi B, D/AA, DAE, DOC sul foglio Mail = numero di pagine caricate per quella categoria (B resta modificabile a mano se gli allegati si inviano a parte).
- Date in formato `gg/mm/aaaa`, ore `hh:mm`.
- Funziona senza rete dopo la prima apertura. Nessun server, nessun account: ogni arbitro usa l'app dal proprio telefono/PC e il suo storico resta su quel dispositivo (`localStorage`). Motivo: i referti contengono dati personali di terzi (tesserati, anche minorenni) e dati sanitari (infortuni, trauma cranico); tenerli su un server comporterebbe obblighi GDPR che oggi l'Excel non ha.
- Utilizzabile da qualunque arbitro FIR: niente dati di Riccardo nel codice; il profilo arbitro si inserisce al primo avvio.
- Interfaccia in italiano.
- Nessuna dipendenza oltre pdf-lib nel browser.

## Review Focus

1. Testo lungo (nomi squadra, descrizione MOD D A14 su più righe): va a capo dentro il riquadro e non sborda. Test in Task 3.
2. Più eventi delle caselle disponibili (es. 16ª meta, 9° giallo, 9ª sostituzione): l'app lo blocca con un messaggio chiaro invece di perderlo in silenzio. Test in Task 2.
3. Campi vuoti: nessun `#N/A`, nessun `30/12/1899`, nessuno `0` dove l'Excel stamperebbe vuoto. Test in Task 2.
4. Ricarica della pagina o telefono che chiude il browser a metà compilazione: la bozza si ritrova. Test in Task 4.
5. Lettere accentate e apostrofi (D'Angelo, Città): stampati correttamente con il font WinAnsi. Test in Task 3.

---

## File Structure

```
template/referto.xlsx          # copia del file di Riccardo (sorgente)
template/referto-vuoto.pdf     # PDF vuoto esportato da Excel (sfondo)
template/referto-sonda.pdf     # PDF esportato da Excel della versione con etichette
tools/make_probe.py            # scrive le etichette nelle celle di input → referto-sonda.xlsx + ids.json
tools/extract_fields.py        # sonda PDF + ids.json → src/fields.json
src/fields.json                # { "MOD A!D7": {page, x, y, w, h}, ... }
src/data.js                    # COMITATI, CAMPIONATI (dai fogli nascosti)
src/cells.js                   # toCells(state) → {"Foglio!Cella": testo}; pagine incluse; numeri foglio
src/pdf.js                     # renderPdf(cells, fields, templateBytes, sheets) → Uint8Array
src/store.js                   # bozza e profilo arbitro su localStorage
index.html, src/app.js, src/style.css   # modulo a passi
sw.js, manifest.webmanifest    # offline / installabile
vendor/pdf-lib.min.js
test/*.test.js
```

## Modello dati (stato)

```js
{
  arbitro:  { nome, cognome, telefono, email, tessera, comitato },   // salvato una volta
  gara:     { data, ora, campo, localita, campionato, casa, ospite },
  team:     { gdl1:{nome,tessera}, gdl2:{nome,tessera} },
  tempi:    [{inizio, fine}, {inizio, fine}], uscitaCampo,
  punti:    [{ squadra:1|2, tempo:1|2, tipo:'meta'|'trasf'|'puniz'|'drop', nota }],   // nota = testo nella casella (minuto o n° maglia)
  cartellino: { tempSost:[], ammoniti:[], espulsi:[], sostDef:[] },  // righe {squadra, tempo, al, esce|n, entra}
  sostTemp: [{ squadra, nEsce, esce, nEntra, entra, min }],          // MOD A, max 6 per squadra
  gialli:   [{ squadra, cognome, maglia, tessera, tempo, minuto }],   // MOD C righe 4-11 (max 8)
  secondiGialli: [...],                                               // MOD C righe 15-18 (max 4)
  rossi:    [{ ..., motivo }],                                        // MOD C 22/28/34/40/46 (max 5)
  tesseratiEspulsi: [{ squadra, nome, tessera, tempo, minuto, motivo }], // MOD C1 (max 8)
  modD: { medico, accompagnatori, dirigente, pubblico, ordine, rilievi, infortuni, incidenti:[], descrizione },
  mail: { concussion, fogliB:2, fogliDAA:0, fogliDAE:1, fogliDOC:0, note }
}
```

---

### Task 1: Template e mappa dei campi

**Files:**
- Create: `template/referto.xlsx`, `tools/make_probe.py`, `tools/extract_fields.py`, `src/fields.json`, `test/fields.test.js`

**Interfaces:**
- Produces: `src/fields.json` — oggetto `{ "<Foglio>!<Cella>": { page: number (0-based, ordine schede), x, y, w, h } }` in punti PDF, origine in basso a sinistra (convenzione pdf-lib), dove `w/h` è il riquadro della cella unita.

- [ ] **Step 1:** `make_probe.py in.xlsx out.xlsx ids.json`: per ogni foglio visibile tranne `DatiReferto`, per ogni cella sbloccata non-formula (cella in alto a sinistra se unita) scrive un'etichetta `Q0001…` in font 6 pt (le celle strette tagliano le etichette a 9 pt: la prova con LibreOffice ne ha trovate 627 su 728) e registra `{tag: "Foglio!Cella"}`. Aggiunge anche le celle formula di output (elenco fisso in testa allo script: Mail B3…H7, J13, C17, D15, J15, C25:L25, ecc. — tutte le celle con formula dentro l'area di stampa), perché le scrive l'app.
- [ ] **Step 2:** Riccardo apre `referto.xlsx` e `referto-sonda.xlsx` in Excel e li esporta in PDF (tutti i fogli, stesse impostazioni di oggi) → `template/referto-vuoto.pdf`, `template/referto-sonda.pdf`. In mancanza, fallback LibreOffice (`soffice --headless --convert-to pdf`), da confermare a vista con Riccardo.
- [ ] **Step 3:** `extract_fields.py sonda.pdf ids.json out.json`: `pdftotext -bbox`, per ogni etichetta prende pagina e posizione; larghezza/altezza della cella da openpyxl (larghezze colonne/altezze righe dell'area di stampa scalate sulla pagina). Esce con errore elencando le etichette non trovate.
- [ ] **Step 4: Test** `test/fields.test.js`: `fields["MOD A!D7"]`, `fields["CARTELLINO!A9"]`, `fields["MOD D!A14"]`, `fields["Mail!B38"]` esistono; ogni campo ha `page` tra 0 e 5 e sta dentro la pagina A4 (0–595 × 0–842). Run `node --test` → PASS.
- [ ] **Step 5:** Commit `feat: template e mappa campi del referto`.

### Task 2: Logica del referto (formule Excel)

**Files:**
- Create: `src/data.js`, `src/cells.js`, `test/cells.test.js`

**Interfaces:**
- Consumes: modello dati sopra.
- Produces: `toCells(state) → Record<string,string>`; `sheetsToPrint(state) → string[]` (nomi foglio nell'ordine di stampa); `score(state) → {1:{mete,trasf,puniz,drop,tot}, 2:{…}}`; `validate(state) → string[]` (messaggi in italiano, vuoto = ok). `COMITATI: {nome, via, cap, comune, tel1, tel2, email}[]`, `CAMPIONATI: string[]`.

- [ ] **Step 1: Test che falliscono** (`test/cells.test.js`), con uno stato d'esempio (arbitro Mario Rossi, comitato Veneto, Casa vs Ospite, 2 mete+1 trasf. casa 1° tempo, 1 meta ospite 2° tempo, 1 giallo):
  - `score(s)[1].tot === 12`, `score(s)[2].tot === 5`; `cells["MOD A!L12"]==="12"`, `cells["MOD A!Z12"]==="5"`.
  - le mete casa del 1° tempo finiscono in `CARTELLINO!A9`, `B9` (riempimento riga per riga A→E, righe 9→11); trasf. in `A12`.
  - `cells["Mail!C17"]==="SERIE B: Casa   -   Ospite"`; `cells["Mail!H12"]==="COMITATO REGIONALE VENETO Ufficio del Giudice Sportivo"`; `cells["MOD A!S43"]==="Rossi Mario"`.
  - con un giallo: `sheetsToPrint` contiene `MOD C`, non `MOD C1`; `cells["Mail!E25"]==="1"`, `cells["Mail!J13"]==="8"`, `cells["MOD C!B53"]==="5"` (l'Excel conta anche il MOD C stesso: replicare così), `cells["MOD D!C47"]==="6"`, `cells["CARTELLINO!AK49"]==="7"`; `cells["MOD A!J36"]==="X"`.
  - sostituzione temporanea casa (5 Bianchi → 16 Verdi, 23') riempie `MOD A!A24,B24,G24,H24,M24` e la riga di rientro `A25="16"`, `B25="Verdi"`, `G25="5"`, `H25="Bianchi"`.
  - Review Focus 3: stato vuoto → nessun valore contiene `#N/A`, `1899` o `"0"` nei campi di testo; data vuota → stringa vuota.
  - Review Focus 2: 16 mete per una squadra in un tempo → `validate` restituisce `"Troppe mete per Casa nel 1° tempo (max 15)"`; idem 9 gialli (max 8), 5 secondi gialli (max 4), 6 rossi (max 5), 7 sost. temporanee per squadra (max 6), 9 tesserati espulsi (max 8).
- [ ] **Step 2:** `node --test test/cells.test.js` → FAIL (modulo mancante).
- [ ] **Step 3:** Implementa `src/data.js` (copia dei fogli nascosti `Comitati` e `CAMPIONATI`) e `src/cells.js` seguendo la sezione "Cosa fa oggi l'Excel". Capienza caselle cartellino: mete 15 (5×3), trasf 15, puniz 10, drop 10 per squadra per tempo.
- [ ] **Step 4:** `node --test` → PASS.
- [ ] **Step 5:** Commit `feat: logica referto (punteggio, fogli, numerazione)`.

### Task 3: Generazione PDF

**Files:**
- Create: `src/pdf.js`, `vendor/pdf-lib.min.js` (1.17.1), `test/pdf.test.js`

**Interfaces:**
- Consumes: `toCells`, `sheetsToPrint` (Task 2), `fields.json` (Task 1).
- Produces: `renderPdf(cells, fields, templateBytes, sheets, allegati) → Promise<Uint8Array>` dove `allegati = { B:[], DAA:[], DAE:[], DOC:[] }` di `{nome, tipo:'image/jpeg'|'image/png'|'application/pdf', bytes}`, inseriti nelle posizioni dell'ordine globale; `countPages(allegati) → {B,DAA,DAE,DOC}` (usato da `toCells` per i conteggi Mail); `fileName(state) → "Referto_<aaaa-mm-gg>_<Casa>-<Ospite>.pdf"`.

- [ ] **Step 1: Test che falliscono:** con lo stato d'esempio del Task 2, il PDF ha 5 pagine (Mail, MOD A, MOD C, MOD D, CARTELLINO) nell'ordine giusto; con allegati `{B:[foto.jpg, foto2.jpg], DOC:[certificato.pdf (2 pagine)]}` il PDF ha 9 pagine con le foto B dopo MOD A e il certificato in fondo, e `cells["Mail!D25"]==="2"`, `cells["Mail!L25"]==="2"`, `cells["MOD A!AB37"]==="X"`; una foto orizzontale resta intera dentro la pagina; un PDF allegato protetto o corrotto → errore "Allegato non leggibile: <nome>" senza bloccare il resto; `pdftotext` della pagina MOD A contiene `Rossi Mario` e `12`; descrizione MOD D di 2.000 caratteri → tutto il testo resta dentro il riquadro di `MOD D!A14` (Review Focus 1, controlla le coordinate di ogni riga disegnata); nome `D'Angelo Niccolò` stampato senza errori di codifica (Review Focus 5).
- [ ] **Step 2:** `node --test test/pdf.test.js` → FAIL.
- [ ] **Step 3:** Implementa: carica il template, `copyPages` delle sole pagine in `sheets`, per ogni cella `drawText` allineato a sinistra e centrato in verticale nel riquadro; testo multi-riga con a capo a parola per i campi alti (MOD D A14, Mail B38, motivi MOD C/C1); riduci il corpo fino a 6 pt prima di troncare.
- [ ] **Step 4:** `node --test` → PASS. Confronto a vista: stampa con lo stato d'esempio e metti accanto a un PDF compilato a mano da Riccardo in Excel con gli stessi dati.
- [ ] **Step 5:** Commit `feat: genera PDF sul modello FIR`.

### Task 4: Storico, modulo a passi, offline e invio

**Files:**
- Create: `index.html`, `src/app.js`, `src/style.css`, `src/store.js`, `sw.js`, `manifest.webmanifest`, `test/store.test.js`

**Interfaces:**
- Consumes: Task 2 e 3.
- Produces (`src/store.js`, chiave `localStorage` `referti.v1`):
  - `loadProfile() / saveProfile(arbitro)`
  - `listReports() → {id, data, casa, ospite, campionato, stato:'bozza'|'inviato', aggiornato}[]` ordinati per data gara decrescente
  - `getReport(id) → state`, `saveReport(state) → id` (crea con `crypto.randomUUID()` se manca `state.id`), `deleteReport(id)`, `duplicateReport(id) → id` (copia gara e team arbitrale, svuota eventi), `markSent(id)`
  - `exportBackup() → Blob` (JSON con profilo + tutti i referti), `importBackup(file) → {aggiunti, aggiornati}` (unisce per `id`, vince `aggiornato` più recente)
- Lo storico salva solo lo stato JSON (pochi KB a referto) in `localStorage`; il PDF si rigenera dallo stato quando serve.
- Allegati: `addAttachment(reportId, categoria, file)`, `listAttachments(reportId)`, `removeAttachment(reportId, attId)` su IndexedDB (store `allegati`, le foto pesano troppo per `localStorage`). Foto già ridimensionate al salvataggio. Dopo `markSent` l'app propone "Liberare spazio eliminando gli allegati di questo referto?"; il backup esporta solo i JSON, non gli allegati.

Schermata iniziale **Storico**: elenco referti (data, squadre, punteggio, bozza/inviato), ricerca per squadra, azioni Apri / Duplica / PDF / Elimina, pulsante **Nuovo referto**, e in fondo **Esporta backup** / **Importa backup** (per cambiare telefono o passare dal telefono al PC).

Passi del modulo (uno per schermata, su telefono pulsanti grandi):
1. **Io** (solo la prima volta, poi precompilato): nome, cognome, telefono, e-mail, tessera, comitato (menu).
2. **Gara**: data (selettore), ora, campo, località, campionato (menu), squadre, giudici di linea.
3. **Partita**: inizio/fine tempi, pulsanti grandi `+ Meta / + Trasf. / + Punizione / + Drop` per squadra e tempo con punteggio live; sostituzioni temporanee e definitive, ammoniti/espulsi del cartellino.
4. **Provvedimenti**: gialli, 2° gialli, rossi (con motivo), tesserati espulsi.
5. **MOD D**: domande come interruttori SI/NO, descrizione.
6. **Allegati**: per ogni categoria (MOD B, MOD D integrativo, DAE, altri documenti) pulsanti **Scatta foto** (`<input type="file" accept="image/*" capture="environment">`) e **Carica file** (immagini o PDF), anteprime riordinabili ed eliminabili, conteggio pagine.
7. **Invio**: riepilogo, avvisi di `validate`, concussion, note; pulsanti **Anteprima PDF**, **Scarica**, **Condividi** (Web Share API con il file, su telefono apre Mail/WhatsApp) e, su PC, `mailto:` all'e-mail del comitato con oggetto `Referto <gara> <data>`.

- [ ] **Step 1: Test** `test/store.test.js` (Review Focus 4): `saveReport(s)` poi `getReport(id)` restituisce `s`; due referti → `listReports()` li ordina per data gara; `duplicateReport` conserva squadre e campionato e svuota `punti`; `deleteReport` lo toglie dall'elenco; `exportBackup` → `importBackup` su storage vuoto ripristina tutto; import di un backup con un referto più vecchio non sovrascrive quello più recente; `localStorage` che lancia eccezione → l'app funziona e mostra "Storico non disponibile su questo browser".
- [ ] **Step 2:** `node --test` → FAIL, poi implementa `store.js` (salva a ogni modifica del modulo), → PASS.
- [ ] **Step 3:** Implementa i passi in `index.html`/`app.js`; ogni input legge e scrive lo stato, nessuna logica di referto fuori da `cells.js`.
- [ ] **Step 4:** `sw.js` mette in cache tutti i file (incluso template e pdf-lib). Verifica con Playwright: carica, passa offline, ricarica, compila lo stato d'esempio, genera il PDF → 5 pagine.
- [ ] **Step 5:** Commit `feat: modulo a passi offline con invio`.

### Task 5: Pubblicazione

- [ ] Repository pubblico (serve a GitHub Pages gratuito; il codice non contiene dati personali), GitHub Pages dal branch principale; un solo link da passare agli altri arbitri; README di 10 righe: come aggiornare `template/` se la FIR cambia il modulo (ripetere Task 1 Step 2-3).
- [ ] Prova sul campo: Riccardo compila una gara reale nell'app e in Excel, confronto dei due PDF.

---

## Fuori ambito (per ora)

- Raddrizzamento automatico/ritaglio delle foto dei documenti (stile scanner): per ora la foto entra com'è.
- Account e archivio online sincronizzato tra dispositivi (sostituito da backup esporta/importa). Se servirà, si aggiunge sopra `store.js` senza toccare il resto, ma richiede informativa privacy e gestione dati sanitari.
- Invio automatico dell'e-mail dall'app (resta il client di posta dell'arbitro).
