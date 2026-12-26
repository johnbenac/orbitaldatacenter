// Used by the preview worker only. Decode the release's exact day-one result
// after checking the asset digest and the complete normalized design.
export async function decodeDay(bytes){
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
 const src=new Uint8Array(await new Response(stream).arrayBuffer());
 const end=src.indexOf(10),[schema,opCount,refCount]=JSON.parse(new TextDecoder().decode(src.subarray(0,end)));
 const view=new DataView(src.buffer),refsStart=end+1,opsStart=refsStart+4*refCount;
 let ref=refsStart,op=opsStart,pos=opsStart+2*opCount;
 const refs=[],little=new Uint8Array(new Uint16Array([1]).buffer)[0]===1;
 const readers=schema.map(([type,arg])=>{
  if(type==='number'){
   const values=new Float64Array(arg),raw=new Uint8Array(values.buffer);
   for(let j=0;j<8;j++)for(let i=0;i<arg;i++)raw[i*8+(little?j:7-j)]=src[pos++];
   let n=0;return ()=>values[n++];
  }
  if(type==='array')return ()=>{const a=new Array(arg);refs.push(a);for(let i=0;i<arg;i++)a[i]=read();return a;};
  if(type==='object')return ()=>{const o={};refs.push(o);for(const k of arg)o[k]=read();return o;};
  if(type==='ref')return ()=>{const id=view.getUint32(ref,true);ref+=4;return refs[id];};
  if(type==='missing'||type==='value')return ()=>arg;
  throw Error('Unknown mission field');
 });
 function read(){const id=view.getUint16(op,true);op+=2;return readers[id]();}
 const result=read();
 if(pos!==src.length||op!==opsStart+opCount*2||ref!==opsStart)throw Error('Incomplete mission record');
 return result;
}

async function digest(bytes){
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function firstDay(data,{asset,designHash,assetHash},progress){
 const {cache}=data;
 if(data.closeout||data.start!==0||data.scope!=='day'||!Number.isFinite(data.instant)||data.instant<0||data.instant>=86400||
    data.audit||cache?.chronological||cache?.auditBasis||cache?.maps?.mainDays?.length||!globalThis.crypto?.subtle||
    typeof DecompressionStream!=='function')return null;
 const design=JSON.stringify(data.design);
 if(cache?.design!==design||await digest(new TextEncoder().encode(design))!==designHash)return null;
 const timeout=new AbortController(),timer=setTimeout(()=>timeout.abort(),12000);
 try{
  progress({stage:'window',detail:'Loading the precomputed first day for Redwire 8 kW.'});
  const response=await fetch(new URL(asset,import.meta.url),{signal:timeout.signal});
  if(!response.ok)throw Error('Reference window unavailable');
  const bytes=await response.arrayBuffer();
  if(await digest(bytes)!==assetHash)throw Error('Reference window does not match this build');
  const result=await decodeDay(bytes);
  if(result.design!==design||result.schema!==cache.schema||result.chronological)return null;
  // The whole day is available; an arbitrary initial cursor does not change
  // its contents. Do not label a different cursor as a prepared cache hit.
  if(data.instant!==3438)result.preparedCloseout='';
  return result;
 }finally{clearTimeout(timer);}
}
