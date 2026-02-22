const BANK = window.QUESTION_BANK || [];
const META = window.ARENA_META || {authors:[], blocks:{}, exam_final_ids:[]};

const STATS_KEY = "arena_filo_stats_v1";
const STATE_KEY = "arena_filo_state_v1"; // progreso cronológico
const SESSION_KEY = "arena_filo_session_v1"; // sesión actual (bloque o examen final)


function playFeedbackSound(kind){
  // kind: "ok" | "bad"
  try{
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";

    // Different two-tone motifs (short, not annoying)
    if(kind === "ok"){
      o.frequency.setValueAtTime(660, now);
      o.frequency.setValueAtTime(880, now + 0.07);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      o.connect(g); g.connect(ctx.destination);
      o.start(now); o.stop(now + 0.17);
    }else{
      o.frequency.setValueAtTime(220, now);
      o.frequency.setValueAtTime(165, now + 0.08);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      o.connect(g); g.connect(ctx.destination);
      o.start(now); o.stop(now + 0.19);
    }

    // Clean up (mobile-friendly)
    setTimeout(()=>{ try{ ctx.close(); }catch(e){} }, 350);
  }catch(e){
    // If audio blocked, just ignore.
  }
}

function el(tag, attrs={}, children=[]){
  const e = document.createElement(tag);
  for(const [k,v] of Object.entries(attrs)){
    if(v===null || v===undefined) continue;
    if(k==="class") e.className = v;
    else if(k==="html") e.innerHTML = v;
    else if(k==="onclick") e.onclick = v;
    else e.setAttribute(k,v);
  }
  for(const c of children){
    if(typeof c==="string") e.appendChild(document.createTextNode(c));
    else if(c) e.appendChild(c);
  }
  return e;
}
function $(sel){ return document.querySelector(sel); }

function loadJSON(key, fallback){
  try{ const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }catch{ return fallback; }
}
function saveJSON(key, val){ localStorage.setItem(key, JSON.stringify(val)); }

function qById(id){ return BANK.find(q=>q.id===id); }

function initStats(){
  const s = loadJSON(STATS_KEY, {});
  for(const q of BANK){
    if(!s[q.id]) s[q.id] = {seen:0, ok:0, fail:0, tema:q.tema, tipo:q.tipo, last:0};
  }
  saveJSON(STATS_KEY, s);
}

function updateStats(qid, ok){
  const s = loadJSON(STATS_KEY, {});
  if(!s[qid]) s[qid] = {seen:0, ok:0, fail:0, tema:"", tipo:"", last:0};
  s[qid].seen += 1;
  if(ok) s[qid].ok += 1; else s[qid].fail += 1;
  s[qid].last = Date.now();
  saveJSON(STATS_KEY, s);
}

function defaultState(){
  return {
    authorIdx: 0,
    completedBlocks: {}, // autor -> true
    unlockedExam: false
  };
}

function getState(){ return loadJSON(STATE_KEY, defaultState()); }
function setState(st){ saveJSON(STATE_KEY, st); }

function pickIntelligent(ids, n){
  const s = loadJSON(STATS_KEY, {});
  const now = Date.now();
  const candidates = ids.map(id=>{
    const st = s[id] || {seen:0, ok:0, fail:0, last:0};
    const unseen = st.seen===0 ? 1 : 0;
    const failRate = st.seen ? (st.fail/st.seen) : 0.9;
    const age = st.last ? Math.min(1, (now - st.last) / (1000*60*60*24*3)) : 1;
    const w = 0.55*unseen + 0.30*failRate + 0.15*age + Math.random()*0.02;
    return {id, w};
  }).sort((a,b)=>b.w-a.w);
  return candidates.slice(0, Math.min(n, candidates.length)).map(x=>x.id);
}

function startBlock(author){
  initStats();
  const ids = (META.blocks && META.blocks[author]) ? META.blocks[author].slice() : BANK.filter(q=>q.tema===author).map(q=>q.id);
  // sesión del bloque: TODAS las preguntas del autor pero con orden inteligente (fallos primero)
  const order = pickIntelligent(ids, ids.length);
  const sess = {mode:"block", author, idx:0, items: order.map(id=>({id, ok:null, answer:null, meta:{}}))};
  saveJSON(SESSION_KEY, sess);
  renderQuestion();
}

function startFinalExam(){
  initStats();
  const all = META.exam_final_ids && META.exam_final_ids.length ? META.exam_final_ids.slice() : BANK.map(q=>q.id);
  const size = 22; // ~1h: mix compacto
  const order = pickIntelligent(all, size);
  const sess = {mode:"exam", author:"Examen final", idx:0, items: order.map(id=>({id, ok:null, answer:null, meta:{}}))};
  saveJSON(SESSION_KEY, sess);
  renderQuestion();
}

function getSession(){ return loadJSON(SESSION_KEY, null); }
function setSession(s){ saveJSON(SESSION_KEY, s); }
function clearSession(){ localStorage.removeItem(SESSION_KEY); }

function labelTipo(t){
  if(t==="mc") return "Test";
  if(t==="cloze") return "Huecos";
  if(t==="match") return "Emparejar";
  return "Abierta guiada";
}

function show(node){
  const app = $("#app");
  app.innerHTML = "";
  app.appendChild(node);
}

function home(){
  initStats();
  const st = getState();
  const currentAuthor = META.authors[st.authorIdx] || META.authors[META.authors.length-1];
  const doneCount = Object.keys(st.completedBlocks||{}).length;

  const box = el("div",{class:"card"},[
    el("div",{class:"pill"},["⚔️ Modo cronológico (definitivo avanzado)"]),
    el("h2",{style:"margin:10px 0 6px 0;"},["La Arena de los Filósofos"]),
    el("div",{class:"note"},[
      "1) Completa un bloque por autor en orden histórico.\n",
      "2) Al final se desbloquea el EXAMEN FINAL (repaso inteligente).\n",
      "Guarda progreso en este dispositivo."
    ]),
    el("hr"),
    el("div",{class:"kpi"},[
      el("span",{class:"pill"},[`Bloques completados: ${doneCount}/${META.authors.length}`]),
      el("span",{class:"pill"},[`Siguiente autor: ${currentAuthor}`]),
    ]),
    el("div",{class:"grid2",style:"margin-top:12px"},[
      el("div",{},[
        el("h3",{style:"margin:0 0 8px 0;"},["🎯 Jugar ahora"]),
        el("div",{class:"note"},["Empieza/continúa con el bloque del autor actual."]),
        el("div",{class:"row",style:"margin-top:10px"},[
          el("button",{class:"btn primary",onclick:()=>startBlock(currentAuthor)},["Empezar bloque"]),
          el("button",{class:"btn",onclick:resume},["Reanudar sesión"]),
        ]),
        el("div",{class:"note",style:"margin-top:10px"},[
          "Cuando termines el bloque, se marca como completado y pasas al siguiente autor."
        ]),
      ]),
      el("div",{},[
        el("h3",{style:"margin:0 0 8px 0;"},["🏁 Examen final"]),
        el("div",{class:"note"},["Se desbloquea al completar todos los bloques."]),
        el("div",{class:"row",style:"margin-top:10px"},[
          el("button",{class:"btn primary",onclick:()=>startFinalExam(), disabled: st.unlockedExam ? null : "true"},["Empezar examen final"]),
          el("button",{class:"btn",onclick:statsScreen},["Ver estadísticas"]),
        ]),
      ])
    ]),
    el("hr"),
    el("div",{class:"row"},[
      el("button",{class:"btn",onclick:statsScreen},["📊 Estadísticas"]),
      el("button",{class:"btn",onclick:exportStats},["Exportar JSON"]),
      el("button",{class:"btn bad",onclick:resetAll},["Reset"]),
    ])
  ]);
  show(box);
}

function resume(){
  const sess = getSession();
  if(!sess){ alert("No hay sesión guardada."); return; }
  renderQuestion();
}

function renderQuestion(){
  const sess = getSession();
  if(!sess){ home(); return; }
  const item = sess.items[sess.idx];
  const q = qById(item.id);
  if(!q){ clearSession(); home(); return; }

  const top = el("div",{class:"card"},[
    el("div",{class:"row"},[
      el("span",{class:"pill"},[sess.mode==="block" ? `Bloque: ${sess.author}` : "Examen final"]),
      el("span",{class:"pill"},[`Pregunta: ${sess.idx+1}/${sess.items.length}`]),
      el("span",{class:"pill"},[`Tipo: ${labelTipo(q.tipo)}`]),
    ])
  ]);

  const body = el("div",{class:"card"},[
    el("p",{class:"q"},[q.pregunta || q.texto || ""])
  ]);

  if(q.tipo==="mc") renderMC(q, sess, body);
  else if(q.tipo==="cloze") renderCloze(q, sess, body);
  else if(q.tipo==="match") renderMatch(q, sess, body);
  else renderOpen(q, sess, body);

  const nav = el("div",{class:"card"},[
    el("div",{class:"row"},[
      el("button",{class:"btn",onclick:()=>{ clearSession(); home(); }},["Salir"]),
      el("button",{class:"btn",onclick:()=>{ sess.idx = Math.max(0, sess.idx-1); setSession(sess); renderQuestion(); }, disabled: sess.idx===0 ? "true":null},["← Atrás"]),
      el("button",{class:"btn",onclick:()=>{ sess.idx = Math.min(sess.items.length-1, sess.idx+1); setSession(sess); renderQuestion(); }, disabled: sess.idx===sess.items.length-1 ? "true":null},["Siguiente →"]),
      el("button",{class:"btn primary",onclick:finishSession},["Finalizar sesión"]),
    ])
  ]);

  $("#app").innerHTML = "";
  $("#app").appendChild(top);
  $("#app").appendChild(body);
  $("#app").appendChild(nav);
}

function shuffle(arr){
  const a = arr.slice();
  for(let i=a.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function renderMC(q, sess, body){
  const item = sess.items[sess.idx];
  if(!item.meta.order){
    item.meta.order = shuffle([...Array(q.opciones.length)].map((_,i)=>i));
    setSession(sess);
  }
  const form = el("div",{},[]);
  item.meta.order.forEach((origIdx, displayIdx)=>{
    const row = el("div",{class:"opt"},[
      el("input",{type:"radio",name:"opt",value:String(displayIdx)}),
      el("div",{},[q.opciones[origIdx]])
    ]);
    row.addEventListener("click",()=>row.querySelector("input").checked=true);
    form.appendChild(row);
  });

  const fb = el("div",{style:"margin-top:10px"},[]);
  const btn = el("button",{class:"btn primary"},["Comprobar"]);
  btn.onclick = ()=>{
    const checked = form.querySelector("input[name=opt]:checked");
    if(!checked){ alert("Elige una opción."); return; }
    const displayIdx = Number(checked.value);
    const chosenOrigIdx = item.meta.order[displayIdx];
    const ok = chosenOrigIdx === q.correcta;
    playFeedbackSound(ok ? "ok" : "bad");

    item.ok = ok;
    item.answer = displayIdx;
    setSession(sess);
    updateStats(q.id, ok);

    fb.innerHTML = "";
    fb.appendChild(el("div",{class:"pill",style:`border-color:${ok?"rgba(74,222,128,.4)":"rgba(251,113,133,.4)"};color:${ok?"#bff7d0":"#ffd0d7"}`},[
      ok ? "✅ Correcto" : `❌ Incorrecto · Correcta: ${q.opciones[q.correcta]}`
    ]));
    fb.appendChild(el("div",{class:"note",style:"margin-top:8px"},[ (ok ? "✔️ Por qué es correcta: " : "📌 Qué aprender aquí: ") + (q.exp || "") ]));
    btn.disabled = true;
  };

  body.appendChild(form);
  body.appendChild(el("div",{class:"row",style:"margin-top:10px"},[btn]));
  body.appendChild(fb);
}

function renderCloze(q, sess, body){
  const item = sess.items[sess.idx];
  if(!item.meta.filled) item.meta.filled = Array(q.blanks.length).fill(null);
  if(!item.meta.used) item.meta.used = {};
  if(item.meta.selected===undefined) item.meta.selected = null;
  if(item.meta.activeBlank===undefined) item.meta.activeBlank = null;

  const parts = q.texto.split("________");
  const line = el("div",{class:"note",style:"font-size:14px;color:rgba(232,239,255,.92); margin-top:8px; line-height:1.55"},[]);
  for(let i=0;i<parts.length;i++){
    line.appendChild(document.createTextNode(parts[i]));
    if(i < q.blanks.length){
      const b = el("span",{class:"blank"+(item.meta.filled[i]?" filled":"") + (item.meta.activeBlank===i ? " sel":""), "data-idx":String(i)},[
        item.meta.filled[i] ? item.meta.filled[i] : "________"
      ]);
      b.onclick = ()=>{
        // Allow either order:
        // A) select word -> tap blank
        // B) tap blank -> select word
        if(item.meta.filled[i]) return;

        if(item.meta.selected!==null){
          const w = item.meta.selected;
          item.meta.filled[i] = w;
          item.meta.used[w] = true;
          item.meta.selected = null;
          item.meta.activeBlank = null;
          setSession(sess);
          renderQuestion();
          return;
        }

        // No word selected yet: mark this blank as the target
        item.meta.activeBlank = (item.meta.activeBlank===i) ? null : i;
        setSession(sess);
        renderQuestion();
      };
      line.appendChild(b);
    }
  }

  const bank = el("div",{class:"bank"}, (q.bank||[]).map(w=>{
    const used = !!item.meta.used[w];
    const cls = "word" + (item.meta.selected===w ? " sel" : "") + (used ? " used":"");
    const chip = el("span",{class:cls},[w]);
    chip.onclick = ()=>{
      if(used) return;

      // If user tapped a blank first, fill it immediately
      if(item.meta.activeBlank!==null){
        const i = item.meta.activeBlank;
        if(!item.meta.filled[i]){
          item.meta.filled[i] = w;
          item.meta.used[w] = true;
          item.meta.activeBlank = null;
          item.meta.selected = null;
          setSession(sess);
          renderQuestion();
          return;
        }else{
          item.meta.activeBlank = null;
        }
      }

      // Otherwise, just select the word
      item.meta.selected = (item.meta.selected===w) ? null : w;
      setSession(sess);
      renderQuestion();
    };
    return chip;
  }));

  const fb = el("div",{style:"margin-top:10px"},[]);
  const btnCheck = el("button",{class:"btn primary"},["Comprobar"]);
  const btnReset = el("button",{class:"btn"},["Vaciar"]);
  btnReset.onclick = ()=>{
    item.meta.filled = Array(q.blanks.length).fill(null);
    item.meta.used = {};
    item.meta.selected = null;
    setSession(sess);
    renderQuestion();
  };

  btnCheck.onclick = ()=>{
    if(item.meta.filled.some(x=>!x)){ alert("Completa todos los huecos."); return; }
    let okAll = true;
    const wrong = [];
    for(let i=0;i<q.blanks.length;i++){
      const ans = q.blanks[i].a;
      if(item.meta.filled[i] !== ans){
        okAll = false;
        wrong.push({i, correct: ans, got: item.meta.filled[i]});
      }
    }
    playFeedbackSound(okAll ? "ok" : "bad");
    item.ok = okAll;
    item.answer = item.meta.filled.slice();
    setSession(sess);
    updateStats(q.id, okAll);

    fb.innerHTML = "";
    fb.appendChild(el("div",{class:"pill",style:`border-color:${okAll?"rgba(74,222,128,.4)":"rgba(251,113,133,.4)"};color:${okAll?"#bff7d0":"#ffd0d7"}`},[
      okAll ? "✅ Todo correcto" : `❌ Hay ${wrong.length} hueco(s) mal`
    ]));
    if(!okAll){
      fb.appendChild(el("div",{class:"note",style:"margin-top:8px"},[
        "Correcciones:\n" + wrong.map(w=>`• Hueco ${w.i+1}: era "${w.correct}" (pusiste "${w.got}")`).join("\n")
      ]));
    }
    fb.appendChild(el("div",{class:"note",style:"margin-top:8px"},[ (ok ? "✔️ Por qué es correcta: " : "📌 Qué aprender aquí: ") + (q.exp || "") ]));
    btnCheck.disabled = true;
  };

  body.innerHTML = "";
  body.appendChild(el("p",{class:"q"},["Completa la respuesta modelo (rellena los huecos):"]));
  body.appendChild(el("div",{class:"note"},["Cómo se responde:\n1) Toca una palabra del banco (se ilumina).\n2) Toca el hueco donde quieres ponerla.\n(Truco: también puedes tocar primero el hueco y luego la palabra).\n3) Repite hasta completar."]));
  body.appendChild(line);
  body.appendChild(bank);
  body.appendChild(el("div",{class:"row",style:"margin-top:10px"},[btnCheck, btnReset]));
  body.appendChild(fb);
}

function renderMatch(q, sess, body){
  const item = sess.items[sess.idx];
  if(!item.meta.state){
    const left = q.pairs.map(p=>p[0]);
    const right = q.pairs.map(p=>p[1]);
    item.meta.left = shuffle(left);
    item.meta.right = shuffle(right);
    item.meta.map = {};
    item.meta.done = {};
    item.meta.selL = null;
    item.meta.selR = null;
    item.meta.state = 1;
    setSession(sess);
  }

  const fb = el("div",{style:"margin-top:10px"},[]);
  const leftCol = el("div",{class:"matchcol"}, item.meta.left.map(t=>{
    const done = !!item.meta.done["L:"+t];
    const cls = "matchitem" + (item.meta.selL===t ? " sel":"") + (done ? " done":"");
    const it = el("div",{class:cls},[t]);
    it.onclick = ()=>{
      if(done) return;
      item.meta.selL = (item.meta.selL===t) ? null : t;
      setSession(sess); renderQuestion();
    };
    return it;
  }));
  const rightCol = el("div",{class:"matchcol"}, item.meta.right.map(t=>{
    const done = !!item.meta.done["R:"+t];
    const cls = "matchitem" + (item.meta.selR===t ? " sel":"") + (done ? " done":"");
    const it = el("div",{class:cls},[t]);
    it.onclick = ()=>{
      if(done) return;
      item.meta.selR = (item.meta.selR===t) ? null : t;
      if(item.meta.selL && item.meta.selR){
        const L = item.meta.selL, R = item.meta.selR;
        const ok = q.pairs.some(p=>p[0]===L && p[1]===R);
        if(ok){
          item.meta.done["L:"+L] = true;
          item.meta.done["R:"+R] = true;
          item.meta.map[L] = R;
          item.meta.selL = null; item.meta.selR = null;
        }else{
          item.meta.selR = null;
        }
        setSession(sess); renderQuestion();
      }else{
        setSession(sess); renderQuestion();
      }
    };
    return it;
  }));

  const grid = el("div",{class:"matchgrid"},[leftCol, rightCol]);

  const btnCheck = el("button",{class:"btn primary"},["Finalizar y comprobar"]);
  btnCheck.onclick = ()=>{
    const doneCount = Object.keys(item.meta.map).length;
    const okAll = doneCount === q.pairs.length;
    playFeedbackSound(okAll ? "ok" : "bad");
    playFeedbackSound(okAll ? "ok" : "bad");
    item.ok = okAll;
    item.answer = item.meta.map;
    setSession(sess);
    updateStats(q.id, okAll);

    fb.innerHTML = "";
    fb.appendChild(el("div",{class:"pill",style:`border-color:${okAll?"rgba(74,222,128,.4)":"rgba(251,113,133,.4)"};color:${okAll?"#bff7d0":"#ffd0d7"}`},[
      okAll ? "✅ Todo emparejado" : `⚠️ Te faltan ${q.pairs.length-doneCount} emparejamientos`
    ]));
    fb.appendChild(el("div",{class:"note",style:"margin-top:8px"},[ (ok ? "✔️ Por qué es correcta: " : "📌 Qué aprender aquí: ") + (q.exp || "") ]));
    btnCheck.disabled = true;
  };

  body.innerHTML = "";
  body.appendChild(el("p",{class:"q"},["Empareja (toca izquierda → luego derecha):"]));
  body.appendChild(el("div",{class:"note"},["Cómo se responde: toca un concepto (columna izquierda) y luego su pareja (columna derecha).\nConsejo: si fallas, vuelve a elegir el concepto de la izquierda y prueba otro autor/definición."]));
  body.appendChild(grid);
  body.appendChild(el("div",{class:"row",style:"margin-top:10px"},[btnCheck]));
  body.appendChild(fb);
}

function renderOpen(q, sess, body){
  const item = sess.items[sess.idx];
  const ta = el("textarea",{placeholder:"Escribe tu respuesta (6–10 líneas).\nPaso rápido: 1) Explica en voz alta 90s. 2) Escribe. 3) Compara con el modelo."},[]);
  const guide = el("div",{style:"margin-top:10px"},[
    el("div",{class:"small"},["Guía / respuesta modelo (para comparar):"]),
    el("div",{class:"card",style:"background:rgba(0,0,0,.10);margin-top:8px"},[
      el("div",{class:"note"},[q.respuesta_modelo || ""])
    ])
  ]);
  const fb = el("div",{style:"margin-top:10px"},[ el("div",{class:"note"},[q.exp || ""]) ]);

  const timer = el("button",{class:"btn"},["🗣️ Explícalo en voz alta (90s)"]);
  timer.onclick = ()=>{
    let left = 90;
    timer.disabled = true;
    timer.textContent = `🗣️ Explica… ${left}s`;
    const t = setInterval(()=>{
      left -= 1;
      if(left<=0){
        clearInterval(t);
        timer.textContent = "✅ Listo (vuelve a intentarlo si quieres)";
        setTimeout(()=>{ timer.textContent="🗣️ Explícalo en voz alta (90s)"; timer.disabled=false; }, 1200);
      }else{
        timer.textContent = `🗣️ Explica… ${left}s`;
      }
    }, 1000);
  };

  const got = el("button",{class:"btn good"},["✅ Me salió"]);
  const nogo = el("button",{class:"btn bad"},["❌ No todavía"]);
  got.onclick = ()=>{ playFeedbackSound("ok"); item.ok = true; item.answer = ta.value || ""; setSession(sess); updateStats(q.id, true); alert("Guardado ✅"); };
  nogo.onclick = ()=>{ playFeedbackSound("bad"); item.ok = false; item.answer = ta.value || ""; setSession(sess); updateStats(q.id, false); alert("Guardado ✅"); };

  body.appendChild(timer);
  body.appendChild(ta);
  body.appendChild(guide);
  body.appendChild(el("div",{class:"row",style:"margin-top:10px"},[got, nogo]));
  body.appendChild(fb);
}

function finishSession(){
  const sess = getSession();
  if(!sess){ home(); return; }
  const total = sess.items.length;
  const done = sess.items.filter(i=>i.ok!==null).length;
  const ok = sess.items.filter(i=>i.ok===true).length;

  const byTema = {};
  for(const it of sess.items){
    const q = qById(it.id);
    if(!q) continue;
    const tema = (sess.mode==="block") ? sess.author : q.tema;
    byTema[tema] = byTema[tema] || {t:0, ok:0, d:0};
    byTema[tema].t += 1;
    if(it.ok===true) byTema[tema].ok += 1;
    if(it.ok!==null) byTema[tema].d += 1;
  }

  const rows = Object.entries(byTema).sort((a,b)=>a[0].localeCompare(b[0])).map(([tema, r])=> el("tr",{},[
    el("td",{},[tema]), el("td",{},[`${r.ok}/${r.t}`]), el("td",{},[`${r.d}/${r.t}`])
  ]));

  const table = el("table",{},[
    el("thead",{},[el("tr",{},[ el("th",{},["Tema"]), el("th",{},["Aciertos"]), el("th",{},["Hechas"]) ])]),
    el("tbody",{},rows)
  ]);

  const actions = [];
  if(sess.mode==="block"){
    actions.push(el("button",{class:"btn primary",onclick:()=>{ markBlockComplete(sess.author); clearSession(); home(); }},["Marcar bloque completado"]));
    actions.push(el("button",{class:"btn",onclick:()=>{ clearSession(); startBlock(sess.author); }},["Repetir bloque (inteligente)"]));
  }else{
    actions.push(el("button",{class:"btn primary",onclick:()=>{ clearSession(); startFinalExam(); }},["Repetir examen (inteligente)"]));
    actions.push(el("button",{class:"btn",onclick:()=>{ clearSession(); home(); }},["Inicio"]));
  }

  const box = el("div",{class:"card"},[
    el("div",{class:"pill"},["🏁 Fin de sesión"]),
    el("h2",{style:"margin:10px 0 6px 0;"},["Resumen"]),
    el("div",{class:"row"},[
      el("span",{class:"pill"},[`Hechas: ${done}/${total}`]),
      el("span",{class:"pill"},[`Aciertos: ${ok}/${total}`]),
    ]),
    el("div",{style:"margin-top:10px"},[table]),
    el("hr"),
    el("div",{class:"row"},actions)
  ]);
  show(box);
}

function markBlockComplete(author){
  const st = getState();
  st.completedBlocks = st.completedBlocks || {};
  st.completedBlocks[author] = true;
  // avanzar al siguiente autor si es el actual
  const idx = META.authors.indexOf(author);
  if(idx === st.authorIdx){
    st.authorIdx = Math.min(META.authors.length-1, st.authorIdx+1);
  }
  if(Object.keys(st.completedBlocks).length >= META.authors.length){
    st.unlockedExam = true;
  }
  setState(st);
}

function statsScreen(){
  const s = loadJSON(STATS_KEY, {});
  const rows = [];
  const byAuthor = {};
  const byType = {};

  for(const st of Object.values(s)){
    if(!st || !st.tema) continue;
    if(!byAuthor[st.tema]) byAuthor[st.tema] = {seen:0, ok:0, fail:0};
    byAuthor[st.tema].seen += st.seen;
    byAuthor[st.tema].ok += st.ok;
    byAuthor[st.tema].fail += st.fail;

    if(!byType[st.tipo]) byType[st.tipo] = {seen:0, ok:0, fail:0};
    byType[st.tipo].seen += st.seen;
    byType[st.tipo].ok += st.ok;
    byType[st.tipo].fail += st.fail;
  }

  const authorRows = Object.entries(byAuthor)
    .filter(([k,_])=> META.authors.includes(k) || k==="Repaso global")
    .sort((a,b)=> META.authors.indexOf(a[0]) - META.authors.indexOf(b[0]))
    .map(([tema, r])=>{
      const acc = r.seen ? Math.round((r.ok/r.seen)*100) : 0;
      return el("tr",{},[ el("td",{},[tema]), el("td",{},[String(r.seen)]), el("td",{},[String(r.ok)]), el("td",{},[String(r.fail)]), el("td",{},[r.seen? (acc+"%"):"—"]) ]);
    });

  const typeRows = Object.entries(byType).sort((a,b)=>a[0].localeCompare(b[0])).map(([t, r])=>{
    const acc = r.seen ? Math.round((r.ok/r.seen)*100) : 0;
    return el("tr",{},[ el("td",{},[labelTipo(t)]), el("td",{},[String(r.seen)]), el("td",{},[String(r.ok)]), el("td",{},[String(r.fail)]), el("td",{},[r.seen? (acc+"%"):"—"]) ]);
  });

  const t1 = el("table",{},[
    el("thead",{},[el("tr",{},[ el("th",{},["Autor"]), el("th",{},["Vistas"]), el("th",{},["OK"]), el("th",{},["Fallo"]), el("th",{},["Acierto"]) ])]),
    el("tbody",{},authorRows)
  ]);

  const t2 = el("table",{},[
    el("thead",{},[el("tr",{},[ el("th",{},["Tipo"]), el("th",{},["Vistas"]), el("th",{},["OK"]), el("th",{},["Fallo"]), el("th",{},["Acierto"]) ])]),
    el("tbody",{},typeRows)
  ]);

  const box = el("div",{},[
    el("div",{class:"card"},[
      el("div",{class:"pill"},["📊 Estadísticas"]),
      el("div",{class:"row",style:"margin-top:10px"},[
        el("button",{class:"btn",onclick:home},["← Volver"]),
        el("button",{class:"btn",onclick:exportStats},["Exportar JSON"]),
      ]),
      el("div",{class:"note",style:"margin-top:10px"},["Autor más débil = el de menor % de acierto con suficientes vistas."])
    ]),
    el("div",{class:"card"},[ el("h3",{style:"margin:0 0 10px 0;"},["Por autor"]), t1 ]),
    el("div",{class:"card"},[ el("h3",{style:"margin:0 0 10px 0;"},["Por tipo"]), t2 ]),
  ]);
  show(box);
}

function exportStats(){
  const data = localStorage.getItem(STATS_KEY) || "{}";
  navigator.clipboard.writeText(data).then(()=>alert("Stats JSON copiado ✅")).catch(()=>prompt("Copia el JSON:", data));
}

function resetAll(){
  if(!confirm("¿Seguro? Se borran stats, progreso y sesión en este dispositivo.")) return;
  localStorage.removeItem(STATS_KEY);
  localStorage.removeItem(STATE_KEY);
  localStorage.removeItem(SESSION_KEY);
  home();
}

window.addEventListener("load", home);
