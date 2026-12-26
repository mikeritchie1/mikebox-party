import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
const card=(rank,suit)=>({id:`${suit}-${rank}`,rank,suit});
for(const game of ['durak','shithead'])test(`${game} plays selected cards by clicking the table`,async({page})=>{
 const party=createPartyServer({botDelay:60000,timerScale:.1});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 try{
  await page.goto(`http://127.0.0.1:${party.http.address().port}/?game=${game}`);await page.getByRole('button',{name:'Host game',exact:true}).click();
  await page.locator('[data-action=bot]').first().click();await page.locator('[data-action=ready]').click();await page.locator('[data-action=start]').click();await expect.poll(()=>page.evaluate(()=>state.opening)).toBe(null);
  const room=party.rooms.get(await page.evaluate(()=>state.code)),g=room.game;
  if(game==='durak'){
   Object.assign(g,{actor:0,attacker:1,defender:0,attackers:[1],phase:'defend',taking:false,passed:[],limit:6,trump:'spades',table:[{attack:card(6,'clubs'),defense:null},{attack:card(9,'hearts'),defense:null}]});
   g.players[0].hand=[card(7,'clubs'),card(10,'diamonds')];
  }else{
   Object.assign(g,{actor:0,phase:'play',pile:[card(6,'clubs')],acePair:null,lastPlay:null});
   g.players[0].hand=[card(8,'clubs'),card(8,'hearts'),card(10,'diamonds')];
  }
  g.activity++;await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  expect(await page.evaluate(()=>{const flight=flyTableCard({id:'probe',rank:8,suit:'clubs'},{x:0,y:0,w:800,h:100},{x:100,y:100,w:60,h:86},'collect');const width=flight.node.offsetWidth;flight.animation.cancel();return width;})).toBeLessThan(100);
  if(game==='durak'){
   await page.locator('.hand [data-card="clubs-7"]').click();
   await expect.poll(()=>room.cardSelections?.get(room.players[0].id)?.ids).toEqual(['clubs-7']);
   await expect(page.locator('[data-table-target="0"]')).toHaveClass(/legal-table-target/);
   await expect(page.locator('[data-table-target="1"]')).toHaveClass(/invalid-table-target/);
   await page.locator('[data-table-target="1"]').click();expect(g.table[1].defense).toBeNull();
   await page.locator('[data-table-target="0"]').click();await expect.poll(()=>g.table[0].defense?.id).toBe('clubs-7');
  }else{
   const previousPileTransform=await page.locator('.sh-pile-stack [data-visible-card="clubs-6"]').evaluate(node=>getComputedStyle(node).transform);
   await page.locator('.hand [data-card="clubs-8"]').click();await page.locator('.hand [data-card="hearts-8"]').click();
   await expect.poll(()=>room.cardSelections?.get(room.players[0].id)?.ids).toEqual(['clubs-8','hearts-8']);
   await page.evaluate(()=>{window.playDelays=[];window.playFrames=[];window.playStarts=[];const fly=flyTableCard;flyTableCard=(card,from,to,kind,...rest)=>{const flight=fly(card,from,to,kind,...rest);if(kind==='play'&&flight){window.playDelays.push(flight.animation.effect.getTiming().delay);window.playFrames.push(flight.animation.effect.getKeyframes().map(frame=>frame.transform));window.playStarts.push({opacity:getComputedStyle(flight.node).opacity,fill:flight.animation.effect.getTiming().fill});}return flight;};});
   await page.locator('.sh-pile-target').click();await expect.poll(()=>page.evaluate(()=>window.playDelays)).toEqual([0,260]);
   expect(await page.evaluate(()=>window.playStarts)).toEqual([{opacity:'1',fill:'both'},{opacity:'1',fill:'both'}]);
   expect(await page.evaluate(()=>window.playFrames.every(frames=>{const middle=new DOMMatrix(frames[1]),end=new DOMMatrix(frames[2]);return Math.abs(middle.a-end.a)<.001&&Math.abs(middle.d-end.d)<.001;}))).toBe(true);
   expect(await page.evaluate(()=>['clubs-8','hearts-8'].every((id,index)=>{const end=new DOMMatrix(window.playFrames[index][2]),target=new DOMMatrix(getComputedStyle(document.querySelector(`[data-visible-card="${id}"]`)).transform);return ['a','b','c','d'].every(key=>Math.abs(end[key]-target[key])<.001);}))).toBe(true);
   expect(await page.locator('.sh-pile-stack [data-visible-card="clubs-6"]').evaluate(node=>({angled:getComputedStyle(node).transform!=='none',reflow:node.getAnimations().some(a=>a.id==='card-reflow')}))).toEqual({angled:true,reflow:false});
   expect(await page.locator('.sh-pile-stack [data-visible-card="clubs-6"]').evaluate(node=>getComputedStyle(node).transform)).toBe(previousPileTransform);
   await expect.poll(()=>g.pile.map(card=>card.id)).toEqual(['clubs-6','clubs-8','hearts-8']);
  }
 }finally{await page.goto('about:blank');await party.close();}
});

test('Love Letter plays a selected card in the center and discards it after its effect',async({page})=>{
 const party=createPartyServer({botDelay:60000,timerScale:.1});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 try{
  await page.goto(`http://127.0.0.1:${party.http.address().port}/?game=love-letter`);await page.getByRole('button',{name:'Host game',exact:true}).click();
  await page.locator('[data-action=bot]').first().click();await page.locator('[data-action=ready]').click();await page.locator('[data-action=start]').click();await expect.poll(()=>page.evaluate(()=>state.opening)).toBe(null);
  const room=party.rooms.get(await page.evaluate(()=>state.code)),g=room.game;
  g.actor=0;g.phase='play';g.presentation=null;g.pendingPlay=null;g.players[0].hand=[{id:'ll-test-4',value:4,name:'Handmaid'},{id:'ll-test-8',value:8,name:'Princess'}];g.activity++;
  await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await page.evaluate(()=>{
   window.shieldSounds=[];
   const sound=cardSound;
   cardSound=kind=>{if(kind.startsWith('shield-'))window.shieldSounds.push(kind);sound(kind);};
  });
  await page.locator('.hand [data-card="ll-test-4"]').click();await expect.poll(()=>room.cardSelections?.get(room.players[0].id)?.ids).toEqual(['ll-test-4']);await page.getByRole('button',{name:'Play selected card in the center'}).click();
  await expect.poll(()=>g.pendingPlay?.card.id).toBe('ll-test-4');
  await expect.poll(()=>page.evaluate(()=>window.shieldSounds)).toEqual(['shield-on']);
  await expect.poll(()=>g.players[0].discards.some(c=>c.id==='ll-test-4')).toBe(true);
  g.players[0].protected=false;g.activity++;
  await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await expect.poll(()=>page.evaluate(()=>window.shieldSounds)).toEqual(['shield-on','shield-off']);
 }finally{await page.goto('about:blank');await party.close();}
});
