import {seatBots} from './keep-bots.js';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { newGame, command, advanceFrame, expandMap, configureWaveGates } from './keep.js';
import { blinkRemaining, builderStart, maxBuilders } from '../public/keep/rules.js';

export function attachWorlds(io,directory=process.env.WILDKEEP_DIR||'wildkeep-saves',onActivity=()=>{}){
  const active=new Map(),catalog=new Map(),launching=new Map(),reconnects=new Map();
  const path=id=>join(directory,id+'.json');
  const nameKey=name=>name.normalize('NFKC').trim().toLowerCase();
  function index(world){
    const {id,name,members,game}=world;
    const sites=game.buildings.filter(b=>b.type!=='mine').map(({x,y,type})=>({x,y,type}));
    catalog.set(id,{id,name,members,owner:world.owner??members[0],wave:game.wave,sites});
  }
  if(existsSync(directory)){
    for(const file of readdirSync(directory)){
      if(!/^[a-f0-9]{16}\.json$/.test(file))continue;
      try{index(JSON.parse(readFileSync(join(directory,file),'utf8')));}
      catch(error){console.error('Unable to read Siegefall save',file,error);}
    }
  }

  function writeWorld(world){
    const file=path(world.id);
    mkdirSync(directory,{recursive:true});
    writeFileSync(file+'.tmp',JSON.stringify(world));
    renameSync(file+'.tmp',file);
    index(world);
  }
  function newWorld(name,member,managed){
    name=String(name??'').trim().slice(0,32);
    if(!name)throw new Error('Name your world.');
    if([...catalog.values()].some(world=>nameKey(world.name)===nameKey(name)))throw new Error('A world with that name already exists.');
    return {id:randomBytes(8).toString('hex'),name,owner:member,members:[],game:newGame(),managed};
  }
  function save(session){
    const {world}=session;
    try{
      writeWorld(world);
      session.dirty=false;
      clearTimeout(session.retry);
      session.retry=null;
    }catch(error){
      console.error('Siegefall save failed',error);
      session.dirty=true;
      for(const socket of session.clients.keys())socket.emit('notice','Save failed. Retrying…');
      if(!session.retry)session.retry=setTimeout(()=>{
        session.retry=null;
        save(session);
        if(!session.dirty&&!session.clients.size)active.delete(world.id);
      },3000).unref();
    }
  }
  const privateEvents=new Set(['buildComplete','upgradeComplete','trained','goldReceived']);
  function publish(session,sounds=[],events=[]){
    const online=[...new Set(session.clients.values()),...session.world.game.builders.filter(b=>b.bot).map(b=>b.id)];
    for(const [client,self] of session.clients){
      const visibleEvents=events.filter(event=>!privateEvents.has(event.type)||event.recipient===self);
      client.emit('world',{sounds,events:visibleEvents,game:session.world.game,name:session.world.name,id:session.world.id,
        managed:session.world.managed===true,online,self});
    }
  }
  function updateStandaloneGates(session){
    if(!session.world.managed&&session.clients.size){
      const slots=[...new Set(session.clients.values())].sort((a,b)=>a-b);
      configureWaveGates(session.world.game,slots,Object.fromEntries(slots.map(id=>[id,id])));
    }
  }
  function leave(socket,disconnected=false){
    const session=socket.data.session;
    if(!session)return;
    const member=session.world.members[session.clients.get(socket)];
    if(disconnected&&session.world.managed){
      const key=session.world.id+member;
      const expires=Date.now()+45000;
      reconnects.set(key,expires);
      setTimeout(()=>{if(reconnects.get(key)===expires)reconnects.delete(key);},45000).unref();
    }
    socket.data.session=null;
    session.clients.delete(socket);
    updateStandaloneGates(session);
    save(session);
    if(session.clients.size)return publish(session);
    clearInterval(session.timer);
    session.timer=null;
    if(!session.dirty)active.delete(session.world.id);
    launching.delete(session.world.id);
    onActivity();
  }
  const isPlaying=(id,roomCode)=>{
    const session=active.get(id),launch=launching.get(id);
    return Boolean(session&&(!roomCode||session.world.lobbyCode===roomCode)||
      launch&&launch.expires>Date.now()&&(!roomCode||launch.roomCode===roomCode));
  };
  function enroll(id,players,{hostMember,roomCode}={}){
    const entry=catalog.get(id);
    if(!entry||hostMember&&!entry.members.includes(hostMember))throw new Error('Choose one of your worlds.');
    if(isPlaying(id))throw new Error('That world already has a game in progress.');
    const world=JSON.parse(readFileSync(path(id),'utf8'));
    expandMap(world.game);
    const humans=players.filter(p=>!p.bot);
    const newcomers=humans.filter(player=>!world.members.includes(player.member));
    if(world.members.length+newcomers.length>maxBuilders)throw new Error('That world can have at most eight members.');
    for(const player of newcomers){
      const id=world.members.push(player.member)-1;
      world.game.builders.push({id,name:player.name,...builderStart(player.slot),pendingSpawn:true});
    }
    if(roomCode){
      for(const player of humans){
        const builder=world.game.builders.find(b=>b.id===world.members.indexOf(player.member));
        builder.lane=player.slot%4;
        builder.spawnSlot=player.slot;
        if(builder.pendingSpawn||world.game.phase==='lobby')Object.assign(builder,builderStart(player.slot));
        delete builder.pendingSpawn;
      }
      seatBots(world.game,players);
      configureWaveGates(world.game,players.map(player=>player.slot),Object.fromEntries(
        players.map(player=>[player.slot,player.bot?8+player.slot:world.members.indexOf(player.member)])));
      world.managed=true;
      world.lobbyCode=roomCode;
      if(world.game.phase==='lobby')command(world.game,world.members.indexOf(hostMember),{op:'start'});
    }
    writeWorld(world);
    if(roomCode){
      const launch={roomCode,expires:Date.now()+45000};
      launching.set(id,launch);
      const timer=setTimeout(()=>{
        if(launching.get(id)===launch){
          launching.delete(id);
          onActivity();
        }
      },45000);
      timer.unref();
    }
  }
  const channel=io.of('/wildkeep');
  channel.use((socket,next)=>{
    if(!/^[a-f0-9]{64}$/.test(String(socket.handshake.auth.member)))return next(new Error('Invalid player key.'));
    next();
  });
  channel.on('connection',socket=>{
    const member=String(socket.handshake.auth.member);
    socket.on('disconnect',()=>leave(socket,true));
    socket.on('order',(data,reply)=>{
      if(typeof reply!=='function')return;
      try{
        if(data.op==='list'){
          const worlds=[];
          for(const entry of catalog.values()){
            if(!entry.members.includes(member))continue;
            const session=active.get(entry.id);
            worlds.push({id:entry.id,name:entry.name,wave:session?.world.game.wave??entry.wave,
              online:new Set(session?.clients.values()).size});
          }
          return reply({worlds});
        }
        if(data.op==='leave'){
          leave(socket);
          return reply({});
        }
        if(data.op==='create'||data.op==='join'){
          const name=String(data.name||'').trim().slice(0,32);
          const player=String(data.player||'').trim().slice(0,18);
          if(!player)throw new Error('Enter your player name.');
          let world;
          if(data.op==='create'){
            world=newWorld(name,member,false);
          }else{
            if(!catalog.has(data.id))throw new Error('Check your invitation code.');
            world=active.get(data.id)?.world||JSON.parse(readFileSync(path(data.id),'utf8'));
            const canReconnect=(reconnects.get(world.id+member)??0)>Date.now();
            if(world.managed&&(!world.members.includes(member)||world.game.phase==='lobby'||!isPlaying(world.id)&&!canReconnect)){
              throw new Error('Join a Siegefall lobby to enter this world.');
            }
            expandMap(world.game);
          }
          let id=world.members.indexOf(member);
          if(id===-1){
            if(world.members.length>=maxBuilders)throw new Error('This world has eight builders already.');
            id=world.members.push(member)-1;
            world.game.builders.push({id,name:player,...builderStart(id)});
          }
          if(socket.data.session?.world!==world)leave(socket);
          const session=active.get(world.id)||{world,clients:new Map()};
          active.set(world.id,session);
          launching.delete(world.id);
          socket.data.session=session;
          session.clients.set(socket,id);
          updateStandaloneGates(session);
          reconnects.delete(world.id+member);
          const goldMessages=Object.values(world.goldInbox?.[id]??{});
          if(goldMessages.length)delete world.goldInbox[id];
          save(session);
          publish(session,[],goldMessages);
          onActivity();
          if(!session.timer)session.timer=setInterval(()=>{
            const game=world.game;
            if(['lobby','lost','won'].includes(game.phase))return;
            if(game.phase==='prepare'&&!game.builders.some(b=>b.bot&&!b.waiting)&&!game.upgrade&&!game.buildings.some(b=>b.upgrade||b.training?.length)&&
              ![...game.builders,...game.workers??[]].some(unit=>unit.to||unit.gather||unit.job!=null||blinkRemaining(unit,game)))return;
            const previousTick=game.tick;
            const events=[];
            const sounds=advanceFrame(game,events);
            const completed=game.completed?.length;
            if(completed){
              (world.reports??=[]).push(...game.completed);
              delete game.completed;
            }
            if(completed||Math.floor(previousTick/50)!==Math.floor(game.tick/50)||['lost','won'].includes(game.phase)||
              events.some(event=>['checkpoint','upgradeComplete','buildComplete','trained','treeFall','delivery'].includes(event.type)))save(session);
            publish(session,sounds,events);
          },100).unref();
          return reply({id:world.id});
        }
        const session=socket.data.session;
        if(!session||session.world.id!==data.world)throw new Error('Rejoin the world.');
        if(data.op==='report'){
          const {id,name,reports=[]}=session.world;
          return reply({id,name,reports});
        }
        if(data.op==='invite'){
          const target=[...io.sockets.sockets.values()].find(peer=>
            peer.connected&&peer.presenceProfile&&peer.presenceId===data.id);
          if(!target)throw new Error('This player is no longer online.');
          if(target.handshake.auth.wildkeepMember===member)throw new Error('Choose another player.');
          const {world}=session;
          if(world.members.length>=maxBuilders&&!world.members.includes(target.handshake.auth.wildkeepMember)){
            throw new Error('This world has eight builders already.');
          }
          const sender=world.game.builders.find(builder=>builder.id===session.clients.get(socket));
          target.emit('room-invitation',{gameId:'siegefall',worldId:world.id,worldName:world.name,name:sender.name});
          return reply({});
        }
        const events=[];
        command(session.world.game,session.clients.get(socket),data,events);
        const [gift]=events;
        if(gift?.type==='goldReceived'){
          if(![...session.clients.values()].includes(gift.recipient)){
            const inbox=((session.world.goldInbox??={})[gift.recipient]??={});
            gift.amount+=inbox[gift.sender]?.amount??0;
            inbox[gift.sender]=gift;
            events.pop();
          }
        }
        save(session);
        if(['wave','jumpWave'].includes(data.op))events.push({type:'waveStart',wave:session.world.game.wave});
        publish(session,[],events);
        reply({});
      }catch(error){
        reply({error:error.code?'Unable to load the world.':error.message});
      }
    });
  });
  return {
    isPlaying,enroll,preview:id=>catalog.get(id)?.sites??[],
    list:member=>[...catalog.values()].filter(world=>world.members.includes(member)).map(world=>({
      id:world.id,name:world.name,wave:world.wave,owner:world.owner===member,playing:isPlaying(world.id)
    })),
    create(name,member,player){
      const world=newWorld(name,member,true);
      world.members.push(member);
      world.game.builders.push({id:0,name:player,...builderStart(0),pendingSpawn:true});
      writeWorld(world);
      return world.id;
    },
    remove(id,member){
      if(catalog.get(id)?.owner!==member)throw new Error('Only the world owner can delete it.');
      if(isPlaying(id))throw new Error('Close the running game before deleting this world.');
      unlinkSync(path(id));
      catalog.delete(id);
    }
  };
}
