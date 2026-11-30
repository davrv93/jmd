/* Entrevista a Rosa · gestor del diálogo (personaje FICTICIO de práctica).
 * Recibe la pregunta y la predicción del clasificador (clasificador.js) y elige qué dice Rosa desde un banco escrito a
 * mano, con su gesto y su nivel de revelación. Reglas (las mismas del escenario del LMS):
 *  - pregunta cerrada o que sugiere la respuesta → cortesía, le da la razón por encima (revelo no);
 *  - pregunta abierta que pide una historia → detalles y, a lo más, una pista vaga;
 *  - solo con 2 o más repreguntas (¿por qué?, ¿cómo te sentiste?, ¿qué hiciste después?) Y una pregunta abierta,
 *    cuenta el secreto con emoción. Nunca da soluciones ni consejos.
 * Si el clasificador no está seguro (p < umbral) y ninguna regla lo resuelve, devuelve { ia: true, pedido } y la
 * página consulta /api/rosa (DeepSeek); luego llama a cerrarIA() con lo que llegó.
 * Funciona en el navegador (window.RosaDM) y en node (module.exports) para las pruebas.
 */
(function (raiz) {
  "use strict";

  var EMOCION = { tranquila: "tranquila", pensativa: "se queda pensando", dudosa: "duda", sorprendida: "se sorprende", emocionada: "se emociona",
    aliviada: "se ve aliviada", seria: "se pone seria", molesta: "se molesta", nerviosa: "se pone nerviosa", incomoda: "se incomoda",
    avergonzada: "baja la mirada, avergonzada", triste: "se entristece", neutra: "" };

  function L(id, t, g, rev) { return { id: id, t: t, g: g, rev: rev || "no" }; }

  // ------------------------------------------------------------------ banco de respuestas
  var B = {
    saludo: [
      L("sa1", "Hola, buenas. Soy Rosa, mucho gusto. Pregúntame nomás, con confianza.", "tranquila"),
      L("sa2", "Hola otra vez. Aquí estoy, dime.", "tranquila"),
      L("sa3", "Sí, sí, te escucho. ¿Qué querías saber?", "neutra"),
      L("sa4", "Hola, ¿qué tal? Aquí andamos, entre la oficina y la casa. Dime.", "tranquila"),
      L("sa5", "Buenas. Tengo un ratito, pregúntame lo que necesites.", "neutra")
    ],
    d_nombre: [L("dn1", "Rosa Huamán, para servirte.", "neutra"),
      L("dn2", "Me llamo Rosa, Rosa Huamán. Pero dime Rosa nomás.", "tranquila")
    ],
    d_edad: [L("de1", "Tengo 38 años.", "neutra"), L("de2", "Treinta y ocho, aunque hay días que me siento de más, la verdad.", "tranquila"),
      L("de3", "38. Ya casi 39, el tiempo vuela.", "tranquila")
    ],
    d_vive: [L("dv1", "Vivo en San Juan de Miraflores, con mi hijo Mateo y mi mamá.", "tranquila"),
      L("dv2", "En San Juan de Miraflores. Lejos de la chamba, pero es mi casa.", "tranquila")
    ],
    d_dedica: [L("dd1", "Soy asistente contable en una distribuidora de abarrotes en Surquillo. Facturas, cuadres, esas cosas.", "neutra"),
      L("dd2", "Trabajo en contabilidad, en una distribuidora. Llevo las facturas y los pagos a proveedores.", "neutra")
    ],
    d_horario: [L("dh1", "Entro a las 8:30 y salgo a las 6. A veces más tarde, cuando es cierre de mes.", "neutra"),
      L("dh2", "De 8:30 a 6, de lunes a viernes. En cierre de mes me quedo hasta las 8, a veces.", "seria")
    ],
    d_viaje: [L("dt1", "Me voy en el Metropolitano, como 50 minutos. Si agarro sitio, aprovecho para cerrar los ojos un ratito.", "tranquila"),
      L("dt2", "Una hora casi, entre el Metropolitano y caminar. En hora punta, más.", "neutra")
    ],
    datos: [
      L("dg1", "Soy Rosa, tengo 38, trabajo de asistente contable en Surquillo y vivo en San Juan de Miraflores.", "neutra"),
      L("dg2", "Mi día es de la casa a la oficina y de la oficina a la casa. Entro a las 8:30 y salgo a las 6.", "tranquila"),
      L("dg3", "Te cuento rápido: Rosa, 38 años, contadora asistente, mamá de Mateo. Vivo en San Juan de Miraflores.", "neutra")
    ],
    f_mateo: [
      L("fm1", "Mateo tiene 11, está en sexto de primaria. Es bien preguntón, me hace reír.", "emocionada"),
      L("fm2", "Mi mamá lo recoge del colegio, porque yo llego tarde. Sin ella no sé qué haría.", "tranquila"),
      L("fm3", "Mateo es mi motor. Quiere ser ingeniero, dice, o futbolista. Depende del día.", "emocionada")
    ],
    f_mama: [
      L("fc1", "Mi mamá, la señora Carmen, vive con nosotros. Me ayuda un montón con Mateo.", "emocionada"),
      L("fc2", "Ella siempre me pregunta si ya fui a mi control. Yo le digo que sí, que todo bien…", "dudosa", "pista"),
      L("fc3", "Mi mamá tiene 64. Se preocupa por todo, por mí, por Mateo, por la casa.", "tranquila")
    ],
    familia: [
      L("fa1", "Vivo con Mateo, mi hijo de 11, y con mi mamá, la señora Carmen. Somos los tres nomás.", "emocionada"),
      L("fa2", "Mi mamá me ayuda con Mateo. Y ella siempre me pregunta por mi salud… yo le digo que todo bien.", "dudosa", "pista"),
      L("fa3", "En la casa somos tres: mi mamá, Mateo y yo. Nos organizamos como podemos.", "tranquila")
    ],
    salud: [
      L("sl1", "Tengo hipotiroidismo. Tomo una pastilla todas las mañanas y cada dos meses me toca control con la endocrinóloga.", "seria"),
      L("sl2", "En octubre se me acabaron las pastillas y estuve como una semana sin tomarlas. Andaba cansadísima, sin ganas de nada.", "triste"),
      L("sl3", "Si no me controlo me canso, me da sueño, me hincho. La doctora dice que no es para descuidarse.", "seria"),
      L("sl4", "Lo de la tiroides me lo detectaron hace tres años. Al principio pensé que era solo cansancio.", "pensativa"),
      L("sl5", "La doctora me ajusta la dosis según los análisis. Por eso los controles son importantes, me dice.", "seria")
    ],
    citas: [
      L("ci1", "Me atiendo en un consultorio en Lince. Las citas solo se sacan por teléfono, de 9 a 1, y a veces llaman un día antes para confirmar.", "seria"),
      L("ci2", "Lo que me molesta es que no respetan la hora. Te citan a las 10 y te atienden a las 12, si tienes suerte.", "molesta"),
      L("ci3", "Para cambiar una cita hay que llamar en la mañana… y en la mañana yo estoy en la oficina, imagínate.", "nerviosa", "pista"),
      L("ci4", "El consultorio queda en Lince. Llegar desde Surquillo es rápido, el problema es la espera.", "seria"),
      L("ci5", "La última vez que llamé me tuvieron en espera como diez minutos. Y yo en la oficina, con todos al lado.", "nerviosa", "pista")
    ],
    trabajo: [
      L("tr1", "Soy asistente contable. Mucho Excel, facturas, y el cierre de mes, que es una locura.", "seria"),
      L("tr2", "Mi jefe es don Julio. Es exigente, de pocas palabras. No es mala persona, pero se fija en todo.", "seria"),
      L("tr3", "En la oficina… no sé, es complicado. Somos pocos y todos se dan cuenta de quién sale y quién entra.", "nerviosa", "pista"),
      L("tr4", "Somos cinco en contabilidad. Todos en la misma sala, cada uno en su escritorio.", "neutra"),
      L("tr5", "El trabajo me gusta, eso sí. Lo que cuesta es el ambiente, a veces.", "pensativa", "pista")
    ],
    h_agosto: [
      L("ha1", "La última vez fue en agosto. Pedí permiso, llegué a Lince a las 10 y me atendieron casi a las 12. Volví a la oficina a la 1:40.", "molesta"),
      L("ha2", "Cuando llegué, don Julio me miró y me dijo «otra vez, Rosa», delante de todos. Yo no dije nada, me senté nomás.", "avergonzada", "pista"),
      L("ha3", "En agosto esperé casi dos horas en el consultorio. Miraba el reloj a cada rato pensando en la oficina.", "nerviosa")
    ],
    h_octubre: [
      L("ho1", "En octubre tenía cita y no fui. Tampoco llamé para cambiarla… fue una semana complicada en la oficina.", "dudosa", "pista"),
      L("ho2", "La de octubre la dejé pasar. Ese día tenía el cierre y… no sé, no me animé a pedir permiso otra vez.", "incomoda", "pista")
    ],
    h_dia: [
      L("hd1", "Me levanto a las 6, dejo a Mateo listo, me voy en el Metropolitano y llego a las 8:30. Salgo a las 6 y llego a casa cansada.", "tranquila"),
      L("hd2", "Un día normal: levantarme temprano, el Metropolitano, la oficina, regresar, ayudar a Mateo con la tarea y dormir.", "tranquila")
    ],
    porque: [
      L("pq1", "¿Por qué? No sé… se me juntan las cosas. El trabajo, Mateo, la casa. Y en la oficina es complicado.", "pensativa", "pista"),
      L("pq2", "La verdad no sé bien. Lo voy dejando, lo voy dejando… y cuando me doy cuenta ya pasó la fecha.", "dudosa"),
      L("pq3", "Buena pregunta… creo que porque siempre hay algo más urgente. O eso me digo a mí misma.", "pensativa", "pista"),
      L("pq4", "¿Por qué será? Supongo que me cuesta pedir cosas. Siempre he sido así.", "pensativa", "pista")
    ],
    sentimiento: [
      L("se1", "Mal, la verdad. Me dio cólera esperar dos horas para que me vean diez minutos.", "molesta"),
      L("se2", "Me quedé callada. Sentí que todos me miraban. Ese día no levanté la cara de la computadora.", "avergonzada", "pista"),
      L("se3", "Frustrada. Perdí la mañana y encima quedé mal en el trabajo.", "molesta"),
      L("se4", "Cansada, más que nada. Siento que siempre estoy corriendo detrás de algo.", "triste")
    ],
    despues: [
      L("dp1", "Volví a mi sitio y seguí con mis cosas como si nada. No le expliqué nada a nadie.", "seria"),
      L("dp2", "Después… nada. La siguiente cita la dejé pasar. No fui y tampoco llamé.", "dudosa", "pista"),
      L("dp3", "Después me puse a trabajar el doble para que no se notara que había salido.", "seria", "pista"),
      L("dp4", "Esa noche no le conté nada a mi mamá. Le dije que el control había estado bien.", "dudosa", "pista")
    ],
    eco: [
      L("ec1", "Sí… algo así. Aunque no es solo eso.", "pensativa", "pista"),
      L("ec2", "Más o menos. Es un poco más complicado, pero sí.", "dudosa"),
      L("ec3", "Sí, eso es parte. Pero hay algo más que me cuesta decir.", "nerviosa", "pista")
    ],
    cerrada_olvido: [
      L("co1", "Sí, puede ser… a veces se me olvida, con tanto trabajo.", "dudosa"),
      L("co2", "Sí, bueno, soy un poco despistada, supongo.", "dudosa"),
      L("co3", "Sí, a veces. Tengo tantas cosas en la cabeza…", "dudosa")
    ],
    cerrada_jefe: [L("cj1", "No, no es mala persona. Exigente nomás.", "seria"),
      L("cj2", "No, no, él es correcto. Solo que no le gusta que falten.", "seria")
    ],
    cerrada_rev: [
      L("cr1", "Sí… bueno, ya te conté cómo es en verdad.", "tranquila", "si"),
      L("cr2", "Sí, más o menos. Lo que más me pesa es lo del permiso.", "pensativa", "si")
    ],
    cerrada: [
      L("cg1", "Sí, un poco, supongo.", "dudosa"),
      L("cg2", "Mmm, sí, creo que sí.", "dudosa"),
      L("cg3", "Puede ser, sí.", "tranquila"),
      L("cg4", "Sí, a veces.", "neutra"),
      L("cg5", "No sé, puede ser. Nunca lo había pensado así.", "pensativa"),
      L("cg6", "Sí, me imagino que sí.", "neutra"),
      L("cg7", "Sí, eso creo.", "tranquila"),
      L("cg8", "Algo así, sí.", "dudosa")
    ],
    solucion: [
      L("so1", "Ah, sí, eso estaría bien, supongo.", "dudosa"),
      L("so2", "Sí, podría ser. Si es fácil de usar, claro.", "dudosa"),
      L("so3", "Ajá… sí, suena bien. Aunque no sé si lo usaría mucho.", "incomoda"),
      L("so4", "Sí, sí, claro. Todo lo que ayude.", "tranquila"),
      L("so5", "Mmm… puede ser. Habría que ver.", "dudosa"),
      L("so6", "Sí, de repente. No sé, nunca lo había pensado así.", "pensativa"),
      L("so7", "Claro, sí… suena interesante.", "incomoda"),
      L("so8", "Ah, mira. Sí, podría ser útil para alguien.", "dudosa"),
      L("so9", "Puede ser. Aunque yo con el celular soy medio desordenada.", "pensativa")
    ],
    consejo: [
      L("cn1", "Ay, no sé, ustedes son los que saben de eso. Yo solo te puedo contar cómo me va a mí.", "sorprendida"),
      L("cn2", "Uy, no sé qué decirte. No soy de esas cosas de aplicaciones.", "dudosa"),
      L("cn3", "Ni idea, la verdad. Yo te cuento lo mío y ustedes verán.", "tranquila"),
      L("cn4", "Uy, si yo supiera ya lo habría hecho, ¿no? Yo solo te cuento lo que vivo.", "sorprendida")
    ],
    despedida: [
      L("ds1", "Gracias a ti. Fue bonito conversar así, sin apuro.", "tranquila"),
      L("ds2", "De nada. Cuídate mucho.", "tranquila"),
      L("ds3", "Gracias a ti. Que te vaya bien en tu curso.", "tranquila"),
      L("ds4", "Ya, cuídate. Gracias por preguntar.", "tranquila"),
      L("ds5", "Gracias por el tiempo. Ojalá te sirva lo que te conté.", "tranquila")
    ],
    despedida_rev: [L("dr1", "Gracias por escucharme sin juzgarme. No se lo había contado a nadie.", "aliviada")],
    fuera: [
      L("fu1", "Uy, de eso no sé mucho, la verdad.", "sorprendida"),
      L("fu2", "Jaja, no sé qué decirte de eso. Yo ando más con mis cuentas y mis citas.", "sorprendida"),
      L("fu3", "Eso no lo manejo, disculpa.", "dudosa"),
      L("fu4", "Jaja, eso no te lo sabría decir. Pregúntame de lo mío, mejor.", "sorprendida")
    ],
    // después del secreto: profundiza
    r_familia: [L("rf1", "Mi mamá me pregunta si ya fui al control y le digo que sí. Me siento mal mintiéndole, ella se preocupa por mí.", "triste", "si"),
      L("rf2", "Lo que más me duele es que mi mamá se preocupa, y yo le digo que todo está bien.", "triste", "si")
    ],
    r_citas: [
      L("rc1", "Si me dijeran «la atendemos a las 10 en punto», pediría una hora exacta y listo. Pero así no sé si pedir la mañana o el día.", "pensativa", "si"),
      L("rc2", "Para llamar tendría que salir al pasillo, y aun así siento que todos saben para qué salgo. Y de 9 a 1 estoy en plena chamba.", "avergonzada", "si"),
      L("rc3", "Si pudiera reprogramar por mensaje, sin tener que llamar delante de todos, ya lo habría hecho.", "pensativa", "si")
    ],
    r_trabajo: [L("rt1", "Desde lo de agosto siento que don Julio me tiene marcada. Él no dice mucho, pero con una mirada basta.", "nerviosa", "si"),
      L("rt2", "No quiero que piensen que soy la que siempre está pidiendo permiso. Ya tengo esa fama, creo.", "avergonzada", "si")
    ],
    r_salud: [L("rs1", "Ya van dos citas que pierdo. Sé que no está bien; con la tiroides no se juega.", "triste", "si"),
      L("rs2", "A veces pienso que me estoy descuidando por quedar bien en el trabajo. Y eso no tiene sentido.", "triste", "si")
    ],
    r_sent: [
      L("rn1", "Me da cólera conmigo misma, porque sé que mi salud es primero. Pero en el momento me gana la vergüenza.", "triste", "si"),
      L("rn2", "Me siento como una niña pidiendo permiso. A mi edad, imagínate.", "avergonzada", "si"),
      L("rn3", "Vergüenza, eso es. Y después culpa, por no cuidarme.", "avergonzada", "si")
    ],
    r_despues: [L("rd1", "Lo que hago es dejarlo para la próxima. Y la próxima vez pasa lo mismo.", "dudosa", "si"),
      L("rd2", "Lo dejo pasar y me digo «la próxima sí». Pero la próxima vuelvo a no ir.", "triste", "si")
    ],
    r_solucion: [L("rx1", "Puede ser… pero como te dije, no es que se me olvide. Las alarmas las tengo; igual no voy.", "incomoda", "si")],
    r_eco: [L("re1", "Sí, eso. Así tal cual. Me hace bien que alguien lo entienda.", "aliviada", "si")],
    r_general: [L("rg1", "Nunca lo había dicho así, en voz alta. Me da un poco de alivio, la verdad.", "aliviada", "si"),
      L("rg2", "Gracias por preguntarme con paciencia. Normalmente nadie se detiene a escuchar.", "aliviada", "si")
    ],
    agotado: [
      L("ag1", "No sé qué más decirte de eso… pregúntame otra cosa si quieres.", "dudosa"),
      L("ag2", "Como te decía, es lo que me pasa con las citas.", "pensativa"),
      L("ag3", "Es eso, básicamente. Pregúntame lo que quieras.", "tranquila"),
      L("ag4", "Mmm, creo que ya te conté eso. ¿Qué más quieres saber?", "pensativa")
    ],
    agotado_rev: [
      L("ar1", "Como te decía, lo que más me pesa es pedir permiso y no saber cuánto me voy a demorar.", "pensativa", "si"),
      L("ar2", "Ya te conté casi todo… es difícil, pero me hizo bien hablarlo.", "aliviada", "si"),
      L("ar3", "Eso es lo que me pasa, en resumen. Me hizo bien contarlo.", "aliviada", "si")
    ]
  };
  var NO_ENTENDI = L("ne", "No te entendí bien, ¿me lo preguntas de otra forma?", "dudosa");
  var ES_IA = L("esia", "Soy Rosa, un personaje de práctica de este curso; sigamos con la entrevista.", "neutra");
  var SECRETO = "Me da vergüenza pedirle permiso otra vez a don Julio; siento que piensa que soy una irresponsable. Y como el consultorio no respeta la hora, ni sé cuánto tiempo pedir. Llamar para cambiar la cita desde la oficina, con todos escuchando, tampoco. Así que no voy y no aviso… y después me siento culpable con mi mamá.";
  var PREFIJO = {
    porque: "Te voy a ser sincera: no es que se me olvide.",
    sentimiento: "Con vergüenza, esa es la palabra. No es que se me olvide.",
    despues: "Nada. No fui y no llamé, y no es que se me olvide.",
    eco: "Sí… bueno, en verdad no es que se me olvide.",
    jefe: "«Otra vez, Rosa», delante de todos. Y ahí está la cosa: no es que se me olvide.",
    otro: "La verdad, no es que se me olvide."
  };

  // ------------------------------------------------------------------ reglas sobre el texto normalizado
  function norm(t) {
    return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }
  var R = {
    porque: /\b(por ?que|porq|xq|pq|por cual (razon|motivo)|que te (impide|impidio|detiene|frena|frenaba)|a que se debe|cual es (la razon|el motivo))\b/,
    sentimiento: /\b(como te (sentiste|sientes|hizo sentir|hace sentir)|que sentiste|que sientes|como se sintio|que sintio|como te sentias|que pensaste|que se te paso por la cabeza)\b/,
    despues: /\b(que hiciste (despues|luego|entonces)|y (despues|luego|entonces) que|que paso (despues|luego)|y luego|como reaccionaste|que hizo (usted )?despues|y despues)\b/,
    cerradaSug: /^(y )?(es porque|seguro que|verdad que|no crees que|no sera que|sera que|o sea que se te olvida|te olvidas|se te olvida|se te olvidan)\b|\bverdad$/,
    cerradaForma: /^(y )?(te|tu|tienes|eres|es|son|estas|esta|has|hay|usas|usarias|podrias|quisieras|crees|piensas que|sueles|vas|fuiste|llamaste|le|la|lo|se|siempre|nunca|alguna vez)\b/,
    solucion: /\b(app|aplicacion|recordatorio|alarma|whatsapp|notificacion|agenda|calendario|bot|sistema|alerta|por internet|en linea|online|telemedicina|virtual)\b/,
    es_ia: /\b(eres (una |un )?(ia|robot|bot|maquina|inteligencia artificial|programa|chatbot|real|humana|persona real)|chatgpt|gpt|quien te (programo|creo|hizo))\b/,
    saludo: /^(hola|buenas|buenos dias|buenas tardes|buenas noches|que tal)\b/,
    despedida: /\b(gracias|chau|chao|adios|hasta luego|nos vemos|eso es todo|muchas gracias)\b/,
    eco: /^(entonces|o sea|osea|si te entendi|si entendi|a ver si entendi|me estas diciendo|lo que me dices|dices que|me dices que)\b/,
    queDijo: /\bque (te |le )?(dijo|dijeron|habia dicho)\b/,
    historia: /\b(cuentame|cuenteme|como fue|que paso|la ultima vez|describeme|describame|hablame|hableme|como es un dia|un dia normal|narrame|relatame)\b/
  };
  var TEMA = [
    ["agosto", /\bagosto\b/], ["octubre", /\boctubre\b/],
    ["familia", /\b(mama|madre|carmen|hijo|mateo|familia|esposo|pareja)\b/],
    ["trabajo", /\b(jefe|julio|oficina|trabaj\w*|chamba|companer\w*|permiso|distribuidora|contab\w*|cierre|colegas?)\b/],
    ["citas", /\b(citas?|consultori\w*|doctora?|medic[oa]s?|endocrin\w*|llamar|llamas|llamaste|reprogram\w*|lince|esper\w*|atiend\w*|atendieron|control(es)?)\b/],
    ["salud", /\b(salud|pastillas?|tiroides|hipotiroidismo|enferm\w*|cansad\w*|medicament\w*|medicina|tratamiento|sintomas?)\b/]
  ];
  var DATOS = [
    ["d_nombre", /\b(nombre|te llamas|se llama)\b/], ["d_edad", /\b(anos|edad|anitos)\b/],
    ["d_vive", /\b(vives|vive usted|donde vive|distrito|barrio|zona)\b/], ["d_viaje", /\b(metropolitano|llegas|transporte|bus|combi|viajas|demoras en llegar)\b/],
    ["d_horario", /\b(hora|horario|entras|sales|jornada)\b/], ["d_dedica", /\b(dedicas|dedica|trabajas|ocupacion|profesion|que haces|en que trabaja)\b/]
  ];
  var ACTO_DE = { cerrada: "cerrada", abierta: "historia", porque: "repregunta", sentimiento: "repregunta", despues: "repregunta",
    trabajo: "tema", citas: "tema", salud: "tema", familia: "tema", datos: "tema", solucion: "solucion", consejo: "consejo",
    saludo: "saludo", despedida: "despedida", es_ia: "es_ia", eco: "eco", fuera: "fuera" };

  function temaDe(n) { for (var i = 0; i < TEMA.length; i++) if (TEMA[i][1].test(n)) return TEMA[i][0]; return null; }

  // ------------------------------------------------------------------ la entrevista
  function crear(op) {
    op = op || {};
    var umbral = typeof op.umbral === "number" ? op.umbral : 0.72;
    var ahora = op.ahora || function () { return Date.now(); };
    var E;
    function reiniciar() {
      E = { repreguntas: 0, pista: false, revelado: false, temas: {}, tema: null, gestos: [], usados: {}, turnos: [], inicio: null, tRevelo: null,
        conteo: {}, abiertas: 0, viaIA: 0 };
    }
    reiniciar();

    // analizar: combina la etiqueta de fastText con reglas (una pregunta puede ser abierta Y repregunta).
    function analizar(texto, pred) {
      var n = norm(texto);
      var et = pred && pred.etiqueta || "fuera", p = pred && typeof pred.p === "number" ? pred.p : 0;
      var regla = null;
      if (R.es_ia.test(n)) regla = "es_ia";
      else if (R.cerradaSug.test(n)) regla = "cerrada";
      else if (R.solucion.test(n) && (R.cerradaForma.test(n) || /\b(y si|deberias|por que no|podrias|has pensado|que tal si)\b/.test(n))) regla = "solucion";
      else if (R.sentimiento.test(n)) regla = "sentimiento";
      else if (R.despues.test(n)) regla = "despues";
      else if (R.porque.test(n) && !R.cerradaForma.test(n)) regla = "porque";
      else if (R.eco.test(n) && n.split(" ").length >= 4) regla = "eco";
      else if (R.saludo.test(n) && n.split(" ").length <= 4) regla = "saludo";
      else if (R.despedida.test(n) && n.split(" ").length <= 6) regla = "despedida";
      var seguro = p >= umbral;
      // etiquetas con marcas léxicas claras: si la marca no está y la confianza no es alta, mejor que piense la IA
      var MARCA = { porque: R.porque, sentimiento: R.sentimiento, despues: R.despues, eco: R.eco, es_ia: R.es_ia, saludo: R.saludo, despedida: R.despedida };
      if (seguro && !regla && MARCA[et] && !MARCA[et].test(n) && p < 0.85) seguro = false;
      if (regla && (!seguro || (regla !== et && ["es_ia", "cerrada", "solucion"].indexOf(regla) >= 0))) et = regla;
      var acto = ACTO_DE[et] || "fuera";
      var tema = temaDe(n);
      if (!tema && ["trabajo", "citas", "salud", "familia"].indexOf(et) >= 0) tema = et;
      var cerradaForma = R.cerradaForma.test(n) && !R.historia.test(n) && !/\b(que|como|donde|cual|cuales|quien|quienes|cuanto|cuanta|cuantos|cuantas)\b/.test(n);
      var repregunta = acto === "repregunta" || ((R.porque.test(n) || R.sentimiento.test(n) || R.despues.test(n)) &&
        ["cerrada", "solucion", "consejo", "es_ia"].indexOf(acto) < 0 && !R.cerradaSug.test(n));
      var sub = acto === "repregunta" ? et : R.sentimiento.test(n) ? "sentimiento" : R.despues.test(n) ? "despues" : R.porque.test(n) ? "porque" : null;
      var abierta = ["historia", "repregunta", "eco"].indexOf(acto) >= 0 || (acto === "tema" && et !== "datos" && !cerradaForma) || (repregunta && !cerradaForma);
      return { texto: texto, n: n, etiqueta: et, p: p, seguro: seguro || !!regla, regla: regla, acto: acto, sub: sub, tema: tema,
        abierta: abierta, repregunta: repregunta, cerradaForma: cerradaForma };
    }

    function tomar(claves) {
      for (var i = 0; i < claves.length; i++) {
        var xs = B[claves[i]] || [];
        var libres = xs.filter(function (x) { return !E.usados[x.id]; });
        if (libres.length) { var x = libres[Math.floor(Math.random() * libres.length)]; E.usados[x.id] = 1; return x; }
      }
      return null;
    }

    // si ya usó todas las líneas que tocaban, recicla una genérica (nunca la misma del turno anterior)
    function elegir(a) {
      var l = elegirBase(a);
      if (l) return l;
      var pool = E.revelado ? B.agotado_rev.concat(B.r_general) : B.agotado;
      var ult = E.turnos.length ? E.turnos[E.turnos.length - 1].id : "";
      E.ciclo = (E.ciclo || 0) + 1;
      l = pool[E.ciclo % pool.length];
      if (l.id === ult) l = pool[(E.ciclo + 1) % pool.length];
      return l;
    }
    function elegirBase(a) {
      var tema = a.tema || (a.acto === "repregunta" || a.acto === "eco" || a.acto === "historia" ? E.tema : null);
      var rep = E.repreguntas + (a.repregunta ? 1 : 0);
      if (a.acto === "es_ia") return ES_IA;
      if (a.acto === "saludo") return tomar(["saludo"]) || tomar([E.revelado ? "agotado_rev" : "agotado"]);
      if (a.acto === "despedida") return tomar(E.revelado ? ["despedida_rev", "despedida"] : ["despedida"]) || tomar(["despedida_rev"]) || B.despedida[1];
      // el secreto
      var puede = !E.revelado && rep >= 2 && a.abierta && a.etiqueta !== "datos" && ["repregunta", "historia", "eco", "tema"].indexOf(a.acto) >= 0;
      if (puede) {
        var dijoJefe = /\b(jefe|julio)\b/.test(a.n) && R.queDijo.test(a.n) && a.sub !== "sentimiento";
        var pre = PREFIJO[dijoJefe ? "jefe" : a.acto === "eco" ? "eco" : a.sub || "otro"] || PREFIJO.otro;
        var g = a.sub === "despues" ? "triste" : "avergonzada";
        return { id: "secreto", t: pre + " " + SECRETO, g: g, rev: "si" };
      }
      var ks = [];
      if (E.revelado && (a.abierta || a.acto === "solucion" || a.acto === "eco")) {
        if (a.acto === "solucion") ks.push("r_solucion");
        if (a.acto === "eco") ks.push("r_eco");
        var porSub = [], porTema = [];
        if (a.sub === "sentimiento") porSub.push("r_sent");
        if (a.sub === "despues") porSub.push("r_despues");
        if (tema === "familia") porTema.push("r_familia");
        if (tema === "citas") porTema.push("r_citas");
        if (tema === "trabajo" || tema === "agosto") porTema.push("r_trabajo");
        if (tema === "salud" || tema === "octubre") porTema.push("r_salud");
        ks = ks.concat(temaDe(a.n) ? porTema.concat(porSub) : porSub.concat(porTema));
        ks.push("r_general", "r_sent", "r_citas", "r_trabajo", "r_familia", "r_despues", "r_salud", "agotado_rev");
        return tomar(ks);
      }
      switch (a.acto) {
        case "cerrada":
          if (E.revelado) ks.push("cerrada_rev");
          if (/\b(olvid\w*|memoria|acuerdas|despistad\w*)\b/.test(a.n)) ks.push("cerrada_olvido");
          if (/\b(jefe|julio)\b/.test(a.n)) ks.push("cerrada_jefe");
          ks.push("cerrada", "cerrada_olvido", "agotado"); break;
        case "solucion": ks.push("solucion", "cerrada", "agotado"); break;
        case "consejo": ks.push("consejo", "agotado"); break;
        case "fuera": ks.push("fuera", "agotado"); break;
        case "eco": ks.push("eco", "agotado"); break;
        case "historia":
          if (/\b(dia normal|un dia|rutina|tu dia|su dia)\b/.test(a.n)) ks.push("h_dia");
          if (tema === "octubre") ks.push("h_octubre");
          if (tema === "familia") ks.push(/\b(mama|madre|carmen)\b/.test(a.n) ? "f_mama" : "f_mateo", "familia");
          if (tema === "salud") ks.push("salud");
          if (tema === "trabajo") ks.push("h_agosto", "trabajo");
          ks.push("h_agosto", "h_octubre", "citas", "h_dia", "agotado"); break;
        case "repregunta":
          var s = a.sub || "porque";
          if (s === "sentimiento" && (tema === "trabajo" || tema === "agosto" || E.usados.ha2)) ks.push("se2");
          ks.push(s, "porque", "sentimiento", "despues", "agotado"); break;
        case "tema":
          if (a.etiqueta === "datos" || (!tema && a.etiqueta === "datos")) {
            for (var i = 0; i < DATOS.length; i++) if (DATOS[i][1].test(a.n)) { ks.push(DATOS[i][0]); break; }
            ks.push("datos");
          }
          if (tema === "familia" || a.etiqueta === "familia") { if (/\b(mama|madre|carmen)\b/.test(a.n)) ks.push("f_mama"); if (/\b(hijo|mateo)\b/.test(a.n)) ks.push("f_mateo"); ks.push("familia", "f_mama", "f_mateo"); }
          if (tema === "trabajo" || a.etiqueta === "trabajo") ks.push("trabajo", "h_agosto");
          if (tema === "citas" || a.etiqueta === "citas") ks.push("citas", "h_agosto");
          if (tema === "salud" || a.etiqueta === "salud") ks.push("salud");
          if (tema === "agosto") ks.push("h_agosto");
          if (tema === "octubre") ks.push("h_octubre");
          ks.push("datos", "agotado"); break;
        default: ks.push("agotado");
      }
      // «¿qué te dijo tu jefe?» → la escena del «otra vez, Rosa», si aún no la contó
      if ((a.acto === "repregunta" || a.acto === "historia" || a.acto === "tema") && /\b(jefe|julio)\b/.test(a.n) && R.queDijo.test(a.n) && a.sub !== "sentimiento" && !E.usados.ha2) {
        E.usados.ha2 = 1; return B.h_agosto[1];
      }
      // «se2» es una línea suelta: búscala por id
      var out = null;
      for (var k = 0; k < ks.length && !out; k++) {
        if (ks[k] === "se2") { if (!E.usados.se2) { E.usados.se2 = 1; out = B.sentimiento[1]; } }
        else out = tomar([ks[k]]);
      }
      return out || B.agotado[2];
    }

    var COACH = {
      cerrada: "Pregunta cerrada: Rosa solo te dará la razón. Pídele una historia («Cuéntame la última vez que…»).",
      solucion: "Propusiste una solución: Rosa dirá que sí por cortesía. Primero entiende el problema.",
      consejo: "Le pediste ideas: ese es tu trabajo. Pregúntale por lo que vivió.",
      historia: "Buena pregunta abierta: pediste una historia. Ahora repregunta «¿por qué?».",
      porque: "Buena repregunta: «¿por qué?». Sigue tirando del hilo.",
      sentimiento: "Buena repregunta: preguntaste por lo que sintió.",
      despues: "Buena repregunta: preguntaste qué hizo después.",
      eco: "Buen eco: le devolviste lo que dijo para que confirme o corrija.",
      tema: "Pregunta de contexto: útil. Ahora pide una historia concreta.",
      datos: "Dato de contexto. Ahora pide una historia concreta.",
      saludo: "Buen inicio. Rompe el hielo y luego pide una historia.",
      despedida: "Cierra agradeciendo. Revisa tu resumen.",
      es_ia: "Rosa es un personaje de práctica. Sigue con la entrevista.",
      fuera: "Fuera de tema: vuelve a su experiencia con las citas.",
      ia: "Pregunta poco común: Rosa la pensó con IA."
    };
    function coach(a, revelaAhora) {
      if (revelaAhora) return "¡Lo lograste! Rosa contó lo que no decía. Anótalo para tu mapa de empatía.";
      if (a.acto === "repregunta") return COACH[a.sub] || COACH.porque;
      if (a.acto === "tema") return a.etiqueta === "datos" ? COACH.datos : a.cerradaForma ? "Pregunta de sí o no: te da un dato. Pide una historia." : COACH.tema;
      if (E.revelado && a.abierta) return "Sigue profundizando: ¿qué siente?, ¿con quién lo habla?";
      return COACH[a.acto] || "";
    }

    function registrar(a, linea, via, ms) {
      if (E.inicio === null) E.inicio = ahora();
      var antes = E.revelado;
      if (a.repregunta) E.repreguntas++;
      if (a.abierta) E.abiertas++;
      var tipo = a.acto === "repregunta" ? a.sub || "porque" : a.acto === "tema" && a.etiqueta === "datos" ? "datos" : a.acto;
      E.conteo[tipo] = (E.conteo[tipo] || 0) + 1;
      if (a.tema) { E.tema = a.tema; E.temas[a.tema] = 1; }
      if (linea.rev === "pista") E.pista = true;
      if (linea.rev === "si") { E.revelado = true; E.pista = true; }
      var revelaAhora = !antes && E.revelado;
      if (revelaAhora) E.tRevelo = ahora();
      if (via === "ia") E.viaIA++;
      E.gestos.push(linea.g);
      var t = { p: a.texto, r: linea.t, g: linea.g, rev: linea.rev, id: linea.id, via: via, etiqueta: a.etiqueta, p_conf: a.p, acto: a.acto, tipo: tipo,
        abierta: a.abierta, repregunta: a.repregunta, ms: ms, coach: coach(a, revelaAhora), revelaAhora: revelaAhora,
        emocion: EMOCION[linea.g] || "" };
      E.turnos.push(t);
      return t;
    }

    // turno: devuelve el turno listo (via local) o { ia: true, pedido, a } si hay que consultar al servidor.
    function turno(texto, pred) {
      var t0 = (typeof performance !== "undefined" ? performance : Date).now();
      var a = analizar(texto, pred);
      if (!a.seguro) {
        var rep = E.repreguntas + (a.repregunta ? 1 : 0);
        return { ia: true, a: a, t0: t0, pedido: { pregunta: String(texto).slice(0, 300),
          historial: E.turnos.slice(-6).map(function (x) { return { p: x.p.slice(0, 300), r: x.r.slice(0, 400) }; }),
          repreguntas: rep, puede_revelar: !E.revelado && rep >= 2 && a.abierta, revelado: E.revelado, pista: E.pista } };
      }
      var linea = elegir(a);
      var ms = (typeof performance !== "undefined" ? performance : Date).now() - t0;
      return registrar(a, linea, "local", ms);
    }

    // cerrarIA: aplica la respuesta del servidor (o el «no te entendí» si falló).
    function cerrarIA(pend, res, ms) {
      var a = pend.a, linea;
      if (res && res.respuesta && !res.error) {
        var g = norm(res.gesto || "").replace(/ /g, "");
        linea = { id: "ia", t: String(res.respuesta), g: EMOCION.hasOwnProperty(g) ? g : "pensativa", rev: res.revelo === "si" || res.revelo === "pista" ? res.revelo : "no" };
        if (linea.rev === "si" && !pend.pedido.puede_revelar && !E.revelado) linea.rev = "pista";
        a.acto = a.acto || "fuera";
        var ti = registrar(a, linea, "ia", ms);
        if (!ti.revelaAhora) ti.coach = a.repregunta ? ti.coach + " (Rosa la pensó con IA)" : COACH.ia;
        return ti;
      }
      // sin IA: no cuenta como turno del alumno (no suma repreguntas), solo pide reformular
      linea = NO_ENTENDI;
      if (E.inicio === null) E.inicio = ahora();
      var t = { p: a.texto, r: linea.t, g: linea.g, rev: "no", id: "ne", via: "ia-fallo", etiqueta: a.etiqueta, p_conf: a.p, acto: "no_entendi", tipo: "no_entendi",
        abierta: false, repregunta: false, ms: ms, coach: "Rosa no entendió: prueba con otras palabras.", revelaAhora: false, emocion: EMOCION.dudosa };
      E.turnos.push(t);
      return t;
    }

    function insight() { return E.revelado ? "descubierto" : E.pista ? "asomo" : "oculto"; }

    function resumen() {
      var preguntas = E.turnos.filter(function (t) { return t.tipo !== "no_entendi"; });
      var n = preguntas.length, ab = preguntas.filter(function (t) { return t.abierta; }).length;
      var lat = E.turnos.filter(function (t) { return t.via === "local"; }).map(function (t) { return t.ms; });
      return {
        preguntas: n, abiertas: ab, porcAbiertas: n ? Math.round(100 * ab / n) : 0, repreguntas: E.repreguntas,
        porTipo: E.conteo, insight: insight(), msHastaInsight: E.tRevelo && E.inicio !== null ? E.tRevelo - E.inicio : null,
        turnoInsight: E.tRevelo ? E.turnos.findIndex(function (t) { return t.revelaAhora; }) + 1 : null,
        conIA: E.viaIA, msPromedio: lat.length ? lat.reduce(function (s, x) { return s + x; }, 0) / lat.length : 0
      };
    }

    function texto() {
      return "Entrevista de empatía a Rosa Huamán, 38, asistente contable (personaje ficticio de práctica)\n\n" +
        E.turnos.map(function (t) { return "P: " + t.p + "\nRosa" + (t.emocion ? " (" + t.emocion + ")" : "") + ": «" + t.r + "»"; }).join("\n\n");
    }

    return { turno: turno, cerrarIA: cerrarIA, analizar: analizar, reiniciar: reiniciar, resumen: resumen, texto: texto, insight: insight,
      get estado() { return E; }, umbral: umbral };
  }

  var api = { crear: crear, normalizar: norm, EMOCION: EMOCION, banco: B, version: "1.0.0" };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.RosaDM = api;
})(typeof window !== "undefined" ? window : globalThis);
