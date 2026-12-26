// A browser can retain an older workbench module for hours even after
// index.html has revalidated. Refresh this release's changed entry points
// before either the page or its workers can import an incompatible model.
// Leave the large lazy construction captures and media out of startup.
export async function refreshConfigurationModules(version,modules){
 if(!version||!modules.length)return;
 const key='odc.configuration.modules';
 try{if(localStorage.getItem(key)===version)return}catch{}
 try{
  await Promise.all(modules.map(async name=>{
   const response=await fetch('./'+name,{cache:'reload'});
   if(!response.ok)throw Error('Cannot refresh '+name);
   // Finish populating the shared HTTP cache before module resolution.
   await response.arrayBuffer();
  }));
  try{localStorage.setItem(key,version)}catch{}
 }catch{
  // An offline client can still open its last cached copy. Retry on next visit.
 }
}

// Show a recoverable error even if the application module graph cannot load.
const panel=document.getElementById('startup');
const retry=document.getElementById('startup-retry');
document.getElementById('startup-tab').href=location.href;
retry.addEventListener('click',()=>location.reload());
const slow=setTimeout(()=>{retry.hidden=false},12000);
let illustrations=null,opened=false;
// Begin optional artwork alongside the application; never await an image to boot.
void import('./startup-illustrations.js').then(({startStartupIllustrations})=>{
 if(!opened)illustrations=startStartupIllustrations(panel);
}).catch(error=>console.warn('Optional startup illustrations unavailable',error));

try {
 const entry=document.getElementById('workbench-entry');
 const revision=new URL(import.meta.url).searchParams.get('v');
 const modules=(entry?.dataset.refresh||'').split(' ').filter(Boolean);
 await refreshConfigurationModules(revision,modules);
 await import('./app.js');
 opened=true;
 try{illustrations?.destroy()}catch(error){console.warn('Startup artwork cleanup',error)}
 const startupHadFocus=panel.contains(document.activeElement);
 panel.hidden=true;
 delete document.body.dataset.starting;
 if(startupHadFocus)document.getElementById('main')?.focus({preventScroll:true});
} catch(error) {
 panel.dataset.state='error';
 document.getElementById('startup-title').textContent='The workspace could not open';
 document.getElementById('startup-message').textContent=error instanceof Error?error.message:'The application did not finish loading.';
 retry.hidden=false;
 console.error('Orbital Data Center startup',error);
} finally {
 clearTimeout(slow);
}
