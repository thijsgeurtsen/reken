// Gedeelde koppeling voor de vier oefenpagina's. Alleen de leerlingserver schrijft resultaten.
function koppelOefenronde({game, naam, klas, code, maxLevel, button, status, result,
                          setLevel, run, title, foutenlimiet}) {
  const ops = ['plus', 'min', 'keer', 'deel'];
  const startLabel = button.textContent.trim();
  let phase = 'laden', round = '', pending = null, seq = 0, deadline = 0;
  function knop(text, enabled) { button.textContent = text; button.disabled = !enabled; }
  function zelfdeLeerling() {
    return naam && klas && code && [['student', naam], ['class', klas], ['code', code]].every(
      ([key, val]) => (localStorage.getItem('rekenen_current_' + key + '_v1') || '').trim() === val);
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
    if (!url) throw Error('De testkoppeling is nog niet ingesteld.');
    const params = new URLSearchParams({action, klas, naam, code, ...data});
    const cb = '__rk_' + Date.now() + '_' + (++seq);
    params.set('callback', cb);
    const antwoord = await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const cleanup = () => { clearTimeout(timer); delete window[cb]; script.remove(); };
      const mislukt = () => { cleanup(); reject(Error('Geen verbinding.')); };
      const timer = setTimeout(mislukt, 30000);
      window[cb] = d => { cleanup(); resolve(d); };
      script.onerror = mislukt;
      script.referrerPolicy = 'no-referrer';
      script.src = url + '?' + params;
      document.body.appendChild(script);
    });
    checkLeerling();
    if (antwoord?.ok !== true) throw Error(antwoord?.error || 'Geen bevestiging ontvangen.');
    return antwoord;
  }
  async function laad() {
    phase = 'laden'; knop('Even geduld…', false);
    try {
      const r = await vraag('get', {aanbod: 1});
      if (r.aanbod?.on?.[ops.indexOf(game)] !== true) {
        phase = 'uit'; status.textContent = 'Deze oefening staat niet voor je klaar. Kies een andere in het menu.';
        knop('Niet beschikbaar', false); return;
      }
      setLevel(leesNiveau(r.levels?.[game]));
      phase = 'klaar'; status.textContent = 'Je kunt beginnen.'; knop(startLabel, true);
    } catch (e) {
      phase = 'laden-mislukt'; status.textContent = 'Laden niet gelukt. ' + e.message;
      knop('Opnieuw laden', true);
    }
  }
  async function start() {
    phase = 'starten'; knop('Even geduld…', false); status.textContent = 'Je niveau wordt opgehaald…';
    try {
      const r = await vraag('begin', {game});
      if (!r.round || typeof r.round !== 'string') throw Error('Geen ronde ontvangen.');
      setLevel(leesNiveau(r.level)); round = r.round;
      phase = 'spelen'; deadline = performance.now() + 120000;
      status.textContent = ''; knop(startLabel, false); run();
    } catch (e) {
      phase = 'laden-mislukt'; status.textContent = 'Starten niet gelukt. ' + e.message;
      knop('Opnieuw laden', true);
    }
  }
  async function bewaar() {
    phase = 'opslaan'; knop('Even geduld…', false); status.textContent = 'Ronde opslaan…';
    try {
      const r = await vraag('finish', pending);
      // Bij een conflict kan het actuele niveau leeg zijn: opnieuw ophalen vóór de volgende ronde.
      if (r.level !== null) setLevel(leesNiveau(r.level));
      const {good, tries} = pending;
      const voldoendeNauwkeurig = tries > 0 && good * 100 >= 90 * tries;
      const uitslag = r.conflict ? ' Je instellingen zijn intussen gewijzigd.'
        : r.mastered ? ' 🏆 Je hebt het hoogste niveau van ' + title + ' behaald!'
        : r.promoted ? ' 🎉 Niveau omhoog!'
        : good >= 24 && !voldoendeNauwkeurig ? ' Je was snel genoeg. Voor het volgende niveau moet minstens 90% goed zijn.'
        : good < 24 && voldoendeNauwkeurig ? ' Je werkte nauwkeurig. Voor het volgende niveau heb je 24 goede antwoorden nodig.'
        : ' Voor het volgende niveau heb je 24 goede antwoorden én minstens 90% goed nodig.';
      result.textContent += uitslag;
      pending = null; round = ''; phase = 'klaar';
      status.textContent = 'Ronde opgeslagen.'; knop(startLabel, true);
    } catch (e) {
      phase = 'opnieuw'; status.textContent = 'Opslag niet bevestigd. Probeer opnieuw of ga terug naar het menu. ' + e.message;
      knop('Opslaan opnieuw proberen', true);
    }
  }
  function eindig(reden, good, tries) {
    if (phase !== 'spelen') return;
    const percentage = tries ? (100 * good / tries).toLocaleString('nl-NL', {maximumFractionDigits: 1}) : '0';
    result.textContent = good + ' goed van ' + tries + ' pogingen (' + percentage + '%).';
    if (reden !== 'tijd') {
      round = ''; phase = 'klaar';
      result.textContent += ' De ronde stopt na ' + foutenlimiet + ' fouten achter elkaar.';
      status.textContent = 'Deze ronde telt niet mee.'; knop(startLabel, true); return;
    }
    pending = Object.freeze({game, round, complete: 1, good, tries});
    return bewaar();
  }
  button.addEventListener('click', () => {
    if (phase === 'opnieuw') return bewaar();
    if (phase === 'laden-mislukt') return laad();
    if (phase === 'klaar') return start();
  });
  window.addEventListener('storage', () => { if (!zelfdeLeerling()) location.replace('index.html'); });
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
  laad();
  return {eindig, resterend: () => Math.max(0, Math.ceil((deadline - performance.now()) / 1000))};
}
