# Gestione mute - versione GitHub Pages (dati cifrati)
1. Crea un repository su GitHub (il codice è pubblico ma i dati sono cifrati) e carica tutti questi file nella radice, cartelle comprese.
2. Settings > Pages > Deploy from a branch > main / (root). L'indirizzo sarà https://UTENTE.github.io/REPOSITORY/
3. Crea un token: Settings account > Developer settings > Fine-grained tokens. Solo questo repository, permesso "Contents: Read and write", scadenza a scelta.
4. Apri INDIRIZZO/setup.html, inserisci le due password e il token. Poi cancella setup.html dal repository.
5. Apri INDIRIZZO: la password del furiere permette di modificare, quella di chi lavora solo di consultare.
Allo scadere del token: riapri setup.html compilando anche "password furiere attuale" (i dati restano).
