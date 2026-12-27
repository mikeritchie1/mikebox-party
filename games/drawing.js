import { randomUUID } from 'node:crypto';

export const PAGE_SIZE = 4096;
export const PHRASE_LIMIT = 64;
const BOOKLET_PAUSES = { opening: 1000, settling: 2450, passing: 1150, returning: 1150, volunteering: 1000, closing: 1550 };
export const DEFAULT_OPTIONS=Object.freeze({turnSeconds:60});
export function validateOptions(data={}){const turnSeconds=data.turnSeconds===undefined?60:data.turnSeconds;if(![30,60,90,120,null].includes(turnSeconds))throw new Error('Choose 30 seconds, 1 minute, 1.5 minutes, 2 minutes or no time limit.');return {turnSeconds};}
export function createGame(players,_random,settings={}) {
  const options=validateOptions(settings);
  if (players.length < 2 || players.length > 8) throw new Error('Drawing Game needs 2–8 players.');
  return { id: randomUUID(), options, players: players.map(({id,name}) => ({id,name})), books: players.map(p => ({ownerId:p.id,pages:[]})), round:0, phase:'text', activity:0, drafts:{}, ready:[], revealBook:null, revealPage:0, volunteerQueue:[], shownIds:[], finished:false };
}
function seat(g,id) { const i=g.players.findIndex(p=>p.id===id); if(i<0) throw new Error('Players only.'); return i; }
function bookAtSeat(g,index) { return g.books[(index-g.round+g.players.length)%g.players.length]; }
function roundPhase(g) { return g.round%2?'drawing':'text'; }
function composing(g) { return g.phase==='text'||g.phase==='drawing'; }
export function startPresentation(g) { g.phase='opening'; }
function page(g,data) {
  if(g.phase==='text') {
    if(typeof data.text!=='string'||data.text.length>PHRASE_LIMIT) throw new Error(`Use up to ${PHRASE_LIMIT} characters.`);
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
export function saveDraft(g,id,data,{allowTextRevision=false}={}) {
  seat(g,id);
  if(!composing(g)||data.round!==g.round)throw new Error('This page is closed.');
  const ready=g.ready.includes(id);
  if(ready&&g.phase!=='drawing'&&!allowTextRevision)throw new Error('This page is closed.');
  const revision=page(g,data);
  if(ready&&g.phase==='text'&&revision.text===g.drafts[id]?.text)return false;
  g.drafts[id]=revision;
  if(ready&&g.phase==='text')g.ready=g.ready.filter(playerId=>playerId!==id);
  return ready&&g.phase==='text';
}
function advance(g) {
  const kind=roundPhase(g);
  g.players.forEach((p,index)=>bookAtSeat(g,index).pages.push({...g.drafts[p.id]||{kind, ...(kind==='text'?{text:''}:{strokes:[]})},authorId:p.id}));
  g.round++;g.activity++;g.drafts={};g.ready=[];
  g.phase=g.round===g.players.length?'returning':'passing';
}
function settle(g) {
  g.ready=g.players.map(p=>p.id);
  g.phase='settling';g.activity++;
}
function startBook(g,id){
  g.revealBook=seat(g,id);g.revealPage=0;g.phase='volunteering';g.activity++;
}
function nextBotBook(g,botIds){
  if(g.finished||g.players.some(p=>!botIds.includes(p.id)&&!g.shownIds.includes(p.id)))return;
  return g.players.find(p=>botIds.includes(p.id)&&!g.shownIds.includes(p.id))?.id;
}
export function act(g,id,data) {
  if(data.type==='submit') {
    if(g.ready.includes(id))throw new Error('You are already ready.');
    saveDraft(g,id,data);
    if(g.phase==='text'&&!g.drafts[id].text)throw new Error('Write a word or phrase first.');
    g.ready.push(id);if(g.ready.length===g.players.length)settle(g);return;
  }
  if(data.type==='unready') {
    seat(g,id);
    if(!composing(g)||data.round!==g.round||!g.ready.includes(id))throw new Error('This page is closed.');
    g.ready=g.ready.filter(playerId=>playerId!==id);
    return;
  }
  if(data.type==='start-book') {
    seat(g,id);
    if(data.ownerId&&data.ownerId!==id)throw new Error('Choose your own booklet.');
    if(!['reveal-ready','volunteering','reveal','closing'].includes(g.phase))throw new Error('Wait for the booklets to return.');
    if(g.phase!=='reveal-ready'&&g.books[g.revealBook]?.ownerId===id)throw new Error('You are already presenting.');
    if(!g.finished&&g.shownIds.includes(id))throw new Error('That booklet has already been shown.');
    if(g.volunteerQueue.includes(id))throw new Error('You are already in the queue.');
    if(g.phase==='reveal-ready')startBook(g,id);
    else g.volunteerQueue.unshift(id);
    return;
  }
  if(g.phase!=='reveal')throw new Error('Wait for someone to show a booklet.');
  const book=g.books[g.revealBook],owner=book.ownerId;
  if(data.type==='like-page'){
    seat(g,id);
    const current=book.pages[g.revealPage];
    if(g.finished||g.revealPage<=0||!current||data.ownerId!==owner||data.pageIndex!==g.revealPage)throw new Error('This page is closed for likes.');
    if(current.authorId===id)throw new Error('You cannot like your own page.');
    if(typeof data.liked!=='boolean')throw new Error('Choose whether to like this page.');
    const likedBy=current.likedBy||[];
    if(data.liked!==likedBy.includes(id))current.likedBy=data.liked?[...likedBy,id]:likedBy.filter(voter=>voter!==id);
    return;
  }
  if(id!==owner)throw new Error('The booklet owner turns the pages.');
  const last=g.books[g.revealBook].pages.length-1;
  if(data.type==='next'&&g.revealPage<last)g.revealPage++;
  else if(data.type==='back'&&g.revealPage>=0)g.revealPage--;
  else if(data.type==='finish-book'&&g.revealPage===last){
    if(!g.finished)g.shownIds.push(owner);
    g.phase='closing';
  }else throw new Error('That page is unavailable.');
  g.activity++;
}
export function expireTurn(g,{botIds=[]}={}) {
  if(g.phase==='opening'||g.phase==='passing'){
    g.phase=roundPhase(g);g.activity++;
  }else if(g.phase==='settling'){
    advance(g);
  }else if(g.phase==='returning'){
    g.phase='reveal-ready';g.activity++;
  }else if(g.phase==='volunteering'){
    g.phase='reveal';g.activity++;
  }else if(g.phase==='closing'){
    g.finished=g.shownIds.length===g.books.length;
    const next=g.volunteerQueue.shift();
    if(next)startBook(g,next);
    else {g.phase='reveal-ready';g.activity++;}
  }else if(g.phase==='reveal-ready'){
    const next=nextBotBook(g,botIds);
    if(next)startBook(g,next);
  }else if(g.phase==='reveal'){
    const book=g.books[g.revealBook];
    if(botIds.includes(book.ownerId))act(g,book.ownerId,{type:g.revealPage===book.pages.length-1?'finish-book':'next'});
  }else if(g.round>0&&g.options?.turnSeconds!==null&&composing(g))settle(g);
}
export function turnClock(g,{botIds=[]}={}) {
  if(BOOKLET_PAUSES[g.phase])return {kind:g.phase,duration:BOOKLET_PAUSES[g.phase],playerIds:[],...(g.finished?{afterFinish:true}:{})};
  if(g.phase==='reveal-ready'&&nextBotBook(g,botIds))return {kind:'bot-volunteer',duration:500,playerIds:[]};
  if(g.phase==='reveal'&&botIds.includes(g.books[g.revealBook].ownerId))return {kind:'bot-page',duration:2500,playerIds:[],afterFinish:g.finished};
  const duration=g.options?.turnSeconds===undefined?60:g.options.turnSeconds;
  return g.round>0&&duration!==null&&composing(g)?{kind:`${g.phase}-${g.round}`,duration:duration*1000,playerIds:g.players.filter(p=>!g.ready.includes(p.id)).map(p=>p.id)}:null;
}
export function gameView(g,id) {
  const player=g.players.some(p=>p.id===id);
  const view={id:g.id,phase:g.phase,round:g.round,totalRounds:g.players.length,players:g.players,readyIds:[...g.ready],finished:g.finished,pageSize:PAGE_SIZE,phraseLimit:PHRASE_LIMIT,
    bookletOwners:Object.fromEntries(g.players.map((p,index)=>[p.id,bookAtSeat(g,index).ownerId])),shownIds:[...g.shownIds],volunteerQueue:[...g.volunteerQueue]};
  if(['reveal-ready','volunteering','reveal','closing'].includes(g.phase)){
    const likes=Object.fromEntries(g.players.map(p=>[p.id,0]));
    for(const book of g.books)for(const page of book.pages){
      if(page.likedBy?.length)likes[page.authorId]+=page.likedBy.length;
    }
    view.likes=likes;
    if(g.finished){
      const totals=Object.values(likes),lowest=Math.min(...totals),highest=Math.max(...totals);
      view.places=Object.fromEntries(g.players.map(p=>[
        p.id,likes[p.id]===lowest&&lowest!==highest?-1:1+totals.filter(total=>total>likes[p.id]).length
      ]));
    }
  }
  if(composing(g)&&player){
    const book=bookAtSeat(g,seat(g,id));view.previous=book.pages.at(-1)||null;
    view.draft=g.drafts[id]||null;view.submitted=g.ready.includes(id);
  }
  if(g.phase==='settling'&&player)view.submitted=true;
  if(g.phase==='volunteering')view.volunteerId=g.books[g.revealBook].ownerId;
  if(g.phase==='reveal'||g.phase==='closing'){
    const book=g.books[g.revealBook];
    const current=book.pages[g.revealPage];
    const {likedBy=[],...page}=current||{};
    view.reveal={ownerId:book.ownerId,pageIndex:g.revealPage,pageCount:book.pages.length,cover:g.revealPage===-1,page:current?page:null,
      likeCount:likedBy.length,liked:likedBy.includes(id),canLike:g.phase==='reveal'&&!g.finished&&g.revealPage>0&&!!current&&player&&page.authorId!==id};
  }
  return view;
}
export function botAction(g,id) {
  if(g.phase==='text')return {type:'submit',round:g.round,text:g.round===0?['A sunny day','A little house','A sailing boat'][g.players.findIndex(p=>p.id===id)%3]:'A mysterious masterpiece'};
  // Practice bots make a simple sketch; they do not use an external AI service.
  return {type:'submit',round:g.round,strokes:[{tool:'brush',color:'#222222',size:12,points:[[1500,2200],[1500,1600],[2000,1100],[2500,1600],[2500,2200],[1500,2200]]},{tool:'brush',color:'#eab308',size:35,points:Array.from({length:33},(_,i)=>[2800+200*Math.cos(i*Math.PI/16),1000+200*Math.sin(i*Math.PI/16)])}]};
}
export function legalActions(g,id) {
  return composing(g)&&!g.ready.includes(id)?[{type:'submit'}]:[];
}
