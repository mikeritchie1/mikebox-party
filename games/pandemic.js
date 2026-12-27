import {randomInt,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import { CARD_MOTION_SCALE } from '../game.js';

export const DATA=JSON.parse(readFileSync(new URL('../public/games/pandemic/data.json',import.meta.url),'utf8'));
export const COLORS=['blue','yellow','black','red'];
export const CITY=Object.fromEntries(DATA.cities.map(c=>[c.id,c]));
export const ROLES=Object.fromEntries(DATA.roles.map(r=>[r.id,r]));
export const EVENTS=Object.fromEntries(DATA.events.map(e=>[e.id,e]));
export const DEFAULT_OPTIONS=Object.freeze({difficulty:4,openHands:true});
export const RATES=[2,2,2,3,3,4,4];
export const deckSizeFor=(_n,options=DEFAULT_OPTIONS)=>53+options.difficulty;
export function validateOptions(data){
  if(![4,5,6].includes(data.difficulty)||typeof data.openHands!=='boolean')throw new Error('Choose a difficulty and hand visibility.');
  return {difficulty:data.difficulty,openHands:data.openHands};
}
function shuffle(cards,random=randomInt){
  const copy=[...cards];for(let i=copy.length-1;i>0;i--){const j=random(i+1);[copy[i],copy[j]]=[copy[j],copy[i]];}return copy;
}
export function cardInfo(id){
  if(CITY[id])return {id,kind:'city',city:id,name:CITY[id].name,color:CITY[id].color,population:CITY[id].population};
  if(EVENTS[id])return {...EVENTS[id]};
  return {id,kind:'epidemic',name:'Epidemic'};
}
function note(g,text){g.log=[text,...g.log].slice(0,30);}
function lose(g,reason){g.finishedFrom=g.phase;g.finished=true;g.won=false;g.reason=reason;g.phase='finished';g.pendingConsent=null;g.forecast=null;note(g,reason);}
function won(g){if(COLORS.every(c=>g.cures[c])){g.finishedFrom=g.phase;g.finished=true;g.won=true;g.reason='All four cures have been discovered.';g.phase='finished';g.pendingConsent=null;g.forecast=null;note(g,g.reason);}}
function total(g,color){return Object.values(g.cubes).reduce((n,city)=>n+city[color],0);}
function eradicated(g,color){return !!g.cures[color]&&total(g,color)===0;}
function medicCleanup(g){
  for(const p of g.players)if(p.role==='medic')for(const color of COLORS)if(g.cures[color]&&g.cubes[p.city][color]){
    g.supply[color]+=g.cubes[p.city][color];g.cubes[p.city][color]=0;
  }
}
function protectedCity(g,city,color){
  return eradicated(g,color)||g.players.some(p=>p.role==='quarantine-specialist'&&(p.city===city||CITY[p.city].neighbors.includes(city)))
    ||g.players.some(p=>p.role==='medic'&&p.city===city&&g.cures[color]);
}
// One infection card can outbreak each city at most once, even in a circular chain.
export function infectCity(g,city,color=CITY[city]?.color,amount=1,{setup=false}={}){
  if(!CITY[city]||!COLORS.includes(color))throw new Error('Unknown infection.');
  const outbreaks=new Set();
  function place(id){
    if(g.finished||outbreaks.has(id)||(!setup&&protectedCity(g,id,color)))return;
    if(g.cubes[id][color]===3){
      outbreaks.add(id);g.outbreaks++;note(g,`Outbreak in ${CITY[id].name}.`);
      if(g.outbreaks>=8)return lose(g,'Eight outbreaks overwhelmed the response.');
      for(const neighbor of CITY[id].neighbors)place(neighbor);
    }else{
      if(!g.supply[color])return lose(g,`The ${color} disease exhausted its cube supply.`);
      g.cubes[id][color]++;g.supply[color]--;
    }
  }
  for(let n=0;n<amount&&!g.finished;n++)place(city);
}

export function createGame(seats,random=randomInt,settings={}){
  if(seats.length<2||seats.length>4)throw new Error('Pandemic needs 2–4 players.');
  const options=validateOptions({...DEFAULT_OPTIONS,...settings});
  const roles=shuffle(DATA.roles.map(r=>r.id),random);
  const g={id:randomUUID(),activity:0,options,players:seats.map((p,i)=>({id:p.id,name:p.name,role:roles[i],city:'atlanta',hand:[],storedEvent:null})),
    cubes:Object.fromEntries(DATA.cities.map(c=>[c.id,Object.fromEntries(COLORS.map(color=>[color,0]))])),
    supply:Object.fromEntries(COLORS.map(c=>[c,24])),cures:Object.fromEntries(COLORS.map(c=>[c,false])),stations:['atlanta'],
    playerDeck:[],playerDiscard:[],removedPlayerCards:[],infectionDeck:shuffle(DATA.cities.map(c=>c.id),random),infectionDiscard:[],removedInfections:[],
    infectionRate:0,outbreaks:0,epidemicsRemaining:0,infectionsRemaining:0,infectionStarted:false,quietNight:false,
    actor:0,actionsLeft:4,actionsSkipped:0,turnActions:[],cardsDrawn:0,phase:'actions',turn:1,operationsUsed:false,pendingConsent:null,forecast:null,resumePhase:null,log:[],finished:false,won:false,reason:null};
  const deck=shuffle([...DATA.cities.map(c=>c.id),...DATA.events.map(e=>e.id)],random);
  const size={2:4,3:3,4:2}[seats.length];
  for(let n=0;n<size;n++)for(const p of g.players)p.hand.push(deck.shift());
  for(let i=0;i<9;i++){const city=g.infectionDeck.shift();infectCity(g,city,CITY[city].color,3-Math.floor(i/3),{setup:true});g.infectionDiscard.push(city);}
  const piles=[],large=Math.ceil(deck.length/options.difficulty),remainder=deck.length%options.difficulty;
  for(let i=0;i<options.difficulty;i++){
    const length=remainder===0?large:i<remainder?large:large-1;
    piles.push(shuffle([...deck.splice(0,length),`epidemic-${i+1}`],random));
  }
  g.playerDeck=piles.flat();
  g.setupPileSizes=piles.map(pile=>pile.length-1);
  g.startingCards=g.players.map(p=>p.hand.reduce((best,id)=>
    (CITY[id]?.population??-1)>(CITY[best]?.population??-1)?id:best,null));
  let population=-1;
  g.startingCards.forEach((id,i)=>{
    if((CITY[id]?.population??-1)>population){population=CITY[id].population;g.actor=i;}
  });
  note(g,`${g.players[g.actor].name} starts in Atlanta.`);return g;
}

// Only live rooms play the timed presentation. The engine starts with the
// completed setup so rules, legal moves and simulations share one state.
export function startPresentation(g,scale){
  const dealInterval=Math.round(230*CARD_MOTION_SCALE),splitInterval=Math.round(95*CARD_MOTION_SCALE),cubeInterval=560;
  const steps=[{kind:'prepare',duration:2200},{kind:'deal',interval:dealInterval,duration:g.players.reduce((sum,p)=>sum+p.hand.length,0)*dealInterval+1050},
    {kind:'pawns',duration:g.players.length*560+650},{kind:'station',duration:1050},
    {kind:'outbreak-marker',duration:1350},{kind:'infection-marker',duration:1350}];
  g.infectionDiscard.forEach((city,index)=>{
    const cubes=3-Math.floor(index/3);
    steps.push({kind:'infection-reveal',city,cubes,duration:Math.round(850*CARD_MOTION_SCALE)},
      {kind:'infection-cubes',city,cubes,interval:cubeInterval,duration:cubes*cubeInterval+720});
  });
  const size=g.setupPileSizes.reduce((sum,n)=>sum+n,0);
  steps.push({kind:'epidemics',duration:2400},{kind:'split',interval:splitInterval,duration:size*splitInterval+1050});
  g.setupPileSizes.forEach((_,pile)=>steps.push({kind:'shuffle',pile,duration:1500}));
  g.setupPileSizes.forEach((_,pile)=>steps.push({kind:'stack',pile,duration:850}));
  steps.push({kind:'first-player',duration:5600});
  const started=Date.now();
  g.presentation={steps,scale,speed:1,started,endsAt:started+Math.ceil(steps.reduce((sum,step)=>sum+step.duration,0)*scale)};
}
const setupRates=[1,3,12];
export function cyclePresentationSpeed(g){
  const setup=g.presentation,now=setup?.pausedAt??Date.now();
  if(g.finished||!setup||setup.endsAt<=now)return false;
  const next=setup.speed%setupRates.length+1;
  const ratio=setupRates[setup.speed-1]/setupRates[next-1];
  setup.started=now-(now-setup.started)*ratio;
  setup.endsAt=now+Math.ceil((setup.endsAt-now)*ratio);
  setup.scale*=ratio;
  setup.speed=next;
  return true;
}
export function togglePresentationPause(g){
  if(!presentationRemaining(g))return false;
  const setup=g.presentation,now=Date.now();
  if(setup.pausedAt==null)setup.pausedAt=now;
  else{
    const pausedFor=now-setup.pausedAt;
    setup.started+=pausedFor;
    setup.endsAt+=pausedFor;
    delete setup.pausedAt;
  }
  return true;
}
export function presentationRemaining(g){
  const setup=g.presentation;
  return g.finished||!setup?0:Math.max(0,setup.endsAt-(setup.pausedAt??Date.now()));
}
export function firstPlayerRevealRemaining(g){
  const setup=g.presentation;
  return setup?Math.max(0,presentationRemaining(g)-setup.steps.at(-1).duration*setup.scale):0;
}

function overflow(g){return g.players.find(p=>p.hand.length>7);}
function checkLimit(g){
  if(g.finished||g.phase.startsWith('epidemic-'))return;
  if(overflow(g)){if(g.phase!=='discard'){g.resumePhase=g.phase;g.phase='discard';}}
  else if(g.phase==='discard'){g.phase=g.resumePhase;g.resumePhase=null;}
}
function spend(g,description){
  (g.turnActions??=[]).push(description);
  note(g,description);
  g.actionsLeft--;
  if(!g.actionsLeft)g.phase='draw';
}
function discard(g,p,id){const i=p.hand.indexOf(id);if(i<0)throw new Error('That card is not in your hand.');p.hand.splice(i,1);g.playerDiscard.push(id);}
function finishTurn(g){g.actor=(g.actor+1)%g.players.length;g.actionsLeft=4;g.actionsSkipped=0;g.turnActions=[];g.cardsDrawn=0;g.phase='actions';g.turn++;g.operationsUsed=false;g.infectionStarted=false;note(g,`${g.players[g.actor].name}'s turn.`);}
function prepareInfections(g){g.phase='infection';g.infectionsRemaining=RATES[g.infectionRate];g.infectionStarted=false;}
function startEpidemic(g){
  g.infectionRate=Math.min(6,g.infectionRate+1);g.epidemicsRemaining--;
  const city=g.infectionDeck.pop();
  if(!city)throw new Error('The infection deck is unexpectedly empty.');
  infectCity(g,city,CITY[city].color,3);g.infectionDiscard.push(city);
  if(!g.finished){g.phase='epidemic-intensify';note(g,`Epidemic in ${CITY[city].name}. Events may be played before intensifying.`);}
}
function step(g){
  if(g.phase==='draw'){
    if(g.playerDeck.length<2)return lose(g,'The player deck ran out before two cards could be drawn.');
    const drawn=g.playerDeck.splice(0,2),p=g.players[g.actor];
    g.cardsDrawn=drawn.length;
    for(const id of drawn)if(id.startsWith('epidemic-')){g.epidemicsRemaining++;g.removedPlayerCards.push(id);}else{p.hand.push(id);note(g,`${p.name} draws ${g.options.openHands?cardInfo(id).name:'a card'}.`);}
    if(g.epidemicsRemaining)startEpidemic(g);else{prepareInfections(g);checkLimit(g);}
  }else if(g.phase==='epidemic-next')startEpidemic(g);
  else if(g.phase==='epidemic-intensify'){
    g.infectionDeck=[...shuffle(g.infectionDiscard),...g.infectionDeck];g.infectionDiscard=[];
    if(g.epidemicsRemaining)g.phase='epidemic-next';else{prepareInfections(g);checkLimit(g);}
    note(g,'The infection discard pile was shuffled onto the infection deck.');
  }else if(g.phase==='infection'){
    if(!g.infectionStarted&&g.quietNight){g.quietNight=false;note(g,'A quiet night: this infection step is skipped.');finishTurn(g);return;}
    g.infectionStarted=true;
    const city=g.infectionDeck.shift();if(!city)throw new Error('The infection deck is unexpectedly empty.');
    infectCity(g,city);g.infectionDiscard.push(city);g.infectionsRemaining--;
    note(g,`Infection: ${CITY[city].name}.`);if(!g.finished&&!g.infectionsRemaining)finishTurn(g);
  }
}

function movement(g,p,pawn){
  const result=[],base={pawnId:pawn.id};
  for(const city of CITY[pawn.city].neighbors)result.push({type:'drive',...base,city});
  for(const cardId of p.hand.filter(id=>CITY[id]&&id!==pawn.city))result.push({type:'direct-flight',...base,city:cardId,cardId});
  if(p.hand.includes(pawn.city))for(const city of DATA.cities)if(city.id!==pawn.city)result.push({type:'charter-flight',...base,city:city.id,cardId:pawn.city});
  if(g.stations.includes(pawn.city))for(const city of g.stations)if(city!==pawn.city)result.push({type:'shuttle-flight',...base,city});
  if(pawn.id!==p.id)result.forEach(a=>a.permissionFrom=pawn.id);
  return result;
}
function stationActions(g,type,extra={}){
  return DATA.cities.filter(c=>!g.stations.includes(c.id)).flatMap(c=>g.stations.length<6?[{type,city:c.id,...extra}]:g.stations.map(replaceStationId=>({type,city:c.id,replaceStationId,...extra})));
}
function combinations(cards,n){if(!n)return [[]];return cards.flatMap((card,i)=>combinations(cards.slice(i+1),n-1).map(rest=>[card,...rest]));}
function eventActions(g,p){
  const events=[...p.hand.filter(id=>EVENTS[id]),...(p.storedEvent?[p.storedEvent]:[])],result=[];
  for(const cardId of events){
    if(cardId==='one-quiet-night')result.push({type:'event',cardId});
    if(cardId==='forecast'&&!g.forecast)result.push({type:'event',cardId});
    if(cardId==='resilient-population')for(const city of g.infectionDiscard)result.push({type:'event',cardId,city});
    if(cardId==='government-grant')result.push(...stationActions(g,'event',{cardId}));
    if(cardId==='airlift')for(const pawn of g.players)for(const city of DATA.cities)if(city.id!==pawn.city&&(!g.pendingConsent||pawn.id===p.id))result.push({type:'event',cardId,pawnId:pawn.id,city:city.id,...(pawn.id!==p.id?{permissionFrom:pawn.id}:{})});
  }
  return result;
}
export function legalActions(g,id){
  if(presentationRemaining(g))return [];
  if(g.finished)return [];
  const p=g.players.find(p=>p.id===id);if(!p)return [];
  const result=eventActions(g,p);
  if(g.forecast){if(g.forecast.ownerId===id)result.push({type:'forecast-order'});return result;}
  if(g.pendingConsent){
    const pending=g.pendingConsent;
    if(pending.ownerId===id){
      result.push({type:'decline'});
      if(pending.action.type==='share-take'){
        for(const cardId of p.hand.filter(card=>CITY[card]&&(p.role==='researcher'||card===p.city)))result.push({type:'accept',cardId});
      }else result.push({type:'accept'});
    }
    if(pending.requesterId===id)result.push({type:'cancel-request'});return result;
  }
  if(g.phase==='discard'){
    if(overflow(g)?.id===id)result.push(...p.hand.map(cardId=>({type:'discard',cardId})));return result;
  }
  if(g.players[g.actor].id!==id)return result;
  if(g.phase!=='actions')return [...result,{type:'continue'}];
  result.push(...movement(g,p,p));
  if(p.role==='dispatcher'){
    for(const pawn of g.players){
      if(pawn.id!==p.id)result.push(...movement(g,p,pawn));
      for(const city of new Set(g.players.filter(other=>other.city!==pawn.city).map(other=>other.city)))result.push({type:'dispatch',pawnId:pawn.id,city,...(pawn.id!==p.id?{permissionFrom:pawn.id}:{})});
    }
  }
  if(p.role==='operations-expert'&&!g.operationsUsed&&g.stations.includes(p.city))for(const cardId of p.hand.filter(id=>CITY[id]))for(const city of DATA.cities)if(city.id!==p.city)result.push({type:'operations-flight',pawnId:p.id,cardId,city:city.id});
  if(!g.stations.includes(p.city)&&(p.role==='operations-expert'||p.hand.includes(p.city))){
    const cost=p.role==='operations-expert'?{}:{cardId:p.city};
    result.push(...stationActions(g,'build',cost).filter(a=>a.city===p.city));
  }
  for(const color of COLORS)if(g.cubes[p.city][color])result.push({type:'treat',color});
  if(g.stations.includes(p.city))for(const color of COLORS)if(!g.cures[color]){
    const n=p.role==='scientist'?4:5,cards=p.hand.filter(id=>CITY[id]?.color===color);
    for(const cardIds of combinations(cards,n))result.push({type:'cure',color,cardIds});
  }
  for(const other of g.players)if(other.id!==id&&other.city===p.city){
    for(const cardId of p.hand.filter(card=>CITY[card]&&(p.role==='researcher'||card===p.city)))result.push({type:'share-give',playerId:other.id,cardId,permissionFrom:other.id});
    // Requesting a card never reveals another player's private hand before consent.
    result.push({type:'share-take',playerId:other.id,permissionFrom:other.id});
  }
  if(p.role==='contingency-planner'&&!p.storedEvent)for(const cardId of g.playerDiscard.filter(id=>EVENTS[id]))result.push({type:'recover-event',cardId});
  result.push({type:'end-turn'});return result;
}

function matches(legal,input){
  return Object.entries(legal).every(([key,value])=>key==='permissionFrom'||(Array.isArray(value)?Array.isArray(input[key])&&JSON.stringify([...value].sort())===JSON.stringify([...input[key]].sort()):input[key]===value));
}
function eventCost(g,p,id){if(p.storedEvent===id){p.storedEvent=null;g.removedPlayerCards.push(id);}else discard(g,p,id);}
function buildStation(g,move){if(move.replaceStationId)g.stations.splice(g.stations.indexOf(move.replaceStationId),1);g.stations.push(move.city);}
export function act(g,id,input,context={}){
  if(presentationRemaining(g))throw new Error('Wait for the setup to finish.');
  if(!input||typeof input!=='object')throw new Error('Choose an available action.');
  const p=g.players.find(p=>p.id===id);if(!p||g.finished)throw new Error('Players can act while the game is running.');
  const action=legalActions(g,id).find(a=>matches(a,input));if(!action)throw new Error('That action is not available now.');
  if(action.type==='forecast-order'){
    const order=input.order,peek=g.forecast?.cards;
    if(!Array.isArray(order)||order.length!==peek.length||new Set(order).size!==peek.length||order.some(id=>!peek.includes(id)))throw new Error('Include each forecast card exactly once.');
    g.infectionDeck.splice(0,peek.length,...order);g.forecast=null;g.activity++;note(g,`${p.name} sets the infection forecast.`);return g;
  }
  if(['accept','decline','cancel-request'].includes(action.type)){
    const pending=g.pendingConsent;
    if(action.type==='accept'){
      const stored=pending.action,requester=g.players.find(p=>p.id===pending.requesterId);
      if(stored.type==='share-take'&&(p.city!==requester.city||!CITY[action.cardId]||!p.hand.includes(action.cardId)||(p.role!=='researcher'&&action.cardId!==p.city)))throw new Error('That card cannot be shared here.');
      g.pendingConsent=null;
      try{
        if(stored.type==='share-take'){
          if(g.players[g.actor].id!==requester.id||g.phase!=='actions')throw new Error('The turn has moved on.');
          p.hand.splice(p.hand.indexOf(action.cardId),1);requester.hand.push(action.cardId);
          spend(g,`${p.name} shares ${CITY[action.cardId].name} with ${requester.name}.`);checkLimit(g);g.activity++;
        }else act(g,pending.requesterId,stored,{...context,approvedBy:p.id});
      }catch(error){g.pendingConsent=pending;throw error;}
    }else{g.pendingConsent=null;g.activity++;note(g,'The request was cancelled.');}
    return g;
  }
  if(action.permissionFrom&&context.approvedBy!==action.permissionFrom){
    g.pendingConsent={requesterId:id,ownerId:action.permissionFrom,action:{...action}};g.activity++;
    note(g,`${p.name} requests ${g.players.find(p=>p.id===action.permissionFrom).name}'s agreement.`);return g;
  }
  if(action.type==='event'){
    eventCost(g,p,action.cardId);
    if(action.cardId==='airlift')g.players.find(p=>p.id===action.pawnId).city=action.city;
    if(action.cardId==='government-grant')buildStation(g,action);
    if(action.cardId==='one-quiet-night')g.quietNight=true;
    if(action.cardId==='resilient-population'){g.infectionDiscard.splice(g.infectionDiscard.indexOf(action.city),1);g.removedInfections.push(action.city);}
    if(action.cardId==='forecast')g.forecast={ownerId:id,cards:g.infectionDeck.slice(0,6)};
    medicCleanup(g);checkLimit(g);note(g,`${p.name} plays ${EVENTS[action.cardId].name}.`);
  }else if(action.type==='discard'){discard(g,p,action.cardId);checkLimit(g);}
  else if(action.type==='continue')step(g);
  else if(action.type==='end-turn'){g.actionsSkipped=g.actionsLeft;g.actionsLeft=0;g.phase='draw';}
  else{
    let description;
    if(['drive','direct-flight','charter-flight','shuttle-flight','dispatch','operations-flight'].includes(action.type)){
      if(action.cardId)discard(g,p,action.cardId);
      g.players.find(p=>p.id===action.pawnId).city=action.city;
      if(action.type==='operations-flight')g.operationsUsed=true;
      medicCleanup(g);description=`${g.players.find(p=>p.id===action.pawnId).name} travels to ${CITY[action.city].name}.`;
    }else if(action.type==='treat'){
      const amount=p.role==='medic'||g.cures[action.color]?g.cubes[p.city][action.color]:1;
      g.cubes[p.city][action.color]-=amount;g.supply[action.color]+=amount;description=`${p.name} treats ${action.color} in ${CITY[p.city].name}.`;
    }else if(action.type==='build'){if(action.cardId)discard(g,p,action.cardId);buildStation(g,action);description=`Research station built in ${CITY[p.city].name}.`;}
    else if(action.type==='cure'){
      action.cardIds.forEach(card=>discard(g,p,card));g.cures[action.color]=true;medicCleanup(g);description=`${p.name} discovers the ${action.color} cure!`;
    }else if(action.type==='share-give'){
      p.hand.splice(p.hand.indexOf(action.cardId),1);g.players.find(p=>p.id===action.playerId).hand.push(action.cardId);description=`${p.name} shares ${CITY[action.cardId].name}.`;
    }else if(action.type==='recover-event'){
      g.playerDiscard.splice(g.playerDiscard.indexOf(action.cardId),1);p.storedEvent=action.cardId;description=`${p.name} prepares ${EVENTS[action.cardId].name}.`;
    }
    spend(g,description);checkLimit(g);won(g);
  }
  g.activity++;return g;
}

export function turnClock(){return null;}
export function expireTurn(g){return g;}
export function gameView(g,id){
  const own=g.players.find(p=>p.id===id),pending=g.pendingConsent;
  const setup=presentationRemaining(g)?{
    steps:g.presentation.steps,scale:g.presentation.scale,speed:g.presentation.speed,paused:g.presentation.pausedAt!=null,
    elapsed:(g.presentation.pausedAt??Date.now())-g.presentation.started,pileSizes:g.setupPileSizes,
    ...(!firstPlayerRevealRemaining(g)?{startingCards:g.startingCards.map(id=>id?cardInfo(id):null)}:{})
  }:null;
  const phase=g.finished?g.finishedFrom:g.phase;
  const turnPhase=phase==='discard'?g.resumePhase:phase;
  return {id:g.id,activity:g.activity,options:g.options,setup,players:g.players.map(p=>({id:p.id,name:p.name,role:p.role,city:p.city,count:p.hand.length,storedEvent:p.storedEvent?cardInfo(p.storedEvent):null,...(g.options.openHands||p.id===id?{hand:p.hand.map(cardInfo)}:{})})),
    hand:own?own.hand.map(cardInfo):[],cubes:g.cubes,supply:g.supply,cures:g.cures,eradicated:Object.fromEntries(COLORS.map(c=>[c,eradicated(g,c)])),stations:g.stations,
    playerDeckCount:g.playerDeck.length,playerDiscard:g.playerDiscard.map(cardInfo),removedPlayerCards:g.removedPlayerCards.map(cardInfo),infectionDeckCount:g.infectionDeck.length,infectionDiscard:g.infectionDiscard.map(cardInfo),removedInfections:g.removedInfections,
    infectionRate:RATES[g.infectionRate],infectionRateIndex:g.infectionRate,outbreaks:g.outbreaks,quietNight:g.quietNight,epidemicsRemaining:g.epidemicsRemaining,infectionsRemaining:g.infectionsRemaining,
    actorId:g.players[g.actor].id,actionsLeft:g.actionsLeft,actionsTaken:4-g.actionsLeft-(g.actionsSkipped||0),turnActions:g.turnActions||[],cardsDrawn:g.cardsDrawn,turnPhase,phase:g.phase,turn:g.turn,finished:g.finished,won:g.won,reason:g.reason,log:g.log,
    overflowId:overflow(g)?.id||null,pendingConsent:pending?{requesterId:pending.requesterId,ownerId:pending.ownerId,type:pending.action.type,city:pending.action.city,card:pending.action.cardId?cardInfo(pending.action.cardId):null}:null,
    forecast:g.forecast?{ownerId:g.forecast.ownerId,...(g.forecast.ownerId===id?{cards:g.forecast.cards.map(cardInfo)}:{})}:null,legal:legalActions(g,id)};
}

function distances(from){const d={[from]:0},queue=[from];for(const id of queue)for(const next of CITY[id].neighbors)if(d[next]===undefined){d[next]=d[id]+1;queue.push(next);}return d;}
export function botAction(g,id=g.players[g.actor].id){
  const p=g.players.find(p=>p.id===id),actions=legalActions(g,id);
  if(g.forecast?.ownerId===id)return {type:'forecast-order',order:g.forecast.cards};
  const accept=actions.find(a=>a.type==='accept');if(accept)return accept;
  if(g.pendingConsent)return actions.find(a=>a.type==='decline')||actions[0];
  const cure=actions.find(a=>a.type==='cure');if(cure)return cure;
  const quiet=actions.find(a=>a.type==='event'&&a.cardId==='one-quiet-night');if(quiet&&g.phase==='infection'&&!g.infectionStarted&&!g.quietNight)return quiet;
  const discardCard=actions.filter(a=>a.type==='discard').sort((a,b)=>{
    const score=id=>{if(EVENTS[id])return 10;const color=CITY[id].color;return g.cures[color]?-1:p.hand.filter(c=>CITY[c]?.color===color).length;};return score(a.cardId)-score(b.cardId);
  })[0];if(discardCard)return discardCard;
  const proceed=actions.find(a=>a.type==='continue');if(proceed)return proceed;
  const treat=actions.filter(a=>a.type==='treat').sort((a,b)=>g.cubes[p.city][b.color]-g.cubes[p.city][a.color])[0];if(treat)return treat;
  const usefulShare=actions.find(a=>a.type==='share-give'&&g.players.find(p=>p.id===a.playerId).hand.filter(c=>CITY[c]?.color===CITY[a.cardId].color).length>=3);if(usefulShare)return usefulShare;
  const build=actions.find(a=>a.type==='build'&&g.stations.length<6);if(build&&p.role==='operations-expert')return build;
  const d=distances(p.city),target=DATA.cities.filter(c=>totalAt(g,c.id)>0).sort((a,b)=>(totalAt(g,b.id)*2-d[b.id])-(totalAt(g,a.id)*2-d[a.id]))[0];
  if(target){const to=distances(target.id),move=actions.filter(a=>a.type==='drive'&&a.pawnId===id).sort((a,b)=>to[a.city]-to[b.city])[0];if(move)return move;}
  return actions.find(a=>a.type==='end-turn')||actions[0];
}
function totalAt(g,id){return COLORS.reduce((n,c)=>n+g.cubes[id][c],0);}
