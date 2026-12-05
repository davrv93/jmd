'use strict';
const $ = id => document.getElementById(id);
const preview = new URLSearchParams(location.search).get('preview') === '1';
const resultPlayback = new URLSearchParams(location.search).get('resultados') === '1';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const samples = ['Valeria Rojas','Diego Ramírez','Camila Torres','José Mendoza','Lucía Flores','Andrés Vega','Mariana Castro','Sebastián Ruiz','Daniela Luna','Gabriel Ortiz','Sofía Herrera','Mateo Salazar','Alejandra Paz','Nicolás Silva','Fernanda Sol','Renato León','Paola Rivera','Luis Álvarez'];
let state = { entries: [], draw: { started: 0, winners: [], prize: '' }, phase: 'open' };
let awards = [], previousFocus = null, cinemaRun = 0, constellationFrame = 0;
const WINNER_STEP = 1200;
let adminKey = '', privateEntries = [], cinemaMode = '', cinemaTimer = 0, lastStarted = 0, busy = false, serverOffset = 0;
const apiBase = '/api/v1/cosmos';
async function api(path = '', options = {}) {
 const response = await fetch(apiBase + path, { cache: 'no-store', ...options, headers: { 'Content-Type': 'application/json', ...(options.private ? { Authorization: `Bearer ${adminKey}` } : {}) } });
 const body = await response.json();
 if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : body.error?.message || body.message || 'No pudimos completar la solicitud. Inténtalo otra vez.');
 return body;
}
let boardSignature = '', resultSignature = '';
let refreshPending = false, publicStateLoaded = false, resultNoticePending = false;
function render() {
 $('count').textContent = state.entries.length;
 const signature = state.entries.map(e => `${e.id}:${e.name}`).join('|');
 if (signature !== boardSignature) {
  boardSignature = signature;
  $('names').replaceChildren(...state.entries.map((entry, i) => { const el = document.createElement('span'); el.className = 'sand-name'; el.textContent = entry.name; el.style.animationDelay = `${Math.min(i * .04, 1)}s`; return el; }));
  requestAnimationFrame(paintSand);
 }
 $('empty-board').hidden = state.entries.length > 0;
 if (state.phase !== 'open') {
  $('entry-form').hidden = true;
  $('registration-state').textContent = state.phase === 'drawing' ? 'ESTAMOS ENTRE LAS ESTRELLAS' : 'INSCRIPCIONES CERRADAS';
  $('entry-message').textContent = state.phase === 'drawing' ? 'La constelación está eligiendo. Quédate para conocer el resultado.' : 'Gracias por ser parte. El resultado ya está escrito en las estrellas.';
 }
 if (state.phase === 'finished') {
  $('result').hidden = false;
  const resultKey=JSON.stringify(state.draw.winners);
  if(resultSignature!==resultKey){resultSignature=resultKey;renderWinnerCards($('result-names'), state.draw.winners);}
  $('result-prize').textContent = state.draw.prize;
 }
}
async function refresh() {
 if (preview || refreshPending || document.hidden) return;
 refreshPending=true;
 try {
  const incoming = await api();
  const initialResult=!publicStateLoaded&&incoming.phase==='finished';
  const changedResult=publicStateLoaded&&state.phase==='finished'&&incoming.phase==='finished'&&JSON.stringify(state.draw.winners)!==JSON.stringify(incoming.draw.winners);
  publicStateLoaded=true;
  if(initialResult&&cinemaMode==='intro')closeCinema();
  if(changedResult&&cinemaMode==='draw')closeCinema();
  serverOffset = incoming.server_time - Date.now();
  state = incoming; render();
  if(initialResult||changedResult){
   $('share-status').textContent=changedResult?'Resultado actualizado: estos son los ganadores vigentes.':'Resultado oficial actualizado.';
   if(initialResult&&resultPlayback){resultNoticePending=true;runDraw(false,true);}
   else if(!cinemaMode)requestAnimationFrame(()=>$('result').scrollIntoView({behavior:'instant',block:'start'}));
   else resultNoticePending=true;
  }
  const recentDraw=state.draw.started>0 && Date.now()+serverOffset-state.draw.started < (state.reveal_delay_ms || 1200)+9*WINNER_STEP;
  if (recentDraw && lastStarted !== state.draw.started && !cinemaMode) {
   lastStarted = state.draw.started; runDraw(false);
  }
 } catch (error) {
  if (!state.entries.length && state.phase === 'open') $('entry-message').textContent = 'No se pudo conectar. Reintentando…';
 } finally {refreshPending=false;}
}
$('entry-form').addEventListener('submit', async event => {
 event.preventDefault(); if (busy) return;
 busy = true; $('join-button').disabled = true; $('join-button').textContent = 'Escribiendo tu huella…';
 const form = new FormData(event.target);
 const data = Object.fromEntries(form); data.consent = $('consent').checked;
 try {
  if (preview) { if (state.phase !== 'open') throw new Error('Las inscripciones de esta simulación ya cerraron.'); state.entries.push({ id: Date.now(), name: data.name }); render(); }
  else { await api('/participar', { method: 'POST', body: JSON.stringify(data) }); await refresh(); }
  $('entry-form').hidden = true;
  $('entry-message').textContent = preview ? 'Tu nombre está en el preview. No guardamos tus datos ni participas en un sorteo real.' : 'Ya eres parte de esta constelación. Tu nombre está en la pizarra. Guarda este enlace para conocer el resultado.';
  $('pizarra').scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'center' });
 } catch (error) { $('entry-message').textContent = error.message; }
 finally { busy = false; $('join-button').disabled = false; $('join-button').textContent = 'Escribir mi nombre en la arena ✧'; }
});
function openCinema(mode) {
 previousFocus=document.activeElement; document.body.classList.add('cinema-open');
 cinemaRun++;cancelAnimationFrame(constellationFrame);$('cinema-all').hidden=true;$('constellation').hidden=true;
 $('cinema-title').style.fontSize='';
 clearInterval(cinemaTimer); cinemaMode = mode; $('cinema').hidden = false; $('cinema').className = 'cinema';
 $('cinema-end').hidden = true; $('cinema-names').replaceChildren(); $('cinema-skip').textContent = mode === 'intro' ? 'Saltar intro' : 'Cerrar animación';
 document.body.style.overflow = 'hidden'; $('cinema-skip').focus();
}
function closeCinema() {
 cinemaRun++;cancelAnimationFrame(constellationFrame);$('cinema-all').onclick=null;
 clearTimeout(cinemaTimer); cinemaTimer = 0; cinemaMode = ''; $('cinema').hidden = true; document.body.style.overflow = ''; document.body.classList.remove('cinema-open');
 if (previousFocus instanceof HTMLElement) previousFocus.focus({preventScroll:true});
 if(resultNoticePending){resultNoticePending=false;requestAnimationFrame(()=>$('result').scrollIntoView({behavior:'instant',block:'start'}));}
}
function intro() {
 openCinema('intro');
 $('cinema-kicker').textContent = 'JMD LEARNING PRESENTA';
 $('cinema-title').textContent = 'Todo empieza con una chispa.';
 $('cinema-subtitle').textContent = 'Después, encontramos nuestra constelación.';
 cinemaTimer = setTimeout(closeCinema, 1200);
}
function runDraw(simulated, replay = false) {
 openCinema(simulated ? 'preview' : 'draw');
 const run=cinemaRun;
 $('cinema').className='cinema drawing';
 $('cinema-kicker').textContent=simulated?'SIMULACIÓN · NOMBRES DE MUESTRA':'EL SORTEO DE NUESTRA COMUNIDAD';
 $('cinema-title').textContent='Las estrellas se encuentran.';
 $('cinema-subtitle').textContent='Cada nombre, una nueva posibilidad.';
 const started=state.draw.started-serverOffset;
 const wait=simulated||replay?250:Math.max(0,started+(state.reveal_delay_ms||1200)-Date.now());
 const ready=async()=>{
  if(run!==cinemaRun)return;
  if(simulated)await catalogReady;
  else if(state.phase!=='finished'){
   try{const incoming=await api();if(run!==cinemaRun)return;state=incoming;render();}
   catch{if(run!==cinemaRun)return;$('cinema-subtitle').textContent='Reconectando para recibir el resultado guardado…';cinemaTimer=setTimeout(ready,1500);return;}
   if(state.phase!=='finished'){cinemaTimer=setTimeout(ready,350);return;}
  }
  if(run!==cinemaRun)return;
  const winners=simulated?awards.map((a,i)=>({name:samples[i],prize:a.label})):state.draw.winners;
  if(!winners.length){$('cinema-subtitle').textContent='No pudimos cargar los premios. Cierra y vuelve a intentarlo.';return;}
  let index=0;
  const finish=()=>{
   if(run!==cinemaRun)return;
   clearTimeout(cinemaTimer);cancelAnimationFrame(constellationFrame);
   $('cinema').className='cinema finished';$('constellation').hidden=true;$('cinema-all').hidden=true;
   $('cinema-title').style.fontSize='';$('cinema-title').textContent='Nueve huellas brillan.';
   $('cinema-kicker').textContent=simulated?'SOLO UN ENSAYO · RESULTADO DE MUESTRA':'TODOS LOS GANADORES';
   $('cinema-subtitle').textContent=simulated?'Nombres de muestra. Así se verá el resultado final.':'Cada nombre, un nuevo comienzo.';
   renderWinnerCards($('cinema-names'),winners);$('cinema-end').hidden=false;
  };
  $('cinema-all').hidden=false;$('cinema-all').onclick=finish;
  const next=()=>{
   if(run!==cinemaRun)return;
   if(index>=winners.length){finish();return;}
   const winner=winners[index];index++;
   $('cinema').className='cinema revealing assembling';
   $('cinema-kicker').textContent=`${simulated?'SIMULACIÓN · ':''}GANADOR ${index} DE ${winners.length}`;
   $('cinema-subtitle').textContent=winner.prize;
   $('cinema-names').replaceChildren();$('constellation').hidden=false;
   formConstellation(winner.name,run);
   cinemaTimer=setTimeout(next,reducedMotion?1200:WINNER_STEP);
  };
  next();
 };
 cinemaTimer=setTimeout(ready,wait);
}
// Cada nombre se rasteriza una vez. Como máximo 180 estrellas animan durante 360 ms.
// No hay bucles de canvas ni WebGL mientras se usa el formulario.
function formConstellation(name,run){
 cancelAnimationFrame(constellationFrame);
 const canvas=$('constellation'),ctx=canvas.getContext('2d');
 const title=$('cinema-title');title.textContent=name;
 if(!ctx){$('cinema').classList.remove('assembling');return;}
 const w=Math.min(720,Math.round(canvas.clientWidth)),h=Math.round(canvas.clientHeight);
 if(!w||!h){$('cinema').classList.remove('assembling');return;}
 canvas.width=w;canvas.height=h;
 const mask=document.createElement('canvas');mask.width=w;mask.height=h;
 const ink=mask.getContext('2d',{willReadFrequently:true});if(!ink){$('cinema').classList.remove('assembling');return;}
 let fontSize=w<500?40:68,lines=[];
 const wrap=()=>{
  ink.font=`italic ${fontSize}px Georgia`;lines=[];let line='';
  for(const word of name.split(/\s+/)){const candidate=line?line+' '+word:word;if(line&&ink.measureText(candidate).width>w-28){lines.push(line);line=word;}else line=candidate;}
  if(line)lines.push(line);
 };
 wrap();
 while(fontSize>18&&(lines.length*fontSize*1.2>h-20||lines.some(line=>ink.measureText(line).width>w-20))){fontSize-=2;wrap();}
 title.style.fontSize=fontSize+'px';title.textContent=lines.join('\n');
 ink.fillStyle='#fff';ink.textAlign='center';ink.textBaseline='middle';
 lines.forEach((line,i)=>ink.fillText(line,w/2,h/2+(i-(lines.length-1)/2)*fontSize*1.2));
 const pixels=ink.getImageData(0,0,w,h).data,targets=[];
 for(let y=3;y<h-3;y+=4)for(let x=3;x<w-3;x+=4){const a=(y*w+x)*4+3;if(pixels[a]>140)targets.push({x,y});}
 const limit=w<500?120:180,stride=Math.max(1,Math.ceil(targets.length/limit));
 const points=[];
 for(let i=0;i<targets.length;i+=stride){const target=targets[i],angle=random(i+7)*Math.PI*2;points.push({...target,sx:w/2+Math.cos(angle)*w*.6,sy:h/2+Math.sin(angle)*h*.85,bend:(random(i+31)-.5)*130});}
 const css=getComputedStyle(document.documentElement),blue=css.getPropertyValue('--blue').trim(),pink=css.getPropertyValue('--pink').trim(),white=css.getPropertyValue('--ink').trim();
 const positions=new Float32Array(points.length*2);let began=0,lastFrame=-100;
 function draw(now){
  if(run!==cinemaRun)return;
  if(document.hidden){$('cinema').classList.remove('assembling');return;}
  if(!began)began=now;
  const progress=reducedMotion?1:Math.min(1,(now-began)/360);
  if(now-lastFrame>=25||progress===1){
   lastFrame=now;ctx.clearRect(0,0,w,h);const ease=1-Math.pow(1-progress,3);
   for(let i=0;i<points.length;i++){const p=points[i];positions[i*2]=p.sx+(p.x-p.sx)*ease+Math.sin(progress*Math.PI)*p.bend;positions[i*2+1]=p.sy+(p.y-p.sy)*ease+Math.sin(progress*Math.PI)*p.bend*.4;}
   ctx.strokeStyle=blue;ctx.globalAlpha=.28;ctx.lineWidth=.6;ctx.beginPath();
   for(let i=1;i<points.length;i++){const x=positions[i*2],y=positions[i*2+1],px=positions[(i-1)*2],py=positions[(i-1)*2+1];if(Math.abs(x-px)+Math.abs(y-py)<32||progress<.5&&i%5===0){ctx.moveTo(px,py);ctx.lineTo(x,y);}}ctx.stroke();
   ctx.globalAlpha=1;
   for(let i=0;i<points.length;i++){ctx.fillStyle=i%7===0?pink:i%3===0?blue:white;const x=positions[i*2],y=positions[i*2+1];ctx.fillRect(x,y,i%5===0?2.2:1.4,i%5===0?2.2:1.4);if(i%29===0){ctx.globalAlpha=.65;ctx.fillRect(x-3,y,7,1);ctx.fillRect(x,y-3,1,7);ctx.globalAlpha=1;}}
   if(progress>=.9)$('cinema').classList.remove('assembling');
  }
  if(progress<1)constellationFrame=requestAnimationFrame(draw);
 }
 constellationFrame=requestAnimationFrame(draw);
}
$('preview-draw').onclick = () => runDraw(true);
$('intro-replay').onclick = intro;
$('replay').onclick = () => runDraw(false, true);
$('cinema-end').onclick = closeCinema;
$('cinema-skip').onclick = closeCinema;
document.addEventListener('keydown', event => { if (event.key === 'Escape' && cinemaMode) closeCinema(); });
$('share').onclick = async () => {
 try { const url = new URL(location.href); url.search = '?resultados=1'; url.hash = ''; await navigator.clipboard.writeText(url.href); $('share-status').textContent = 'Enlace copiado. Quien lo abra verá la animación de los ganadores vigentes.'; }
 catch { $('share-status').textContent = `Comparte este enlace: ${location.origin}${location.pathname}?resultados=1`; }
};
$('admin-open').onclick = () => { $('admin-dialog').showModal(); $('admin-key').focus(); };
$('admin-close').onclick = () => $('admin-dialog').close();
function logout() { adminKey = ''; privateEntries = []; $('admin-key').value = ''; $('admin-login').hidden = false; $('admin-content').hidden = true; $('feedback-list').replaceChildren(); $('admin-message').textContent = ''; }
$('admin-logout').onclick = logout;
$('admin-dialog').addEventListener('close', logout);
$('admin-login').addEventListener('submit', async event => {
 event.preventDefault(); $('admin-message').textContent = '';
 adminKey = $('admin-key').value;
 try {
  if(preview && adminKey !== 'constelacion') throw new Error('Clave del preview: constelacion');
  const data = preview ? {entries:state.entries.map(e=>({...e,phone:'Dato de muestra',opinion:'Opinión de muestra para revisar el panel.',suggestion:'Sugerencia de muestra. No son respuestas reales.'})),started:0} : await api('/admin', { private: true }); privateEntries = data.entries;
  $('admin-login').hidden = true; $('admin-content').hidden = false;
  $('admin-count').textContent = `${privateEntries.length} personas inscritas. Sus respuestas solo aparecen en este panel.`;
  $('draw-form').hidden = data.started > 0;
  if (data.started) $('admin-count').textContent += ' El sorteo ya se realizó; el resultado está guardado.';
  $('feedback-list').replaceChildren(...privateEntries.map(entry => {
   const article = document.createElement('article'), title = document.createElement('strong'); title.textContent = entry.name; article.append(title);
   [entry.phone, `Opinión: ${entry.opinion}`, `Sugerencia: ${entry.suggestion}`].forEach(value => { const p = document.createElement('p'); p.textContent = value; article.append(p); }); return article;
  }));
 } catch (error) { adminKey = ''; $('admin-message').textContent = error.message; }
});
$('draw-form').addEventListener('submit', async event => {
 event.preventDefault();
 if(preview){$('admin-dialog').close();runDraw(true);return;}
 $('draw-start').disabled = true;
 try {
  await api('/sortear', { private: true, method: 'POST', body: JSON.stringify({ confirm: $('draw-confirm').checked }) });
  $('admin-dialog').close(); await refresh();
 } catch (error) { $('admin-message').textContent = error.message; }
 finally { $('draw-start').disabled = false; }
});
$('export').onclick = () => {
 // Neutraliza fórmulas al abrir comentarios escritos por participantes en Excel.
 const cell = value => '"' + String(value).replace(/^[=+@\-\t\r\n]/, "'$&").replaceAll('"', '""') + '"';
 const csv = '\uFEFF' + [['Nombre','Teléfono','Opinión','Sugerencia'], ...privateEntries.map(e => [e.name,e.phone,e.opinion,e.suggestion])].map(row => row.map(cell).join(',')).join('\r\n');
 const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
 const link = document.createElement('a'); link.href = url; link.download = 'jmd-constelacion-respuestas.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
// Fondo precalculado de 13 KB; el movimiento del humo usa solo composición CSS.
function startStars(){
 const canvas=$('stars'),ctx=canvas.getContext('2d');if(!ctx)return;
 const colors=getComputedStyle(document.documentElement),blue=colors.getPropertyValue('--blue').trim(),pink=colors.getPropertyValue('--pink').trim();
 let resizeTimer;
 function paint(){
  canvas.width=Math.min(innerWidth,1600);canvas.height=Math.min(innerHeight,1100);
  const w=canvas.width,h=canvas.height;
  ctx.clearRect(0,0,w,h);
  for(let i=0;i<100;i++){const x=random(i*3+1)*w,y=random(i*3+2)*h;ctx.globalAlpha=.3+random(i+91)*.5;ctx.fillStyle=i%5?blue:pink;const r=i%9?1:2;ctx.fillRect(x,y,r,r);if(i%17===0){ctx.fillRect(x-3,y,7,1);ctx.fillRect(x,y-3,1,7);}}
  ctx.globalAlpha=.12;ctx.strokeStyle=blue;ctx.lineWidth=.7;
  [[8,17,21],[44,52,56],[70,81,96]].forEach(group=>{ctx.beginPath();group.forEach((i,n)=>{const x=random(i*3+1)*w,y=random(i*3+2)*h;if(n)ctx.lineTo(x,y);else ctx.moveTo(x,y)});ctx.stroke()});ctx.globalAlpha=1;
 }
 paint();addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(paint,150)});
}
function random(n) { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); }
function paintSand() {
 const canvas = $('sand'), ctx=canvas.getContext('2d'); if (!ctx) return;
 canvas.width=canvas.clientWidth; canvas.height=canvas.clientHeight;
 for(let i=0;i<2800;i++){const x=random(i*3+1)*canvas.width,y=random(i*3+2)*canvas.height;ctx.fillStyle=i%3 ? 'rgba(213,182,146,.15)' : 'rgba(128,161,194,.13)';ctx.fillRect(x,y,random(i*3+3)*1.5,.65);}
 for(let i=0;i<12;i++){ctx.beginPath();ctx.strokeStyle='rgba(207,180,145,.045)';ctx.lineWidth=1;ctx.ellipse(canvas.width*.48,canvas.height+70+i*8,canvas.width*.7,70+i*9,-.03,Math.PI,Math.PI*2);ctx.stroke();}
}
startStars(); requestAnimationFrame(paintSand);
let sandResize;addEventListener('resize',()=>{clearTimeout(sandResize);sandResize=setTimeout(paintSand,150)});
if (preview) { document.body.classList.add('previewing'); $('preview-label').hidden=false; state.entries=samples.map((name,i)=>({id:i+1,name})); render(); }
else {
 const poll=async()=>{await refresh();setTimeout(poll,document.hidden?15000:state.phase==='drawing'?1200:state.phase==='finished'?2500:3500);};poll();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 addEventListener('focus',refresh);
 addEventListener('pageshow',refresh);
 addEventListener('online',refresh);
}
// La intro se reproduce una vez por pestaña; siempre se puede volver a abrir.
try { if (!preview && !resultPlayback && !reducedMotion && !sessionStorage.getItem('jmd-cosmos-intro')) { sessionStorage.setItem('jmd-cosmos-intro','1'); intro(); } } catch { /* El registro funciona aunque el navegador bloquee sessionStorage. */ }

function renderWinnerCards(node, winners) {
 node.replaceChildren(...winners.map(winner => {
  const card=document.createElement('div');card.className='winner-card';
  const name=document.createElement('strong');name.textContent=winner.name;
  const prize=document.createElement('span');prize.textContent=winner.prize;
  card.append(name,prize);return card;
 }));
}
async function loadCatalog() {
 try {
  const responses=await Promise.all([fetch('premios.json'),fetch('catalogo.json')]);
  if(responses.some(response=>!response.ok))throw new Error('catalog');
  const [prizes,catalog]=await Promise.all(responses.map(response=>response.json()));awards=prizes;
  $('prizes-grid').replaceChildren(...prizes.map(prize=>{
   const card=document.createElement('article');card.className='prize-card';
   const symbol=document.createElement('span');symbol.className='prize-star';symbol.textContent=prize.pack.includes('Creative')?'✧':'✦';
   const title=document.createElement('h3');title.textContent=prize.pack;
   const benefit=document.createElement('p');benefit.textContent=prize.benefit;
   card.append(symbol,title,benefit);return card;
  }));
  $('catalog-courses').replaceChildren(...catalog.courses.map(course=>{
   const row=document.createElement('article');row.className='course-row';
   const info=document.createElement('div');const title=document.createElement('h3');title.textContent=course.name;
   const dates=document.createElement('p');dates.textContent=course.dates.map(date=>new Intl.DateTimeFormat('es-PE',{weekday:'short',day:'numeric',month:'short',timeZone:'America/Lima'}).format(new Date(date+'T12:00:00-05:00'))).join(' · ');
   info.append(title,dates);
   const price=document.createElement('span');price.className='course-price';price.textContent='S/ '+course.price_pen;
   const link=document.createElement('a');link.className='course-enroll';link.href='https://wa.me/51986149476?text='+encodeURIComponent('Hola, quiero inscribirme a '+course.name+' (diciembre 2026, S/ '+course.price_pen+').');link.target='_blank';link.rel='noopener noreferrer';link.textContent='Inscribirme';link.setAttribute('aria-label','Inscribirme a '+course.name);
   row.append(info,price,link);return row;
  }));
 } catch { $('prizes-grid').textContent='No se pudo cargar el catálogo. Recarga la página para verlo.'; }
}
const catalogReady=loadCatalog();
