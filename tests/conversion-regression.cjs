/* Run: node tests/conversion-regression.cjs
   Isolated VM: no external requests, no mail or CRM writes. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','senso-analytics.js'),'utf8');
const uuid='12345678-1234-1234-1234-123456789012';
function setup({page='/',analytics=true,marketing=true,qa=false,lang='en',status=[200],initialAttribution,referrer=''}={}){
  const handlers={},storage=new Map(),session=new Map(),posts=[],metrics=[],meta=[],forms=[];
  if(initialAttribution)session.set('senso_attribution_v1',JSON.stringify(initialAttribution));
  const data={artwork:'',source:page==='/'?'Home — Selected Works of the Month':'Available Works',email:'qa@example.invalid',name:'QA',request:'Price and availability'};
  class Form{
    constructor(){this.id='artEnquiryForm'}
    querySelector(sel){const m=sel.match(/name="([^"]+)"/);if(m)return {get value(){return data[m[1]]},set value(v){data[m[1]]=v}};return null}
    getAttribute(){return null}
  }
  class Body{
    constructor(){this.data={...data}}
    get(k){return this.data[k]??null}
    set(k,v){this.data[k]=v}
    delete(k){delete this.data[k]}
  }
  let form=new Form();forms.push(form);
  const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  const sessionStorage={getItem:k=>session.get(k)||null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)};
  localStorage.setItem('senso_consent_v1',JSON.stringify({analytics,marketing,updated_at:new Date().toISOString()}));
  const card={id:'paolo-agostini-paolo5',querySelector:s=>s==='img'?{getAttribute:()=> 'resonance/catalogue/rusty-nails-cropped.jpg'}:s==='.title'?{dataset:{en:'Rusty Nails'},textContent:'Rusty Nails'}:{textContent:'Paolo Agostini'}};
  const button={dataset:{},tagName:'BUTTON',textContent:'Acquire this work',getAttribute:()=>null,matches:s=>page==='/'?s.includes('.monthly-work'):s.includes('.oldmail'),closest:s=>s==='.work'?card:null,querySelector:()=>({getAttribute:()=> 'fotos_obras/rustynails.png'})};
  // Click callbacks run after the real page handler has set modal state and selected artwork.
  const target={closest:s=>s.includes('button')||s.includes('.monthly-work')?button:null};
  const doc={
    documentElement:{lang},readyState:'loading',title:'Senso',referrer,
    getElementById:id=>id==='artEnquiryForm'?form:id==='artModal'?{classList:{contains:()=>true}}:id==='artArtist'?{textContent:'Paolo Agostini'}:id==='artWorkName'?{textContent:'Rusty Nails'}:null,
    querySelector:()=>null,querySelectorAll:()=>[],
    addEventListener:(type,fn)=>{(handlers[type]??=[]).push(fn)},
    head:{appendChild:()=>{}},
    createElement:()=>({}),
  };
  const query='?utm_source=instagram&utm_medium=paid_social&utm_campaign=senso_gold&utm_content=rusty_reel&utm_term=collectors'+(qa?'&senso_qa=1':'');
  const location=new URL('https://senso-art.com'+page+query);
  const ctx={document:doc,location,URL,URLSearchParams,localStorage,sessionStorage,crypto:{randomUUID:()=>uuid},HTMLFormElement:Form,FormData:Body,
    fetch:async(_,options)=>{posts.push({...options.body.data});const code=status.shift();if(code==='network')throw Error('offline');return {ok:code===200,status:code}},
    gtag:(...args)=>metrics.push(args),fbq:(...args)=>meta.push(args),setTimeout:()=>0,clearTimeout:()=>{},addEventListener:()=>{},console};
  ctx.window=ctx;
  vm.runInNewContext(src,ctx);
  data.artwork=page==='/'?'Paolo Agostini - Rusty Nails · 130 × 100 cm [rustynails.png]':'Rusty Nails - Paolo Agostini';
  // Only test registered click/submit listeners; not layout or real vendor SDKs.
  handlers.click.forEach(fn=>fn({target}));
  const send=()=>ctx.fetch('https://formspree.io/f/mgorwree',{method:'POST',body:new ctx.FormData(form)});
  return {send,posts,metrics,meta,ctx,handlers,form};
}
(async()=>{
  for(const [page,lang] of [['/','en'],['/','es'],['/catalogue.html','en'],['/catalogue.html','es']]){
    const x=setup({page,lang,status:[500,'network',200]});
    assert.equal(x.meta.filter(a=>a[1]==='ViewContent').length,1);
    assert.equal(x.meta.filter(a=>a[1]==='Lead').length,0);
    await x.send();await assert.rejects(x.send(),/offline/);await x.send();
    const ga=x.metrics.filter(a=>a[0]==='event'&&a[1]==='artwork_enquiry');
    const lead=x.meta.filter(a=>a[1]==='Lead');
    assert.equal(ga.length,1);assert.equal(lead.length,1);
    assert.equal(x.metrics.filter(a=>a[1]==='senso_form_submit_error').length,2);
    assert.equal(ga[0][2].enquiry_id,uuid);assert.equal(lead[0][3].eventID,uuid);
    assert.equal(ga[0][2].utm_content,'rusty_reel');assert.equal(ga[0][2].utm_term,'collectors');
    assert.equal(ga[0][2].business_area,'collect_art');
    for(const p of x.posts){
      assert.equal(p.senso_enquiry_id,uuid);assert.equal(p.senso_conversion_type,'artwork_enquiry');
      assert.equal(p.senso_business_area,'collect_art');assert.equal(p.senso_language,lang);
      assert.equal(p.senso_artwork_id,'paolo-agostini-paolo5');assert.equal(p.senso_artwork_title,'Rusty Nails');
      assert.equal(p.senso_artist,'Paolo Agostini');assert.equal(p.senso_acquisition_channel,'paid_social');
      assert.equal(p.senso_utm_content,'rusty_reel');assert.equal(p.senso_utm_term,'collectors');
    }
    assert(!JSON.stringify([x.metrics,x.meta]).includes('qa@example.invalid'));
    assert.equal(x.meta.filter(a=>a[1]==='Purchase').length,0);
    console.log('PASS',page,lang,'HTTP failure/network failure/retry, identity, attribution, Lead/ViewContent, no PII');
  }
  for(const [analytics,marketing,qa] of [[false,false,false],[true,false,false],[false,true,false],[true,true,true]]){
    const x=setup({analytics,marketing,qa});await x.send();
    assert.equal(x.metrics.filter(a=>a[1]==='artwork_enquiry').length,analytics&&!qa?1:0);
    assert.equal(x.meta.filter(a=>a[1]==='Lead').length,marketing&&!qa?1:0);
    assert.equal(x.meta.filter(a=>a[1]==='ViewContent').length,marketing&&!qa?1:0);
    if(qa){assert.equal(x.posts[0].senso_test_submission,'true');assert.equal(x.ctx.sensoDebugEvents.filter(a=>a.event==='artwork_enquiry').length,1)}
    console.log('PASS consent/QA',analytics,marketing,qa);
  }
  {
    const x=setup();
    const first=x.send();
    await assert.rejects(x.send(),/already in flight/);
    await first;
    assert.equal(x.posts.length,1);
    assert.equal(x.meta.filter(a=>a[1]==='Lead').length,1);
    console.log('PASS duplicate in-flight request blocked');
  }
  {
    const x=setup({page:'/catalogue.html',referrer:'https://senso-art.com/?utm_source=instagram',
      initialAttribution:{landing_page:'/',utm_source:'instagram',utm_medium:'paid_social',utm_campaign:'senso_gold',utm_content:'rusty_reel',utm_term:'collectors'}});
    await x.send();
    assert.equal(x.posts[0].senso_landing_page,'/');
    assert.equal(x.metrics.find(a=>a[1]==='artwork_enquiry')[2].landing_page,'/');
    console.log('PASS original landing retained across internal campaign link');
  }
  console.log('10 scenarios passed; no browser or network used.');
})().catch(e=>{console.error(e);process.exitCode=1});
