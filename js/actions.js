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
