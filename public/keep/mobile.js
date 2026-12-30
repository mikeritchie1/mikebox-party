export const phone=/Android|iPhone|iPod|iPad/i.test(navigator.userAgent)||matchMedia('(pointer:coarse)').matches;

const interval=1000/30;
const resolutions=[1.6,1.25,1];
let level=0,nextFrame=0,lastFrame,sampleStart,frames=0,stableSeconds=0;
export const resolutionCap=()=>resolutions[level];

// Keep the deadline aligned with the display even when refresh intervals vary.
export function mobileFrame(now){
  if(lastFrame===undefined||now-lastFrame>1000){
    nextFrame=sampleStart=now;
    frames=stableSeconds=0;
  }
  if(now<nextFrame-1)return false;
  nextFrame+=interval;
  if(nextFrame<=now)nextFrame=now+interval;
  lastFrame=now;

  // Count drawn frames only. Give a busy device relief quickly, then wait for
  // sustained headroom before resizing the WebGL drawing buffer again.
  const elapsed=now-sampleStart;
  if(elapsed>=1000){
    const fps=frames*1000/elapsed;
    stableSeconds=fps>=28.5?stableSeconds+1:0;
    if(fps<26)level=Math.min(level+1,resolutions.length-1);
    else if(stableSeconds>=5&&level>0){
      level--;
      stableSeconds=0;
    }
    frames=0;
    sampleStart=now;
  }
  frames++;
  return true;
}
