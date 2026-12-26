// Real scene and picking handlers, a software canvas and a controllable frame queue.
import assert from 'node:assert/strict';
import {Raycaster,Mesh} from './dist/vendor/three.module.js';
import {canvas as rasterCanvas} from './render-test-canvas.mjs';
import {sizeDesign} from './dist/design.js';
import {buildReferenceDesign} from './dist/reference-configurations.js';
import {createSimulation} from './dist/model.js';
import {createScene,prepareOpeningCraft} from './dist/scene.js';
import {electricalRoutingDiagnostics} from './dist/installed-electrical-routing.js';

class Element{
 constructor(){this.children=[];this.events={};this.style={};this.dataset={};this.attributes={};this.width=160;this.height=100;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 getBoundingClientRect(){return {left:0,top:0,width:this.width,height:this.height};}
 getClientRects(){return [this.getBoundingClientRect()];}
 addEventListener(type,fn){this.events[type]=fn;}
 removeEventListener(){} remove(){} setPointerCapture(){} focus(){}
 setAttribute(k,v){this.attributes[k]=v;}
 getAttribute(k){return this.attributes[k];}
 toDataURL(){return 'data:image/jpeg;base64,';}
}
function createElement(tag){
 const el=new Element();if(tag!=='canvas')return el;
 const backing=rasterCanvas(),ctx=backing.getContext('2d');
 Object.assign(backing,el);Object.setPrototypeOf(backing,Element.prototype);
 backing.getContext=kind=>kind==='2d'?ctx:null;return backing;
}
globalThis.document={createElement,createElementNS:(_,tag)=>createElement(tag)};
globalThis.window={devicePixelRatio:1};
globalThis.location={search:''};
globalThis.ResizeObserver=class{observe(){}disconnect(){}};
globalThis.fetch=async()=>{throw Error('No network imagery in scene performance test');};
const frames=new Map();let nextId=0;
globalThis.requestAnimationFrame=fn=>{frames.set(++nextId,fn);return nextId;};
globalThis.cancelAnimationFrame=id=>frames.delete(id);
function frame(){for(const [id,fn] of [...frames])if(frames.delete(id))fn();}

// Stop after one route to model leaving the workbench while a job yields.
const redwire=()=>sizeDesign(buildReferenceDesign('redwire-8kw'));
let routes=0;
electricalRoutingDiagnostics.onBeforeRoute=()=>{routes++;};
assert.equal(await prepareOpeningCraft(redwire(),async()=>routes===0),null);
assert.equal(routes,1,'Cancelled work must not continue routing');
routes=0;
const hardware=redwire(),sim=createSimulation(hardware),box=new Element(),hover=[];
const progress=[];
const openingCraft=await prepareOpeningCraft(hardware,async message=>{
 if(message.startsWith('Checking electrical route '))progress.push(routes);
 return true;
});
assert.ok(routes>0);
assert.deepEqual(progress,Array.from({length:routes},(_,i)=>i),'Yield before each electrical route');
const scene=createScene(box,{openingCraft,onHover:(id,x,y)=>hover.push([id,x,y])}),canvas=box.children[0];
const pointer=(type,x=80,y=50)=>canvas.events[type]({pointerId:1,pointerType:'mouse',button:0,clientX:x,clientY:y});
scene.setHardwareDetail('low');scene.update(hardware,sim.at(0));frame();
assert.equal(routes,progress.length,'The initial scene must reuse the prepared spacecraft');
electricalRoutingDiagnostics.onBeforeRoute=null;
const intersect=Raycaster.prototype.intersectObjects,raycast=Mesh.prototype.raycast;
let queries=0,meshes=0,hidden=0,pickRay,pickedMeshes;
Raycaster.prototype.intersectObjects=function(...args){
 queries++;
 const hits=intersect.apply(this,args);
 if(queries===1){pickRay=this;pickedMeshes=hits.map(hit=>hit.object);}
 return hits;
};
Mesh.prototype.raycast=function(...args){
 meshes++;
 for(let node=this;node;node=node.parent)if(!node.visible){hidden++;break;}
 return raycast.apply(this,args);
};
for(let n=0;n<12;n++)pointer('pointermove',69+n);
frame();

assert.equal(queries,1,'Use only the latest pointer sample in an animation frame');
assert.ok(meshes>0);assert.equal(hidden,0,'No triangle checks in invisible subtrees');
assert.ok(hover.at(-1)?.[0]);assert.deepEqual(hover.at(-1).slice(1),[80,50]);
// Compare the actual front-to-back candidate sequence with the former recursive
// raycast for the same pointer and transforms, including coincident geometry.
assert.ok(pickedMeshes.length);
let root=pickedMeshes[0];while(root.parent&&!root.parent.parent?.isScene)root=root.parent;
const optimized=meshes;
const previous=intersect.call(pickRay,[root],true).map(hit=>hit.object).filter(o=>{
 if(!o.isMesh||o.material?.userData?.domainGhost||o.userData.sceneFlow)return false;
 for(let node=o;node;node=node.parent)if(!node.visible)return false;
 return true;
});
assert.deepEqual(pickedMeshes.map(o=>o.id),previous.map(o=>o.id));
assert.ok(hidden>0,'Exercise a real hidden branch');
console.log({pointerSamples:12,queries,meshesPerPick:optimized,previousMeshesPerPick:meshes-optimized,hover:hover.at(-1)});
Mesh.prototype.raycast=raycast;
pointer('pointermove');pointer('pointerleave');frame();
assert.equal(queries,1,'A delayed hover cannot revive a dismissed tooltip');
assert.equal(hover.at(-1)[0],null);
pointer('pointermove');pointer('pointerdown');pointer('pointerup');
assert.equal(queries,2,'Click picking remains synchronous and cancels hover');
assert.ok(box.children.some(el=>el.attributes.role==='menu'&&!el.hidden));
frame();assert.equal(queries,2);
scene.setView('orbit');frame();
const hiddenStats=scene.getHardwareDetail().craft;
scene.setHardwareDetail('high');frame();scene.setExposureEV(.5);frame();
assert.deepEqual(scene.getHardwareDetail().craft,hiddenStats,'Hidden spacecraft detail remains idle');
scene.setView('spacecraft');frame();
assert.equal(scene.getHardwareDetail().craft.mode,'high','Detail work resumes on reveal');
pointer('pointermove');const count=queries;scene.destroy();frame();
assert.equal(queries,count,'A destroyed scene cannot raycast');
Raycaster.prototype.intersectObjects=intersect;
