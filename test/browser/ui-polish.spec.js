import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';

test('touch browsing preserves card order, never plays on release, and controls cover the hand',async({browser})=>{
  const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
  const context=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,isMobile:true});const p=await context.newPage();
  try{
    await p.goto(`http://127.0.0.1:${party.http.address().port}`);await p.getByRole('button',{name:'Durak',exact:true}).click();await p.getByRole('button',{name:'Host game',exact:true}).click();
    await p.evaluate(()=>{const original=cardSound;window.dealtSounds=0;cardSound=kind=>{if(kind==='deal')window.dealtSounds++;original(kind);};});
    await p.locator('[data-action=bot]').first().click();await p.locator('[data-action=ready]').click();await p.locator('[data-action=start]').click();
    await expect(p.locator('.hand .playing-card')).toHaveCount(6);
    await expect.poll(()=>p.evaluate(()=>window.dealtSounds)).toBeGreaterThan(0);
    const code=await p.evaluate(()=>state.code),g=party.rooms.get(code).game;
    // Exercise a crowded hand without waiting for a full game of pickups.
    g.players[0].hand.push(...g.deck.splice(0,18));g.activity++;
    await p.evaluate(()=>request('update-profile',{name:'Player',avatar:'fox'}));
    await expect(p.locator('.hand .playing-card')).toHaveCount(24);
    const original=await p.locator('.hand .playing-card').count();
    const cdp=await context.newCDPSession(p);
    const points=await p.locator('.hand .playing-card').evaluateAll(cards=>[cards[4],cards[14]].map(c=>{const r=c.getBoundingClientRect();return{x:r.left+2,y:r.top+r.height*.4};}));
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...points[0],id:1}]});
    await expect(p.locator('.hand-preview')).toHaveCount(1);
    const first=await p.locator('.hand-preview').getAttribute('data-card');
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...points[1],id:1}]});
    await expect(p.locator('.hand-preview')).not.toHaveAttribute('data-card',first);
    const layers=await p.locator('.hand .playing-card').evaluateAll(cards=>cards.map(c=>+getComputedStyle(c).zIndex));
    expect(layers.every((n,i)=>i===0||n>layers[i-1])).toBe(true);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await expect(p.locator('.hand-preview')).toHaveCount(0);await expect(p.locator('.hand .playing-card')).toHaveCount(original);
    const controlOnTop=await p.locator('[data-action=emoji-toggle]').evaluate(button=>{
      const b=button.getBoundingClientRect(),hand=document.querySelector('.hand-section');
      const cover=document.createElement('div');cover.className='playing-card';Object.assign(cover.style,{position:'fixed',left:b.left+'px',top:b.top+'px',width:b.width+'px',height:b.height+'px',zIndex:'9999'});hand.append(cover);
      const top=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)?.closest('button')===button;cover.remove();return top;
    });expect(controlOnTop).toBe(true);
    const railFits=await p.evaluate(()=>{
      const rail=document.querySelector('.card-action-rail'),actions=rail.querySelector('.turn-actions');
      while(rail.querySelectorAll('button.rail-button').length<5){const button=document.createElement('button');button.className='rail-button';actions.append(button);}
      const buttons=[...rail.querySelectorAll('button.rail-button')].map(node=>node.getBoundingClientRect());
      const cards=[...document.querySelectorAll('.hand .playing-card:not([hidden])')].map(node=>node.getBoundingClientRect());
      return buttons.every(b=>b.top>=0&&b.bottom<=innerHeight&&b.left>=0&&b.right<=innerWidth&&cards.every(c=>b.right<=c.left||b.left>=c.right||b.bottom<=c.top||b.top>=c.bottom));
    });expect(railFits).toBe(true);
    const order=await p.locator('.game-header-controls>[data-action]').evaluateAll(nodes=>nodes.map(n=>n.dataset.action));expect(order).toEqual(['rules','hand-toggle','fullscreen','leave']);
    await expect(p.locator('[data-action=leave]')).toHaveCSS('background-color','rgb(168, 61, 64)');
    await p.screenshot({path:'test-results/ui-polish-phone-hand.png'});
  }finally{await context.close();await party.close();}
});

test('drawing keeps dashboard colors, shared header alignment, readable seats, reactions and size cursors',async({page})=>{
  await page.goto('/');const home=await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundImage);
  await page.getByRole('button',{name:'Drawing Game',exact:true}).click();await expect(page.locator('body')).not.toHaveClass(/drawing-theme/);
  expect(await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundImage)).toBe(home);
  await page.getByRole('button',{name:'Host game',exact:true}).click();await page.locator('[data-action=bot]').first().click();
  await expect(page.locator('.seat strong').first()).toHaveCSS('color','rgb(41, 36, 60)');
  await page.locator('[data-action=ready]').click();await page.locator('[data-action=start]').click();await page.locator('#drawing-phrase').fill('A flying cat');await page.locator('#drawing-ready').click();
  await page.locator('[data-turn]:enabled').click();
  await expect(page.locator('.drawing-canvas')).toBeVisible();await expect(page.locator('.drawing-opponents .opponent')).toHaveCount(1);
  await expect(page.locator('.drawing-opponents .avatar').first()).toBeVisible();await expect(page.locator('.drawing-opponents .opponent').first()).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  const header=await page.evaluate(()=>{const a=document.querySelector('.game-header-controls').getBoundingClientRect(),b=document.querySelector('.dashboard-profile').getBoundingClientRect();return{sameRow:Math.abs(a.top-b.top)<10,right:b.right<=innerWidth&&b.right>innerWidth-40};});expect(header).toEqual({sameRow:true,right:true});
  await page.getByRole('button',{name:'Draw mode',exact:true}).click();
  const canvas=await page.locator('canvas').boundingBox();await page.mouse.move(canvas.x+canvas.width*.45,canvas.y+canvas.height*.45);
  await expect(page.locator('.brush-cursor')).toBeVisible();const before=await page.locator('.brush-cursor').evaluate(e=>e.getBoundingClientRect().width);
  await page.getByRole('button',{name:'Large brush',exact:true}).click();await page.mouse.move(canvas.x+canvas.width*.45,canvas.y+canvas.height*.45);
  expect(await page.locator('.brush-cursor').evaluate(e=>e.getBoundingClientRect().width)).toBeGreaterThan(before);
  await page.getByRole('button',{name:'Move page',exact:true}).click();await expect(page.locator('canvas')).toHaveCSS('cursor','grab');
  await page.getByRole('button',{name:'Exit draw mode',exact:true}).click();
  await page.getByRole('button',{name:'Reactions',exact:true}).click();await page.getByRole('button',{name:'smile',exact:true}).click();await expect(page.locator('.floating-reaction')).toBeVisible();
  await page.getByRole('button',{name:'Customization',exact:true}).click();
  expect(await page.locator('.customization-games').evaluate(e=>getComputedStyle(e).backgroundColor)).toBe(await page.locator('.customization-toggle').evaluate(e=>getComputedStyle(e).backgroundColor));
  await page.screenshot({path:'test-results/ui-polish-drawing.png'});
  await page.setViewportSize({width:390,height:844});
  expect(await page.locator('.brand').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  await expect(page.locator('.drawing-opponents .avatar').first()).toBeVisible();
  await page.screenshot({path:'test-results/ui-polish-drawing-portrait.png'});
});
