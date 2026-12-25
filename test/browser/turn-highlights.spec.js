import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';

for(const gameId of ['love-letter','pandemic','drawing'])test(`${gameId} highlights players who can take their turn`,async({page})=>{
 const party=createPartyServer({botDelay:60000,timerScale:.1});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 try{
  await page.goto(`http://127.0.0.1:${party.http.address().port}/?game=${gameId}`);
  await page.getByRole('button',{name:'Host game',exact:true}).click();await page.locator('[data-action=bot]').first().click();
  await page.locator('[data-action=ready]').click();await page.locator('[data-action=start]').click();
  if(gameId==='love-letter')await expect.poll(()=>page.evaluate(()=>state.opening),{timeout:12000}).toBe(null);
  const code=await page.evaluate(()=>state.code),room=party.rooms.get(code),g=room.game;
  if(gameId==='drawing'){g.phase='text';g.ready=[];}else {g.actor=0;g.finished=false;if(gameId==='love-letter'){g.phase='play';g.presentation=null;g.pendingPlay=null;}else g.presentation=null;}
  g.activity++;await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await expect(page.locator('.dashboard-avatar-control')).toHaveAttribute('data-turn-active','');
  await expect(page.locator('.dashboard-avatar-control')).toHaveCSS('box-shadow',/rgb\(121, 216, 152\)/);
  if(gameId==='drawing')g.ready=[room.players[0].id];else g.actor=1;
  g.activity++;await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await expect(page.locator('.dashboard-avatar-control')).not.toHaveAttribute('data-turn-active','');
  const seat=page.locator(`[data-player-id="${room.players[1].id}"]`).first();await expect(seat).toHaveAttribute('data-turn-active','');
  await expect(seat.locator('.avatar').first()).toHaveCSS('box-shadow',/rgb\(121, 216, 152\)/);
 }finally{await page.goto('about:blank');await party.close();}
});
