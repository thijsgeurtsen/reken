window.REKENAPP = Object.freeze({
  "leerlingUrl": "https://script.google.com/macros/s/AKfycbyFrs62eahNDl9X3CWkSlC8eg8ITL6JdUpemc62pfVoSzOVmAlqJimY4eYuaNkbqPLjXA/exec",
  "leerkrachtUrl": "https://script.google.com/macros/s/AKfycbzSCkYp4Wjc8CRxqOmtTf3JT2x3Z-oeGLHQ5uM7mhR9Fg0a7Xus5QWPTzWnlF-tLLHI/exec"
});
async function rkAanvraag(url,params){
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),35000);
  try{
    const reply=await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},
      body:JSON.stringify(params),credentials:'omit',referrerPolicy:'no-referrer',signal:c.signal,redirect:'follow'});
    if(!reply.ok)throw Error('Geen antwoord.');
    const r=await reply.json();
    if(r?.ok!==true)throw Object.assign(Error(r?.error||'Controleer de verbinding.'),{toon:true});
    return r;
  }catch(e){
    if(e.toon)throw e;
    throw Error('Verbinding mislukt. Controleer de webapp en probeer opnieuw.');
  }finally{clearTimeout(timer)}
}
