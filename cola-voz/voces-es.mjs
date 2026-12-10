// Prepara las «voces listas» en español de la cola de voz. Las nueve voces del modelo CustomVoice son de habla china
// e inglesa y en español suenan a extranjero; lo que sí suena nativo (probado el 06-12-2026) es diseñar la voz con el
// 1.7B VoiceDesign y luego clonarla con el 1.7B Base. Este script hace la primera parte: genera una toma de referencia
// por voz con el Laboratorio de voz (127.0.0.1:18820) y la guarda en COLA_VOCES_ES (por defecto ~/Downloads/cola-voz/voces-es)
// junto a voces.json con su texto. El trabajador clona desde ahí.
//   node voces-es.mjs            genera las que falten
//   node voces-es.mjs narradora  rehace esa
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const LAB = (process.env.LAB_URL || 'http://127.0.0.1:18820').replace(/\/$/, '');
const DIR = process.env.COLA_VOCES_ES || path.join(os.homedir(), 'Downloads', 'cola-voz', 'voces-es');
const NATIVO = 'Español latinoamericano, como hablante nativo. Dicción perfecta en español. Nada de acento extranjero.';

// id → [descripción para VoiceDesign, texto que lee en la referencia (10–15 s, con la energía de la voz)]
export const VOCES_ES = {
  locutor: [`Narrador peruano de fútbol en la radio, hombre de unos 40 años, nativo de Lima. Voz potente, vibrante y aguda cuando se emociona, ritmo muy rápido, la emoción sube jugada a jugada y grita el gol con toda la fuerza. ${NATIVO}`,
    '¡Atención, que viene el ataque! Recupera en el medio, abre a la derecha, acelera, deja a uno, deja a dos, mete el centro al área… ¡y cabezazo! ¡Gol, gol, gooool! ¡Qué golazo, señores!'],
  narradora: [`Narradora peruana de audiolibros, nativa de Lima. Mujer de unos 35 años, voz cálida y serena, ritmo pausado, sonríe al hablar. ${NATIVO}`,
    'Había una vez, en un pueblo junto al lago, una niña que guardaba sonidos en frascos de vidrio. Tenía la lluvia de abril, el canto de un gallo y la risa de su abuelo.'],
  presentadora: [`Presentadora de noticias peruana, tono neutro y seguro, voz clara, ritmo constante. ${NATIVO}`,
    'Buenas noches. Estas son las noticias de hoy. En Lima, el día amaneció nublado y la temperatura llegó a diecinueve grados. Mañana se espera un poco de sol por la tarde.'],
  abuelo: [`Abuelo peruano que cuenta historias, voz grave, suave y algo ronca, habla despacio, con calma y cariño. ${NATIVO}`,
    'Siéntate aquí, a mi lado, que te voy a contar cómo era el barrio cuando yo era niño. Las calles eran de tierra, y en las tardes todos salíamos a jugar hasta que oscurecía.'],
  joven: [`Chica joven limeña, voz brillante y alegre, habla con energía y sonriendo. ${NATIVO}`,
    '¡Hola, hola! ¿Cómo están? Hoy les traigo algo buenazo: vamos a probar tres recetas rápidas para el desayuno, y la última es mi favorita. ¡Quédense hasta el final!'],
  profesor: [`Profesor peruano de unos 40 años, voz media, clara y amable, explica con calma y paciencia. ${NATIVO}`,
    'Muy bien, empecemos. Primero vamos a leer el problema con calma, después anotamos los datos que tenemos y, al final, buscamos juntos la mejor manera de resolverlo.'],
};

async function generar(id) {
  const [descripcion, texto] = VOCES_ES[id];
  let wav;
  for (let i = 0; i < 30; i++) {
    const r = await fetch(`${LAB}/api/generar`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modo: 'describir', idioma: 'es', texto, descripcion, temperatura: 0.6 }) });
    if (r.status === 429) { await new Promise((ok) => setTimeout(ok, 3000)); continue; }
    if (!r.ok) throw new Error(`${id}: ${r.status} ${(await r.text()).slice(0, 200)}`);
    wav = Buffer.from(await r.arrayBuffer());
    const dur = Number(r.headers.get('x-duracion')) || 0;
    if (dur < 4 || dur > 24) { console.log(`${id}: ${dur.toFixed(1)} s, fuera de rango; otra toma`); continue; }
    fs.writeFileSync(path.join(DIR, `${id}.wav`), wav);
    console.log(`${id}: ${dur.toFixed(1)} s`);
    return;
  }
  throw new Error(`${id}: no salió`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  fs.mkdirSync(DIR, { recursive: true });
  const pedidas = process.argv.slice(2);
  for (const id of Object.keys(VOCES_ES)) {
    if (pedidas.length ? !pedidas.includes(id) : fs.existsSync(path.join(DIR, `${id}.wav`))) continue;
    await generar(id);
  }
  fs.writeFileSync(path.join(DIR, 'voces.json'), JSON.stringify(Object.fromEntries(Object.entries(VOCES_ES).map(([id, [, t]]) => [id, t])), null, 1));
  console.log(`listo en ${DIR}`);
}
