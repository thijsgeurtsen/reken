// Rekenapp · Direct starten en opslaan 2.2 · ronde.js in de hoofdmap.
// Eén kort geldig menu per tabblad. Alleen Google kan een geldige ronde afgeven.
const snel=(()=>{
  const key='rekenen_school_overdracht_v1',namen=['plus','min','keer','deel'],max=[13,12,20,21];
  function wis(){try{sessionStorage.removeItem(key)}catch(_){}}
  function geldig(menu){
    return !!menu&&Array.isArray(menu.on)&&menu.on.length===4&&menu.on.every(x=>typeof x==='boolean')
      &&Array.isArray(menu.niveau)&&menu.niveau.length===4&&namen.every((_,i)=>Number.isInteger(menu.niveau[i])&&menu.niveau[i]>=0&&menu.niveau[i]<max[i]);
  }
  function huidig(token){return !!token&&sessionStorage.getItem('rekenen_current_code_school')===token}
  function zet(doel,token,menu,tijd=Date.now()){
    try{
      if(!huidig(token))return;
      wis();
      if(!geldig(menu))return;
      const data={doel,tijd,menu:{on:menu.on,niveau:menu.niveau},sessie:token.slice(-16)};
      sessionStorage.setItem(key,JSON.stringify(data));
    }catch(_){}
  }
  function pak(doel,token){
    try{
      const data=JSON.parse(sessionStorage.getItem(key)||'null');
      wis();
      if(!data||data.doel!==doel||!huidig(token)||data.sessie!==token.slice(-16)
        ||!Number.isFinite(data.tijd)||data.tijd>Date.now()||Date.now()-data.tijd>30000||!geldig(data.menu))return null;
      return {...data.menu, ontvangen:data.tijd};
    }catch(_){wis();return null}
  }
  return {wis,zet,pak,geldig,namen};
})();

// Gedeelde koppeling voor de vier oefenpagina's. Alleen de leerlingserver schrijft resultaten.
function koppelOefenronde({game, naam, klas, code, maxLevel, button, status, result,
                          setLevel, run, title, foutenlimiet}) {
  const ops = ['plus', 'min', 'keer', 'deel'];
  const startLabel = button.textContent.trim();
  const index = ops.indexOf(game);
  let phase = 'laden', pending = null, deadline = 0;
  let ticket = null, voorbeeld = null, actiefNiveau = null;
  let veiligVanaf = 0, naarMenu = false, weg = false, opslagNr = 0;
  const bewaarSleutel = 'rekenen_school_nog_opslaan_v1';
  const menuLink = document.querySelector?.('a[href="menu.html"]');
  const stijl = document.createElement('style');
  stijl.textContent = `
    body[data-rk-score] .q, body[data-rk-score] input,
    body[data-rk-score] .feedback, body[data-rk-score] .sub {display:none!important}
    body[data-rk-score] #sheetStatus {
      padding:1rem; margin:1.15rem auto; border-radius:1rem;
      font-size:clamp(1.05rem,3vw,1.3rem); font-weight:800; line-height:1.45;
      background:#fff3d6;color:#764000;white-space:pre-line;
    }
    body[data-rk-score="gelukt"] #sheetStatus {background:#dcfce7;color:#166534}
    body[data-rk-score="hulp"] #sheetStatus {background:#fff0eb;color:#992b0c}
    body[data-rk-score] a.small {display:inline-block;padding:.65rem .95rem;border-radius:1rem;background:#eef2ff}
    body[data-rk-score] button:disabled {background:#e8eaf9;color:#363965}
    body[data-rk-score="gelukt"] a.small {background:#166534;color:white}
    body[data-rk-score] .box {box-sizing:border-box;max-width:min(100%,760px);padding:clamp(1rem,4vw,2.2rem)}
  `;
  document.head?.appendChild(stijl);
  function scherm(soort, tekst) {
    if (soort) document.body.setAttribute('data-rk-score', soort);
    else document.body.removeAttribute('data-rk-score');
    status.textContent = tekst;
    if (menuLink) menuLink.textContent = soort === 'bezig'
      ? (naarMenu ? 'Naar menu na opslaan ✓' : 'Na opslaan naar menu') : '← Menu';
  }
  const vers = tijd => Number.isFinite(tijd) && Date.now() >= tijd && Date.now() - tijd <= 30000;
  function knop(text, enabled) { button.textContent = text; button.disabled = !enabled; }
  function zelfdeLeerling() {
    return naam && klas && code && [['student', naam], ['class', klas], ['code', code]].every(
      ([key, val]) => (sessionStorage.getItem('rekenen_current_' + key + '_school') || '').trim() === val);
  }
  function checkLeerling() {
    if (!zelfdeLeerling()) { location.replace('index.html'); throw Error('Log opnieuw in.'); }
  }
  function leesNiveau(n) {
    if (!Number.isInteger(n) || n < 0 || n > maxLevel) throw Error('Onbekend niveau.');
    return n;
  }
  async function vraag(action, data = {}) {
    checkLeerling();
    const url = window.REKENAPP?.leerlingUrl;
    if (!url) throw Error('De leerlingkoppeling is nog niet ingesteld.');
    const extra=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,String(v)]));
    const params = {action,klas,naam,token:code,...extra};
    const antwoord = action === 'finish' ? await verstuur(url,params) : await rkAanvraag(url,params);
    checkLeerling();
    if (antwoord?.ok !== true) throw Error(antwoord?.error || 'Geen bevestiging ontvangen.');
    return antwoord;
  }
  // De vier bestaande spelpagina's ruimen zelf hun timer, invoer en foutmelding op.
  function annuleer() {
    if (phase !== 'spelen') return;
    phase = 'gestopt';
    if (game === 'plus' || game === 'min') end('annuleren');
    else endRun('annuleren');
    result.textContent = '';
    document.getElementById('time').textContent = '2:00';
    for (const id of ['good', 'tries']) document.getElementById(id).textContent = '0';
    const klein = game === 'plus' || game === 'min';
    document.getElementById(klein ? 'q' : 'question').textContent = 'Druk op start';
    document.getElementById(klein ? 'ans' : 'answer').value = '';
    document.getElementById(klein ? 'fb' : 'feedback').textContent = '';
  }
  function klaar(tekst) {
    phase = 'klaar'; status.textContent = tekst; knop(startLabel, true);
  }
  function speel(niveau) {
    checkLeerling();
    naarMenu = false;
    scherm('', '');
    actiefNiveau = leesNiveau(niveau); setLevel(actiefNiveau);
    phase = 'spelen'; status.textContent = ''; knop(startLabel, false);
    deadline = performance.now() + 120000;
    run();
  }
  // Eén aanvraag per gekozen spel. De overige drie spellen kosten geen aanvragen.
  // Ook bij een directe link levert 'begin' zowel het niveau als de ronde.
  function bereidVoor() {
    const eigen = {tijd: Date.now(), round: null, level: null, startNaLaden: false};
    ticket = eigen;
    const voorlopig = voorbeeld && vers(voorbeeld.tijd);
    if (voorlopig) {
      setLevel(voorbeeld.niveau);
      klaar('Je kunt meteen beginnen.');
    } else {
      phase = 'laden'; knop('Even geduld…', false);
      status.textContent = 'Je oefening wordt klaargezet…';
    }
    vraag('begin', {game}).then(r => {
      if (eigen !== ticket) return;
      if (!r.round || typeof r.round !== 'string') throw Error('Geen ronde ontvangen.');
      eigen.level = leesNiveau(r.level); eigen.round = r.round;
      eigen.tijd = Date.now(); eigen.ontvangen = performance.now();
      voorbeeld = null;
      if (phase === 'spelen') {
        if (actiefNiveau === eigen.level) return;
        annuleer();
        setLevel(eigen.level);
        klaar('Je niveau is veranderd. Druk opnieuw op Start voor twee volle minuten.');
        return;
      }
      if (eigen.startNaLaden && !document.hidden) return speel(eigen.level);
      setLevel(eigen.level);
      klaar('Je ronde staat klaar.');
    }).catch(e => {
      if (eigen !== ticket) return;
      const liep = phase === 'spelen';
      annuleer(); ticket = null; voorbeeld = null;
      phase = 'laden-mislukt';
      status.textContent = (liep ? 'Ronde gestopt. Deze telt niet mee. ' : 'Starten niet gelukt. ')
        + e.message + ' Probeer opnieuw of ga terug naar het menu.';
      knop('Opnieuw laden', true);
    });
  }
  function start() {
    if (!zelfdeLeerling()) { location.replace('index.html'); return; }
    if (pending || weg) return;
    snel.wis();
    scherm('', '');
    if (ticket?.round && !vers(ticket.tijd)) ticket = null;
    if (!ticket) bereidVoor();
    if (ticket.round) return speel(ticket.level);
    if (voorbeeld && vers(voorbeeld.tijd)) return speel(voorbeeld.niveau);
    ticket.startNaLaden = true;
    phase = 'laden'; knop('Even geduld…', false);
    status.textContent = 'Je niveau wordt gecontroleerd…';
  }
  // Bij afsluiten mag de browser een al verzonden POST afmaken. Alleen het
  // gewone JSON-antwoord van de leerlingserver telt als bevestiging.
  async function verstuur(url, params) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35000);
    try {
      const reply = await fetch(url, {
        method:'POST', headers:{'Content-Type':'text/plain;charset=UTF-8'},
        body:JSON.stringify(params), keepalive:true, credentials:'omit',
        referrerPolicy:'no-referrer', redirect:'follow', signal:controller.signal
      });
      if (!reply.ok) throw Error('Geen antwoord.');
      const r = await reply.json();
      if (r?.ok !== true || typeof r.promoted !== 'boolean'
          || !(r.level === null || Number.isInteger(r.level))) {
        throw Error(r?.error || 'Geen bevestiging ontvangen.');
      }
      return r;
    } finally { clearTimeout(timer); }
  }
  function waarschuw(e) {
    if (!pending || weg) return;
    e.preventDefault(); e.returnValue = true;
  }
  function tijdelijk(data) {
    try {
      sessionStorage.setItem(bewaarSleutel, JSON.stringify({
        sessie:code.slice(-16), data, tijd:Date.now(),
        opnieuwVanaf:Date.now() + Math.ceil(Math.max(0, veiligVanaf-performance.now()))
      }));
    } catch (_) {} // Opslaan kan ook als de tijdelijke opslag vol is.
  }
  function wisTijdelijk() {
    try { sessionStorage.removeItem(bewaarSleutel); } catch (_) {}
  }
  function vorige() {
    try {
      const oud = JSON.parse(sessionStorage.getItem(bewaarSleutel) || 'null');
      if (!oud) return null;
      const d = oud.data, leeftijd = Date.now() - oud.tijd;
      if (zelfdeLeerling() && oud.sessie === code.slice(-16)
          && Number.isFinite(oud.tijd) && leeftijd >= 0 && leeftijd < 420000
          && ops.includes(d.game) && d.complete === 1
          && typeof d.round === 'string' && d.round.length > 0 && d.round.length <= 2048
          && Number.isInteger(d.good) && Number.isInteger(d.tries)
          && d.good >= 0 && d.good <= d.tries && d.tries <= 2000) {
        const wacht = Number.isFinite(oud.opnieuwVanaf) ? oud.opnieuwVanaf - Date.now() : 0;
        veiligVanaf = performance.now() + Math.min(35000, Math.max(0,wacht));
        return Object.freeze({game:d.game,round:d.round,complete:1,good:d.good,tries:d.tries});
      }
    } catch (_) {}
    wisTijdelijk();
    return null;
  }
  function wachttekst(tekst) {
    scherm('bezig', tekst + (naarMenu
      ? '\nStraks ga je vanzelf naar het menu.'
      : '\nLaat deze pagina nog even open.'));
  }
  function afronden() {
    window.removeEventListener('beforeunload', waarschuw);
    wisTijdelijk(); pending = null;
  }
  async function bewaar(automatisch = true) {
    if (weg || !pending || phase === 'opslaan') return;
    const opdracht = pending, nr = ++opslagNr;
    const actueel = () => !weg && nr === opslagNr && opdracht === pending && zelfdeLeerling();
    window.addEventListener('beforeunload', waarschuw);
    phase = 'opslaan'; knop('Even geduld…', false);
    wachttekst('We slaan je score op…');
    try {
      // Meteen bij 0:00 verzenden. Alleen bij een ontbrekend antwoord of te
      // vroege aankomst opnieuw proberen, met hetzelfde ondertekende ronde-ID.
      let r;
      try {
        r = await vraag('finish', opdracht);
      } catch (e) {
        if (!actueel() || !automatisch || e.message === 'Log opnieuw in.') throw e;
        wachttekst('We proberen je score nog een keer op te slaan…');
        const pauze = Math.max(1500 + Math.random()*1200, veiligVanaf - performance.now());
        await new Promise(resolve => setTimeout(resolve, Math.ceil(pauze)));
        if (!actueel()) return;
        r = await vraag('finish', opdracht);
      }
      if (!actueel()) return;
      if (r.level !== null) setLevel(leesNiveau(r.level));
      const {good, tries} = opdracht;
      const nauwkeurig = tries > 0 && good * 100 >= 90 * tries;
      const uitslag = r.conflict ? ' Je instellingen zijn intussen gewijzigd.'
        : r.mastered ? ' 🏆 Je hebt het hoogste niveau van ' + title + ' behaald!'
        : r.promoted ? ' 🎉 Niveau omhoog!'
        : r.duplicate ? ''
        : good >= 24 && !nauwkeurig ? ' Je was snel genoeg. Voor het volgende niveau moet minstens 90% goed zijn.'
        : good < 24 && nauwkeurig ? ' Je werkte nauwkeurig. Voor het volgende niveau heb je 24 goede antwoorden nodig.'
        : ' Voor het volgende niveau heb je 24 goede antwoorden én minstens 90% goed nodig.';
      result.textContent += uitslag;
      snel.zet('menu',code,r.menu);
      voorbeeld = snel.geldig(r.menu) && r.menu.on[index] && !r.conflict
        ? {niveau:r.menu.niveau[index], tijd:Date.now()} : null;
      afronden();
      phase = 'klaar';
      scherm('gelukt', '✓ Ronde opgeslagen.' + (naarMenu ? '\nJe gaat naar het menu.' : '\nJe mag nu verder.'));
      knop(startLabel, !naarMenu);
      if (naarMenu) {
        phase = 'terug';
        setTimeout(() => {
          if (!weg && phase === 'terug' && zelfdeLeerling()) location.replace('menu.html');
        }, 1000);
      }
    } catch (e) {
      if (!actueel()) return;
      phase = 'opnieuw'; naarMenu = false;
      scherm('hulp', 'Opslag niet bevestigd.\n' + (e.message === 'Log opnieuw in.'
        ? 'Vraag je leerkracht om hulp. Je moet opnieuw inloggen.'
        : 'Klik op ‘Opnieuw opslaan’. Lukt het niet? Vraag je leerkracht om hulp.'));
      knop('Opnieuw opslaan', true);
    }
  }
  function toonScore(good, tries) {
    const percentage = tries ? (100 * good / tries).toLocaleString('nl-NL', {maximumFractionDigits: 1}) : '0';
    result.textContent = good + ' goed van ' + tries + ' pogingen (' + percentage + '%).';
  }
  function eindig(reden, good, tries) {
    if (phase !== 'spelen') return;
    const gebruikt = ticket;
    ticket = null; voorbeeld = null;
    toonScore(good,tries);
    if (reden !== 'tijd') {
      if (gebruikt?.round && vers(gebruikt.tijd)) {
        voorbeeld = {niveau:gebruikt.level, tijd:gebruikt.tijd};
      }
      result.textContent += ' De ronde stopt na ' + foutenlimiet + ' fouten achter elkaar.';
      klaar('Deze ronde telt niet mee.'); return;
    }
    if (!gebruikt?.round || gebruikt.level !== actiefNiveau || !zelfdeLeerling()) {
      phase = 'laden-mislukt';
      status.textContent = 'De ronde is niet bevestigd en telt niet mee. Laad de oefening opnieuw.';
      knop('Opnieuw laden', true); return;
    }
    veiligVanaf = gebruikt.ontvangen + 119250;
    pending = Object.freeze({game, round:gebruikt.round, complete: 1, good, tries});
    tijdelijk(pending);
    return bewaar();
  }
  function controleerEinde() {
    // De klok van een achtergrondtab kan later tikken dan de 120 seconden.
    if (phase !== 'spelen' || performance.now() < deadline) return;
    const reden = foutenOpRij >= foutenlimiet ? 'teveel_fouten' : 'tijd';
    if (game === 'plus' || game === 'min') end(reden); else endRun(reden);
  }
  button.addEventListener('click', () => {
    if (phase === 'opnieuw') return bewaar(false);
    if (phase === 'laden-mislukt') return bereidVoor();
    if (phase === 'klaar') return start();
  });
  if (menuLink) menuLink.addEventListener('click', e => {
    controleerEinde();
    if (phase === 'spelen') {
      e.preventDefault();
      const stoppen = window.confirm('De tijd loopt nog. Als je nu stopt, telt deze ronde niet mee. Wil je stoppen?');
      // De laatste seconden kunnen verstreken zijn terwijl de vraag openstond.
      controleerEinde();
      if (!stoppen) return;
      if (phase === 'spelen') { location.replace('menu.html'); return; }
    }
    if (phase === 'opslaan') {
      e.preventDefault(); naarMenu = true;
      wachttekst('We slaan je score op…'); return;
    }
    if (phase === 'opnieuw') {
      e.preventDefault();
      if (window.confirm('Je score is nog niet bevestigd. Verlaat je het spel, dan kan je score verloren gaan. Wil je toch stoppen?')) {
        afronden(); location.replace('menu.html');
      }
    }
  });
  window.addEventListener('storage', () => {
    if (!zelfdeLeerling()) { weg = true; location.replace('index.html'); }
  });
  document.addEventListener('visibilitychange', controleerEinde);
  window.addEventListener('pagehide', () => {
    controleerEinde();
    weg = true; ticket = null; voorbeeld = null;
  });
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
  const herstel = vorige();
  if (herstel && herstel.game !== game) {
    // Alleen naar een van de vier vaste spelpagina's; zo blijft het juiste
    // niveau gekoppeld aan de vorige ronde, ook bij Terug in de browser.
    knop('Even geduld…', false);
    location.replace(herstel.game + '.html');
  } else if (herstel) {
    snel.wis(); pending = herstel;
    toonScore(herstel.good,herstel.tries);
    document.getElementById('time').textContent = '0:00';
    document.getElementById('good').textContent = String(herstel.good);
    document.getElementById('tries').textContent = String(herstel.tries);
    document.getElementById('level').textContent = 'Vorige ronde';
    bewaar();
  } else {
    const eigen = snel.pak(game,code);
    if (eigen && zelfdeLeerling() && eigen.on[index] === true) {
      voorbeeld = {niveau:leesNiveau(eigen.niveau[index]), tijd:eigen.ontvangen};
    }
    bereidVoor();
  }
  return {eindig, resterend: () => Math.max(0, Math.ceil((deadline - performance.now()) / 1000))};
}
