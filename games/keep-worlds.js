import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { newGame, command, advanceFrame, expandMap } from './keep.js';
import { builderStart, maxBuilders } from '../public/keep/rules.js';

export function attachWorlds(io,directory=process.env.WILDKEEP_DIR||'wildkeep-saves'){
  const active=new Map(),catalog=new Map();
  const path=id=>join(directory,id+'.json');
  function index(world){
    const {id,name,members,game}=world;
    catalog.set(id,{id,name,members,wave:game.wave,phase:game.phase});
  }
  if(existsSync(directory)){
    for(const file of readdirSync(directory)){
      if(!/^[a-f0-9]{16}\.json$/.test(file))continue;
      try{index(JSON.parse(readFileSync(join(directory,file),'utf8')));}
      catch(error){console.error('Unable to read Siegefall save',file,error);}
    }
  }

  function save(session){
    const {world}=session;
    const file=path(world.id);
    try{
      mkdirSync(directory,{recursive:true});
      writeFileSync(file+'.tmp',JSON.stringify(world));
      renameSync(file+'.tmp',file);
      index(world);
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
  function publish(session,sounds=[],events=[]){
    const online=[...new Set(session.clients.values())];
    for(const [client,self] of session.clients){
      client.emit('world',{sounds,events,game:session.world.game,name:session.world.name,id:session.world.id,online,self});
    }
  }
  function leave(socket){
    const session=socket.data.session;
    if(!session)return;
    socket.data.session=null;
    session.clients.delete(socket);
    save(session);
    if(session.clients.size)return publish(session);
    clearInterval(session.timer);
    session.timer=null;
    if(!session.dirty)active.delete(session.world.id);
  }
  const channel=io.of('/wildkeep');
  channel.use((socket,next)=>{
    if(!/^[a-f0-9]{64}$/.test(String(socket.handshake.auth.member)))return next(new Error('Invalid player key.'));
    next();
  });
  channel.on('connection',socket=>{
    const member=String(socket.handshake.auth.member);
    socket.on('disconnect',()=>leave(socket));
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
            if(!name)throw new Error('Name your world.');
            world={id:randomBytes(8).toString('hex'),name,members:[],game:newGame()};
          }else{
            if(!catalog.has(data.id))throw new Error('Check your invitation code.');
            world=active.get(data.id)?.world||JSON.parse(readFileSync(path(data.id),'utf8'));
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
          socket.data.session=session;
          session.clients.set(socket,id);
          save(session);
          publish(session);
          if(!session.timer)session.timer=setInterval(()=>{
            const game=world.game;
            if(['lobby','lost','won'].includes(game.phase))return;
            if(game.phase==='prepare'&&!game.upgrade&&!game.buildings.some(b=>b.upgrade||b.training?.length)&&
              ![...game.builders,...game.workers??[]].some(unit=>unit.to||unit.gather||unit.job!=null))return;
            const previousTick=game.tick;
            const events=[];
            const sounds=advanceFrame(game,events);
            if(Math.floor(previousTick/50)!==Math.floor(game.tick/50)||['lost','won'].includes(game.phase)||
              events.some(event=>['checkpoint','upgradeComplete','trained','treeFall','delivery'].includes(event.type)))save(session);
            publish(session,sounds,events);
          },100).unref();
          return reply({id:world.id});
        }
        const session=socket.data.session;
        if(!session||session.world.id!==data.world)throw new Error('Rejoin the world.');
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
        save(session);
        if(['wave','jumpWave'].includes(data.op))events.push({type:'waveStart',wave:session.world.game.wave});
        publish(session,[],events);
        reply({});
      }catch(error){
        reply({error:error.code?'Unable to load the world.':error.message});
      }
    });
  });
}
