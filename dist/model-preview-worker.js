import {createSimulation} from './model.js';
import {firstDay} from './first-day-reader.js';
import {firstDayRecord} from './first-day-record.js';

self.onmessage=async({data})=>{
 try{
  const onProgress=progress=>self.postMessage({progress});
  // A missing or invalid reference asset must never prevent local simulation.
  const cached=await firstDay(data,firstDayRecord,onProgress).catch(()=>null);
  const result=cached??await createSimulation(data.design).prepareDisposalSnapshot(data,{
   onProgress,
   // Worker computation cannot block browser painting. Keep its step order
   // identical to the cooperative main-thread fallback without timer delays.
   pause:()=>Promise.resolve()
  });
  self.postMessage({result});
 }catch(error){self.postMessage({error:{name:error.name,message:error.message}});}
};
self.postMessage({ready:true});
