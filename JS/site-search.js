(function (root) {
  'use strict';
  const normalize = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const aliases = {naukri:'jobs',naukari:'jobs',नौकरी:'jobs',भर्ती:'recruitment',परिणाम:'results',रिजल्ट:'results',प्रवेश:'admit',पत्र:'card',टाइपिंग:'typing',क्विज:'quiz',गणित:'mathematics',maths:'mathematics',math:'mathematics',रीजनिंग:'reasoning',हिंदी:'hindi',अंग्रेजी:'english',रेलवे:'railway',rrb:'railway',पुलिस:'police',दस्तावेज:'documents',फोटो:'photo',प्रमाण:'certificate',aay:'income',आय:'income'};
  function words(value) { return normalize(value).split(' ').filter(Boolean).map(w => aliases[w] || w); }
  function prepare(items) {
    return items.filter(x=>x && typeof x.title==='string' && typeof x.url==='string').map(item=>({...item,_title:words(item.title).join(' '),_category:words(item.category).join(' '),_text:words(`${item.title} ${item.description||''} ${item.keywords||''} ${item.category||''}`).join(' ')}));
  }
  const day=v=>/^20\d\d-\d\d-\d\d/.test(String(v||''))?String(v).slice(0,10):'';
  const todayIST=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
  const eventDay=row=>day(row.resultDate)||day(row.releaseDate)||day(row.startDate)||day(row.examDate);
  // When this became news: the day it came out; for a day still to come, the day the row was updated.
  function rowDate(row, today) {
    const now=today||todayIST(), own=eventDay(row), up=day(row.updatedAt);
    if(own&&own<=now)return own;
    return up&&up<=now?up:own?now:'';
  }
  function rowNote(row, group, today) {
    const now=today||todayIST(), own=eventDay(row);
    if(group==='Jobs')return [own&&`Form ${own>now?'opens':'started'}: ${dayText(own)}`,day(row.lastDate)&&`Last date: ${dayText(row.lastDate)}`].filter(Boolean).join(' · ');
    return own?`${own>now?'Date':group==='Results'?'Result':'Released'}: ${dayText(own)}`:'';
  }
  function dayText(iso) {
    const m=/^(20\d\d)-(\d\d)-(\d\d)/.exec(String(iso||''));
    return m?`${Number(m[3])} ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m[2]-1]||''} ${m[1]}`:'';
  }
  // Order: 1. every word is in the name (or names the section), 2. the section the words ask for, 3. the newest update, 4. the closest name.
  function search(items, query, category='All') {
    const tokens=words(query).slice(0,12), phrase=tokens.join(' ');
    const contains=(text,token)=>text.split(' ').some(word=>word.startsWith(token));
    return items.filter(x=>category==='All'||x.category===category).map(item=>{
      const date=item.date||'';
      if (!tokens.length) return {item,date,fit:0,section:0,score:0};
      if (!tokens.every(t=>contains(item._text,t))) return null;
      const inTitle=tokens.map(t=>contains(item._title,t)), inSection=tokens.map(t=>contains(item._category,t));
      // "SSC" means the Staff Selection Commission; the Army and Navy "SSC" entries come after it unless they are asked for.
      const otherSsc=tokens.includes('ssc')&&/\b(army|navy|air force)\b/.test(item._title)&&!/\b(army|navy|air|officer|technical|tech)\b/.test(phrase);
      const fit=item._title===phrase?2:!otherSsc&&tokens.every((t,i)=>inTitle[i]||inSection[i])?1:0;
      const section=inSection.filter(Boolean).length;
      const score=((` ${item._title} `).includes(` ${phrase} `)?60:0)+tokens.reduce((n,t,i)=>n+(inTitle[i]?12:0)+(inSection[i]?4:0),0);
      return {item,date,fit,section,score};
    }).filter(Boolean).sort((a,b)=>b.fit-a.fit||b.section-a.section||b.date.localeCompare(a.date)||b.score-a.score||a.item.title.localeCompare(b.item.title)).map(x=>x.item);
  }
  function latest(items, count=8) {
    return items.filter(x=>x.date&&/^(Jobs|Admit Cards|Answer Keys|Results)$/.test(x.category)).sort((a,b)=>b.date.localeCompare(a.date)||a.title.localeCompare(b.title)).slice(0,count);
  }
  function safeUrl(value, base) {
    try {
      const url=new URL(value,base),root=new URL(base);
      const supportedProtocol=/^https?:$/.test(url.protocol)||(root.protocol==='file:'&&url.protocol==='file:');
      return supportedProtocol&&url.origin===root.origin&&url.pathname.startsWith(root.pathname)?url.href:null;
    }catch{return null;}
  }
  function articleRecords(rows, base) {
    return (Array.isArray(rows)?rows:[]).flatMap(row=>{
      if(!row || typeof row.title!=='string' || !row.title.trim() || typeof row.url!=='string')return [];
      let href;try{href=new URL(row.url,new URL('HTML/',base)).href;}catch{return [];}
      const safe=safeUrl(href,base);if(!safe)return [];
      return [{title:row.title,url:safe.slice(new URL(base).href.length),category:'Articles',description:String(row.excerpt||row.description||'').slice(0,260),keywords:[row.category,...(Array.isArray(row.tags)?row.tags:[])].filter(Boolean).join(' '),live:true}];
    });
  }
  const api={normalize,prepare,search,safeUrl,articleRecords,rowDate,rowNote,dayText,latest};
  if (typeof module==='object' && module.exports) {module.exports=api;return;}
  if (!root.document || root.GJUSiteSearch) return;
  root.GJUSiteSearch=api;
  const document=root.document;
  const base=new URL('../',document.currentScript.src);
  const categories=['All','Jobs','Admit Cards','Answer Keys','Results','Quizzes','Typing','Articles','Tools','Pages'];
  // Categories driven by live listing / remote sources — static index must not re-add deleted rows.
  const LIVE_REPLACE_CATEGORIES=new Set(['Jobs','Admit Cards','Answer Keys','Results','Articles','Quizzes']);
  const quick=[
    {title:'Latest Government Jobs',url:'HTML/latest-jobs.html',category:'Jobs'},
    {title:'Free Quiz Practice',url:'HTML/quiz.html',category:'Quizzes'},
    {title:'Hindi & English Typing Tests',url:'typing-test/index.html',category:'Typing'},
    {title:'Photo, Signature & PDF Tools',url:'HTML/documents.html',category:'Tools'},
    {title:'Rank Predictor',url:'HTML/rank-predictor.html',category:'Tools'},
    {title:'Student Hub',url:'HTML/student-hub.html',category:'Articles'}
  ];
  let indexed=[], pending=null, loaded=false, failed=false, remoteState='', remoteStarted=false, listingsStarted=false, category='All', limit=30;
  let liveCategories=new Set();
  let trigger,dialog,input,results,status,more,filters,retry,previousFocus,debounce;
  function node(tag,cls,text) {const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;}
  function render() {
    if (!dialog?.open) return;
    const query=input.value.trim();
    const matches=search(indexed.length?indexed:prepare(quick),query,category);
    const list=!query&&category==='All'?[...latest(indexed),...prepare(quick)]:failed&&!matches.length?prepare(quick):matches;
    results.replaceChildren();
    for(const item of list.slice(0,limit)) {
      const url=safeUrl(item.url,base);if(!url)continue;
      const li=node('li'),a=node('a','gju-search-result');a.href=url;
      const text=node('span','gju-search-result-copy');text.append(node('strong','',item.title));
      if(item.description)text.append(node('span','gju-search-description',item.description));
      if(item.note)text.append(node('span','gju-search-date',item.note));
      a.append(text,node('span','gju-search-category',item.category));li.append(a);results.append(li);
    }
    if (!list.length) results.append(node('li','gju-search-empty',loaded?'No matches. Try an exam name, subject or tool, or choose All.':failed?'The full search index could not load. Try again, or use a quick link.':'Searching the website…'));
    status.textContent=failed?'Some search results are unavailable. Try again.':!loaded?'Loading website search…':(!query&&category==='All'?'Latest updates and quick links':`${matches.length} result${matches.length===1?'':'s'}${query?` for “${query}”`:''}`)+(remoteState?` · ${remoteState}`:'');
    results.setAttribute('aria-busy',String(!loaded&&!failed));
    more.hidden=(!query&&category==='All')||list.length<=limit;
    retry.hidden=!failed;
  }
  async function loadIndex() {
    if(loaded||pending)return pending;
    failed=false;render();
    pending=(async()=>{
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
      try {
        const response=await fetch(new URL('data/site-search-index.json',base),{signal:controller.signal,cache:'no-cache',credentials:'same-origin'});
        if(!response.ok)throw Error('Index unavailable');
        const data=await response.json();if(data.version!==1||!Array.isArray(data.items))throw Error('Invalid index');
        // Keep live/remote rows; do not re-insert static rows for categories already replaced by live data.
        const remote=indexed.filter(x=>x.remote||x.live);
        const merged=new Map(
          data.items
            .filter(x=>safeUrl(x.url,base))
            .filter(x=>!liveCategories.has(x.category))
            .map(x=>[x.url+'|'+x.category,x])
        );
        remote.forEach(x=>merged.set(x.url+'|'+x.category,x));
        indexed=prepare([...merged.values()]);
        loaded=true;
      }catch{failed=true;}finally{clearTimeout(timer);pending=null;render();}
    })();return pending;
  }
  function loadPublicListings() {
    if(listingsStarted)return;
    listingsStarted=true;
    const sources=[
      ['jobs-data.js','GovJobUpdatesJobs','Jobs','HTML/latest-jobs.html'],
      ['admitcard-data.js','GovJobUpdatesAdmitCards','Admit Cards','HTML/admitcard.html'],
      ['answerkey-data.js','GovJobUpdatesAnswerKeys','Answer Keys','HTML/answer-key.html'],
      ['results-data.js','GovJobUpdatesResults','Results','HTML/results.html'],
      ['blog-data.js','GOVJOB_BLOGS','Articles','HTML/student-hub.html']
    ];
    for(const [file,globalName,group,fallback] of sources) {
      const apply=()=>{
        const rows=root[globalName];if(!Array.isArray(rows))return;
        // REPLACE this category instead of merge — deleted sheet rows disappear from search.
        const merged=new Map(
          indexed
            .filter(x=>x.category!==group)
            .map(x=>[x.url+'|'+x.category,x])
        );
        if(group==='Articles'){
          articleRecords(rows,base).forEach(item=>merged.set(item.url+'|'+item.category,item));
        } else {
          for(const row of rows) {
            if(!row || typeof row.title!=='string')continue;
            let href;
            try{href=row.detailPage?new URL(row.detailPage,new URL('HTML/',base)).href:null;}catch{href=null;}
            const safe=href && safeUrl(href,base);
            const url=safe?new URL(safe).href.slice(base.href.length):fallback+'?q='+encodeURIComponent(row.title);
            const key=url+'|'+group;
            merged.set(key,{
              title:row.title,
              url,
              category:group,
              description:String(row.organization||row.description||'').slice(0,260),
              keywords:[row.department,row.category,row.qualification,...(Array.isArray(row.tags)?row.tags:[])].filter(Boolean).join(' '),
              date:rowDate(row),
              note:rowNote(row,group),
              live:true
            });
          }
        }
        liveCategories.add(group);
        indexed=prepare([...merged.values()]);
        render();
      };
      if(Array.isArray(root[globalName])){apply();continue;}
      const src=new URL('JS/'+file,base).href;
      let script=[...document.scripts].find(x=>x.src.split('?')[0]===src);
      const owned=!script;
      if(!script){script=document.createElement('script');script.src=src+'?v='+Math.floor(Date.now()/300000);script.async=true;}
      script.addEventListener('load',apply,{once:true});
      // A failed live source leaves the bundled search index usable.
      if(owned)document.head.append(script);
    }
  }
  function getRemoteItems() {
    const payload=root.GJU_QUIZ_INDEX||root.GJU_ADMIN_QUIZ_INDEX||root.GJU_PUBLISHED_QUIZ_INDEX;
    return Array.isArray(payload)?payload:payload?.quizzes||payload?.items||payload?.data||null;
  }
  function addRemote(items) {
    if(!Array.isArray(items))return;
    const slug=v=>String(v||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
    const entries=items.filter(x=>x&&String(x.status||x.publishStatus||'published').toLowerCase()==='published').map(x=>{
      const subject=slug(x.subjectSlug||x.subject_slug||x.subject?.slug||x.subject||'practice');
      const quiz=slug(x.quizSlug||x.quiz_slug||x.slug||x.id||x.title||'quiz');
      const id=`admin-${subject}-${quiz}`.replace(/-+/g,'-');
      const family=String(x.examFamilySlug||x.exam_family_slug||x.examFamily?.slug||x.exam_family?.slug||'').toLowerCase();
      const familyQuery=['ssc','banking','police','rrb'].includes(family)?`&family=${encodeURIComponent(family)}`:'';
      return {title:String(x.title||x.quizTitle||x.quiz_title||quiz),url:`HTML/quiz-attempt.html?quiz=${encodeURIComponent(id)}${familyQuery}`,category:'Quizzes',description:String(x.description||x.summary||'Published practice quiz').slice(0,260),keywords:`${subject} ${x.subjectName||x.subject_name||''} ${x.examFamilySlug||x.exam_family_slug||x.examFamily?.slug||x.exam_family?.slug||''} ${Array.isArray(x.tags)?x.tags.join(' '):''}`,remote:true};
    });
    // REPLACE Quizzes category with current remote list.
    const merged=new Map(
      indexed
        .filter(x=>x.category!=='Quizzes')
        .map(x=>[x.url+'|'+x.category,x])
    );
    entries.forEach(x=>merged.set(x.url+'|'+x.category,x));
    liveCategories.add('Quizzes');
    indexed=prepare([...merged.values()]);
    remoteState='';
    render();
  }
  function loadRemote() {
    if(remoteStarted)return;remoteStarted=true;
    const existing=getRemoteItems();if(existing){addRemote(existing);return;}
    remoteState='Loading latest quizzes';
    // The same public metadata endpoint used by the quiz catalogue; no questions are loaded.
    const src='https://test.govjobupdates.com/live-test/quiz-data/quiz-index.js';
    let script=[...document.scripts].find(s=>s.src.split('?')[0]===src),owned=!script,done=false;
    if(!script){script=document.createElement('script');script.src=src+'?v='+Math.floor(Date.now()/300000);script.async=true;}
    const finish=()=>{if(done)return;done=true;clearTimeout(timer);const items=getRemoteItems();if(items)addRemote(items);else{remoteState='Latest quizzes unavailable';render();}};
    const timer=setTimeout(finish,8000);script.addEventListener('load',finish,{once:true});script.addEventListener('error',finish,{once:true});
    if(owned)document.head.append(script);
  }
  function openSearch() {
    if(dialog.open){input.focus();return;}
    previousFocus=document.activeElement;
    // Close an expanded mobile menu through its own handler before opening the modal.
    const menu=document.querySelector('header .menu-toggle[aria-expanded="true"]');menu?.click();
    dialog.showModal();document.documentElement.classList.add('gju-site-search-open');trigger.setAttribute('aria-expanded','true');input.focus();render();loadIndex();loadRemote();loadPublicListings();
  }
  function init() {
    const header=document.querySelector('header .header-container');
    if(!header||typeof HTMLDialogElement==='undefined'||!HTMLDialogElement.prototype.showModal)return;
    // The box is already in the page's header (a link to the job list if this script is missing); here it only learns to open the search window.
    trigger=header.querySelector('.gju-search-trigger');const drawn=Boolean(trigger);if(!drawn)trigger=node('a','gju-search-trigger');trigger.setAttribute('role','button');trigger.tabIndex=0;trigger.setAttribute('aria-label','Search GovJobUpdates');trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls','gju-site-search');
    if(!drawn)trigger.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><span class="long">Search jobs, exams...</span><span class="short">Search</span>';
    dialog=node('dialog','gju-site-search');dialog.id='gju-site-search';dialog.setAttribute('aria-labelledby','gju-search-title');
    const top=node('div','gju-search-top');const title=node('h2','','Search GovJobUpdates');title.id='gju-search-title';const close=node('button','gju-search-close','×');close.type='button';close.setAttribute('aria-label','Close search');close.addEventListener('click',()=>dialog.close());top.append(title,close);
    const form=node('form','gju-search-form');form.setAttribute('role','search');const label=node('label','gju-search-label','Search jobs, exams, quizzes, articles and tools');label.htmlFor='gju-search-input';
    input=node('input');input.id='gju-search-input';input.type='search';input.placeholder='Try “SSC CGL”, “typing” or “PDF”';input.autocomplete='off';input.maxLength=160;input.setAttribute('enterkeyhint','search');input.setAttribute('aria-controls','gju-search-results');
    const submit=node('button','gju-search-submit','Search');submit.type='submit';const field=node('div','gju-search-field');field.append(input,submit);form.append(label,field);
    filters=node('div','gju-search-filters');filters.setAttribute('role','group');filters.setAttribute('aria-label','Filter search results');
    for(const name of categories){const button=node('button','',name);button.type='button';button.setAttribute('aria-pressed',String(name==='All'));button.addEventListener('click',()=>{category=name;limit=30;[...filters.children].forEach(b=>b.setAttribute('aria-pressed',String(b===button)));render();});filters.append(button);}
    status=node('p','gju-search-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    results=node('ul','gju-search-results');results.id='gju-search-results';
    more=node('button','gju-search-more','Show more results');more.type='button';more.hidden=true;more.addEventListener('click',()=>{const count=results.children.length;limit+=30;render();results.children[count]?.querySelector('a')?.focus();});
    retry=node('button','gju-search-more','Retry search');retry.type='button';retry.hidden=true;retry.addEventListener('click',()=>loadIndex());
    dialog.append(top,form,filters,status,retry,results,more);document.body.append(dialog);if(!drawn)header.insertBefore(trigger,header.querySelector('.header-auth-actions'));
    trigger.addEventListener('click',event=>{if(event.ctrlKey||event.metaKey||event.shiftKey)return;event.preventDefault();openSearch();});
    trigger.addEventListener('keydown',event=>{if(event.key===' '){event.preventDefault();openSearch();}});
    dialog.addEventListener('close',()=>{document.documentElement.classList.remove('gju-site-search-open');trigger.setAttribute('aria-expanded','false');(previousFocus?.isConnected?previousFocus:trigger).focus();});
    dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();});
    input.addEventListener('input',()=>{clearTimeout(debounce);debounce=setTimeout(()=>{limit=30;render();},120);});
    input.addEventListener('keydown',event=>{if(event.key==='ArrowDown'){event.preventDefault();results.querySelector('a')?.focus();}});
    results.addEventListener('keydown',event=>{if(!['ArrowDown','ArrowUp'].includes(event.key))return;const links=[...results.querySelectorAll('a')],i=links.indexOf(document.activeElement);if(i<0)return;event.preventDefault();if(event.key==='ArrowUp'&&i===0)input.focus();else links[Math.max(0,Math.min(links.length-1,i+(event.key==='ArrowDown'?1:-1)))].focus();});
    form.addEventListener('submit',event=>{event.preventDefault();clearTimeout(debounce);limit=30;render();results.querySelector('a')?.focus();});
    document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&!event.altKey){const target=event.target;if(!dialog.open&&target.closest('input,textarea,select,[contenteditable="true"]'))return;event.preventDefault();openSearch();}});
    // Remove the redundant hero search only after the shared replacement is usable.
    const heroSearch=document.querySelector('.home-page #homeSearchForm');if(heroSearch)(heroSearch.closest('.home-search-panel')||heroSearch).remove();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(typeof window==='undefined'?globalThis:window);