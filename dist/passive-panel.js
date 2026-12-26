// Steady square panel and square spreader, SI units. An undirected edge
// contributes equal and opposite heat. The module-to-spreader drop is a
// series resistance evaluated from the specified heat flux after the solve.
const SIGMA=5.670374419e-8;
const sum=x=>x.reduce((a,b)=>a+b,0);
const clip=(v,limit)=>Math.min(limit,Math.max(-limit,v));
const zeros=n=>new Float64Array(n);
function dot(a,b){
 let v=0;
 for(let i=0;i<a.length;i++)v+=a[i]*b[i];
 return v;
}

// Jacobi-preconditioned conjugate gradients on the sparse thermal tangent.
function increment(rhs,rad,edges){
 const {left,right,slope}=edges,n=rhs.length,diag=rad.slice(),x=zeros(n),p=zeros(n),ap=zeros(n),r=rhs.slice();
 for(let j=0;j<left.length;j++){diag[left[j]]+=slope[j];diag[right[j]]+=slope[j];}
 for(let i=0;i<n;i++)p[i]=r[i]/diag[i];
 let rz=dot(r,p);
 const tolerance=Math.max(1e-20,dot(rhs,rhs)*1e-16);
 for(let k=0;k<1200;k++){
  for(let i=0;i<n;i++)ap[i]=rad[i]*p[i];
  for(let j=0;j<left.length;j++){
   const u=left[j],v=right[j],q=slope[j]*(p[u]-p[v]);
   ap[u]+=q;ap[v]-=q;
  }
  const step=rz/dot(p,ap);
  let norm=0,next=0;
  for(let i=0;i<n;i++){
   x[i]+=step*p[i];r[i]-=step*ap[i];norm+=r[i]*r[i];next+=r[i]*r[i]/diag[i];
  }
  if(norm<tolerance)return x;
  for(let i=0;i<n;i++)p[i]=r[i]/diag[i]+next/rz*p[i];
  rz=next;
 }
 throw Error('The thermal tangent did not converge.');
}

function equilibrium(temp,power,emission,list){
 const n=temp.length,left=Int32Array.from(list,e=>e.a),right=Int32Array.from(list,e=>e.b);
 const slope=zeros(list.length),rad=zeros(n),rhs=zeros(n);
 function evaluate(t){
  for(let i=0;i<n;i++){
   rad[i]=4*emission[i]*t[i]**3;
   rhs[i]=power[i]-emission[i]*t[i]**4;
  }
  for(let j=0;j<list.length;j++){
   const {a,b,g,cap}=list[j],raw=g*(t[a]-t[b]),q=clip(raw,cap);
   rhs[a]-=q;rhs[b]+=q;
   // Regularize the search direction at a flat cap. The residual always
   // uses the exact bounded flow, including in the acceptance test.
   slope[j]=Math.abs(raw)<cap?g:g*.005;
  }
  return Math.sqrt(dot(rhs,rhs));
 }
 let norm=evaluate(temp);
 for(let k=0;k<60;k++){
  if(norm<1e-8)return {temperatures:temp,iterations:k,residualNormW:norm};
  const dx=increment(rhs,rad,{left,right,slope});
  let accepted=false;
  for(let s=1;s>=1/4096;s/=2){
   const trial=temp.map((x,i)=>x+s*dx[i]);
   if(trial.some(x=>!(x>0)))continue;
   const result=evaluate(trial);
   if(result<norm){norm=result;temp=trial;accepted=true;break;}
  }
  if(!accepted)break;
 }
 throw Error('No converged steady solution. Review transport capacity and boundary conditions.');
}

function summary(v,width,pitch){
 const max=Math.max(...v),k=v.indexOf(max);
 return {minC:Math.min(...v),meanC:sum(v)/v.length,maxC:max,spanK:max-Math.min(...v),
  peakXM:((k%width)+.5-width/2)*pitch,peakYM:(Math.floor(k/width)+.5-width/2)*pitch};
}

export function solvePassivePanel(p){
 const {sideM,spreaderM,grid:n,pipeCount,disabled,heatW,busW,pipeCapacityW,pipeConductanceWK,
  pickupWK,condenserWK,contactWm2K,spreaderSheetWK,panelSheetWK,strapWK,emissivity,
  absorbedW,backgroundW,maskedFront,concentration,spotOffsetM,spotSigmaM,bandSigmaM}=p;
 const dx=sideM/n,m=Math.round(spreaderM/dx),area=dx*dx;
 if(!Number.isInteger(n)||n<4||n>104||m<2||m>n||Math.abs(m*dx-spreaderM)>1e-8||(n-m)%2||
  !Number.isInteger(pipeCount)||pipeCount<4||pipeCount>128||pipeCount%4||!Number.isInteger(disabled)||disabled<0||disabled>pipeCount||
  ![sideM,spreaderM,heatW,pipeCapacityW,pipeConductanceWK,pickupWK,condenserWK,contactWm2K,spreaderSheetWK,
   panelSheetWK,strapWK,emissivity,spotSigmaM,bandSigmaM].every(x=>Number.isFinite(x)&&x>0)||
  ![busW,absorbedW,backgroundW,maskedFront,concentration,spotOffsetM].every(x=>Number.isFinite(x)&&x>=0)||
  maskedFront>1||concentration>1||emissivity>1)throw RangeError('Invalid panel properties or grid alignment.');
 const live=pipeCount-disabled,capacityW=live*pipeCapacityW;
 const common={heatW,busW,capacityW,marginW:capacityW-heatW,grid:n,spreaderGrid:m,pitchM:dx};
 if(heatW>=capacityW)return {...common,status:'capacity',shortfallW:heatW-capacityW,
  reason:heatW>capacityW?'Load exceeds available pipe capacity.':'All paths would be at their limit. The axial temperature drop is indeterminate.'};
 const size=n*n+m*m+2*live+(busW>0?1:0),power=zeros(size),emission=zeros(size),links=[];
 const edge=(a,b,g,cap=Infinity)=>links.push({a,b,g,cap});
 function plate(w,start,sheet){
  const cells=[];
  for(let y=0;y<w;y++)for(let x=0;x<w;x++){
   const i=start+x+y*w;
   if(x)edge(i,i-1,sheet);
   if(y)edge(i,i-w,sheet);
   cells.push({i,x:(x+.5-w/2)*dx,y:(y+.5-w/2)*dx});
  }
  return cells;
 }
 const panel=plate(n,0,panelSheetWK),spreader=plate(m,n*n,spreaderSheetWK);
 const faceScale=p.faceScale??1;
 if(!Number.isFinite(faceScale)||faceScale<=0||faceScale>1)throw RangeError('Invalid open-face fraction.');
 const emittingM2=(2*sideM**2-maskedFront*spreaderM**2)*faceScale;
 for(const {x,y,i} of panel){
  const faces=Math.abs(x)<spreaderM/2&&Math.abs(y)<spreaderM/2?2-maskedFront:2;
  emission[i]=SIGMA*emissivity*area*faces*faceScale;
  power[i]=(absorbedW+backgroundW)*area*faces*faceScale/emittingM2;
 }
 const spot=(x,y)=>Math.exp(-(x*x+y*y)/(2*spotSigmaM**2));
 const weights=spreader.map(({x,y})=>spot(x-spotOffsetM,y)+spot(x+spotOffsetM,y)),total=sum(weights);
 for(const [j,{i}] of spreader.entries())power[i]=heatW*((1-concentration)/spreader.length+concentration*weights[j]/total);
 // Each path samples a finite-width radial band. Normalize by its sampled
 // area to keep the installed conductances invariant under refinement.
 function bond(node,cells,G,kernel){
  const weights=cells.map(kernel),scale=sum(weights);
  if(!(scale>0))throw Error('Empty thermal attachment.');
  for(let i=0;i<cells.length;i++)if(weights[i]>0)edge(node,cells[i].i,G*weights[i]/scale);
 }
 const pipes=[];
 for(let j=0;j<pipeCount;j++){
  const u=2*((j%(pipeCount/4))+.5)/(pipeCount/4)-1;
  const [vx,vy]=[[1,u],[-u,1],[-1,-u],[u,-1]][Math.floor(4*j/pipeCount)];
  const length=Math.hypot(vx,vy),endXM=vx*sideM/2,endYM=vy*sideM/2;
  // Successive outages remove evenly spaced paths, starting on the +x edge.
  if(disabled&&Math.floor(j*disabled/pipeCount)!==Math.floor((j-1)*disabled/pipeCount)){
   pipes.push({id:j+1,active:false,endXM,endYM,flowW:0});continue;
  }
  const a=n*n+m*m+2*pipes.filter(q=>q.active).length,b=a+1;
  function band({x,y}){
   const across=Math.abs(x*vy-y*vx)/length;
   return x*vx+y*vy>=0&&across<=4*bandSigmaM?Math.exp(-.5*(across/bandSigmaM)**2):0;
  }
  bond(a,spreader,pickupWK/pipeCount,band);
  edge(a,b,pipeConductanceWK/pipeCount,pipeCapacityW);
  bond(b,panel,condenserWK/pipeCount,band);
  pipes.push({id:j+1,active:true,endXM,endYM,a,b});
 }
 if(busW){
  power[size-1]=busW;
  bond(size-1,panel,strapWK,({x,y})=>Math.exp(-.5*(((x+sideM/2)/.12)**2+(y/.35)**2)));
 }
 const uniformK=(sum(power)/sum(emission))**.25;
 const initial=zeros(size).fill(uniformK);
 for(const {i} of spreader)initial[i]+=heatW*(1/pickupWK+1/pipeConductanceWK+1/condenserWK);
 const {temperatures:T,iterations,residualNormW}=equilibrium(initial,power,emission,links);
 const radiatedW=sum(T.map((v,i)=>emission[i]*v**4));
 const panelC=panel.map(({i})=>T[i]-273.15),spreaderC=spreader.map(({i})=>T[i]-273.15);
 const interfaceC=spreader.map(({i})=>T[i]-273.15+power[i]/(contactWm2K*area));
 const peakIndex=interfaceC.indexOf(Math.max(...interfaceC));
 const routes=pipes.map(({a,b,...q})=>{
  if(!q.active)return q;
  const rawW=(T[a]-T[b])*pipeConductanceWK/pipeCount;
  return {...q,evaporatorC:T[a]-273.15,condenserC:T[b]-273.15,flowW:clip(rawW,pipeCapacityW),limited:Math.abs(rawW)>=pipeCapacityW};
 });
 return {...common,status:'solved',iterations,residualNormW,radiatedW,emittingM2,absorbedW,backgroundW,
  residualW:heatW+busW+absorbedW+backgroundW-radiatedW,pipeResidualW:heatW-sum(routes.map(r=>r.flowW)),
  uniformC:uniformK-273.15,busC:busW?T[size-1]-273.15:null,
  contactRiseK:interfaceC[peakIndex]-spreaderC[peakIndex],spreadingRiseK:spreaderC[peakIndex]-(uniformK-273.15),
  panel:summary(panelC,n,dx),spreader:summary(spreaderC,m,dx),interface:summary(interfaceC,m,dx),
  fields:{panelC,spreaderC,interfaceC,fluxWm2:spreader.map(({i})=>power[i]/area)},routes};
}
