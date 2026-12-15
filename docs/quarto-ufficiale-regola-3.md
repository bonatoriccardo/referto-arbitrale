# Quarto ufficiale: controlli della Regola 3 (World Rugby)

Fonti, lette il 14 dic 2026:
- Regola 3 "Team": https://passport.world.rugby/laws-of-the-game/laws-by-number/3-team/
- Tabella sostituzioni mediche per gli ufficiali di linea: https://passport.world.rugby/officiating/sideline-officials/law-and-application/medical-replacements/

Principio: l'app avvisa; le violazioni della regola chiedono conferma («Registra comunque»), perché in campo decide l'arbitro. Una temporanea scaduta non diventa definitiva da sola: il quarto uomo tocca «Rientrato» o «Definitiva» (per l'HIA minimo e massimo coincidono).

## Prima della gara (passo Squadre)

| Regola | Cosa fa l'app |
|---|---|
| 3.4-3.5: al massimo 8 sostituti, il numero lo decide l'organizzatore | Campo "Sostituzioni ammesse" (8 di base) e contatore in partita |
| (richiesta di Riccardo) | Numeri della panchina **modificabili**, anche 24, 25 e così via, non solo 16-23 |
| 3.8: prime linee minime in base alla distinta (fino a 15: 3; da 16 a 18: 4; da 19 a 22: 5; 23: 6) e chi deve poter entrare alla prima richiesta | Controllo automatico, con un avviso rosso se manca qualcosa |
| 3.9: in una distinta da 23 con solo due prime linee in panchina si scende a 22 | Lo indica nell'avviso |
| 3.10: le prime linee si dichiarano prima della gara con il loro ruolo (pilone sx, tallonatore, pilone dx) e giocano solo in quel ruolo | Sotto ogni numero, sia titolare sia in panchina, si toccano i ruoli PS, T e PD, **anche più di uno** (ad esempio PS e PD, T e PD, oppure tutti e tre). Nei conteggi della 3.8 un giocatore con più ruoli vale una sola prima linea. Nel cambio l'app propone chi può coprire il ruolo di chi esce e avvisa se nessuno può |

## In partita: tipi di cambio

| Motivo | Regola | Conta tra le sostituzioni? | Il giocatore uscito può rientrare? | Conto alla rovescia |
|---|---|---|---|---|
| Tattico | 3.33 | Sì | Solo per sostituire una prima linea infortunata, chi sanguina, chi fa l'HIA, chi si è infortunato per gioco sleale, o nei casi 3.18-3.20 | — |
| Infortunio | 3.21 | Sì | **Mai** | — |
| Commozione: riconosci e rimuovi | 3.24 | Sì | **Mai** | — |
| Sangue | 3.25 | No, è temporanea | Entro **15'** di tempo reale, altrimenti diventa definitiva | Da 0' a 15', tempo reale |
| HIA | 3.27 | No, ed è ammessa anche se le sostituzioni sono finite | Dopo **12'** esatti di tempo reale, altrimenti diventa definitiva | 12', tempo reale |
| Sangue + HIA | 3.27b | No | Fino a 5' per fermare il sangue, poi 12' di HIA: rientro tra **12' e 17'** | Da 12' a 17', tempo reale |

Altre regole sulle temporanee:
- 3.28-3.29: anche un sostituto temporaneo può essere sostituito, cioè una temporanea su un'altra temporanea.
- 3.30: se il sostituto temporaneo viene espulso, il giocatore uscito diventa un sostituito tattico e può rientrare solo nei casi della 3.33. L'app lo segna in automatico.
- 3.31: se il sostituto temporaneo prende un giallo, il giocatore uscito non può rientrare prima che finisca la sospensione. L'app lo collega al conto del giallo.
- 3.32 e tabella: i conti delle temporanee **non si fermano all'intervallo**. Se scadono durante l'intervallo, il giocatore deve rientrare all'inizio del 2° tempo, altrimenti la sostituzione diventa definitiva. L'app lo ricorda all'avvio del 2° tempo.
- 3.6 e tabella: il rientro avviene alla prima occasione utile dopo il tempo minimo, a pallone morto e con il permesso dell'arbitro.

## Cartellini e prima linea

| Regola | Cosa fa l'app |
|---|---|
| Giallo: 10' di tempo di gioco | Conto alla rovescia che si ferma insieme al cronometro di gioco |
| 3.33f: rosso "da 20 minuti", con sostituto dopo 20' di gioco (nella Regola 3 vale solo per il rugby d'élite) | Solo in Serie A Elite maschile (confermato da Riccardo il 14 dic 2026): conto di 20' di gioco. Negli altri campionati il rosso è definitivo e la scelta "Rosso 20'" non compare |
| 3.16: se esce una prima linea, alla mischia successiva si chiede se si può continuare con mischie contese | Avviso "Prima linea fuori: mischie contese?" |
| 3.19-3.20: giallo o rosso a una prima linea quando in campo non ce n'è un'altra; la squadra indica un giocatore che esce per far entrare una prima linea | Il cambio guidato propone chi far uscire. Con il giallo, il giocatore indicato resta fuori fino alla fine della sospensione |
| 3.13-3.18: mischie no-contest | Interruttore "mischie no-contest", segnato in cronologia |

## Escluso

- Sostituzioni volanti (3.34): le decide l'organizzatore e non sono previste, salvo richiesta.
- Le decisioni mediche restano al medico e all'arbitro: l'app registra i tempi e li ricorda, ma non decide.

## Mischie no-contest: quanti giocatori restano in campo

Tabella World Rugby "Impact of 20min red card on uncontested scrums", inviata da Riccardo il 14 dic 2026 (tabella-no-contest-rosso20.png). Quando si attivano le mischie no-contest l'app guarda le due uscite di prima linea che le hanno causate, in ordine, e mostra quanti giocatori deve avere in campo la squadra. Se la squadra ne ha di più, avvisa.

| 1° evento ↓ / 2° evento → | Infortunio da gioco sleale | Sangue | HIA | Infortunio di gioco | Giallo | Rosso / rosso 20' in corso | Rosso 20' scaduto |
|---|---|---|---|---|---|---|---|
| Infortunio da gioco sleale | 15 | 15 | 15 | 15 | 13 | 13 | 14 |
| Sangue | 15 | 15 | 15 | 15 | 13 | 13 | 14 |
| HIA | 15 | 15 | 15 | 15 | 13 | 13 | 14 |
| Infortunio di gioco | 15 | 15 | 15 | 14 | 13 | 13 | 14 |
| Giallo | 14 | 14 | 14 | 13 | 12 | 12 | n/a |
| Rosso / rosso 20' in corso | 14 | 14 | 14 | 13 | 12 | 12 | 13 |
| Rosso 20' scaduto | 15 | 15 | 15 | 14 | 13 | 13 | 14 |

La colonna e la riga "Rosso 20' scaduto" valgono solo in Serie A Elite maschile. Le altre righe valgono quando l'organizzatore applica la riduzione per le mischie no-contest (3.17).
