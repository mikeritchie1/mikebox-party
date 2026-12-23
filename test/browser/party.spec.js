import { test, expect } from '@playwright/test';
test.describe.configure({timeout:90000});
async function setSpectating(page,spectator) {
  const role=page.locator('[data-action=toggle-role]');const label=spectator?'Spectating':'Playing';
  if((await role.textContent()).trim()!==label) await role.click();
  await expect(role).toHaveText(label);
}

async function hostDurak(page) {
  await page.getByRole('button',{name:'Durak',exact:true}).click();
  await page.getByRole('button',{name:'Host game',exact:true}).click();
}
async function setJoinName(page, name) {
  await page.locator('#join-name').fill(name);
}

async function readyPlayer(page) {
  const ready=page.getByRole('button',{name:'Ready',exact:true});
  if(await ready.count()&&await ready.isEnabled()) {if(await ready.getAttribute('aria-pressed')!=='true') await ready.click();await expect(ready).toHaveAttribute('aria-pressed','true');}
}
async function startGame(host, others=[]) {
  for(const p of [host,...others]) await readyPlayer(p);
  await expect(host.getByRole('button',{name:'Play game',exact:true})).toBeEnabled();
  await host.getByRole('button',{name:'Play game',exact:true}).click();
  await host.waitForFunction(()=>state?.status==='playing'&&!state.game?.setupDeal,null,{timeout:60000});
}


async function checkPhoneLayout(phone) {
  await expect(phone.getByRole('button',{name:/Sort cards:/})).toBeVisible();
  await expect(phone.getByRole('button',{name:'Reactions',exact:true})).toBeVisible();
  const layout=await phone.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect();
    const hand=rect('.hand .playing-card');
    const actions=rect('.game-status');
    const deck=rect('.draw-pile');
    const discard=rect('.discard-pile');
    const label=rect('.trump-label');
    const visibleRank=[...document.querySelectorAll('.trump-under .card-corner')].some(c=>{
      const r=c.getBoundingClientRect();
      return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('.trump-under');
    });
    return {aboveHand:actions.bottom<=hand.top+1, pilesLeft:discard.bottom<deck.top && discard.right<innerWidth/2,
      trumpAbove:label.bottom<=deck.top+3, visibleRank, ownShown:!!document.querySelector(`[data-player-id="${state.selfId}"]`)};
  });
  expect(layout).toEqual({aboveHand:true,pilesLeft:true,trumpAbove:true,visibleRank:true,ownShown:false});
}


test('minimal library, spectator host, phone player, private board and hand toggle', async ({page,browser}) => {
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('#connection')).toContainText('LIVE');
  await expect(page.locator('.game-tile:not(:disabled)')).toHaveCount(6);
  await page.screenshot({path:'test-results/minimal-library.png'});
  await hostDurak(page);
  await setSpectating(page,true);
  await expect(page.locator('.room-code')).toBeVisible();
  const code=await page.locator('.room-code').innerText();
  await expect(page.locator('.seat')).toHaveCount(0);
  const context=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true});
  const phone=await context.newPage();
  try {
    await phone.goto(`/?room=${code}`);
    await setJoinName(phone,'Mike');
    await phone.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
    await expect(page.locator('.seat')).toHaveCount(1);
    await page.locator('[data-action=bot]').first().click();
    await page.reload();
    await expect(page.getByRole('button',{name:'Play game',exact:true})).toBeVisible();
    await startGame(page,[phone]);
    await expect(phone.locator('.hand .playing-card')).toHaveCount(6);
    await expect(page.locator('.hand')).toHaveCount(0);
    await expect(phone.locator('.opponent')).toHaveCount(1);
    await expect(phone.locator('.opponent-count')).toHaveText(/^\d+$/);
    const compact=await phone.evaluate(()=>{
      const identity=document.querySelector('.opponent-identity').getBoundingClientRect();
      const backs=document.querySelector('.opponent-cards').getBoundingClientRect();
      const count=document.querySelector('.opponent-count').getBoundingClientRect();
      return {below:backs.top>=identity.bottom,inside:count.left>=backs.left && count.right<=backs.right};
    });
    expect(compact).toEqual({below:true,inside:true});
    await expect(phone.locator('.draw-pile .pile-count')).toHaveText('26');
    await expect(phone.locator('.discard-pile .pile-count')).toHaveText('0');
    await expect(phone.locator('.trump-label')).not.toContainText('Trump');
    const arrowBefore=await phone.getByRole('button',{name:'Hide top bar'}).boundingBox();
    await phone.getByRole('button',{name:'Hide top bar'}).click();
    await expect.poll(()=>phone.locator('.site-header').evaluate(h=>h.getBoundingClientRect().height)).toBe(0);
    const arrowAfter=await phone.getByRole('button',{name:'Show top bar'}).boundingBox();
    expect(arrowAfter).toEqual(arrowBefore);
    expect(await phone.locator('.site-header').evaluate(h=>h.inert)).toBe(true);
    await phone.getByRole('button',{name:'Show top bar'}).click();
    await expect.poll(()=>phone.locator('.site-header').evaluate(h=>h.getBoundingClientRect().height)).toBe(44);

    await expect(phone.getByRole('button',{name:'Sort cards: Numbers'})).toBeVisible();
    expect(await phone.evaluate(()=>[...document.querySelectorAll('.hand .playing-card')].every(c=>c.classList.contains('trump-card') === c.dataset.card.startsWith(state.game.trump+'-')))).toBe(true);
    await expect(phone.locator('.trump-under .trump-card')).toHaveCSS('background-image', /linear-gradient/);
    const ranks=await phone.locator('.hand .playing-card').evaluateAll(cs=>cs.map(c=>Number(c.dataset.rank)));
    expect(ranks).toEqual([...ranks].sort((a,b)=>a-b));
    await phone.getByRole('button',{name:'Sort cards: Numbers'}).click();
    await expect(phone.getByRole('button',{name:'Sort cards: Suits'})).toBeVisible();
    expect(await phone.evaluate(()=>{const suits=[...document.querySelectorAll('.hand .playing-card')].map(c=>c.dataset.suit);const first=suits.indexOf(state.game.trump);return first===-1||suits.slice(first).every(s=>s===state.game.trump);})).toBe(true);
    expect(await phone.locator('.draw-pile>.card-back').evaluate(e=>getComputedStyle(e,'::after').display)).toBe('none');
    await phone.getByRole('button',{name:'Customization',exact:true}).click();
    await phone.getByRole('button',{name:'Durak skins',exact:true}).click();
    await expect(phone.getByRole('button',{name:'Gold',exact:true})).toBeVisible();
    await expect.poll(()=>phone.locator('.custom-skin-row').evaluate(e=>e.getBoundingClientRect().width)).toBeGreaterThan(300);
    expect(await phone.locator('.custom-skin-row').evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;})).toBe(true);
    await phone.getByRole('button',{name:'Gold',exact:true}).click();
    await expect(phone.locator('body')).toHaveAttribute('data-card-skin','gold');
    await phone.getByRole('button',{name:'Close customization',exact:true}).click();
    await phone.getByRole('button',{name:'Reactions',exact:true}).click();
    await expect(phone.locator('.emoji-picker button')).toHaveCount(10);
    await expect.poll(()=>phone.locator('.emoji-drawer').evaluate(e=>e.getBoundingClientRect().width)).toBeGreaterThan(400);
    await phone.getByRole('button',{name:'Close reactions'}).click();
    await expect(phone.locator('.emoji-picker')).toBeHidden();
    await expect.poll(()=>phone.locator('.emoji-drawer').evaluate(e=>Math.round(e.getBoundingClientRect().width))).toBe(52);
    await phone.getByRole('button',{name:'Reactions',exact:true}).click();
    await phone.getByRole('button',{name:'laugh',exact:true}).click();
    await expect(page.locator('.floating-reaction')).toBeVisible();
    await expect(phone.locator('.floating-reaction')).toBeVisible();
    expect(await phone.evaluate(()=>audioContext.state)).toBe('running');
    await phone.evaluate(()=>{window.cardSounds=0;const original=audioContext.createBuffer.bind(audioContext);audioContext.createBuffer=(...args)=>{window.cardSounds++;return original(...args);};});
    await expect.poll(()=>phone.evaluate(()=>state.game.legal.length)).toBeGreaterThan(0);
    if(await phone.locator('.hand .playable').count()) await phone.locator('.hand .playable').first().click();
    else await phone.getByRole('button',{name:'Take',exact:true}).click();
    await expect.poll(()=>phone.evaluate(()=>window.cardSounds)).toBeGreaterThan(0);


    await expect(page.locator('.opponent-count')).toHaveCount(2);
    await page.screenshot({path:'test-results/spectator-board.png',fullPage:true});
    await phone.setViewportSize({width:390,height:844});
    await expect(phone.locator('.brand')).toHaveText('Mikebox Party - Durak');
    expect(await phone.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(phone.locator('#app')).toBeVisible();
    await expect(phone.locator('.hand')).toBeVisible();
    expect(await phone.locator('.game-stage').evaluate(e=>e.offsetWidth>e.offsetHeight)).toBe(true);
    await phone.getByRole('button',{name:'Sort cards: Suits'}).click();
    await expect(phone.getByRole('button',{name:'Sort cards: Numbers'})).toBeVisible();
    await phone.getByRole('button',{name:'Reactions',exact:true}).click();
    await expect(phone.locator('.emoji-picker')).toBeVisible();
    await phone.getByRole('button',{name:'Close reactions'}).click();
    await phone.screenshot({path:'test-results/felt-phone-portrait.png',fullPage:true});
    await phone.setViewportSize({width:844,height:390});
    await expect.poll(()=>phone.evaluate(()=>document.documentElement.scrollHeight<=innerHeight)).toBe(true);
    await checkPhoneLayout(phone);
    await phone.screenshot({path:'test-results/felt-phone-landscape.png',fullPage:true});
    await phone.getByRole('button',{name:'Hand only',exact:true}).click();
    await expect(phone.locator('.game-table')).toBeHidden();
    await expect(phone.locator('.hand')).toBeVisible();
    await expect(phone.getByRole('button',{name:'Leave game'})).toBeVisible();
    expect(await phone.evaluate(()=>document.documentElement.scrollHeight <= innerHeight)).toBe(true);
    await phone.screenshot({path:'test-results/hand-only.png',fullPage:true});
    await phone.reload();
    await expect(phone.locator('.hand')).toBeVisible();
    await expect(phone.locator('.game-table')).toBeHidden();
    await phone.getByRole('button',{name:'Show table',exact:true}).click();
    await expect(phone.locator('.game-table')).toBeVisible();
    // An already-open tab picks up a new frontend revision and restores its seat.
    let updateSent=false;
    await phone.route('**/api/version', async route=>{
      if (!updateSent) { updateSent=true; await route.fulfill({json:{version:'new-test-revision'}}); }
      else await route.continue();
    });
    await Promise.all([
      phone.waitForEvent('framenavigated', {predicate:frame=>frame===phone.mainFrame()}),
      phone.evaluate(()=>checkForUpdates()),
    ]);
    await expect(phone.locator('.hand')).toBeVisible();
    await expect(phone.locator('.opponent')).toHaveCount(1);
    expect(errors).toEqual([]);
  } finally {await context.close();}
});

test('spectator joins a full room without using a seat',async({page,browser})=>{
  await page.goto('/');
  await expect(page.locator('#connection')).toContainText('LIVE');
  await hostDurak(page);
  const code=await page.locator('.room-code').innerText();
  for(let n=0;n<7;n++) await page.locator('[data-action=bot]').first().click();
  await expect(page.locator('.seat')).toHaveCount(8);
  await expect.poll(()=>page.locator('.seat .avatar').evaluateAll(as=>new Set(as.map(a=>getComputedStyle(a).backgroundColor)).size)).toBe(8);
  const context=await browser.newContext();const spectator=await context.newPage();
  try{
    await spectator.goto(`/?room=${code}`);
    await spectator.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
    await expect(spectator.locator('.seat')).toHaveCount(8);
    await startGame(page,[]);
    await expect(spectator.locator('.opponent')).toHaveCount(8);
    await expect(spectator.locator('.hand')).toHaveCount(0);
  }finally{await context.close();}
});


test('status identifies the defender, highlights player actions, and fullscreen toggles',async({page,browser})=>{
  await page.goto('/');
  await expect(page.locator('#connection')).toContainText('LIVE');
  await hostDurak(page);
  const code=await page.locator('.room-code').innerText();
  const context=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true});
  const guest=await context.newPage();
  try {
    await guest.goto(`/?room=${code}`);
    await setJoinName(guest,'Pixel');
    await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
    await expect(page.locator('.seat')).toHaveCount(2);
    await startGame(page,[guest]);
    await expect(guest.locator('.hand')).toBeVisible();
    const attacker=await page.evaluate(()=>state.game.legal.some(a=>a.type==='attack'))?page:guest;
    const defender=attacker===page?guest:page;
    await expect(attacker.locator('.game-status')).toHaveClass(/can-attack-action/);
    await expect(attacker.locator('.hand-section')).toHaveClass(/is-attacking/);
    await expect(defender.locator('.hand-section')).toHaveClass(/is-defending/);
    expect(await attacker.locator('.hand .playing-card').evaluateAll(cards=>cards.every(c=>getComputedStyle(c).boxShadow.includes('240, 125, 114')))).toBe(true);
    expect(await defender.locator('.hand .playing-card').evaluateAll(cards=>cards.every(c=>getComputedStyle(c).boxShadow.includes('121, 216, 152')))).toBe(true);
    await expect(attacker.locator('.opponent.is-defending .avatar')).toHaveCSS('box-shadow',/121, 216, 152/);
    await expect(defender.locator('.opponent.is-attacking .avatar')).toHaveCSS('box-shadow',/240, 125, 114/);
    await expect(attacker.locator('.game-status')).toContainText('You can attack');
    await attacker.locator('.hand .playable').first().click();
    await expect(defender.locator('.game-status')).toHaveText("You're being attacked");
    await expect(defender.locator('.game-status')).toHaveClass(/needs-defense-action/);
    await expect(attacker.locator('.game-status')).toContainText('is defending');
    const rail=await defender.locator('.game-actions .rail-button').evaluateAll(bs=>bs.map(b=>{const r=b.getBoundingClientRect();return {x:r.x,y:r.y,bottom:r.bottom};}));
    expect(rail.length).toBe(3);
    expect(await defender.locator('.game-actions .rail-button').evaluateAll(bs=>bs.map(b=>b.dataset.action))).toEqual(['sort','emoji-toggle','take']);
    await expect(defender.getByRole('button',{name:'Take',exact:true})).toHaveCSS('background-color','rgb(185, 65, 57)');
    expect(rail[2].bottom).toBeLessThanOrEqual(await defender.evaluate(()=>innerHeight));
    expect(rail[1].y).toBeGreaterThan(rail[0].y);
    expect(rail[2].y).toBeGreaterThan(rail[1].y);
    expect(await defender.locator('.game-actions').evaluate(e=>{const r=e.getBoundingClientRect();return Math.abs(r.top+r.height/2-innerHeight/2)})).toBeLessThan(2);
    const statusBox=await defender.locator('.game-status').boundingBox();
    const cardsBox=await defender.locator('.hand .playing-card').first().boundingBox();
    expect(statusBox.y+statusBox.height).toBeLessThanOrEqual(cardsBox.y);
    await page.getByRole('button',{name:'Fullscreen',exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>!!document.fullscreenElement)).toBe(true);
    await page.getByRole('button',{name:'Exit fullscreen',exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>!!document.fullscreenElement)).toBe(false);
    await defender.screenshot({path:'test-results/defending-status.png',fullPage:true});
    await defender.getByRole('button',{name:'Take',exact:true}).click();
    await expect(attacker.locator('.pass-button')).toHaveCSS('background-color','rgb(55, 134, 77)');
  } finally {await context.close();}
});


test('dashboard saves profiles, prefills names, rejects duplicates, and offers concise help', async({page,browser})=>{
  await page.goto('/');
  await expect(page.locator('.simple-home>button').first()).toHaveAccessibleName('Durak');
  await expect(page.locator('.join-tile')).toHaveCount(0);
  await page.getByRole('button',{name:'Change name',exact:true}).click();
  await page.locator('#profile-name').fill('Nova');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await page.getByRole('button',{name:'Choose avatar',exact:true}).click();
  await expect(page.locator('.dashboard-avatar-options button')).toHaveCount(11);
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.locator('.dashboard-avatar-options [data-avatar=robot]')).toHaveCount(0);
  await expect.poll(()=>page.locator('.dashboard-avatar-drawer').evaluate(e=>{const box=e.getBoundingClientRect(),last=e.querySelector('.dashboard-avatar-options button:last-child').getBoundingClientRect();return last.bottom<=box.bottom&&box.bottom<=innerHeight;})).toBe(true);
  await page.getByRole('button',{name:'Close avatar choices'}).click();
  await expect.poll(()=>page.locator('.dashboard-avatar-drawer').evaluate(e=>Math.round(e.getBoundingClientRect().height))).toBe(40);
  await page.getByRole('button',{name:'Choose avatar',exact:true}).click();
  await page.getByRole('button',{name:'cat',exact:true}).click();
  await page.reload();
  await expect(page.locator('.profile-name')).toHaveText('Nova');
  await expect(page.locator('.profile-avatar')).toHaveText(String.fromCodePoint(0x1f431));
  await hostDurak(page);
  await expect(page.locator('.room-code')).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
  const code=await page.locator('.room-code').innerText();
  const context=await browser.newContext();const guest=await context.newPage();
  try {
    await guest.goto(`/?room=${code}`);
    await setJoinName(guest,'NOVA');
    await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
    await expect(guest.locator('.form-error')).toContainText('already using this name');
    await expect(page.locator('.seat')).toHaveCount(1);
    await setJoinName(guest,'Sasha');
    await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
    await expect(page.locator('.seat')).toHaveCount(2);
    await expect(page.locator('body')).toHaveClass(/in-lobby/);
    await expect(page.locator('.lobby-decor')).toHaveCount(2);
    await expect(page.locator('.seat').first()).toHaveCSS('border-top-color','rgb(142, 171, 137)');
    await expect(page.locator('.empty-seat-slot').first()).toBeVisible();
    await page.screenshot({path:'test-results/durak-lobby-felt.png',fullPage:true});
    await startGame(page,[guest]);
    await expect(page.locator('.hand')).toBeVisible();
    expect(await page.locator('.game-header-controls').evaluate(e=>[...e.children].map(c=>c.classList.contains('customization-control')?'customization':c.classList.contains('spectator-control')?'spectators':c.dataset.action||'room'))).toEqual(['room','spectators','rules','hand-toggle','fullscreen','customization','leave']);
    await page.getByRole('button',{name:'How to play',exact:true}).click();
    await expect(page.locator('.quick-rules')).toContainText('25 seconds to defend; 15 to start or add an attack');
    await expect(page.locator('.help-profile')).toHaveCount(0);
    await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
    await page.getByRole('button',{name:'Change name',exact:true}).click();
    await page.locator('#profile-name').fill('Sasha');
    await page.getByRole('button',{name:'Save',exact:true}).click();
    await expect(page.locator('.form-error')).toContainText('already using this name');
    await page.locator('#profile-name').fill('Nova Two');
    await page.getByRole('button',{name:'Save',exact:true}).click();
    await expect(guest.locator('.opponent strong')).toHaveText('Nova Two');
  } finally {await context.close();}
});


test('lobby starts directly, readiness gates play, and members can switch spectator roles',async({page,browser})=>{
  await page.goto('/');
  await expect(page.locator('#connection')).toContainText('LIVE');
  let reloads=0;page.on('framenavigated',()=>reloads++);
  await page.locator('.brand').click();expect(reloads).toBe(0);
  await hostDurak(page);
  await expect(page.locator('.room-code')).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button',{name:'Ready',exact:true})).toHaveAttribute('aria-pressed','false');
  await expect(page.locator('.lobby-toolbar [data-action=leave]')).toHaveCount(0);
  const code=await page.locator('.room-code').innerText();
  const context=await browser.newContext();const guest=await context.newPage();
  try{
    await guest.goto(`/?room=${code}`);await setJoinName(guest,'Guest');
    await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
    await expect(guest.getByRole('button',{name:'Add bot'})).toHaveCount(0);
    await expect(guest.getByRole('button',{name:'Play game'})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Play game'})).toBeDisabled();
    await readyPlayer(page);await expect(page.getByRole('button',{name:'Play game'})).toBeDisabled();
    await readyPlayer(guest);await expect(page.getByRole('button',{name:'Play game'})).toBeEnabled();
    await setSpectating(guest,true);
    await expect(guest.getByRole('button',{name:'Ready',exact:true})).toBeDisabled();
    await expect(page.locator('.seat')).toHaveCount(1);
    await expect(page.getByRole('button',{name:'Play game'})).toBeDisabled();
    await setSpectating(guest,false);
    await expect(guest.getByRole('button',{name:'Ready',exact:true})).toHaveAttribute('aria-pressed','false');
    await readyPlayer(guest);await expect(page.getByRole('button',{name:'Play game'})).toBeEnabled();
    await setSpectating(page,true);
    await page.locator('[data-action=bot]').first().click();
    await expect(page.getByRole('button',{name:'Ready',exact:true})).toBeDisabled();
    await expect(page.getByRole('button',{name:'Play game'})).toBeEnabled();
    await page.reload();await expect(page.getByRole('button',{name:'Spectating',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Play game'})).toBeEnabled();
    await page.getByRole('button',{name:'Play game'}).click();
    await page.waitForFunction(()=>state?.status==='playing'&&!state.game?.setupDeal,null,{timeout:60000});
    await expect(guest.locator('.hand .playing-card')).toHaveCount(6);
    await expect(page.locator('.hand')).toHaveCount(0);
  }finally{await context.close();}
});


test('ten avatars remain selectable in a short phone viewport',async({page})=>{
  await page.setViewportSize({width:844,height:390});
  await page.goto('/');
  await page.getByRole('button',{name:'Choose avatar',exact:true}).click();
  await expect(page.locator('.dashboard-avatar-options button')).toHaveCount(11);
  await page.getByRole('button',{name:'unicorn',exact:true}).click();
  await expect(page.locator('.profile-avatar')).toHaveText(String.fromCodePoint(0x1f984));
  await page.getByRole('button',{name:'Close avatar choices'}).click();
  await expect(page.locator('.dashboard-avatar-options')).toBeHidden();
});


test('game room tiles join live rooms and lobby controls stay above the growing roster',async({page,browser})=>{
  await page.goto('/');await expect(page.locator('#connection')).toContainText('LIVE');
  await expect(page.locator('.join-tile')).toHaveCount(0);
  await hostDurak(page);const code=await page.locator('.room-code').innerText();
  const guestContext=await browser.newContext();const guest=await guestContext.newPage();
  const watchContext=await browser.newContext();const watch=await watchContext.newPage();
  try {
    await guest.goto('/');await guest.getByRole('button',{name:'Change name',exact:true}).click();
    await guest.locator('#profile-name').fill('Tile Guest');await guest.getByRole('button',{name:'Save',exact:true}).click();
    await guest.getByRole('button',{name:'Durak',exact:true}).click();
    await expect(guest.locator('.room-browser>button').first()).toHaveText('Host game');
    const room=guest.locator(`.room-tile[data-code="${code}"]`);await expect(room).toBeVisible();
    await guest.screenshot({path:'test-results/live-room-browser.png',fullPage:true});
    await room.click();await expect(guest.locator('.seat')).toHaveCount(2);
    await expect(guest.getByRole('dialog')).toBeHidden();
    const baseline=await page.locator('.lobby-controls').boundingBox();
    for(let n=0;n<2;n++){await page.locator('[data-action=bot]').first().click();await expect(page.locator('.seat')).toHaveCount(n+3);}
    const after=await page.locator('.lobby-controls').boundingBox();expect(after.y).toBe(baseline.y);
    const layout=await page.evaluate(()=>{
      const r=s=>document.querySelector(s).getBoundingClientRect();const title=r('.lobby-toolbar h1'),invite=r('.room-invite'),controls=r('.lobby-controls'),seats=r('.seats');
      return {right:invite.left>title.right,sameLine:invite.top<title.bottom&&invite.bottom>title.top,above:controls.bottom<seats.top,background:getComputedStyle(document.querySelector('.simple-lobby')).backgroundColor};
    });
    expect(layout).toEqual({right:true,sameLine:true,above:true,background:'rgba(0, 0, 0, 0)'});
    await page.setViewportSize({width:390,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:'test-results/lobby-phone-no-panel.png',fullPage:true});
    await page.setViewportSize({width:1280,height:720});await startGame(page,[guest]);
    await watch.goto('/');await watch.getByRole('button',{name:'Durak',exact:true}).click();
    await expect(watch.locator(`.room-tile[data-code="${code}"]`)).toContainText('In game');
    await watch.locator(`.room-tile[data-code="${code}"]`).click();
    await expect(watch.locator('.opponents .opponent')).toHaveCount(4);
    await expect(watch.locator('.hand')).toHaveCount(0);
  } finally {await guestContext.close();await watchContext.close();}
});


test('custom photos upload, persist, and sync to other viewers',async({page,browser})=>{
  await page.goto('/');await expect(page.locator('#connection')).toContainText('LIVE');
  const file=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=400;c.height=200;const x=c.getContext('2d');x.fillStyle='#d75d39';x.fillRect(0,0,400,200);x.fillStyle='#f3d877';x.fillRect(100,0,100,200);return c.toDataURL('image/png');});
  const buffer=Buffer.from(file.split(',')[1],'base64');
  await page.getByRole('button',{name:'Choose avatar',exact:true}).click();
  await expect(page.locator('.dashboard-avatar-options button').first()).toHaveAccessibleName('Use your own photo');
  await page.getByRole('button',{name:'Use your own photo'}).click();
  await expect(page.getByRole('button',{name:'Take photo',exact:true})).toBeVisible();
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name:'Choose file',exact:true}).click()]);
  await chooser.setFiles({name:'my-photo.png',mimeType:'image/png',buffer});
  await expect(page.locator('.profile-avatar img')).toBeVisible();
  expect(await page.locator('.profile-avatar img').evaluate(i=>[i.naturalWidth,i.naturalHeight])).toEqual([192,192]);
  const src=await page.locator('.profile-avatar img').getAttribute('src');expect(src.startsWith('data:image/jpeg;base64,')).toBe(true);
  await page.reload();await expect(page.locator('.profile-avatar img')).toHaveAttribute('src',src);
  await hostDurak(page);await expect(page.locator('.seat .avatar img')).toHaveAttribute('src',src);
  const code=await page.locator('.room-code').innerText();const context=await browser.newContext();const watcher=await context.newPage();
  try {
    await watcher.goto(`/?watch=${code}`);await expect(watcher.locator('.seat .avatar img')).toHaveAttribute('src',src);
    await page.getByRole('button',{name:'Choose avatar',exact:true}).click();await page.getByRole('button',{name:'fox',exact:true}).click();
    await expect(watcher.locator('.seat .avatar img')).toHaveCount(0);
  } finally {await context.close();}
});



test('green game tile and outlined host tile lead to a four-by-two lobby that fits landscape screens',async({browser})=>{
  const context=await browser.newContext({viewport:{width:1280,height:720},isMobile:true,hasTouch:true});
  const page=await context.newPage();
  try {
    await page.goto('/');await expect(page.locator('#connection')).toContainText('LIVE');
    await expect(page.locator('.durak-tile .game-cover')).toHaveAttribute('src','/images/games/durak.webp');
    await page.getByRole('button',{name:'Durak',exact:true}).click();
    await expect(page.getByRole('button',{name:'Host game',exact:true})).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
    await expect(page.getByRole('button',{name:'Host game',exact:true})).toHaveCSS('border-top-color','rgb(17, 17, 17)');
    await page.getByRole('button',{name:'Host game',exact:true}).click();
    for(let n=0;n<7;n++) {await page.locator('[data-action=bot]').first().click();await expect(page.locator('.seat')).toHaveCount(n+2);}
    for(const [width,height] of [[1280,720],[844,390],[667,375],[568,320]]) {
      await page.setViewportSize({width,height});
      const layout=await page.evaluate(()=>{
        const seats=[...document.querySelectorAll('.seat')].map(e=>e.getBoundingClientRect());
        return {columns:new Set(seats.map(r=>Math.round(r.left))).size,rows:new Set(seats.map(r=>Math.round(r.top))).size,
          bottom:Math.max(...seats.map(r=>r.bottom)),width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight};
      });
      expect(layout.columns).toBe(4);expect(layout.rows).toBe(2);
      expect(layout.bottom).toBeLessThanOrEqual(height);expect(layout.height).toBeLessThanOrEqual(height);expect(layout.width).toBeLessThanOrEqual(width);
      await page.screenshot({path:`test-results/lobby-fit-${width}x${height}.png`,fullPage:true});
    }
    await page.setViewportSize({width:390,height:844});
    await expect(page.locator('.lobby-decor').first()).toBeHidden();
  } finally {await context.close();}
});


test('leaving an invited room stays on the dashboard and Join shows two plain fields',async({page,browser})=>{
  await page.goto('/');await expect(page.locator('#connection')).toContainText('LIVE');await hostDurak(page);
  const code=await page.locator('.room-code').innerText();const context=await browser.newContext();const guest=await context.newPage();
  try {
    await guest.goto(`/?room=${code}`);
    await expect(guest.getByRole('textbox',{name:'Room code',exact:true})).toHaveValue(code);
    await expect(guest.getByRole('textbox',{name:'Player name',exact:true})).toHaveValue('Player');
    await expect(guest.locator('.join-profile-summary')).toHaveCount(0);
    await guest.getByRole('textbox',{name:'Player name',exact:true}).fill('Leaving Guest');
    await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
    await expect(guest.locator('.seat')).toHaveCount(2);
    await guest.getByRole('button',{name:'Leave',exact:true}).click();
    await guest.getByRole('button',{name:'Leave room',exact:true}).click();
    await expect(guest.locator('.host-tile')).toBeVisible();
    await expect(guest.getByRole('dialog')).toBeHidden();
    await guest.evaluate(()=>render());
    await expect(guest.getByRole('dialog')).toBeHidden();
    await guest.getByRole('button',{name:'Join room',exact:true}).click();
    await expect(guest.getByRole('textbox',{name:'Room code',exact:true})).toHaveValue('');
    await expect(guest.getByRole('textbox',{name:'Player name',exact:true})).toHaveValue('Leaving Guest');
    await guest.getByRole('button',{name:'Close dialog'}).click();
    const back=guest.getByRole('button',{name:'Back to games'});
    await expect(back).toHaveCSS('border-top-width','2px');await expect(back).toHaveText('Back');
    await back.click();await expect(guest.locator('.game-tile:not(:disabled)')).toHaveCount(6);await expect(guest.locator('.host-tile')).toHaveCount(0);
  } finally {await context.close();}
});


test('felt room rosters and last-room priority survive leaving, reloading, and game state changes',async({page,browser})=>{
  test.setTimeout(45000);
  const aContext=await browser.newContext();const hostA=await aContext.newPage();
  const visitorContext=await browser.newContext();const visitor=await visitorContext.newPage();
  async function leave(p){await p.getByRole('button',{name:'Leave',exact:true}).or(p.getByRole('button',{name:'Leave game',exact:true})).first().click();await p.getByRole('button',{name:'Leave room',exact:true}).click();}
  try {
    await page.goto('/');await expect(page.locator('#connection')).toContainText('LIVE');await hostDurak(page);
    const codeB=await page.locator('.room-code').innerText();
    await hostA.goto('/');await expect(hostA.locator('#connection')).toContainText('LIVE');await hostDurak(hostA);
    const codeA=await hostA.locator('.room-code').innerText();
    for(let n=0;n<2;n++){await hostA.locator('[data-action=bot]').first().click();await expect(hostA.locator('.seat')).toHaveCount(n+2);}
    await visitor.goto('/');await visitor.getByRole('button',{name:'Change name',exact:true}).click();await visitor.locator('#profile-name').fill('Returning Guest');await visitor.getByRole('button',{name:'Save',exact:true}).click();
    await visitor.getByRole('button',{name:'Durak',exact:true}).click();
    const roomA=visitor.locator(`.room-tile[data-code="${codeA}"]`);await expect(roomA.locator('.room-player')).toHaveCount(3);
    await expect(roomA).toHaveCSS('background-color','rgb(33, 77, 64)');await expect(roomA).toContainText('In lobby');
    await expect(roomA).toContainText('Host: Player');await expect(roomA).toContainText('3/8 players');
    await expect(roomA.locator('.room-player-name')).toHaveText(['Player','Chip','Pixel']);
    await visitor.screenshot({path:'test-results/felt-room-rosters.png',fullPage:true});
    await roomA.click();await expect(visitor.locator('.seat')).toHaveCount(4);
    await expect(visitor.getByRole('button',{name:'Playing',exact:true})).toHaveCSS('background-color','rgb(40, 121, 70)');
    await setSpectating(visitor,true);await expect(visitor.getByRole('button',{name:'Spectating',exact:true})).toHaveCSS('background-color','rgb(217, 133, 53)');
    await setSpectating(visitor,false);
    const gray=await visitor.getByRole('button',{name:'Ready',exact:true}).evaluate(b=>getComputedStyle(b).backgroundColor);
    await expect(hostA.getByRole('button',{name:'Play game',exact:true})).toHaveCSS('background-color',gray);
    await leave(visitor);await expect(visitor.locator('.room-browser>button').nth(1)).toHaveAttribute('data-code',codeA);
    await expect(visitor.locator('.room-browser>button').nth(1).locator('.last-room-label')).toHaveText('Last joined');
    await visitor.reload();await expect(visitor.locator('.room-browser>button').nth(1)).toHaveAttribute('data-code',codeA);
    await visitor.locator(`.room-tile[data-code="${codeA}"]`).click();await startGame(hostA,[visitor]);
    await expect(visitor.locator('.hand')).toBeVisible();await leave(visitor);
    await expect(visitor.locator('.room-browser>button').nth(1)).toHaveAttribute('data-code',codeA);
    await expect(visitor.locator(`.room-tile[data-code="${codeA}"]`)).toContainText('In game');
    await visitor.reload();await expect(visitor.locator('.room-browser>button').nth(1)).toHaveAttribute('data-code',codeA);
    await leave(hostA);await expect(visitor.locator(`.room-tile[data-code="${codeA}"]`)).toHaveCount(0);
    await expect(visitor.locator(`.room-tile[data-code="${codeB}"]`)).toBeVisible();
    await visitor.reload();await expect(visitor.locator('.game-tile:not(:disabled)')).toHaveCount(6);
    for(let n=0;n<7;n++){await page.locator('[data-action=bot]').first().click();await expect(page.locator('.seat')).toHaveCount(n+2);}
    await visitor.getByRole('button',{name:'Durak',exact:true}).click();
    await expect(visitor.locator(`.room-tile[data-code="${codeB}"] .room-player`)).toHaveCount(8);
    const desktopTiles=await visitor.locator('.room-browser>button').evaluateAll(tiles=>tiles.map(t=>({w:t.offsetWidth,h:t.offsetHeight})));
    expect(desktopTiles.every(r=>Math.abs(r.w-r.h)<1&&Math.abs(r.w-desktopTiles[0].w)<1)).toBe(true);
    await visitor.setViewportSize({width:390,height:844});
    expect(await visitor.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(await visitor.locator('.room-browser').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length)).toBe(2);expect(await visitor.locator('.room-browser>button').evaluateAll(tiles=>tiles.every(t=>t.getBoundingClientRect().bottom<=innerHeight+1))).toBe(true);
    expect(await visitor.locator(`.room-tile[data-code="${codeB}"]`).evaluate(tile=>{const r=tile.getBoundingClientRect();return [...tile.querySelectorAll('.room-player,.room-tile-footer')].every(e=>{const c=e.getBoundingClientRect();return c.top>=r.top&&c.bottom<=r.bottom})})).toBe(true);
    await visitor.screenshot({path:'test-results/full-roster-room-phone.png',fullPage:true});
    await visitor.locator(`.room-tile[data-code="${codeB}"]`).click();
    await expect(visitor.getByRole('button',{name:'Spectating',exact:true})).toBeVisible();
    await leave(visitor);
    await expect(visitor.locator('.room-browser>button').nth(1)).toHaveAttribute('data-code',codeB);
    await expect(visitor.locator('.room-browser>button').nth(1).locator('.last-room-label')).toHaveText('Last joined');
    await visitor.reload();await expect(visitor.locator('.room-browser>button').nth(1)).toHaveAttribute('data-code',codeB);
    await expect(visitor.locator('.last-room-label')).toHaveText('Last joined');
    await visitor.screenshot({path:'test-results/last-joined-room-phone.png',fullPage:true});
  }finally{await Promise.all([aContext.close().catch(()=>{}),visitorContext.close().catch(()=>{})]);}
});


test('outside clicks close option bars while spectator bars stay open and show downward reactions',async({page,browser})=>{
  await page.goto('/');await expect(page.locator('#connection')).toContainText('LIVE');
  await page.getByRole('button',{name:'Choose avatar',exact:true}).click();
  await expect(page.getByRole('button',{name:'fox',exact:true})).toBeVisible();
  await page.locator('.brand').click();
  await expect(page.getByRole('button',{name:'fox',exact:true})).toBeHidden();
  await page.getByRole('button',{name:'Customization',exact:true}).click();
  await page.getByRole('button',{name:'Durak skins',exact:true}).click();
  await expect(page.getByRole('button',{name:'Gold',exact:true})).toBeVisible();
  await page.locator('.brand').click();
  await expect(page.getByRole('button',{name:'Gold',exact:true})).toBeHidden();
  await hostDurak(page);const code=await page.locator('.room-code').innerText();
  await expect(page.locator('.spectator-count')).toHaveText('0');
  const context=await browser.newContext();const spectator=await context.newPage();
  try {
    await spectator.goto(`/?watch=${code}`);await expect(spectator.locator('.room-code')).toHaveText(code);
    await expect(page.locator('.spectator-count')).toHaveText('1');
    const toggle=page.getByRole('button',{name:'Spectators',exact:true});
    await toggle.click();await expect(page.locator('.spectator-avatar')).toHaveCount(1);
    await expect.poll(()=>page.locator('.spectator-roster').evaluate(e=>e.getBoundingClientRect().width)).toBe(35);
    await page.locator('.lobby-toolbar h1').click();await expect(toggle).toHaveAttribute('aria-expanded','true');
    await page.locator('#option-private').check();await expect(page.locator('#option-public')).not.toBeChecked();
    await expect(spectator.locator('#option-private')).toBeChecked();
    expect(await page.request.get('/api/rooms').then(r=>r.json()).then(rs=>rs.some(r=>r.code===code))).toBe(false);
    await page.locator('[data-action=bot]').first().click();await startGame(page);
    await expect(spectator.getByRole('button',{name:'Reactions',exact:true})).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded','true');
    const roomX=await page.locator('.header-room').evaluate(e=>e.getBoundingClientRect().x);
    await toggle.click();await expect.poll(()=>page.locator('.spectator-roster').evaluate(e=>e.getBoundingClientRect().width)).toBe(0);
    expect(await page.locator('.header-room').evaluate(e=>e.getBoundingClientRect().x)).toBeGreaterThan(roomX+25);
    await spectator.getByRole('button',{name:'Reactions',exact:true}).click();await spectator.getByRole('button',{name:'clap',exact:true}).click();
    const bubble=page.locator('.spectator-reaction');await expect(bubble).toHaveCount(1);
    const collapsedTop=await toggle.evaluate(e=>e.getBoundingClientRect().bottom);
    expect(await bubble.evaluate(e=>parseFloat(e.style.top))).toBeGreaterThan(collapsedTop);
    await expect(bubble).toHaveCSS('animation-name','spectator-reaction');
    await expect(bubble).toHaveCount(0);
    await toggle.click();await expect.poll(()=>page.locator('.spectator-roster').evaluate(e=>e.getBoundingClientRect().width)).toBe(35);
    await expect(spectator.getByRole('button',{name:'Close reactions',exact:true})).toBeVisible();await spectator.getByRole('button',{name:'party',exact:true}).click();
    await expect(bubble).toHaveCount(1);
    expect(await bubble.evaluate(e=>parseFloat(e.style.left))).toBeCloseTo(await page.locator('.spectator-avatar').evaluate(e=>{const r=e.getBoundingClientRect();return r.left+r.width/2}),0);
    await page.getByRole('button',{name:'Reactions',exact:true}).click();
    await page.locator('.game-status').click();await expect(page.locator('.emoji-picker')).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded','true');
    const alignment=await page.evaluate(()=>{const a=document.querySelector('.trump-under').getBoundingClientRect(),b=document.querySelector('.draw-pile>.card-back').getBoundingClientRect();return Math.abs(a.top+a.height/2-b.top-b.height/2)});
    expect(alignment).toBeLessThan(2);
    await page.screenshot({path:'test-results/spectator-bar.png'});
  }finally{await context.close();}
});

test('fixed profile, empty slots, game options and six saved card skins',async({page})=>{
  await page.goto('/');await expect(page.locator('#connection')).toContainText('LIVE');
  await page.getByRole('button',{name:'Customization',exact:true}).click();
  await expect(page.getByRole('button',{name:'Durak skins',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Durak skins',exact:true}).click();
  await expect(page.getByRole('button',{name:'Classic red',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Close customization',exact:true}).click();
  await expect(page.getByRole('button',{name:'Classic red',exact:true})).toBeHidden();
  const original=await page.locator('.profile-avatar').boundingBox();
  await hostDurak(page);
  const lobbyAvatar=await page.locator('.profile-avatar').boundingBox();expect(lobbyAvatar.x).toBe(original.x);expect(lobbyAvatar.y).toBe(original.y);
  await expect(page.locator('.seats>*')).toHaveCount(8);await expect(page.locator('.empty-seat-slot')).toHaveCount(7);
  await expect(page.locator('.lobby-player-range')).toHaveText('2–8 players');await expect(page.locator('.minimum-players,.seats-heading')).toHaveCount(0);
  await expect(page.locator('.game-options>:first-child')).toHaveClass(/starting-hand/);
  expect(await page.locator('.attack-options').evaluate(e=>e.children[0].getBoundingClientRect().bottom<=e.children[1].getBoundingClientRect().top)).toBe(true);
  await expect(page.locator('#option-jokers')).toBeChecked();await expect(page.locator('#option-neighbors')).toBeChecked();
  expect(await page.locator('.room-invite').evaluate(e=>[...e.children].map(c=>c.classList.contains('room-code')?'code':c.tagName==='IMG'?'qr':'copy'))).toEqual(['code','copy','qr']);
  for(let n=0;n<7;n++){await page.locator('[data-action=bot]').first().click();await expect(page.locator('.seat')).toHaveCount(n+2);}
  await expect(page.locator('.minimum-players,.seats-heading')).toHaveCount(0);await expect(page.locator('.lobby-player-range')).toHaveText('2–8 players');
  await page.getByRole('button',{name:'Increase starting hand'}).click();
  await expect(page.locator('.starting-hand:not(.deck-options)')).toHaveClass(/invalid-deal/);await expect(page.getByRole('button',{name:'Play game'})).toBeDisabled();
  await expect(page.locator('.starting-hand:not(.deck-options)')).toHaveCSS('color','rgb(255, 133, 116)');
  await page.getByRole('button',{name:'Decrease starting hand'}).click();
  await expect(page.locator('.starting-hand:not(.deck-options)')).not.toHaveClass(/invalid-deal/);
  await page.locator('#option-everyone').check();await expect(page.locator('#option-neighbors')).not.toBeChecked();
  await page.locator('#option-neighbors').check();
  await page.screenshot({path:'test-results/lobby-options-slots.png',fullPage:true});
  await startGame(page,[]);await expect(page.locator('.hand')).toBeVisible();
  await expect(page.locator('.opponent .avatar').first()).toHaveCSS('width','56px');
  expect(await page.locator('.draw-pile>.card-back').evaluate(e=>e.getBoundingClientRect().width)).toBeGreaterThan(90);
  expect(await page.locator('.hand .playing-card').first().evaluate(e=>e.getBoundingClientRect().width)).toBeGreaterThanOrEqual(128);
  const inGame=await page.locator('.profile-avatar').boundingBox();expect(inGame.x).toBe(original.x);expect(inGame.y).toBe(original.y);
  expect(await page.locator('.site-header').evaluate(e=>e.lastElementChild.className)).toBe('dashboard-profile');
  await page.getByRole('button',{name:'Customization',exact:true}).click();await page.getByRole('button',{name:'Durak skins',exact:true}).click();await expect(page.locator('.skin-option')).toHaveCount(6);
  await expect.poll(()=>page.locator('.custom-skin-row').evaluate(e=>e.getBoundingClientRect().width)).toBe(324);
  await page.screenshot({path:'test-results/customization-open.png',fullPage:true});
  await page.getByRole('button',{name:'Emerald',exact:true}).click();
  await expect(page.locator('body')).toHaveAttribute('data-card-skin','emerald');
  await expect(page.locator('.draw-pile>.card-back')).toHaveCSS('background-color','rgb(18, 101, 82)');
  await expect(page.locator('.opponent-cards i').first()).toHaveCSS('background-color','rgb(18, 101, 82)');
  await page.reload();await expect(page.locator('.hand')).toBeVisible();await expect(page.locator('body')).toHaveAttribute('data-card-skin','emerald');
  await page.screenshot({path:'test-results/game-skin-profile.png',fullPage:true});
});

