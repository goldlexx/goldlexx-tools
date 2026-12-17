import '../ui/tokens.css';
import '../ui/fonts.css';
import '../ui/styles.css';
import './audio.css';
import { bindDrop, required } from '../ui/dom.ts';
import { applyHeaderTheme, bindHeaderMenu, bindPrivatePrivacy } from '../ui/shell.ts';
import { readInitialTheme, saveThemePreference } from '../ui/theme.ts';
import { bindToolSearch } from '../ui/tool-search.ts';
import { bindAudioCatalog } from './catalog.ts';
import { bindAudioConverter } from './converter.ts';
import { bindAudioTrimmer } from './trimmer.ts';
import { bindAudioSplitter } from './splitter.ts';
import { bindAudioMerger } from './merger.ts';
import { bindAudioVolume } from './volume.ts';
import { bindAudioMetadata } from './metadata.ts';
import { bindAudioRecorder } from './recorder.ts';
import { bindAudioSpeed } from './speed.ts';

const lang=document.documentElement.lang==='en'?'en':'ru';
const toggle=required<HTMLButtonElement>('theme-toggle');
applyHeaderTheme(lang,readInitialTheme());
toggle.addEventListener('click',()=>{
  const dark=document.documentElement.dataset.theme!=='dark';
  applyHeaderTheme(lang,dark);saveThemePreference(dark);
});
bindHeaderMenu(required<HTMLButtonElement>('mobile-menu-toggle'),required('mobile-drawer'));
bindToolSearch(()=>lang,import.meta.env.BASE_URL,()=>'audio');
bindPrivatePrivacy(()=>lang,'audio');
bindAudioCatalog();
bindAudioConverter(lang);
bindAudioTrimmer(lang);
bindAudioSplitter(lang);
bindAudioMerger(lang);
bindAudioVolume(lang);
bindAudioSpeed(lang);
bindAudioRecorder(lang);
bindAudioMetadata(lang);
// Audio workspaces dispose workers and revoke local media on pagehide.
// Reinitialize the workspace when browser history restores that disposed page.
if(document.querySelector('[data-audio-tool]')){
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
}
for(const picker of document.querySelectorAll<HTMLLabelElement>('.audio-file-picker')){
  const input=picker.querySelector<HTMLInputElement>('input[type="file"]')!;
  bindDrop(picker,files=>{
    if(input.disabled)return;
    const selection=new DataTransfer();
    for(const file of input.multiple?files:files.slice(0,1))selection.items.add(file);
    input.files=selection.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  });
}
// A completed export can extend below the phone viewport even while the
// action button is visible. Reveal only a fresh result/error, not every
// progress event. Leave keyboard focus, desktop layout and open dialogs alone.
const statusLine=document.getElementById('audio-status');
const resultPanel=document.querySelector<HTMLElement>('.audio-result');
if(statusLine && resultPanel){
  const reveal=new MutationObserver(changes=>{
    if(!matchMedia('(max-width: 767px)').matches)return;
    const complete=!resultPanel.hidden && changes.some(change=>change.target===resultPanel);
    if(!complete && statusLine.dataset.state!=='error')return;
    if(document.querySelector('dialog[open]'))return;
    const panel=statusLine.closest('.audio-converter-panel')?.getBoundingClientRect();
    const headerBottom=document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
    if(!panel || panel.bottom<=headerBottom || panel.top>=innerHeight)return;
    const top=statusLine.getBoundingClientRect().top;
    const bottom=(resultPanel.hidden?statusLine:resultPanel).getBoundingClientRect().bottom;
    if(bottom>innerHeight || top<headerBottom){
      // Keep the status visible first for very long split-file lists.
      const fit=bottom-top<=innerHeight-headerBottom-24;
      const delta=!fit || top<headerBottom ? top-headerBottom-12 : bottom-innerHeight+12;
      window.scrollBy({top:delta,behavior:'instant'});
    }
  });
  reveal.observe(statusLine,{childList:true});
  reveal.observe(resultPanel,{attributes:true,attributeFilter:['hidden']});
}
if('serviceWorker' in navigator){
  window.addEventListener('load',()=>{
    navigator.serviceWorker.register(import.meta.env.BASE_URL+'sw.js',{scope:import.meta.env.BASE_URL}).catch(()=>{});
  },{once:true});
}
