import {redwireBenchmark,trial,installedStudy} from './redwire-benchmark.js';

self.onmessage=({data:{id,settings,hardware}})=>{
 try{
  const result=settings?{experiment:trial(settings)}:{report:redwireBenchmark(),installation:installedStudy(hardware)};
  self.postMessage({id,...result});
 }catch(error){self.postMessage({id,error:error.message});}
};
