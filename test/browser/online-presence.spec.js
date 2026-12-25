import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';

test('online players can be followed and invited from any room',async({browser})=>{
 const party=createPartyServer({botDelay:60000,timerScale:.1});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 const base=`http://127.0.0.1:${party.http.address().port}`,contexts=await Promise.all(['Alice','Bob','Cara'].map(async name=>{const context=await browser.newContext();await context.addInitScript(name=>localStorage.setItem('mikebox-profile',JSON.stringify({name,avatar:'fox'})),name);return context;}));
 const [alice,bob,cara]=await Promise.all(contexts.map(context=>context.newPage()));
 try{
  await Promise.all([alice,bob,cara].map(page=>page.goto(base)));
  await alice.getByRole('button',{name:'Online players',exact:true}).click();
  await expect(alice.locator('.online-roster [data-action=online-player]')).toHaveCount(2);
  await expect(alice.locator('.online-roster')).not.toContainText('Bob');
  await bob.getByRole('button',{name:'Durak',exact:true}).click();await bob.getByRole('button',{name:'Host game',exact:true}).click();
  await alice.getByRole('button',{name:'Bob',exact:true}).click();await expect(alice.getByRole('dialog')).toContainText('Bob');await alice.getByRole('dialog').getByRole('button',{name:'Join game'}).click();
  await expect(alice.locator('.simple-lobby')).toBeVisible();await expect(bob.locator('.seat strong').filter({hasText:'Alice'})).toHaveCount(1);
  await alice.getByRole('button',{name:'Add player',exact:true}).click();await expect(alice.getByRole('dialog')).toContainText('Cara');await expect(alice.getByRole('dialog')).not.toContainText('Bob');
  await alice.getByRole('button',{name:/Cara.*Invite/}).click();await expect(cara.locator('.invitation-notice')).toContainText('Alice');await cara.locator('.invitation-notice').click();await cara.getByRole('dialog').getByRole('button',{name:'Join game'}).click();
  await expect(cara.locator('.simple-lobby')).toBeVisible();await expect(bob.locator('.seat strong').filter({hasText:'Cara'})).toHaveCount(1);
  await bob.getByRole('button',{name:'Add player',exact:true}).click();await expect(bob.getByRole('dialog')).toContainText('No other players are online');await bob.getByRole('dialog').getByRole('button',{name:'Cancel'}).click();
  for(const player of [alice,bob,cara])await player.getByRole('button',{name:'Ready',exact:true}).click();
  await bob.getByRole('button',{name:'Play game',exact:true}).click();await expect(bob.locator('body')).toHaveClass(/in-game/);
  const daveContext=await browser.newContext();contexts.push(daveContext);await daveContext.addInitScript(()=>localStorage.setItem('mikebox-profile',JSON.stringify({name:'Dave',avatar:'cat'})));const dave=await daveContext.newPage();await dave.goto(base);
  await dave.getByRole('button',{name:'Online players',exact:true}).click();await dave.getByRole('button',{name:'Alice',exact:true}).click();await dave.getByRole('dialog').getByRole('button',{name:'Join game'}).click();
  await expect(dave.locator('body')).toHaveClass(/tv-mode/);await expect.poll(()=>dave.evaluate(()=>state.spectating)).toBe(true);

 }finally{for(const context of contexts)await context.close();await party.close();}
});

test('an invitation never moves someone out of another room until accepted',async({browser})=>{
 const party=createPartyServer({botDelay:60000});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 const base=`http://127.0.0.1:${party.http.address().port}`,contexts=[];
 try{
  for(const name of ['Inviter','Guest']){const context=await browser.newContext();await context.addInitScript(name=>localStorage.setItem('mikebox-profile',JSON.stringify({name,avatar:'cat'})),name);contexts.push(context);}
  const [host,guest]=await Promise.all(contexts.map(context=>context.newPage()));await Promise.all([host,guest].map(page=>page.goto(`${base}/?game=durak`)));
  await host.getByRole('button',{name:'Host game'}).click();await guest.getByRole('button',{name:'Host game'}).click();
  const original=await guest.locator('.room-code').first().innerText(),destination=await host.locator('.room-code').first().innerText();
  await host.getByRole('button',{name:'Add player'}).click();await host.getByRole('button',{name:/Guest.*Invite/}).click();
  await expect(guest.locator('.invitation-notice')).toBeVisible();await guest.locator('.invitation-notice').click();
  await expect(guest.getByRole('dialog')).toContainText('Joining will leave your current room');
  await guest.getByRole('dialog').getByRole('button',{name:'Cancel'}).click();await expect(guest.locator('.room-code').first()).toHaveText(original);
  await host.getByRole('button',{name:'Add player'}).click();await host.getByRole('button',{name:/Guest.*Invite/}).click();await guest.locator('.invitation-notice').click();await guest.getByRole('dialog').getByRole('button',{name:'Join game'}).click();
  await expect(guest.locator('.room-code').first()).toHaveText(destination);
  await guest.evaluate(()=>socket.disconnect());await guest.evaluate(()=>socket.connect());await expect.poll(()=>guest.evaluate(()=>state?.code)).toBe(destination);
 }finally{for(const context of contexts)await context.close();await party.close();}
});
