// Include the complete static dependency graph of the worker's simulation
// and reference sizing. A new model with the same inputs must rebuild the day.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {posix} from 'node:path';

export function simulationDigest(){
 const root=new URL('../dist/',import.meta.url);
 const names=new Set(['model.js','reference-configurations.js']);
 const hash=createHash('sha256');
 for(const name of names){
  const source=readFileSync(new URL(name,root),'utf8');
  hash.update(name).update('\0').update(source).update('\0');
  for(const [,relative] of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)["'](\.[^"']+)["']/g)){
   names.add(posix.join(posix.dirname(name),relative));
  }
 }
 return hash.digest('hex');
}
