import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
const c=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});
for(const game of ['Durak','Shithead'])test(`${game} animates plays, pickups and discards with sounds`,async({page})=>{
 const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
 try{
  await page.goto(`http://127.0.0.1:${party.http.address().port}`);await page.getByRole('button',{name:game,exact:true}).click();await page.getByRole('button',{name:'Host game',exact:true}).click();
  await page.locator('[data-action=bot]').first().click();await page.locator('[data-action=ready]').click();await page.locator('[data-action=start]').click();await expect(page.locator('.hand')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>state.opening),{timeout:12000}).toBe(null);
  const room=party.rooms.get(await page.evaluate(()=>state.code)),g=room.game,sh=game==='Shithead';
  if(game==='Durak')await expect(page.locator('.hand .playing-card:visible')).toHaveCount(6);
  await page.evaluate(()=>{window.feedback=[];const fly=flyTableCard,sound=cardSound;flyTableCard=(c,from,to,kind,...rest)=>{const flight=fly(c,from,to,kind,...rest);if(flight)feedback.push({kind,id:c?.id,from,to,faceUp:flight.node.classList.contains('playing-card')});return flight;};cardSound=kind=>{feedback.push({sound:kind});sound(kind);};});
  const publish=async()=>{g.activity++;await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));await expect.poll(()=>page.evaluate(()=>state.game.activity)).toBe(g.activity);await page.evaluate(()=>{clearCardFlights();feedback=[];});};
  g.players[0].hand=[c(8),c(10),c(12)];g.players[1].hand=[c(9),c(11)];g.actor=0;
  if(sh){g.pile=[];g.acePair=null;g.lastPlay=null;g.phase='play';}else Object.assign(g,{table:[],actor:0,attacker:0,defender:1,refillAttacker:0,phase:'attack',passed:[],attackers:[0],taking:false,limit:6});
  if(!sh){
   g.trump='spades';
   g.players[0].hand.push(c(6,'spades'));
   await page.evaluate(()=>{sortMode='suit';});
  }
  await publish();await page.evaluate(sh=>request('move',sh?{type:'play',cardIds:['clubs-8']}:{type:'attack',cardId:'clubs-8'}),sh);
  await expect.poll(()=>page.evaluate(()=>feedback.some(f=>f.kind==='play'&&f.id==='clubs-8'))).toBe(true);
  expect(await page.evaluate(()=>feedback.some(f=>f.sound==='play'))).toBe(true);
  if(!sh){
   expect(await page.locator('.flying-card[data-flight-kind="play"]').evaluate(node=>node.getAnimations()[0].effect.getTiming().duration)).toBe(1320);
   await page.getByRole('button',{name:'Sort cards: Suits'}).click();
   await expect(page.locator('.hand .playing-card').first()).toHaveAttribute('data-card','spades-6');
   expect(await page.locator('.hand .playing-card').evaluateAll(cards=>cards.some(card=>card.getAnimations().some(animation=>animation.effect.getTiming().duration===968)))).toBe(true);
  }
  if(sh)await expect.poll(()=>room.botFlightEndsAt-Date.now()).toBeLessThanOrEqual(0);
  // Make this client the receiver of the visible pile.
  if(sh){g.actor=0;}else {g.defender=0;g.actor=0;g.phase='defend';g.attacker=1;g.attackers=[1];}
  await publish();await page.evaluate(()=>request('move',{type:'take'}));
  await expect.poll(()=>room.pendingTake).toBe(null);
  if(!sh){g.actor=1;g.passed=[];await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));const {act}=await import('../../game.js');act(g,g.players[1].id,{type:'pass'});await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));}
  await expect.poll(()=>page.evaluate(()=>feedback.some(f=>f.kind==='collect'&&f.id==='clubs-8'))).toBe(true);
  expect(await page.evaluate(()=>feedback.some(f=>f.sound==='collect'))).toBe(true);
  if(!sh)expect(await page.evaluate(()=>feedback.find(f=>f.kind==='collect'&&f.id==='clubs-8')?.faceUp)).toBe(true);
  if(sh)await expect.poll(()=>room.botFlightEndsAt-Date.now()).toBeLessThanOrEqual(0);
  // Resolve a burn / successful defense into the discard pile.
  if(sh){g.actor=0;g.pile=[c(8)];g.players[0].hand=[c(10),c(12)];g.lastPlay=null;await publish();await page.evaluate(()=>request('move',{type:'play',cardIds:['clubs-10']}));}
  else {Object.assign(g,{actor:0,attacker:0,defender:1,refillAttacker:0,phase:'attack',table:[{attack:c(8),defense:c(9)}],passed:[],attackers:[0],taking:false,limit:6});await publish();await page.evaluate(()=>request('move',{type:'pass'}));}
  await expect.poll(()=>page.evaluate(()=>feedback.some(f=>f.kind==='discard'&&f.id==='clubs-8'))).toBe(true);
  expect(await page.evaluate(()=>feedback.some(f=>f.sound==='discard'))).toBe(true);
  await expect(page.locator('.discard-pile .pile-count')).not.toHaveText('0');
  await expect(page.locator('.flying-card')).toHaveCount(0);
  expect(await page.evaluate(()=>{const box=cardRect(app.querySelector('.discard-pile'));const flight=flyTableCard(null,box,box,'discard',0,null,opponentCardBack);const flipped=flight.node.hasAttribute('data-flip');flight.animation.cancel();return flipped;})).toBe(false);
 }finally{await page.goto('about:blank');await party.close();}
});
