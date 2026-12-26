// Off-thread, disposable scene. Only Canvas2D is needed to build material maps.
self.onmessage=async({data})=>{
 try{
  globalThis.document={createElement:tag=>{
   if(tag!=='canvas')throw Error('Unexpected element in geometry worker');
   return new OffscreenCanvas(1,1);
  }};
  const {screenAssembly}=await import('./physical-assembly.js');
  self.postMessage({assembly:screenAssembly(data.hardware,data.states)});
 }catch(error){self.postMessage({error:String(error.message||error)})}
};
