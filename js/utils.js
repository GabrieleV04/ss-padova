// Stato globale, funzioni di utilità, chiamate API, login/logout
let S=null,V='oggi',D0=today(),M='mese',Q={q:'',st:'',sl:'',stat:''},P=null,PV=null,H=[],U=[];
function today(){return new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10)}
// Selettore, escape HTML (anti-XSS) e formattazione di date e orari
const $=s=>document.querySelector(s),e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Giorni della settimana, date gg/mm/aaaa, orari e durata dei turni
const GG=['Domenica','Lunedì','Martedì','Mercoledì','Giovedì','Venerdì','Sabato'],dn=s=>GG[new Date(s+'T00:00:00Z').getUTCDay()],fd=s=>s.split('-').reverse().join('/'),
 ds=ms=>new Date(ms).toISOString().slice(0,10),hm=ms=>new Date(ms).toISOString().slice(11,16),add=(s,n)=>ds(Date.parse(s+'T00:00:00Z')+n*864e5),
 tm=id=>S.teams.find(t=>t.id==id)||{name:'?',members:[]},isN=l=>{const h=+l.start.slice(0,2);return h>=19||h<6},mm=t=>+t.slice(0,2)*60+ +t.slice(3,5),
 dur=s=>{const d=(mm(s.end)-mm(s.start)+1440)%1440;return Math.floor(d/60)+'h'+(d%60?d%60+'m':'')};
// Messaggio temporaneo in alto a destra (rosso se errore)
function msg(t,er){const m=$('#msg');m.className='card '+(er?'err':'ok');m.textContent=t;m.hidden=false;clearTimeout(msg.t);msg.t=setTimeout(()=>m.hidden=true,5000)}
// Carica lo stato dal server; senza sessione mostra il login
async function load(){try{S=await api('GET','state');if(S.cal.length&&(D0<S.cal[0].date||D0>S.cal[S.cal.length-1].date))D0=S.cal[0].date;if(!IF.id)IF=newI()}catch{S=null}render()}
async function login(){try{await api('POST','login',{password:$('#p').value});V='oggi';load()}catch(x){msg(x.message,1)}}
async function logout(){await api('POST','logout');S=null;render()}
async function go(k){V=k;if(k=='hist')H=await api('GET','history');if(k=='plan')P=null;render()}
