import { randomUUID } from 'node:crypto';

export const PAGE_SIZE = 4096;
export const DEFAULT_OPTIONS=Object.freeze({turnSeconds:60});
export function validateOptions(data={}){const turnSeconds=data.turnSeconds===undefined?60:data.turnSeconds;if(![30,60,90,120,null].includes(turnSeconds))throw new Error('Choose 30 seconds, 1 minute, 1.5 minutes, 2 minutes or no time limit.');return {turnSeconds};}
export function createGame(players,_random,settings={}) {
  const options=validateOptions(settings);
  if (players.length < 2 || players.length > 8) throw new Error('Drawing Game needs 2–8 players.');
  return { id: randomUUID(), options, players: players.map(({id,name}) => ({id,name})), books: players.map(p => ({ownerId:p.id,pages:[]})), round:0, phase:'text', activity:0, drafts:{}, ready:[], revealBook:0, revealPage:-1, finished:false };
}
function seat(g,id) { const i=g.players.findIndex(p=>p.id===id); if(i<0) throw new Error('Players only.'); return i; }
function bookFor(g,id) { return g.books[(seat(g,id)-g.round+g.players.length)%g.players.length]; }
function page(g,data) {
  if(g.phase==='text') {
    if(typeof data.text!=='string'||data.text.length>160) throw new Error('Use up to 160 characters.');
    return {kind:'text',text:data.text.trim()};
  }
  if(!Array.isArray(data.strokes)||data.strokes.length>1000) throw new Error('Invalid drawing.');
  let count=0;
  const strokes=data.strokes.map(s=>{
    if(!/^#[0-9a-f]{6}$/i.test(s.color)||!['brush','eraser'].includes(s.tool)||!Number.isFinite(s.size)||s.size<1||s.size>120||!Array.isArray(s.points)||!s.points.length) throw new Error('Invalid brush.');
    count+=s.points.length;if(count>24000)throw new Error('This page is full.');
    return {color:s.color,tool:s.tool,size:s.size,points:s.points.map(p=>{
      if(!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isFinite(v)||v<0||v>PAGE_SIZE))throw new Error('Draw inside the page.');
      return p.map(v=>Math.round(v*10)/10);
    })};
  });
  return {kind:'drawing',strokes};
}
export function saveDraft(g,id,data) {
  seat(g,id);
  if(!['text','drawing'].includes(g.phase)||data.round!==g.round||g.ready.includes(id))throw new Error('This page is closed.');
  g.drafts[id]=page(g,data);
}
function advance(g) {
  for(const p of g.players) bookFor(g,p.id).pages.push({...g.drafts[p.id]||{kind:g.phase, ...(g.phase==='text'?{text:''}:{strokes:[]})},authorId:p.id});
  g.round++;g.activity++;g.drafts={};g.ready=[];
  if(g.round===g.players.length)g.phase='reveal';
  else g.phase=g.round%2?'drawing':'text';
}
export function act(g,id,data,{hostId,connectedIds=[]}={}) {
  if(data.type==='submit') {
    saveDraft(g,id,data);
    if(g.phase==='text'&&!g.drafts[id].text)throw new Error('Write a word or phrase first.');
    g.ready.push(id);if(g.ready.length===g.players.length)advance(g);return;
  }
  if(g.phase!=='reveal')throw new Error('Wait for the reveal.');
  const owner=g.books[g.revealBook].ownerId;
  if(id!==owner&&!(id===hostId&&!connectedIds.includes(owner)))throw new Error('The booklet owner turns the pages.');
  const last=g.books[g.revealBook].pages.length-1;
  if(data.type==='next'&&g.revealPage<last)g.revealPage++;
  else if(data.type==='back'&&g.revealPage>=0)g.revealPage--;
  else if(data.type==='finish-book'&&g.revealPage===last){
    g.revealBook++;g.revealPage=-1;
    if(g.revealBook===g.books.length){g.phase='finished';g.finished=true;}
  }else throw new Error('That page is unavailable.');
  g.activity++;
}
export function expireTurn(g) { if(g.round>0&&g.options?.turnSeconds!==null&&['text','drawing'].includes(g.phase))advance(g); }
export function turnClock(g) {const duration=g.options?.turnSeconds===undefined?60:g.options.turnSeconds;return g.round>0&&duration!==null&&['text','drawing'].includes(g.phase)?{kind:`${g.phase}-${g.round}`,duration:duration*1000,playerIds:g.players.filter(p=>!g.ready.includes(p.id)).map(p=>p.id)}:null; }
export function gameView(g,id) {
  const player=g.players.some(p=>p.id===id);
  const view={id:g.id,phase:g.phase,round:g.round,totalRounds:g.players.length,players:g.players,readyIds:[...g.ready],finished:g.finished,pageSize:PAGE_SIZE};
  if(['text','drawing'].includes(g.phase)&&player){
    const book=bookFor(g,id);view.previous=book.pages.at(-1)||null;
    view.draft=g.drafts[id]||null;view.submitted=g.ready.includes(id);
  }
  if(g.phase==='reveal'||g.finished){const bookIndex=Math.min(g.revealBook,g.books.length-1),book=g.books[bookIndex],pageIndex=g.finished?book.pages.length-1:g.revealPage;view.reveal={ownerId:book.ownerId,bookIndex,pageIndex,pageCount:book.pages.length,cover:pageIndex<0,page:book.pages[pageIndex]||null};}
  return view;
}
export function botAction(g,id) {
  if(g.phase==='reveal')return {type:g.revealPage===g.books[g.revealBook].pages.length-1?'finish-book':'next'};
  if(g.phase==='text')return {type:'submit',round:g.round,text:g.round===0?['A sunny day','A little house','A sailing boat'][g.players.findIndex(p=>p.id===id)%3]:'A mysterious masterpiece'};
  // Practice bots make a simple sketch; they do not use an external AI service.
  return {type:'submit',round:g.round,strokes:[{tool:'brush',color:'#222222',size:12,points:[[1500,2200],[1500,1600],[2000,1100],[2500,1600],[2500,2200],[1500,2200]]},{tool:'brush',color:'#eab308',size:35,points:Array.from({length:33},(_,i)=>[2800+200*Math.cos(i*Math.PI/16),1000+200*Math.sin(i*Math.PI/16)])}]};
}
export function legalActions(g,id) {
  if(g.phase==='reveal')return g.books[g.revealBook].ownerId===id?[botAction(g,id)]:[];
  return !g.finished&&!g.ready.includes(id)?[{type:'submit'}]:[];
}
