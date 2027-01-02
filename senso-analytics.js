(()=> {
  if (window.__sensoAnalyticsReady) return;
  window.__sensoAnalyticsReady = true;

  const GA4_ID='G-6KCBPBC06L';
  const META_PIXEL_ID='2442677362880993';
  const CONSENT_KEY='senso_consent_v1';
  const ATTR_KEY='senso_attribution_v1';
  const SESSION_KEY='senso_session_id_v1';
  const CONSENT_MAX_AGE_MS=1000*60*60*24*730;
  const isProduction=/^(www\.)?senso-art\.com$/i.test(location.hostname);
  const query=new URLSearchParams(location.search);
  // Persist QA exclusion per browser; explicit ?senso_internal=0 reverses it.
  const INTERNAL_KEY='senso_internal_v1';
  const internalMode=query.get('senso_internal');
  let legacyInternal=false;
  try{legacyInternal=sessionStorage.getItem(INTERNAL_KEY)==='1'}catch(e){}
  if(internalMode==='1'||internalMode==='0'){
    try{
      if(internalMode==='1') localStorage.setItem(INTERNAL_KEY,'1');
      else localStorage.removeItem(INTERNAL_KEY);
      sessionStorage.removeItem(INTERNAL_KEY);
    }catch(e){}
  }
  let internalBrowser=internalMode==='1';
  if(internalMode!=='0'){
    internalBrowser=internalBrowser||legacyInternal;
    try{
      internalBrowser=internalBrowser||localStorage.getItem(INTERNAL_KEY)==='1';
      if(internalBrowser) localStorage.setItem(INTERNAL_KEY,'1');
    }catch(e){}
  }
  const isQa=query.get('senso_qa')==='1'||internalBrowser;
  const pagePath=location.protocol==='file:'?'/'+location.pathname.split('/').pop():location.pathname;
  const path=(pagePath.replace(/\/index\.html$/,'/')||'/').replace(/\/+/g,'/');
  const routeSlug=value=>value.toLowerCase().replace(/^\/|\/$/g,'').replace(/\.html$/,'');
  const pageSlug=routeSlug(path);
  const artistProfiles=new Set([
    'albert-madaula','arantxa-martinez-dugas','carlotta-valentinis','catherine-parra','davide-ciaramella',
    'davide-disena','lucia-cheves','paolo-agostini','rafael-nuesi','rahim-el',
    'raul-del-chano','teresa-moreno'
  ]);
  const formFunnels=new Map([
    ['art-consulting',['consulting-form','consulting_enquiry']],
    ['asesoria-de-arte',['consulting-form','consulting_enquiry']],
    ['studio',['studio-form','studio_enquiry']],
    ['catalogue',['artEnquiryForm','artwork_enquiry']],
    ['contacts',['newsletter-form','newsletter_signup']],
    ['contacto',['newsletter-form','newsletter_signup']]
  ]);
  const commercialRoutes=new Set([
    'contacts','contacto','art-consulting','asesoria-de-arte','studio','catalogue'
  ]);
  const artworkViewRatio=.5;
  const artworkViewMs=1000;
  // These values are form locations, not acquisition sources. Preserve
  // the existing Formspree "source" field (used by inbound reception).
  const invalidAcquisitionSources=new Set(['available works','home — selected works of the month']);
  const isInvalidAcquisitionSource=value=>invalidAcquisitionSources.has(String(value||'').trim().toLowerCase());
  const dataLayer=window.dataLayer=window.dataLayer||[];
  const scrollMarks=new Set();
  const formVisits=new WeakMap();
  const formsByBody=new WeakMap();
  const inFlightForms=new WeakSet();
  let gaLoaded=false;
  let metaLoaded=false;
  let engaged30s=false;
  let reached50=false;
  let qualifiedVisitSent=false;

  function safeText(value,max=180){
    if(value==null) return undefined;
    const s=String(value).replace(/\s+/g,' ').trim();
    // Analytics dimensions must never contain contact details or arbitrary URLs.
    if(!s||/@|(?:\+?\d[\d ().-]{7,}\d)|[?&#=]/.test(s)) return undefined;
    return s.slice(0,max);
  }

  function currentLanguage(){
    const root=(document.documentElement.lang||'').toLowerCase();
    const esActive=!!document.querySelector('#btn-es.active,[data-set-lang="es"].active,.lang-btn[data-lang="es"].active');
    let stored='';
    try{stored=(localStorage.getItem('senso_lang')||'').toLowerCase()}catch(e){}
    const enActive=!!document.querySelector('#btn-en.active,[data-set-lang="en"].active,.lang-btn[data-lang="en"].active');
    if(esActive||enActive) return esActive?'es':'en';
    if(root.startsWith('it')) return 'it';
    if(root.startsWith('es')) return 'es';
    if(root.startsWith('en')) return 'en';
    return stored.startsWith('es')?'es':'en';
  }

  function businessArea(){
    const p=path.toLowerCase();
    if(/studio/.test(p)) return 'studio';
    if(/art-consulting|asesoria-de-arte/.test(p)) return 'art_consulting';
    if(/^(services|servicios)$/.test(pageSlug)) return 'curatorial_services';
    if(pageSlug==='catalogue'||artistProfiles.has(pageSlug)) return 'collect_art';
    if(/exhibitions|exposiciones|principium|resonance\.html/.test(p)) return 'exhibitions';
    if(/journal|abitare-larte|on-opening|the-need-for-beauty|resonance-journal/.test(p)) return 'journal';
    if(/artists|artistas/.test(p)) return 'artists';
    if(/contacts|contacto/.test(p)) return 'contact';
    if(/about/.test(p)) return 'about';
    return 'home';
  }

  function sessionId(){
    try{
      let id=sessionStorage.getItem(SESSION_KEY);
      if(!id){
        id=(crypto?.randomUUID?.()||('s_'+Date.now().toString(36)+Math.random().toString(36).slice(2)));
        sessionStorage.setItem(SESSION_KEY,id);
      }
      return id;
    }catch(e){return undefined}
  }

  function rawConsent(){
    try{return JSON.parse(localStorage.getItem(CONSENT_KEY)||'null')}catch(e){return null}
  }

  function consentAllowsAnalytics(){
    const c=rawConsent();
    if(!c||c.analytics!==true) return false;
    const updated=Date.parse(c.updated_at||'');
    return Number.isFinite(updated) && Date.now()-updated<=CONSENT_MAX_AGE_MS;
  }

  function isSameInternalCampaign(saved,incoming){
    if(!document.referrer) return false;
    const referrer=new URL(document.referrer);
    // Links may still carry UTMs added before consent, without the original click ID.
    return referrer.origin===location.origin&&
      ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','gclid','fbclid']
        .every(key=>!incoming[key]||saved[key]===incoming[key]);
  }

  function attribution(){
    const qs=new URLSearchParams(location.search);
    const invalidSource=isInvalidAcquisitionSource(qs.get('utm_source'));
    const incoming={
      utm_source:invalidSource?undefined:safeText(qs.get('utm_source'),80),
      utm_medium:safeText(qs.get('utm_medium'),80),
      utm_campaign:safeText(qs.get('utm_campaign'),120),
      utm_content:safeText(qs.get('utm_content'),120),
      utm_term:safeText(qs.get('utm_term'),120),
      gclid:safeText(qs.get('gclid'),120),
      fbclid:safeText(qs.get('fbclid'),160),
      landing_page:path,
      referrer:document.referrer?referrerDomain(document.referrer):undefined,
      invalid_source:invalidSource||undefined
    };
    if(!consentAllowsAnalytics()) return incoming;
    try{
      const saved=JSON.parse(sessionStorage.getItem(ATTR_KEY)||'{}');
      if(isInvalidAcquisitionSource(saved.utm_source)){
        delete saved.utm_source;
        saved.invalid_source=true;
        sessionStorage.setItem(ATTR_KEY,JSON.stringify(saved));
      }
      const campaignHit=incoming.utm_source||incoming.utm_medium||incoming.utm_campaign||incoming.gclid||incoming.fbclid;
      if(!saved.landing_page||(campaignHit&&!isSameInternalCampaign(saved,incoming))){
        sessionStorage.setItem(ATTR_KEY,JSON.stringify(incoming));
        return incoming;
      }
      return saved;
    }catch(e){return incoming}
  }

  function referrerDomain(value){
    try{return new URL(value).hostname.toLowerCase().slice(0,120)}catch(e){return undefined}
  }

  let attr=attribution();
  let sid=consentAllowsAnalytics()?sessionId():undefined;

  function acquisitionChannel(){
    const medium=(attr.utm_medium||'').toLowerCase();
    const source=(attr.utm_source||'').toLowerCase();
    const campaign=(attr.utm_campaign||'').toLowerCase();
    const socialSource=/^(?:(?:l|lm|m|www)\.)?(?:ig|fb|instagram|facebook|meta|linkedin|tiktok|pinterest|twitter|x)(?:\.com)?$/.test(source);
    if(attr.gclid) return 'paid_search';
    if(/^(?:paid[_ -]?social|social[_ -]?paid)$/.test(medium)||
      (socialSource&&/^(?:cpc|ppc|paid|retargeting|cpm)$/.test(medium))) return 'paid_social';
    if(/^(?:paid[_ -]?search|search[_ -]?ads)$/.test(medium)||
      (/google|bing|duckduckgo|yahoo/.test(source)&&/^(?:cpc|ppc)$/.test(medium))) return 'paid_search';
    if(medium==='referral') return 'referral';
    if(/partner|dmc|agency|referral_partner/.test(medium+' '+source+' '+campaign)) return 'partner_outreach';
    if(/newsletter/.test(medium+' '+source+' '+campaign)) return 'email_newsletter';
    if(/email|outbound|founder_outreach/.test(medium+' '+campaign)) return 'email_outreach';
    if(/^(?:organic[_ -]?social|social|social[_ -]?(?:network|media)|sm)$/.test(medium)) return 'organic_social';
    if(attr.fbclid) return 'unattributed_social';
    if(socialSource) return medium?'other_campaign':'organic_social';
    if(/^(?:cpc|ppc|paid|retargeting|cpm)$/.test(medium)) return 'other_campaign';
    if(/referral/.test(medium)) return 'referral';
    if(source&&/google|bing|duckduckgo|yahoo/.test(source)) return 'organic_search';
    try{
      if(attr.referrer){
        const host=attr.referrer.toLowerCase();
        if(/google\.|bing\.|duckduckgo\.|search\.yahoo\./.test(host)) return 'organic_search';
        if(/linkedin\.|instagram\.|facebook\.|t\.co$|x\.com$/.test(host)) return 'organic_social';
        if(host&&host!==location.hostname) return 'referral';
      }
    }catch(e){}
    return source?'other_campaign':attr.invalid_source?'unknown_attribution':'direct';
  }

  function readConsent(){
    try{
      const c=JSON.parse(localStorage.getItem(CONSENT_KEY)||'null');
      if(!c||typeof c.analytics!=='boolean'||typeof c.marketing!=='boolean') return null;
      const updated=Date.parse(c.updated_at||'');
      if(!Number.isFinite(updated)||Date.now()-updated>CONSENT_MAX_AGE_MS){
        localStorage.removeItem(CONSENT_KEY);
        sessionStorage.removeItem(ATTR_KEY);
        sessionStorage.removeItem(SESSION_KEY);
        return null;
      }
      return c;
    }catch(e){}
    return null;
  }

  function clean(params={}){
    const out={};
    Object.entries(params).forEach(([k,v])=>{
      if(v===undefined||v===null||v==='') return;
      if(k==='submission_id'&&typeof v==='string'&&/^senso_[a-z0-9_-]{10,80}$/i.test(v)) out[k]=v;
      else if(typeof v==='string') out[k]=safeText(v,220);
      else if(typeof v==='number'||typeof v==='boolean') out[k]=v;
    });
    return out;
  }

  window.gtag=window.gtag||function(){dataLayer.push(arguments)};
  window.gtag('consent','default',{
    analytics_storage:'denied',
    ad_storage:'denied',
    ad_user_data:'denied',
    ad_personalization:'denied',
    wait_for_update:500
  });

  function updateGoogleConsent(consent){
    window.gtag('consent','update',{
      analytics_storage:consent.analytics?'granted':'denied',
      ad_storage:consent.marketing?'granted':'denied',
      ad_user_data:consent.marketing?'granted':'denied',
      ad_personalization:consent.marketing?'granted':'denied'
    });
  }

  function loadGA(){
    if(gaLoaded||!isProduction||isQa) return;
    gaLoaded=true;
    const s=document.createElement('script');
    s.async=true;
    s.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(GA4_ID);
    document.head.appendChild(s);
    window.gtag('js',new Date());
    const pageLocation=new URL(location.href);
    const invalidSource=isInvalidAcquisitionSource(pageLocation.searchParams.get('utm_source'));
    if(invalidSource){
      pageLocation.searchParams.delete('utm_source');
    }
    window.gtag('config',GA4_ID,{
      send_page_view:true,
      allow_google_signals:false,
      business_area:businessArea(),
      ...(invalidSource?{page_location:pageLocation.href}:{})
    });
  }

  function loadMeta(){
    if(metaLoaded||!isProduction||isQa) return;
    metaLoaded=true;
    !function(f,b,e,v,n,t,s){
      if(f.fbq)return;
      n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};
      if(!f._fbq)f._fbq=n;
      n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];
      t=b.createElement(e);t.async=!0;t.src=v;
      s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)
    }(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init',META_PIXEL_ID);
    window.fbq('consent','grant');
    window.fbq('track','PageView');
  }

  function applyConsent(consent){
    updateGoogleConsent(consent);
    if(consent.analytics) loadGA();
    if(consent.marketing&&!metaLoaded) loadMeta();
    else if(typeof window.fbq==='function'){
      try{window.fbq('consent',consent.marketing?'grant':'revoke')}catch(e){}
    }
  }

  function saveConsent(consent){
    const hadAnalytics=canAnalytics();
    const value={analytics:!!consent.analytics,marketing:!!consent.marketing,updated_at:new Date().toISOString()};
    try{localStorage.setItem(CONSENT_KEY,JSON.stringify(value))}catch(e){}
    if(value.analytics){
      attr=attribution();
      sid=sessionId();
      enrichForms();
    }else{
      try{sessionStorage.removeItem(ATTR_KEY);sessionStorage.removeItem(SESSION_KEY)}catch(e){}
      sid=undefined;
      document.querySelectorAll('form input[type="hidden"][name="senso_session_id"]').forEach(input=>input.remove());
    }
    applyConsent(value);
    if(value.analytics&&!hadAnalytics){
      trackPageContext();
    }
    if(value.analytics!==hadAnalytics) document.dispatchEvent(new Event('senso:consent'));
    hideConsent();
    ensureFooterSettingsLink();
  }

  function clearCookie(name){
    const host=location.hostname.replace(/^www\./,'');
    [
      '; path=/',
      '; path=/; domain='+location.hostname,
      '; path=/; domain=.'+host
    ].forEach(scope=>{document.cookie=name+'=; expires=Thu, 01 Jan 1970 00:00:00 GMT'+scope});
  }

  function revokeCookies(consent){
    if(!consent.analytics){
      document.cookie.split(';').map(x=>x.split('=')[0].trim()).filter(x=>x.startsWith('_ga')).forEach(clearCookie);
    }
    if(!consent.marketing){
      ['_fbp','_fbc'].forEach(clearCookie);
    }
  }

  function consentCopy(){
    return currentLanguage()==='es'?{
      text:'Usamos cookies de analítica para entender cómo se utiliza Senso y, si lo aceptas, cookies de marketing para medir campañas.',
      accept:'Aceptar todo',reject:'Rechazar',settings:'Configurar',save:'Guardar',
      analytics:'Analítica',marketing:'Marketing',title:'Preferencias de cookies',reopen:'Cookies',
      policy:'Política de cookies',privacy:'Privacidad'
    }:{
      text:'We use analytics cookies to understand how Senso is used and, if you accept, marketing cookies to measure campaigns.',
      accept:'Accept all',reject:'Reject',settings:'Settings',save:'Save',
      analytics:'Analytics',marketing:'Marketing',title:'Cookie preferences',reopen:'Cookies',
      policy:'Cookie policy',privacy:'Privacy'
    };
  }

  function consentCSS(){
    if(document.getElementById('senso-consent-style')) return;
    const style=document.createElement('style');
    style.id='senso-consent-style';
    style.textContent=`
      #senso-consent{position:fixed;z-index:2147483000;left:18px;right:18px;bottom:18px;background:#f2efe8;color:#111;border:1px solid rgba(0,0,0,.16);padding:18px 20px;font-family:Futura,Arial,sans-serif;box-shadow:0 10px 35px rgba(0,0,0,.12)}
      #senso-consent .sc-row{display:flex;align-items:center;justify-content:space-between;gap:24px}
      #senso-consent .sc-copy{max-width:760px;font-size:12px;line-height:1.5;letter-spacing:.01em}
      #senso-consent .sc-more{margin-top:7px;font-size:10px;letter-spacing:.06em}
      #senso-consent .sc-more a{color:inherit;text-decoration:none;border-bottom:1px solid rgba(0,0,0,.45);padding-bottom:1px}
      #senso-consent .sc-more a:hover{border-bottom-color:#111}
      #senso-consent .sc-actions{display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end}
      #senso-consent button{font:inherit;text-transform:uppercase;letter-spacing:.11em;font-size:10px;border:0;background:none;color:#111;cursor:pointer;padding:7px 0;border-bottom:1px solid #111}
      #senso-consent button+button{margin-left:5px}
      #senso-consent .sc-settings{display:none;border-top:1px solid rgba(0,0,0,.14);margin-top:16px;padding-top:14px}
      #senso-consent.open .sc-settings{display:block}
      #senso-consent .sc-title{font-family:Behind,Georgia,serif;font-size:22px;margin-bottom:12px}
      #senso-consent .sc-options{display:flex;gap:28px;align-items:center;flex-wrap:wrap}
      #senso-consent label{font-size:12px;display:flex;align-items:center;gap:8px}
      #senso-consent input{accent-color:#111}
      .senso-cookie-footer-wrap{display:inline-flex;align-items:center;gap:.65em;margin-left:.65em}
      .senso-cookie-footer-separator{opacity:.45}
      .senso-cookie-footer-link{font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer;letter-spacing:inherit;text-transform:none;font-size:inherit;line-height:inherit;opacity:.68}
      .senso-cookie-footer-link:hover,.senso-cookie-footer-link:focus-visible{opacity:1;text-decoration:underline;text-underline-offset:2px}
      .senso-privacy-footer-link,.senso-privacy-footer-link:hover,.senso-privacy-footer-link:focus-visible{text-decoration:none!important}
      .senso-privacy-note{font-family:inherit;font-size:10px;line-height:1.45;opacity:.62;margin:10px 0 0}
      .senso-privacy-note a{color:inherit;text-decoration:underline;text-underline-offset:2px}
      @media(max-width:700px){
        .senso-cookie-footer-wrap{margin-left:.55em;gap:.55em}
      }
      @media(max-width:700px){
        #senso-consent{left:10px;right:10px;bottom:10px;padding:16px}
        #senso-consent .sc-row{align-items:flex-start;flex-direction:column;gap:14px}
        #senso-consent .sc-actions{justify-content:flex-start}
        #senso-consent .sc-copy{font-size:11px}
      }`;
    document.head.appendChild(style);
  }

  function hideConsent(){
    document.getElementById('senso-consent')?.remove();
  }

  function showConsent(openSettings=false){
    consentCSS();
    hideConsent();
    document.getElementById('senso-cookie-settings')?.remove();
    const c=consentCopy();
    const saved=readConsent()||{analytics:false,marketing:false};
    const box=document.createElement('div');
    box.id='senso-consent';
    box.setAttribute('role','dialog');
    box.setAttribute('aria-label',c.title);
    if(openSettings) box.classList.add('open');
    box.innerHTML=`
      <div class="sc-row">
        <div class="sc-copy">${c.text}<div class="sc-more"><a href="cookie-policy.html">${c.policy}</a></div></div>
        <div class="sc-actions">
          <button type="button" data-sc="accept">${c.accept}</button>
          <button type="button" data-sc="reject">${c.reject}</button>
          <button type="button" data-sc="settings">${c.settings}</button>
        </div>
      </div>
      <div class="sc-settings">
        <div class="sc-title">${c.title}</div>
        <div class="sc-options">
          <label><input type="checkbox" data-sc-option="analytics" ${saved.analytics?'checked':''}> ${c.analytics}</label>
          <label><input type="checkbox" data-sc-option="marketing" ${saved.marketing?'checked':''}> ${c.marketing}</label>
          <button type="button" data-sc="save">${c.save}</button>
        </div>
      </div>`;
    box.addEventListener('click',e=>{
      const action=e.target?.dataset?.sc;
      if(!action) return;
      if(action==='accept') saveConsent({analytics:true,marketing:true});
      if(action==='reject'){
        const value={analytics:false,marketing:false};
        saveConsent(value);revokeCookies(value);
      }
      if(action==='settings') box.classList.toggle('open');
      if(action==='save'){
        const value={
          analytics:!!box.querySelector('[data-sc-option="analytics"]')?.checked,
          marketing:!!box.querySelector('[data-sc-option="marketing"]')?.checked
        };
        saveConsent(value);revokeCookies(value);
      }
    });
    document.body.appendChild(box);
  }

  function ensureFooterSettingsLink(){
    if(document.querySelector('.senso-cookie-footer-link')) return;
    consentCSS();
    const footer=document.querySelector('.senso-site-footer')||Array.from(document.querySelectorAll('footer')).at(-1);
    if(!footer) return;
    const target=footer.querySelector('.footer-left')||footer.firstElementChild||footer;
    const wrap=document.createElement('span');
    wrap.className='senso-cookie-footer-wrap';

    const privacy=document.createElement('a');
    privacy.className='senso-cookie-footer-link senso-privacy-footer-link';
    privacy.href='privacy.html';
    privacy.textContent=consentCopy().privacy;

    const separator=document.createElement('span');
    separator.className='senso-cookie-footer-separator';
    separator.setAttribute('aria-hidden','true');
    separator.textContent='·';

    const button=document.createElement('button');
    button.className='senso-cookie-footer-link';
    button.type='button';
    button.textContent='Cookies';
    button.setAttribute('aria-label',consentCopy().title);
    button.addEventListener('click',()=>showConsent(true));

    wrap.append(privacy,separator,button);
    target.appendChild(wrap);
  }

  function canAnalytics(){
    return !!readConsent()?.analytics;
  }
  function canMarketing(){
    return !!readConsent()?.marketing;
  }

  function meta(event,params){
    if(isQa||!canMarketing()||typeof window.fbq!=='function') return;
    const p=clean(params);
    try{
      if(['artwork_enquiry','artist_enquiry','studio_enquiry','consulting_enquiry','general_contact'].includes(event)){
        if(p.submission_id) window.fbq('track','Lead',p,{eventID:p.submission_id});
      }
      else if(event==='senso_contact_click') window.fbq('track','Contact',p);
      else if(event==='senso_artwork_enquiry_open') window.fbq('trackCustom','ArtworkEnquiryOpen',p);
      else if(event==='senso_studio_interest') window.fbq('trackCustom','StudioInterest',p);
      else if(event==='senso_commercial_click') window.fbq('trackCustom','CommercialClick',p);
    }catch(e){}
  }

  window.sensoTrack=function(event,params={}){
    const payload=clean({
      page_path:path,
      page_title:document.title,
      language:currentLanguage(),
      business_area:businessArea(),
      acquisition_channel:acquisitionChannel(),
      landing_page:attr.landing_page,
      utm_source:attr.utm_source,
      utm_medium:attr.utm_medium,
      utm_campaign:attr.utm_campaign,
      referrer_domain:attr.referrer,
      ...params
    });
    if(!isProduction||isQa){
      (window.sensoDebugEvents=window.sensoDebugEvents||[]).push({event,payload});
      return payload;
    }
    if(canAnalytics()&&typeof window.gtag==='function'){
      try{window.gtag('event',event,payload)}catch(e){}
    }
    meta(event,payload);
    return payload;
  };

  function decorateInternalCampaignLinks(){
    if(consentAllowsAnalytics()) return;
    const campaign={
      utm_source:attr.utm_source,
      utm_medium:attr.utm_medium,
      utm_campaign:attr.utm_campaign,
      utm_content:attr.utm_content,
      utm_term:attr.utm_term
    };
    if(!Object.values(campaign).some(Boolean)) return;
    document.querySelectorAll('a[href]').forEach(a=>{
      const raw=a.getAttribute('href')||'';
      if(!raw||/^#|^mailto:|^tel:|^javascript:/i.test(raw)) return;
      try{
        const u=new URL(raw,location.href);
        if(u.origin!==location.origin) return;
        Object.entries(campaign).forEach(([k,v])=>{
          if(v&&!u.searchParams.has(k)) u.searchParams.set(k,v);
        });
        a.setAttribute('href',u.pathname+u.search+u.hash);
      }catch(e){}
    });
  }

  function addHidden(form,name,value){
    if(!form||value==null||value==='') return;
    let input=form.querySelector('input[name="'+CSS.escape(name)+'"]');
    if(!input){
      input=document.createElement('input');
      input.type='hidden';input.name=name;form.appendChild(input);
    }
    input.value=String(value);
  }

  function ensureFormPrivacyNotes(){
    const es=currentLanguage()==='es';
    document.querySelectorAll('form').forEach(form=>{
      let note=form.querySelector('.senso-privacy-note');
      if(!note){
        note=document.createElement('p');
        note.className='senso-privacy-note';
        const submit=form.querySelector('button[type="submit"],input[type="submit"]');
        if(submit) submit.insertAdjacentElement('beforebegin',note);
        else form.appendChild(note);
      }
      note.innerHTML=es
        ? 'Usaremos tus datos únicamente para gestionar tu solicitud. <a href="privacy.html">Privacidad</a>.'
        : 'We will use your data only to manage your request. <a href="privacy.html">Privacy</a>.';
    });
  }

  function isSelectedWorksForm(form){
    return pageSlug===''&&form?.id==='artEnquiryForm';
  }

  function enrichForms(){
    document.querySelectorAll('form').forEach(form=>{
      const fields={
        senso_business_area:isSelectedWorksForm(form)?'collect_art':businessArea(),
        senso_acquisition_channel:acquisitionChannel(),
        senso_landing_page:attr.landing_page||path,
        senso_referrer:attr.referrer,
        senso_utm_source:attr.utm_source,
        senso_utm_medium:attr.utm_medium,
        senso_utm_campaign:attr.utm_campaign,
        senso_utm_content:attr.utm_content,
        senso_utm_term:attr.utm_term,
        senso_gclid:attr.gclid,
        senso_fbclid:attr.fbclid,
        senso_session_id:sid
      };
      if(isQa) fields.senso_test_submission='true';
      Object.entries(fields).forEach(([k,v])=>addHidden(form,k,v));
    });
  }

  function formContext(form,body,details={}){
    const read=name=>safeText(body?body.get(name):form.querySelector('[name="'+name+'"]')?.value,120);
    const artistSlug=artistProfiles.has(pageSlug)?pageSlug:undefined;
    const formId=formFunnels.get(pageSlug)?.[0]||
      (artistSlug?'artist-enquiry-form':(form.id||form.getAttribute('name')||'form'));
    const selectedArtwork=read('artwork');
    const artworkParts=selectedArtwork?.split(' — ')||[];
    const knownArtwork=details.artwork_id?details:{};
    return clean({
      form_id:formId,
      form_name:formId,
      form_origin:read('source'),
      business_area:isSelectedWorksForm(form)?'collect_art':undefined,
      artwork:knownArtwork.artwork??(artworkParts.length===2?artworkParts[0]:selectedArtwork),
      artist:knownArtwork.artist??(read('artist')||(artworkParts.length===2?artworkParts[1]:undefined)),
      artist_slug:artistSlug,
      request:read('request'),
      interest:read('interest'),
      journey:read('journey'),
      project_type:read('project_type'),
      curatorial_service:businessArea()==='curatorial_services'?read('service'):undefined
    });
  }

  function formVisit(form){
    let visit=formVisits.get(form);
    if(!visit){
      visit={opened:false,started:false,details:{}};
      formVisits.set(form,visit);
    }
    return visit;
  }

  function trackFormStage(visit,stage,context){
    if(visit[stage]||(isProduction&&!isQa&&!canAnalytics())) return;
    visit[stage]=true;
    window.sensoTrack(stage==='opened'?'senso_form_open':'senso_form_start',context);
  }

  function openForm(form,details,isModal=false){
    if(!form) return;
    if(isModal) formVisits.delete(form);
    const visit=formVisit(form);
    visit.details=details;
    trackFormStage(visit,'opened',{...formContext(form),...details});
  }

  function startForm(visit,context){
    trackFormStage(visit,'opened',context);
    trackFormStage(visit,'started',context);
  }

  function conversionType(form){
    if(isSelectedWorksForm(form)) return 'artwork_enquiry';
    const funnel=formFunnels.get(pageSlug);
    if(funnel){
      // The consulting navigation CTA queries this without a form.
      if(!form) return funnel[1];
      const expectedId=funnel[1]==='newsletter_signup'?'contact-form':funnel[0];
      return form.id===expectedId?funnel[1]:undefined;
    }
    if(artistProfiles.has(pageSlug)&&form?.id==='contact-form') return 'artist_enquiry';
    if(businessArea()==='curatorial_services'&&form?.querySelector('[name="source"]')?.value==='Curatorial Services website') return 'general_contact';
    // Unknown forms must not produce a commercial lead by default.
    return undefined;
  }

  document.addEventListener('focusin',event=>{
    const form=event.target?.closest?.('form');
    if(!form||!event.target.matches('input:not([type="hidden"]),select,textarea')) return;
    const visit=formVisit(form);
    trackFormStage(visit,'opened',{...visit.details,...formContext(form,undefined,visit.details)});
  },true);
  // Focus alone is not an enquiry start; capture the first actual user edit.
  function onFormEdit(event){
    if(!event.isTrusted) return;
    const field=event.target;
    const form=field?.closest?.('form');
    if(!form||!field.matches('input:not([type="hidden"]):not([type="submit"]):not([type="button"]),select,textarea')) return;
    const visit=formVisit(form);
    startForm(visit,{...visit.details,...formContext(form,undefined,visit.details)});
  }
  document.addEventListener('input',onFormEdit,true);
  document.addEventListener('change',onFormEdit,true);

  // Curatorial Services uses Formspree's native HTML POST + hosted success
  // page. This route cannot observe a server acceptance response in-page.
  // Attach a non-PII receipt key and record an ATTEMPT only. The authoritative
  // conversion is the Formspree-accepted receipt, correlated by the same key.
  document.addEventListener('submit',event=>{
    const form=event.target;
    if(businessArea()!=='curatorial_services'||!(form instanceof HTMLFormElement)) return;
    const action=form.getAttribute('action')||'';
    let destination;
    try{destination=new URL(action,location.href)}catch(e){return}
    if(destination.origin!=='https://formspree.io'||!destination.pathname.startsWith('/f/')) return;
    const visit=formVisit(form);
    if(!visit.submissionId){
      const uuid=crypto?.randomUUID?.()||Date.now().toString(36)+'_'+Math.random().toString(36).slice(2);
      visit.submissionId='senso_'+uuid;
    }
    addHidden(form,'senso_submission_id',visit.submissionId);
    const context={...formContext(form,undefined,visit.details),submission_id:visit.submissionId};
    startForm(visit,context);
    window.sensoTrack('senso_form_submit_attempt',{
      ...context,receipt_method:'formspree_native'
    });
    // Do not prevent default or emit Lead: Formspree owns success/failure
    // and the existing user-facing confirmation/redirect remains intact.
  },true);

  document.addEventListener('submit',event=>{
    if(!inFlightForms.has(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  },true);

  const nativeFetch=window.fetch?.bind(window);
  if(nativeFetch&&window.FormData){
    const NativeFormData=window.FormData;
    // Keep the link on the exact body returned to the page's AJAX handler.
    window.FormData=class FormData extends NativeFormData{
      constructor(...args){
        super(...args);
        if(args[0] instanceof HTMLFormElement) formsByBody.set(this,args[0]);
      }
    };

    window.fetch=async (resource,options)=>{
      const body=options?.body;
      const form=formsByBody.get(body);
      if(!form||options.method?.toUpperCase()!=='POST') return nativeFetch(resource,options);
      const url=new URL(resource,location.href);
      if(url.origin!=='https://formspree.io'||!url.pathname.startsWith('/f/')) return nativeFetch(resource,options);
      if(inFlightForms.has(form)) throw new Error('Form submission already in flight');

      inFlightForms.add(form);
      const visit=formVisit(form);
      try{
        let context;
        try{
          // One opaque receipt ID per form visit, stable across retries. It
          // travels with the actual submission, not the visitor's identity.
          if(!visit.submissionId) visit.submissionId='senso_'+(crypto.randomUUID?.()||(Date.now().toString(36)+'_'+Math.random().toString(36).slice(2)));
          body.set('senso_submission_id',visit.submissionId);
          context={...visit.details,...formContext(form,body,visit.details),submission_id:visit.submissionId};
          startForm(visit,context);
          window.sensoTrack('senso_form_submit_attempt',context);
        }catch(e){}
        // Keep failure telemetry independent of field values and server messages.
        const reportError=(kind,status)=>{
          try{
            window.sensoTrack('senso_form_error',{
              form_id:context?.form_id,
              error_type:kind,
              http_status:status
            });
          }catch(e){}
        };
        let response;
        try{
          response=await nativeFetch(resource,options);
        }catch(error){
          reportError('network');
          throw error;
        }
        if(!response.ok) reportError('http',response.status);
        else{
          if(formVisits.get(form)===visit) formVisits.delete(form);
          if(context){
            try{
              const type=conversionType(form);
              if(type) window.sensoTrack(type,{...context,conversion_type:type,service:context.business_area||businessArea()});
              else window.sensoTrack('senso_unclassified_form_success',{form_id:context.form_id,submission_id:visit.submissionId});
            }catch(e){}
          }
        }
        return response;
      }finally{
        inFlightForms.delete(form);
      }
    };
  }

  function artworkContext(card){
    const image=card?.querySelector('img')?.getAttribute('src')||'';
    const assetName=image.split(/[?#]/)[0].split('/').pop();
    const title=card?.querySelector('.title');
    return {
      artwork_id:assetName?.toLowerCase().replace(/[^a-z0-9._-]+/g,'-').slice(0,100),
      artwork:safeText(card?.dataset.sensoArtwork||title?.dataset.originalTitle||title?.textContent,120),
      artist:safeText(card?.dataset.sensoArtist||card?.querySelector('.artist')?.textContent,120)
    };
  }

  function ctaLocation(element){
    if(element.closest('nav,header')) return 'navigation';
    if(element.closest('footer')) return 'footer';
    if(element.closest('#revenue-router')) return 'primary';
    if(element.closest('.hero')) return 'hero';
    if(element.closest('[role="dialog"]')) return 'form';
    return 'content';
  }

  document.addEventListener('click',event=>{
    const el=event.target?.closest?.('a,button');
    if(!el) return;
    const href=el.tagName==='A'?(el.getAttribute('href')||''):'';
    const label=safeText(el.dataset.interest||el.getAttribute('aria-label')||el.textContent,120);
    const cta_location=ctaLocation(el);

    if(/^mailto:/i.test(href)){
      window.sensoTrack('senso_contact_click',{channel:'email',label,cta_location});return;
    }
    if(/^tel:/i.test(href)){
      window.sensoTrack('senso_contact_click',{channel:'phone',label,cta_location});return;
    }
    if(/wa\.me|whatsapp\.com/i.test(href)){
      window.sensoTrack('senso_contact_click',{channel:'whatsapp',label,cta_location});return;
    }
    if(/instagram\.com|linkedin\.com/i.test(href)){
      window.sensoTrack('senso_social_click',{network:/instagram/i.test(href)?'instagram':'linkedin',label});return;
    }
    if(el.matches('[data-open-drawer]')){
      const details={interest:safeText(el.dataset.interest||label,120),journey:safeText(el.dataset.mode,60),cta_location};
      window.sensoTrack('senso_studio_interest',details);
      openForm(document.getElementById('studio-form'),details,true);
      return;
    }
    if(el.dataset.sensoIntent){
      window.sensoTrack('senso_commercial_intent',{intent:safeText(el.dataset.sensoIntent,80),label,cta_location});return;
    }
    if(el.matches('.oldmail,.monthly-work')){
      const card=el.matches('.monthly-work')?el:el.closest('.work');
      const artwork={...artworkContext(card),business_area:'collect_art',cta_location};
      window.sensoTrack('senso_artwork_click',artwork);
      // Photo/Selected Works opens are artwork exploration, not buyer intent.
      // The Gallery CTA is explicit intent; real form edits/submits remain
      // measurable for all entry points without changing the existing modal.
      if(el.matches('.gallery-cta')) window.sensoTrack('senso_artwork_enquiry_open',artwork);
      openForm(document.getElementById('artEnquiryForm'),artwork,true);
      return;
    }
    if(el.matches('[data-set-lang],[data-legal-lang],.lang-btn,[data-lang-btn],#btn-en,#btn-es')){
      const selected=el.dataset.setLang||el.dataset.langBtn||safeText(el.textContent,8);
      window.sensoTrack('senso_language_change',{selected_language:safeText(selected,8)});
      setTimeout(()=>{
        ensureFormPrivacyNotes();
        const privacy=document.querySelector('.senso-privacy-footer-link');
        if(privacy) privacy.textContent=consentCopy().privacy;
      },0);
      return;
    }
    if(!href||/^javascript:/i.test(href)) return;
    try{
      const url=new URL(href,location.href);
      if(url.hostname!==location.hostname&&/^(https?:)?\/\//i.test(href)){
        window.sensoTrack('senso_outbound_click',{target:url.hostname,label});
        return;
      }
      const destination=routeSlug(url.pathname);
      if(destination===pageSlug&&url.hash==='#contact'&&conversionType()==='consulting_enquiry'){
        openForm(document.getElementById('consulting-form'),{cta_location});
        return;
      }
      if(href.startsWith('#')) return;
      if(artistProfiles.has(destination)){
        window.sensoTrack('senso_artist_click',{target:safeText(url.pathname,120),artist:destination,artist_slug:destination});
        return;
      }
      if(commercialRoutes.has(destination)){
        window.sensoTrack('senso_commercial_click',{target:safeText(url.pathname,180),label,cta_location});
        return;
      }
      window.sensoTrack('senso_internal_link_click',{target:safeText(href,180),label});
    }catch(e){}
  },true);

  function maybeQualifiedVisit(){
    if(qualifiedVisitSent||!engaged30s||!reached50) return;
    if(!['studio','art_consulting','collect_art'].includes(businessArea())) return;
    if(isProduction&&!canAnalytics()) return;
    qualifiedVisitSent=true;
    window.sensoTrack('senso_qualified_visit',{qualification:'30s_and_50pct'});
  }

  function onScroll(){
    const doc=document.documentElement;
    const region=matchMedia("(max-width:900px)").matches?document.querySelector(".artist-scroll-region"):null;
    const max=Math.max(1,region?region.scrollHeight-region.clientHeight:doc.scrollHeight-innerHeight);
    const pct=Math.round(((region?region.scrollTop:scrollY)/max)*100);
    if(pct>=50){reached50=true;maybeQualifiedVisit()}
    [25,50,75,90].forEach(mark=>{
      if(pct>=mark&&!scrollMarks.has(mark)){
        scrollMarks.add(mark);
        window.sensoTrack('senso_scroll_depth',{percent:mark});
      }
    });
  }

  function trackPageContext(){
    window.sensoTrack('senso_section_view',{section:businessArea()});
    if(artistProfiles.has(pageSlug)){
      window.sensoTrack('senso_artist_view',{artist:pageSlug,artist_slug:pageSlug});
    }
  }

  function observeArtworkViews(){
    const seen=new Set();
    const pending=new Map();
    const visible=new Set();
    function updateView(card){
      const artwork_id=artworkContext(card).artwork_id;
      if(!artwork_id||seen.has(artwork_id)) return;
      if(!visible.has(card)||document.visibilityState!=='visible'||(isProduction&&!canAnalytics())){
        clearTimeout(pending.get(card));
        pending.delete(card);
        return;
      }
      if(pending.has(card)) return;
      pending.set(card,setTimeout(()=>{
        pending.delete(card);
        if(seen.has(artwork_id)||!visible.has(card)||document.visibilityState!=='visible'||
          (isProduction&&!canAnalytics())) return;
        seen.add(artwork_id);
        window.sensoTrack('senso_artwork_view',artworkContext(card));
      },artworkViewMs));
    }
    const observer=new IntersectionObserver(entries=>{
      entries.forEach(({target,isIntersecting,intersectionRatio})=>{
        if(isIntersecting&&intersectionRatio>=artworkViewRatio) visible.add(target);
        else visible.delete(target);
        updateView(target);
      });
    },{threshold:artworkViewRatio});
    document.querySelectorAll('.work').forEach(card=>observer.observe(card));
    const refresh=()=>visible.forEach(updateView);
    document.addEventListener('visibilitychange',refresh);
    document.addEventListener('senso:consent',refresh);
  }

  function boot(){
    enrichForms();
    decorateInternalCampaignLinks();
    ensureFormPrivacyNotes();
    const consent=readConsent();
    ensureFooterSettingsLink();
    if(consent) applyConsent(consent);
    else showConsent(false);
    trackPageContext();
    if(pageSlug==='catalogue'&&'IntersectionObserver' in window) observeArtworkViews();
    addEventListener('scroll',onScroll,{passive:true});
    document.querySelector('.artist-scroll-region')?.addEventListener('scroll',onScroll,{passive:true});
    document.addEventListener('senso:consent',maybeQualifiedVisit);
    setTimeout(()=>{
      if(document.visibilityState==='visible'){
        engaged30s=true;
        maybeQualifiedVisit();
      }
    },30000);
  }

  if(document.readyState==='complete') boot();
  else document.addEventListener('DOMContentLoaded',boot,{once:true});
})();
