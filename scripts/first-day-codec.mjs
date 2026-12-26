// Release-time encoding. Preserve object identity, signed zero, infinities,
// undefined and every IEEE-754 bit. Column order makes repeated fields and
// the high bytes of similar measurements compress well with standard gzip.
import {gzipSync} from 'node:zlib';
import {endianness} from 'node:os';

export function encodeDay(snapshot){
 if(endianness()!=='LE')throw Error('Build the reference data on a little-endian host.');
 const schemas=[],indices=new Map(),columns=new Map(),ops=[],seen=new WeakMap(),refs=[];
 let length=0;
 function code(def){
  const k=JSON.stringify(def);
  if(!indices.has(k)){indices.set(k,schemas.length);schemas.push(def);}
  return indices.get(k);
 }
 function pack(v,key=''){
  if(typeof v==='number'){
   let col=columns.get(key);
   if(!col){col={id:code(['number',key]),values:[]};columns.set(key,col);}
   col.values.push(v);ops.push(col.id);
  }else if(v&&typeof v==='object'){
   if(seen.has(v)){ops.push(code(['ref']));refs.push(seen.get(v));return;}
   seen.set(v,length++);
   if(Array.isArray(v)){
    ops.push(code(['array',v.length]));
    for(let i=0;i<v.length;i++)pack(v[i],v.length<=16?key+'.'+i:key);
   }else{
    if(Object.getPrototypeOf(v)!==Object.prototype)throw Error('Unsupported mission record');
    const keys=Object.keys(v);ops.push(code(['object',keys]));
    for(const k of keys)pack(v[k],k);
   }
  }else ops.push(code(v===undefined?['missing']:['value',v]));
 }
 pack(snapshot);
 if(schemas.length>65536)throw Error('Too many mission fields');
 const buffers=[null,Buffer.from(new Uint32Array(refs).buffer),Buffer.from(new Uint16Array(ops).buffer)];
 for(const {id,values} of columns.values()){
  schemas[id]=['number',values.length];
  const data=Buffer.from(new Float64Array(values).buffer),shuffled=Buffer.alloc(data.length);
  for(let j=0;j<8;j++)for(let i=0;i<values.length;i++)shuffled[j*values.length+i]=data[i*8+j];
  buffers.push(shuffled);
 }
 buffers[0]=Buffer.from(JSON.stringify([schemas,ops.length,refs.length])+'\n');
 return gzipSync(Buffer.concat(buffers),{level:9});
}
