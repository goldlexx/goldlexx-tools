import { audioLimits } from './limits.ts';

const MiB=1024**2;
function formatBytes(bytes:number,lang:'ru'|'en') {
  const number=(value:number)=>value.toLocaleString(lang==='ru'?'ru-RU':'en-US',{minimumFractionDigits:1,maximumFractionDigits:1});
  if(bytes<1024)return bytes+' B';
  if(bytes<MiB)return number(bytes/1024)+' KiB';
  return number(bytes/MiB)+' MiB';
}
export function bindAudioMobileFeedback(lang:'ru'|'en') {
  const root=document.querySelector<HTMLElement>('.audio-workspace[data-audio-tool]');
  if(!root)return;
  const stickyHeaderBottom=()=>Math.max(0,document.querySelector<HTMLElement>('.site-header')?.getBoundingClientRect().bottom??0);
  const revealError=(element:HTMLElement)=>{
    const message=element.textContent?.trim()??'';
    const isError=element.dataset.state==='error';
    if(!isError||!message){delete element.dataset.revealedMessage;return;}
    if(element.dataset.revealedMessage===message)return;
    element.dataset.revealedMessage=message;
    requestAnimationFrame(()=>{
      if(!element.isConnected||element.textContent?.trim()!==message||
        element.dataset.state!=='error')return;
      const rect=element.getBoundingClientRect();
      if(rect.top<stickyHeaderBottom()||rect.bottom>window.innerHeight){
        const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
        element.scrollIntoView({block:'nearest',behavior:reducedMotion?'auto':'smooth'});
      }
    });
  };
  const warningObserver=new MutationObserver(records=>{
    for(const record of records){
      const node=record.target instanceof HTMLElement?record.target:record.target.parentElement;
      const element=node?.closest<HTMLElement>('.audio-status,.audio-range-hint');
      if(element)revealError(element);
    }
  });
  warningObserver.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-state']});
  root.querySelectorAll<HTMLElement>('.audio-status,.audio-range-hint').forEach(revealError);
  const picker=[...root.querySelectorAll<HTMLLabelElement>('.audio-file-picker')]
    .find(label=>label.querySelector<HTMLInputElement>('#audio-file, #audio-files'));
  if(picker){
    const input=picker.querySelector<HTMLInputElement>('#audio-file, #audio-files')!;
    const feedback=document.createElement('div');
    feedback.className='audio-selection-feedback';
    feedback.hidden=true;
    feedback.dataset.state='pending';
    feedback.setAttribute('role','status');
    feedback.setAttribute('aria-live','polite');
    feedback.setAttribute('aria-atomic','true');
    const summary=document.createElement('strong');
    summary.className='audio-selection-feedback__summary';
    const detail=document.createElement('span');
    detail.className='audio-selection-feedback__status';
    feedback.append(summary,detail);
    picker.insertAdjacentElement('afterend',feedback);
    const status=root.querySelector<HTMLElement>('#audio-status');
    let selectedFiles:File[]=[];
    const syncStatus=()=>{
      if(!selectedFiles.length||!status)return;
      const message=status.textContent?.trim();
      if(!message)return;
      detail.textContent=message;
      feedback.dataset.state=status.dataset.state==='error'?'error':'info';
    };
    input.addEventListener('change',()=>{
      selectedFiles=Array.from(input.files??[]);
      if(!selectedFiles.length){feedback.hidden=true;return;}
      const totalBytes=selectedFiles.reduce((sum,file)=>sum+file.size,0);
      const name=selectedFiles.length===1
        ? selectedFiles[0].name
        : lang==='ru'?'Выбрано файлов: '+selectedFiles.length:selectedFiles.length+' files selected';
      summary.textContent=name+' · '+formatBytes(totalBytes,lang);
      feedback.hidden=false;
      feedback.dataset.state=totalBytes>audioLimits.inputBytes?'error':'pending';
      detail.textContent=totalBytes>audioLimits.inputBytes
        ? lang==='ru'?'Общий размер выбранных файлов превышает 128 МиБ.':'The selected files exceed the 128 MiB input limit.'
        : lang==='ru'?'Проверяем файл…':'Checking file…';
      if(status){status.textContent='';status.dataset.state='info';}
      syncStatus();
      // The native picker can return focus near the bottom of a short viewport.
      // Reveal the confirmation only when it would otherwise remain off-screen.
      requestAnimationFrame(()=>{
        const rect=feedback.getBoundingClientRect();
        if(rect.top<stickyHeaderBottom()||rect.bottom>window.innerHeight){
          const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
          feedback.scrollIntoView({block:'nearest',behavior:reducedMotion?'auto':'smooth'});
        }
      });
    },{capture:true});
    if(status){
      const observer=new MutationObserver(syncStatus);
      observer.observe(status,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-state']});
    }
  }

  const panels=[...root.querySelectorAll<HTMLElement>('[id$="-result"]')];
  if(!panels.length)return;
  const jump=document.createElement('button');
  jump.type='button';
  jump.id='audio-result-jump';
  jump.className='btn btn--primary audio-result-jump';
  jump.hidden=true;
  jump.textContent=lang==='ru'?'Результат готов — перейти':'Result ready — view';
  const readyStatus=document.createElement('span');
  readyStatus.id='audio-result-ready-status';
  readyStatus.className='audio-result-ready-status';
  readyStatus.setAttribute('role','status');
  readyStatus.setAttribute('aria-live','polite');
  readyStatus.setAttribute('aria-atomic','true');
  readyStatus.hidden=true;
  jump.setAttribute('aria-describedby',readyStatus.id);
  const actions=root.querySelector<HTMLElement>('.audio-converter-actions');
  if(actions){
    actions.insertBefore(jump,actions.firstChild);
    actions.insertBefore(readyStatus,jump.nextSibling);
  }else root.append(jump,readyStatus);
  let activePanel:HTMLElement|undefined;
  let revealPending=true;
  const updateJump=()=>{
    const nextPanel=panels.filter(panel=>!panel.hidden&&panel.isConnected).at(-1);
    if(nextPanel!==activePanel)revealPending=true;
    activePanel=nextPanel;
    if(!activePanel){
      if(!jump.hidden)jump.hidden=true;
      if(!readyStatus.hidden)readyStatus.hidden=true;
      if(readyStatus.textContent)readyStatus.textContent='';
      revealPending=true;
      return;
    }
    const readyMessage=lang==='ru'?'Результат готов.':'The result is ready.';
    if(readyStatus.hidden)readyStatus.hidden=false;
    if(readyStatus.textContent!==readyMessage)readyStatus.textContent=readyMessage;
    jump.setAttribute('aria-controls',activePanel.id);
    // Keep the jump action until the actual download control is fully visible.
    // The top of a long result panel may be visible while its download button is
    // still below the fold, so measuring the panel itself gives a false positive.
    const resultAction=activePanel.querySelector<HTMLElement>('button[id$="-download"],button[id$="-zip"]')??activePanel;
    const rect=resultAction.getBoundingClientRect();
    const headerBottom=stickyHeaderBottom();
    const shouldHide=rect.top>=headerBottom&&rect.bottom<=window.innerHeight;
    if(jump.hidden!==shouldHide)jump.hidden=shouldHide;
    if(revealPending){
      revealPending=false;
      if(!shouldHide)requestAnimationFrame(()=>{
        if(jump.hidden||!activePanel)return;
        const jumpRect=jump.getBoundingClientRect();
        if(jumpRect.top<headerBottom||jumpRect.bottom>window.innerHeight){
          const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
          jump.scrollIntoView({block:'nearest',behavior:reducedMotion?'auto':'smooth'});
        }
      });
    }
  };
  const observer=new MutationObserver(updateJump);
  for(const panel of panels)observer.observe(panel,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
  window.addEventListener('scroll',updateJump,{passive:true});
  window.addEventListener('resize',updateJump);
  jump.addEventListener('click',()=>{
    if(!activePanel)return;
    const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    activePanel.scrollIntoView({behavior:reduceMotion?'auto':'smooth',block:'start'});
    const heading=activePanel.querySelector<HTMLElement>('h2,h3');
    if(heading){
      if(!heading.hasAttribute('tabindex'))heading.tabIndex=-1;
      heading.focus({preventScroll:true});
    }
  });
  updateJump();
}
