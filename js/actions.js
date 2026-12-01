// Azioni dell'interfaccia (salvataggi, anteprima, pubblicazione, utenti) e avvio
// Salvataggio generico con messaggio di esito
const sv=async(m,u,b,ok)=>{try{await api(m,u,b);msg(ok||'Salvato');return 1}catch(x){msg(x.message,1)}};
const saveT=()=>sv('PUT','teams',S.teams);
const saveS=async r=>{if(await sv('PUT','shifts',S.shifts)&&r)load()};
// Legge dal form la turnazione scritta dall'amministratore
function col(){return{name:$('#pn').value,start:$('#ps').value,end:$('#pe').value,teams:P.teams.map((x,i)=>({team:x.team,cycleStart:$('#cs'+i).value,pattern:[0,1,2,3,4,5].map(j=>{const v=$(`#pt${i}_${j}`).value;if(!v)return null;const[a,b]=v.split('|');return{st:+a,sl:+b}})}))}}
function fill(i){const v=$(`#pt${i}_0`).value;for(let j=1;j<6;j++)$(`#pt${i}_${j}`).value=v}
// Anteprima: il server verifica conflitti e ciclo senza salvare nulla
async function prev(){P=col();try{PV=await api('POST','preview',P)}catch(x){msg(x.message,1)}render()}
async function saveD(){P=col();if(await sv('PUT','draft',P,'Bozza salvata'))S.draft=P}
// Pubblica: salva la bozza e la rende visibile agli altri solo se priva di conflitti
async function pub(){P=col();try{await api('PUT','draft',P);await api('POST','publish');msg('Turnazione pubblicata');PV=null;await load()}catch(x){msg(x.message,1);prev()}}
// Ripristina o duplica una versione dello storico come nuova bozza
async function rest(i){if(await sv('POST','history/'+i+'/restore',null,'Caricata in bozza')){await load();V='plan';P=null;render()}}
load();

// Toglie la turnazione dalla pubblicazione: chi lavora non la vede più, ma resta nello storico
async function unpub(){if(confirm('Rimuovere la turnazione pubblicata? Chi lavora non vedrà più il calendario. Resta nello storico.')&&await sv('POST','unpublish',null,'Turnazione rimossa dalla pubblicazione'))load()}
// Svuota il modulo per partire da una turnazione nuova
function newPlan(){S.draft=null;P=null;PV=null;render()}

// Carica siti, turni e schema del prospetto (foto): chiede la data del giorno 1 e precompila la turnazione, da verificare e pubblicare
async function preset(){
  const d=prompt('Data di inizio del prospetto, dalle 00:00 (AAAA-MM-GG)','2026-12-14');if(d===null)return;
  if(!/^\d{4}-\d\d-\d\d$/.test(d)||isNaN(Date.parse(d)))return msg('Data non valida: usa il formato AAAA-MM-GG',1);
  if(!confirm('Verranno impostati i 3 siti e i 6 turni del prospetto al posto di quelli attuali. Continuare?'))return;
  if(await sv('PUT','shifts',PRESET.shifts,'Siti e turni impostati')){S.shifts=JSON.parse(JSON.stringify(PRESET.shifts));P=presetPlan(d,S.teams);PV=null;S.draft=P;await sv('PUT','draft',P,'Turnazione generata e salvata in bozza: controlla e premi Pubblica');render();prev()}
}
// Sceglie una persona tra più risultati della ricerca
const pickP=i=>{PQ.q=PM[i].name;render()};
// Ordina le tabelle per colonna (secondo clic = verso opposto) e filtra per valore di colonna
const srt=k=>{SO=SO.k==k?{k,d:-SO.d}:{k,d:1};render()};
const cf=(h,v)=>{CF[h]=v;render()};
// Sceglie una persona tra più risultati nel confronto (k = 0 prima, 1 seconda)
const pickC=(k,i)=>{PC[k?'b':'a']=PCM[k][i].name;render()};

// Note, ispezioni e sostituzioni: ogni azione salva su GitHub (solo furiere) e ricarica lo stato
const saveNote=async(d,t,v)=>{if(await sv('PUT','note',{date:d,team:t,text:v},'Nota salvata'))load()};
// Sceglie la muta da ispezionare: compila postazione e ora (inizio turno) dal turno di quel giorno
const pickM=t=>{const x=S.cal.find(o=>o.date==IF.date&&o.team==t&&o.status=='Lavoro');IF.team=t;IF.st=x.st;IF.time=hm(x.s);render()};
// Salva l'ispezione; se l'ora è fuori dalla fascia del turno della muta scelta chiede conferma
const saveI=async()=>{const x=IF.team&&S.cal.find(o=>o.date==IF.date&&o.team==IF.team&&o.status=='Lavoro');
 if(x&&IF.time&&((mm(IF.time)-mm(hm(x.s))+1440)%1440)>=(x.e-x.s)/6e4&&!confirm("L'ora scelta è fuori dalla fascia del turno ("+hm(x.s)+'–'+hm(x.e)+'). Salvare comunque?'))return;
 if(await sv('POST','insp',{id:IF.id||undefined,date:IF.date,time:IF.time,st:IF.st==null?'':IF.st,team:IF.team||'',people:IF.people,detail:IF.detail,on:IF.on},'Ispezione salvata')){IF=newI();load()}};
const editI=id=>{IF={...S.extra.insp.find(i=>i.id==id)};render()};
const togI=async id=>{const i=S.extra.insp.find(y=>y.id==id);if(await sv('POST','insp',{...i,on:!i.on},i.on?'Ispezione disattivata':'Ispezione attivata'))load()};
const delI=async id=>{if(confirm('Eliminare questa ispezione?')&&await sv('POST','insp/del',{id},'Ispezione eliminata'))load()};
const addAbs=async i=>{if(await sv('POST','absence',{date:SB.d,team:+SB.t,person:tm(+SB.t).members[i]},'Assenza segnalata'))load()};
const delAbs=async id=>{if(confirm("Rimuovere l'assenza?")&&await sv('POST','absence/del',{id},'Assenza rimossa')){SG=0;load()}};
const pickS=async i=>{const c=CS[i],a=S.extra.abs.find(y=>y.id==SG);if(confirm(`Confermi: ${c.name} (muta ${c.team.name}) sostituisce ${a.person}?`)&&await sv('POST','sub',{id:SG,name:c.name,team:c.team.id},'Sostituzione confermata')){SG=0;load()}};
const undoSub=async id=>{if(confirm("Annullare la sostituzione e ripristinare l'assegnazione originale?")&&await sv('POST','sub/undo',{id},'Sostituzione annullata'))load()};
const saveMR=async v=>{if(await sv('POST','minrest',{h:v},'Riposo minimo salvato'))load()};
// Personale di ufficio e comando: ogni modifica salva l'elenco completo (le righe senza nome non vengono salvate)
const saveStaff=async()=>{if(await sv('PUT','staff',S.extra.staff,'Personale salvato'))load()};
const SF=(i,k,v)=>{S.extra.staff[i][k]=v;saveStaff()};
const addStaff=()=>{S.extra.staff.push({name:'',role:'',kind:'Ufficio'});render()};
const delStaff=i=>{if(confirm('Eliminare questa persona?')){S.extra.staff.splice(i,1);saveStaff()}};
