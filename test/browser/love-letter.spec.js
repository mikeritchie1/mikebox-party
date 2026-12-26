import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
import {CHARACTERS} from '../../games/love-letter.js';
let serial=0;
const card=value=>({id:`ll-browser-${serial++}`,value,name:CHARACTERS.find(c=>c.value===value).name});

test('classic Love Letter uses original cards, shared dimensions, private hands and mobile hand-only targeting',async({browser})=>{
 test.setTimeout(120000);
 const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
 const base=`http://127.0.0.1:${party.http.address().port}`,contexts=[await browser.newContext({viewport:{width:1440,height:900}}),await browser.newContext({viewport:{width:844,height:390},hasTouch:true,isMobile:true}),await browser.newContext()];
 const [host,guest,tv]=await Promise.all(contexts.map(c=>c.newPage())),errors=[];
 for(const p of [host,guest,tv])p.on('pageerror',e=>errors.push(e.message));
 try{
  await host.goto(base);await host.getByRole('button',{name:'Love Letter',exact:true}).click();await host.getByRole('button',{name:'Host game',exact:true}).click();
  await expect(host.locator('.ll-token-options output')).toHaveText('5');
  await expect(host.getByLabel('Turn duration',{exact:true})).toHaveText('30 seconds');
  await host.getByRole('button',{name:'Previous turn duration'}).click();await expect(host.getByLabel('Turn duration',{exact:true})).toHaveText('15 seconds');
  await host.getByRole('button',{name:'Decrease tokens to win'}).click();await expect(host.locator('.ll-token-options output')).toHaveText('3');await host.getByRole('button',{name:'Decrease tokens to win'}).click();await expect(host.locator('.ll-token-options output')).toHaveText('1');await expect(host.getByRole('button',{name:'Decrease tokens to win'})).toBeDisabled();
  for(const value of ['3','5','10']){await host.getByRole('button',{name:'Increase tokens to win'}).click();await expect(host.locator('.ll-token-options output')).toHaveText(value);}await expect(host.getByRole('button',{name:'Increase tokens to win'})).toBeDisabled();await host.getByRole('button',{name:'Decrease tokens to win'}).click();
  await expect(host.locator('.lobby-player-range')).toHaveText('2–4 players');await expect(host.locator('.ll-lobby-note,.seats-heading')).toHaveCount(0);const code=await host.locator('.room-code').innerText();
  await guest.goto(`${base}/?room=${code}`);await guest.locator('#join-name').fill('Guest');await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
  await expect(guest.getByRole('button',{name:'Decrease tokens to win'})).toBeDisabled();await expect(guest.getByRole('button',{name:'Increase tokens to win'})).toBeDisabled();
  await tv.goto(`${base}/?watch=${code}`);
  for(const p of [host,guest])await p.getByRole('button',{name:'Ready',exact:true}).click();await host.getByRole('button',{name:'Play game',exact:true}).click();
  await expect(host.locator('.ll-game')).toBeVisible();await expect(guest.locator('.ll-game')).toBeVisible();
  await host.getByRole('button',{name:'Pause game'}).click();
  await expect(guest.getByRole('dialog',{name:'Game Paused'})).toContainText('Waiting for host to resume');
  await expect(host.locator('dialog .pause-confirm')).toHaveClass(/leave-confirm/);
  await expect(host.locator('dialog [data-action="resume-game"]')).toHaveClass(/confirm-stay/);
  await expect(host.locator('dialog [data-action="pause-lobby"]')).toHaveClass(/confirm-lobby/);
  await expect(guest.getByRole('button',{name:'Resume'})).toHaveCount(0);
  await host.getByRole('button',{name:'Resume',exact:true}).click();await expect(guest.getByRole('dialog',{name:'Game Paused'})).toHaveCount(0);
  await expect(host.locator('.ll-game .avatar > .online')).toHaveCount(0);
  await expect(guest.locator('.ll-game .avatar > .online')).toHaveCount(0);
  await expect(tv.locator('.hand')).toHaveCount(0);expect(await tv.evaluate(()=>state.game.hand)).toEqual([]);
  expect(await guest.evaluate(()=>state.game.players.every(p=>!('hand'in p)&&!('revealedHand'in p)))).toBe(true);
  await expect(host.locator('.hand .ll-card-face').first()).toHaveCSS('background-image',/love-letter\/cards.jpg/);await expect(host.locator('.draw-pile>.card-back')).toHaveCSS('background-image',/love-letter\/back.jpg/);await expect(guest.locator('.opponent-cards i').first()).toHaveCSS('background-image',/love-letter\/back.jpg/);
  const dimensions=await host.locator('.hand .ll-card').first().evaluate(e=>({w:e.offsetWidth,h:e.offsetHeight,shared:parseFloat(getComputedStyle(document.body).getPropertyValue('--hand-card-w'))}));expect(Math.abs(dimensions.h/dimensions.w-1.43)).toBeLessThan(.03);
  const room=party.rooms.get(code),g=room.game;const publish=async()=>{g.presentation=null;g.activity++;await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));};
  g.actor=1;g.players[0].hand=[card(6)];g.players[1].hand=[card(2),card(8)];g.setAside=[];g.deck=[card(4),card(3),card(1)];await publish();
  await host.locator('.hand [aria-label="View King (6)"]').click();await expect(host.locator('.ll-preview')).toBeVisible();await expect(host.locator('[data-ll-discard]')).toHaveCount(0);await expect(host.locator('.ll-preview button')).toHaveCount(0);await host.keyboard.press('Escape');
  await guest.getByRole('button',{name:'Hand only',exact:true}).click();await expect(guest.locator('.game-table')).toBeHidden();await expect(guest.locator('.hand')).toBeVisible();
  const priest=guest.getByRole('button',{name:'View Priest (2)',exact:true});
  const handWidth=await priest.evaluate(c=>c.offsetWidth);
  await expect(priest).toHaveCSS('box-shadow',/rgb\(112, 221, 150\)/);
  await priest.click();
  const cardPreview=guest.locator('.ll-preview');
  const play=guest.locator('.game-actions').getByRole('button',{name:'Play',exact:true});
  await expect(play).toBeVisible();
  await expect(cardPreview.getByRole('button')).toHaveCount(0);
  await expect(cardPreview.getByRole('img')).toHaveCSS('animation-name','ll-preview-glow');
  await guest.emulateMedia({reducedMotion:'reduce'});
  await expect(cardPreview.getByRole('img')).toHaveCSS('animation-name','none');
  await expect(cardPreview.getByRole('img')).not.toHaveCSS('box-shadow','none');
  await guest.emulateMedia({reducedMotion:'no-preference'});
  await expect(guest.getByRole('dialog')).toHaveCount(0);
  await expect(priest).toHaveAttribute('aria-pressed','true');
  await expect(priest).toHaveCSS('translate','0px -10px');
  expect(await cardPreview.getByRole('img').evaluate(c=>c.offsetWidth)).toBeGreaterThan(handWidth);
  expect(g.pendingPlay).toBeNull();
  await expect(tv.locator('.ll-preview')).toHaveCount(0);
  await guest.locator('.game-status').click();
  await expect(cardPreview).toHaveCount(0);
  await expect(priest).toHaveAttribute('aria-pressed','false');
  expect(g.players[1].hand.map(c=>c.value)).toEqual([2,8]);
  await priest.click();await play.click();
  await Promise.all([
   expect(guest.locator('[data-flight-kind="reveal"]')).not.toHaveAttribute('data-flip','reveal'),
   expect(tv.locator('[data-flight-kind="reveal"] > .flight-flip-side.card-back')).toHaveCount(1),
  ]);
  await expect(tv.locator('.ll-play-scene[data-phase=reveal] [aria-label="Priest (2)"]')).toHaveCount(1);
  await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await expect(tv.locator('[data-flight-kind="reveal"]')).toHaveCount(1);
  await expect(tv.locator('.ll-preview')).toHaveCount(0);
  await expect(guest.locator('[data-player-choice]')).toHaveCount(1);
  await expect(guest.locator('.choice-heading')).toHaveText('Choose a player');
  const info=await guest.locator('.game-status').boundingBox(),held=await guest.locator('.hand .ll-card').boundingBox();
  const playedPriest=await guest.locator('.ll-played-cards .ll-card').boundingBox();
  expect(held.y-info.y-info.height).toBeGreaterThanOrEqual(0);
  expect(info.y-playedPriest.y-playedPriest.height).toBeLessThan(12);
  await guest.locator('[data-player-choice]').click();
  await expect(tv.locator('.game-status')).toContainText('Target:');
  const privatePreview=guest.locator('[data-effect="priest"]');
  await expect(privatePreview.getByRole('button',{name:'King (6)'})).toBeVisible();
  await expect.poll(()=>guest.locator('.ll-game').evaluate(board=>{
   const played=board.querySelector('.ll-played-cards .ll-card').getBoundingClientRect();
   const shown=board.querySelector('.ll-effect-card').getBoundingClientRect();
   return shown.left>played.right&&Math.abs(shown.top-played.top)<2;
  })).toBe(true);
  await expect(host.locator('[data-effect="priest"]')).toHaveCount(1);
  await expect(tv.locator('[data-effect="priest"] .card-back')).toBeVisible();
  await expect(tv.locator('[data-effect="priest"] .ll-card-face')).toHaveCount(0);
  expect(await privatePreview.locator('.ll-effect-card').evaluate(e=>{
   const frames=e.getAnimations()[0].effect.getKeyframes();
   return frames[0].transform===frames.at(-1).transform&&frames[1].transform!==frames[0].transform;
  })).toBe(true);
  await expect(guest.getByRole('button',{name:'Seen card',exact:true})).toHaveCount(0);
  await expect(privatePreview).toHaveCount(0,{timeout:8000});
  await publish();
  await expect(privatePreview).toHaveCount(0);
  expect(await guest.evaluate(()=>state.game.privateInfo)).toBeNull();
  expect(g.players[1].hand.map(c=>c.value)).toEqual([8]);expect(g.players[g.actor].hand).toHaveLength(2);
  await expect(host.locator('.ll-discards [aria-label="View Priest (2)"]')).toBeVisible();await host.locator('.ll-discards [aria-label="View Priest (2)"]').press('Enter');await expect(host.locator('.ll-preview').getByRole('img',{name:'Priest (2)'})).toBeVisible();await expect(host.locator('[data-ll-discard]')).toHaveCount(0);await host.keyboard.press('Escape');
  await guest.getByRole('button',{name:'Show table',exact:true}).click();await expect(guest.locator('.game-table')).toBeVisible();
  g.actor=1;g.players[1].hand=[card(5),card(4)];g.players[0].protected=true;await publish();
  await expect(host.getByRole('img',{name:'You are protected',exact:true})).toBeVisible();
  await expect(tv.locator('.ll-avatar-wrap').getByRole('img',{name:'Protected',exact:true})).toBeVisible();
  await guest.locator('.hand [aria-label="View Prince (5)"]').click();
  await play.click();
  await expect(guest.locator('[data-player-choice]')).toHaveCount(1);
  await expect(guest.locator('[data-player-choice]')).toHaveAccessibleName('Choose yourself');
  await guest.getByRole('button',{name:'Choose yourself',exact:true}).click();
  await expect(tv.locator('.game-status')).toContainText('Target: Guest');
  await expect(tv.locator('[data-flight-kind="effect-discard"]')).toHaveCount(1);
  await expect.poll(()=>g.pendingPlay).toBeNull();
  expect(g.players[1].discards.map(c=>c.value)).toContain(4);

  g.actor=1;g.players[1].hand=[card(1),card(8)];g.players[0].protected=true;g.deck=[card(3),card(4)];await publish();
  await guest.locator('.hand [aria-label="View Guard (1)"]').click();
  await play.click();
  await expect(tv.locator('.ll-avatar-wrap .ll-shield-burst')).toBeVisible();
  await expect(tv.locator('.ll-last-action')).toContainText('played Guard · Blocked by');
  await expect(host.getByRole('img',{name:'You are protected',exact:true})).toHaveCount(0);
  expect(g.players[0].out).toBe(false);

  g.actor=1;g.players[1].hand=[card(6),card(8)];g.players[0].hand=[card(2)];g.deck=[card(1),card(3)];await publish();
  await host.emulateMedia({reducedMotion:'reduce'});
  await guest.locator('.hand [aria-label="View King (6)"]').click();await play.click();
  await guest.locator('[data-player-choice]').click();
  await expect(tv.locator('[data-effect="king"] .card-back')).toHaveCount(2);
  await expect(tv.locator('[data-flight-kind="swap"].card-back')).toHaveCount(2);
  await expect(host.locator('.flying-card')).toHaveCount(0);
  await expect(guest.locator('.hand [aria-label="View Priest (2)"]')).toBeVisible();
  await host.emulateMedia({reducedMotion:'no-preference'});

  g.actor=1;g.players[1].hand=[card(1),card(8)];g.players[0].hand=[card(6)];await publish();
  await host.evaluate(()=>{
   window.knockoutEffects=[];
   const playSound=cardSound;
   cardSound=kind=>{knockoutEffects.push(kind);playSound(kind);};
  });
  await guest.locator('.hand [aria-label="View Guard (1)"]').click();
  await play.click();
  await guest.locator('[data-player-choice]').click();
  await guest.locator('[data-ll-guess="5"] .ll-card').click();
  await expect(tv.locator('.ll-guard-card .ll-verdict')).toHaveText('Wrong');
  await expect(tv.locator('.ll-guard-card > .card-back')).toBeVisible();
  await expect(tv.locator('.ll-guard-card > .ll-card')).toHaveCount(0);
  expect(await tv.evaluate(()=>state.game.pendingPlay.matchedCard)).toBeNull();
  await expect(tv.locator('[data-flight-kind="guard-return"].card-back')).toBeVisible();
  expect(g.players[0].out).toBe(false);
  expect(await host.evaluate(()=>knockoutEffects.filter(kind=>kind==='player-selected'))).toEqual(['player-selected']);
  g.actor=1;g.players[1].hand=[card(1),card(8)];g.players[0].hand=[card(6)];await publish();
  await guest.getByRole('button',{name:'Hand only',exact:true}).click();
  const remaining=guest.locator('.hand [aria-label="View Princess (8)"]');
  const original=await remaining.evaluate(card=>[card.offsetWidth,card.offsetHeight]);
  await guest.locator('.hand [aria-label="View Guard (1)"]').click();
  await expect(guest.locator('.ll-self-strip .ll-play-target')).toHaveCount(0);
  await guest.getByRole('button',{name:'Play selected card in the center'}).click();
  await expect(host.locator('.ll-play-scene[data-phase=reveal] [aria-label="Guard (1)"]')).toHaveCount(1);
  await expect(tv.locator('.game-status')).toContainText('Choosing a target');
  await expect(guest.locator('.choice-player .avatar')).toBeVisible();
  await guest.locator('[data-player-choice]').click();await expect(guest.locator('[data-ll-guess]')).toHaveCount(7);
  await expect(tv.locator('.ll-played-cards .ll-guard-card .card-back')).toBeVisible();
  await expect(tv.locator('.opponent.ll-targeted')).toHaveCount(1);
  await expect(tv.locator('.opponent.ll-targeted .avatar')).toHaveCSS('outline-color','rgb(255, 107, 125)');
  await expect(tv.locator('[data-ll-guess]')).toHaveCount(0);
  await expect(tv.locator('.ll-played-cards .ll-card')).toHaveCount(1);
  const played=await guest.locator('.ll-played-cards .ll-card').boundingBox();
  const choices=await guest.locator('.ll-choices').boundingBox();
  const hand=await remaining.boundingBox();
  expect(await remaining.evaluate(card=>[card.offsetWidth,card.offsetHeight])).toEqual(original);
  expect(played.y+played.height).toBeLessThan(hand.y);
  expect(choices.y+choices.height).toBeLessThan(hand.y);
  await guest.locator('[data-ll-guess="6"] .ll-card').click();
  await Promise.all([
   expect(host.locator('.game-status')).toContainText('Target: You'),
   expect(host.locator('.hand-section')).toHaveClass(/ll-targeted/),
   expect(tv.locator('.opponent.ll-targeted')).toHaveCount(1),
   expect(tv.locator('[data-flight-kind="guess"]')).toHaveCount(1),
   expect(tv.locator('.ll-guard-card + .ll-guess-arrow + [aria-label="King (6)"]')).toHaveCount(1),
   expect(guest.locator('[data-ll-guess]')).toHaveCount(0),
  ]);
  await expect(tv.locator('.ll-verdict')).toHaveText('Correct');
  await expect(tv.locator('.ll-guard-card .ll-card')).toHaveAttribute('aria-label','King (6)');
  await Promise.all([
   expect(tv.locator('.game-status')).toContainText(/Guest eliminated .* with Guard/),
   expect(tv.locator('[data-flight-kind="played-discard"]')).toHaveCount(1),
   expect(tv.locator('[data-flight-kind="effect-discard"]')).toHaveCount(1),
   expect(tv.locator('[data-flight-kind="round-discard"].card-back')).toHaveCount(1),
  ]);
  const handSkull=host.locator('.hand').getByRole('img',{name:'You have been eliminated'});
  await expect(handSkull).toBeVisible();
  await expect(handSkull).toHaveCSS('animation-name','ll-hand-knockout');
  await expect(host.locator('.game-status .ll-skull')).toHaveCount(0);
  const skull=tv.locator('.opponent').getByRole('img',{name:'Eliminated',exact:true});
  await expect(skull).toHaveCSS('animation-name','ll-skull-pop');
  await expect(tv.locator('.opponent.ll-eliminated .avatar > .finish-badge')).toHaveCount(1);
  expect(await host.evaluate(()=>knockoutEffects.filter(kind=>kind==='knockout'))).toEqual(['knockout']);
  await expect(tv.locator('.ll-token-flight')).toBeVisible();
  await expect(tv.locator('.game-result')).toBeHidden();
  await expect(host.locator('.game-result')).toContainText('won the round');await expect(guest.locator('.game-result')).toContainText('won the round');await expect(guest.getByRole('button',{name:'Next round',exact:true})).toHaveCount(0);await expect(host.getByRole('button',{name:'Next round',exact:true})).toBeVisible();expect(g.roundWinners).toEqual([room.players[1].id]);
  await expect(tv.locator('.game-result')).not.toContainText('eliminated');
  await expect(tv.locator('.game-result')).toBeVisible();
  await expect(tv.locator('.ll-last-action')).toHaveText(/Guest eliminated .* with Guard/);
  await expect(host.getByRole('button',{name:'Restart',exact:true})).toBeVisible();
  await expect(host.getByRole('button',{name:'Go to lobby',exact:true})).toBeVisible();
  await expect(tv.locator('.opponent .ll-avatar-wrap .ll-card')).toHaveCount(0);
  await expect(tv.locator('.opponent').filter({hasText:'Guest'}).locator('.ll-discards [aria-label="View Princess (8)"]')).toBeVisible();
  await host.getByRole('button',{name:'Next round',exact:true}).click();await expect.poll(()=>g.round).toBe(2);expect(g.players[g.actor].id).toBe(room.players[1].id);
  await expect(handSkull).toHaveCount(0);
  await guest.setViewportSize({width:390,height:844});await expect(guest.locator('.hand')).toBeVisible();expect(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await guest.getByRole('button',{name:'Cards',exact:true}).click();await guest.locator('.ll-reference [data-ll-inspect]').first().click();await expect(cardPreview).toBeVisible();await expect(guest.getByRole('dialog')).toHaveCount(0);expect(await cardPreview.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;})).toBe(true);await expect(cardPreview.getByRole('button')).toHaveCount(0);await guest.keyboard.press('Escape');
  await guest.screenshot({path:'test-results/love-letter-portrait-hand.png'});
  await guest.getByRole('button',{name:'Show table',exact:true}).click();await guest.screenshot({path:'test-results/love-letter-portrait-table.png'});
  await host.getByRole('button',{name:'How to play',exact:true}).click();await expect(host.getByRole('dialog')).toContainText('Classic Tempest edition');await expect(host.locator('.ll-reference .ll-card')).toHaveCount(8);await host.getByRole('button',{name:'Close',exact:true}).click();
  g.phase='finished';g.finished=true;g.winners=[room.players[0].id];g.actor=-1;await publish();await expect(host.locator('.game-result')).toBeVisible();await expect(host.locator('.opponents')).toBeVisible();await expect(guest.locator('.result-actions')).toHaveCount(0);
  await host.getByRole('button',{name:'Play again',exact:true}).click();await expect(host.locator('.game-result')).toHaveCount(0);await expect(host.locator('.ll-game')).toBeVisible();
  await host.getByRole('button',{name:'Leave game',exact:true}).click();await host.getByRole('button',{name:'Return to lobby',exact:true}).click();await expect(host.locator('.lobby-player-range')).toHaveText('2–4 players');await expect(guest.locator('.lobby-player-range')).toHaveText('2–4 players');expect(errors).toEqual([]);
 }finally{for(const c of contexts)await c.close();await party.close();}
});

test('Baron brings both cards together before discarding the losing card',async({page,browser})=>{
 test.setTimeout(60000);
 const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
 const base=`http://127.0.0.1:${party.http.address().port}`,watch=await browser.newContext(),tv=await watch.newPage();
 try{
  await page.goto(`${base}/?game=love-letter`);
  await page.getByRole('button',{name:'Host game',exact:true}).click();
  await page.locator('[data-action=bot]').first().click();
  await expect(page.locator('.seat')).toHaveCount(2);
  const code=await page.locator('.room-code').innerText();
  await tv.goto(`${base}/?watch=${code}`);
  await page.getByRole('button',{name:'Ready',exact:true}).click();
  await page.getByRole('button',{name:'Play game',exact:true}).click();
  await expect(page.locator('.ll-game')).toBeVisible();
  const g=party.rooms.get(code).game;
  g.actor=0;g.players[0].hand=[card(3),card(6)];g.players[1].hand=[card(4)];g.activity++;
  await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await page.locator('.hand [aria-label="View Baron (3)"]').click();
  await page.locator('.game-actions [data-ll-discard]').click();
  await page.locator('[data-player-choice]').click();
  const comparison=page.locator('[data-effect="baron"]');
  await expect(comparison.getByRole('button',{name:'King (6)'})).toBeVisible();
  await expect(comparison.getByRole('button',{name:'Handmaid (4)'})).toBeVisible();
  await expect(tv.locator('[data-effect="baron"]')).toHaveCount(0);
  expect(g.players[1].out).toBe(false);
  const clash=await comparison.locator('.ll-effect-card').evaluateAll(nodes=>nodes.map(node=>{
   const frames=node.getAnimations()[0].effect.getKeyframes();
   return new DOMMatrixReadOnly(frames.find(frame=>frame.offset===.65).transform).m41;
  }));
  expect(clash[0]).toBeGreaterThan(0);expect(clash[1]).toBeLessThan(0);
  await expect(comparison.getByText('VS', {exact:true})).toBeVisible();
  await expect(comparison.locator('.ll-friendly .ll-verdict')).toHaveText('Winner');
  await expect(comparison.locator('.ll-rival .ll-verdict')).toHaveText('Loser');
  await expect(comparison.locator('.ll-friendly .ll-verdict')).toBeVisible();
  const played=await page.locator('.ll-played-cards .ll-card').boundingBox();
  const mine=await comparison.locator('.ll-friendly').boundingBox(),theirs=await comparison.locator('.ll-rival').boundingBox();
  expect(played.x+played.width).toBeLessThan(mine.x);
  expect(mine.x+mine.width).toBeLessThan(theirs.x);
  await expect(tv.locator('[data-flight-kind="effect-discard"][aria-label="View Handmaid (4)"]')).toHaveCount(1);
  await expect(tv.locator('.opponent').getByRole('img',{name:'Eliminated',exact:true})).toBeVisible();
  await expect(comparison).toHaveCount(0);
  await expect(page.locator('.game-result')).toContainText('won the round');
 }finally{await page.goto('about:blank');await watch.close();await party.close();}
});

test('four-player Love Letter fits the desktop and phone board with the shared card sizes',async({page})=>{
 test.setTimeout(60000);
 const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
 try{
  await page.addInitScript(()=>Object.defineProperty(navigator,'userAgent',{get:()=> 'iPhone'}));
  await page.goto(`http://127.0.0.1:${party.http.address().port}`);await page.getByRole('button',{name:'Love Letter',exact:true}).click();await page.getByRole('button',{name:'Host game',exact:true}).click();for(let i=0;i<3;i++)await page.locator('[data-action=bot]').first().click();await expect(page.locator('.empty-seat-slot')).toHaveCount(0);
  await page.getByRole('button',{name:'Ready',exact:true}).click();await page.getByRole('button',{name:'Play game',exact:true}).click();await expect(page.locator('.opponent')).toHaveCount(3);
  const room=party.rooms.get(await page.evaluate(()=>state.code)),g=room.game;g.players[0].score=10;g.players[1].score=7;g.players[2].score=5;g.players[1].discards=[card(1),card(4),card(2)];g.players[2].discards=[card(3)];g.players[0].discards=[card(5)];g.activity++;await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await expect(page.locator('.ll-own-score')).toContainText('10 tokens');await expect(page.locator('.opponent').first().locator('.ll-tokens i')).toHaveCount(7);
  const rightSeat=page.locator('.opponent').last(),rightDiscards=rightSeat.locator('.ll-discard-slot');
  g.actor=0;g.players[0].hand=[card(1),card(8)];g.players[0].discards=[card(5),card(2),card(4)];
  g.players[3].out=true;g.players[3].hand=[];
  g.players[3].discards=Array.from({length:8},(_,i)=>card(i+1));g.activity++;await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await expect(rightDiscards).toHaveCount(8);
  await expect(rightSeat.getByRole('img',{name:'Eliminated',exact:true})).toBeVisible();
  await expect(rightSeat).not.toContainText('Out');
  await expect(rightSeat.locator('.avatar')).toHaveCSS('opacity','0.55');
  await expect(rightSeat.locator('.ll-discards')).toHaveCSS('opacity','1');
  await expect(rightSeat).toHaveCSS('opacity','1');
  await expect(page.locator('.ll-self-strip .avatar')).toHaveCount(0);
  await expect(page.locator('.ll-self-strip .ll-tokens')).toHaveCount(0);
  const matchingOpponentTokens=await page.locator('.opponent').evaluateAll(es=>es.filter(e=>e.querySelector('.ll-tokens i')).every(e=>getComputedStyle(e.querySelector('.ll-tokens i')).backgroundColor===getComputedStyle(e.querySelector('.avatar')).backgroundColor&&!e.querySelector('.ll-tokens svg')));expect(matchingOpponentTokens).toBe(true);
  expect(await page.locator('.ll-game').innerText()).not.toMatch(/\d+\s*\/\s*\d+\s*tokens/);await expect(page.locator('.ll-public-cards h3')).toHaveCount(0);
  for(const viewport of [{width:1440,height:900},{width:844,height:390},{width:568,height:320}]){
   await page.setViewportSize(viewport);await expect(page.locator('.ll-game')).toBeVisible();await expect(page.locator('.flying-card')).toHaveCount(0);
   await expect.poll(()=>page.locator('.hand .playing-card').first().evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight+1)).toBe(true);
   const handCard=await page.locator('.hand .ll-card').last().boundingBox();
   const leftDiscard=await page.locator('.ll-self-strip .ll-card').first().boundingBox(),rightDiscard=await page.locator('.ll-self-strip .ll-card').last().boundingBox();
   expect(leftDiscard.x).toBeGreaterThan(handCard.x+handCard.width+8);expect(rightDiscard.x+rightDiscard.width).toBeLessThan(viewport.width);expect(leftDiscard.y).toBeLessThan(handCard.y);
   const layout=await page.evaluate(()=>{const page=document.querySelector('.ll-game').getBoundingClientRect(),hand=document.querySelector('.hand').getBoundingClientRect(),table=document.querySelector('.ll-table').getBoundingClientRect();return {overflow:document.documentElement.scrollWidth>innerWidth,handBottom:hand.bottom,pageBottom:page.bottom,tableBottom:table.bottom,handTop:hand.top};});
   await expect.poll(()=>page.locator('.opponent').evaluateAll(es=>es.every(e=>{const avatar=e.querySelector('.avatar').getBoundingClientRect(),cards=e.querySelector('.ll-discards').getBoundingClientRect();return cards.top>=avatar.bottom&&cards.top-avatar.bottom<32&&Math.abs((avatar.left+avatar.width/2)-(cards.left+cards.width/2))<2;}))).toBe(true);
   const size=await page.locator('.hand .ll-card').first().evaluate(e=>({w:e.offsetWidth,h:e.offsetHeight}));
   expect(await page.locator('.draw-pile>.card-back').evaluate(e=>({w:e.offsetWidth,h:e.offsetHeight}))).toEqual(size);
   expect(await page.locator('.ll-self-strip .ll-card').first().evaluate(e=>({w:e.offsetWidth,h:e.offsetHeight}))).toEqual(size);
   expect(await page.locator('.ll-seat-cards .ll-card').evaluateAll((cards,w)=>cards.every(card=>Math.abs(card.offsetWidth-w*.52)<=1),size.w)).toBe(true);
   await expect.poll(async()=>{
    const deck=await page.locator('.draw-pile').boundingBox();
    return Math.abs(deck.y+deck.height/2-viewport.height/2);
   }).toBeLessThan(3);
   const status=await page.locator('.game-status').boundingBox(),opponentPile=await rightDiscards.last().boundingBox();
   expect(status.y-opponentPile.y-opponentPile.height).toBeGreaterThan(3);
   expect(handCard.y-status.y-status.height).toBeGreaterThan(6);
   const pile=await rightDiscards.evaluateAll(slots=>{
    const cards=slots.map(slot=>slot.querySelector('.ll-card')),bounds=cards.map(card=>card.getBoundingClientRect());
    const last=bounds.at(-1);
    return {
     ordered:bounds.every((rect,i)=>i===0||rect.left>bounds[i-1].left),
     visible:bounds.every((rect,i)=>{
      const end=i===bounds.length-1?rect.right:bounds[i+1].left;
      return document.elementFromPoint((rect.left+end)/2,rect.top+rect.height/2)?.closest('.ll-card')===cards[i];
     }),
     newestOnTop:document.elementFromPoint(last.left+2,last.top+last.height/2)?.closest('.ll-card')===cards.at(-1),
     right:last.right,
     reactions:document.querySelector('.emoji-toggle').getBoundingClientRect().left
    };
   });
   expect(pile.ordered&&pile.visible&&pile.newestOnTop).toBe(true);
   expect(pile.reactions-pile.right).toBeGreaterThan(8);
   await page.screenshot({path:`test-results/love-letter-${viewport.width}.png`});expect(layout.overflow,JSON.stringify({viewport,layout})).toBe(false);expect(layout.handBottom).toBeLessThanOrEqual(layout.pageBottom+1);
  }
  await page.setViewportSize({width:390,height:844});await expect(page.locator('.opponent')).toHaveCount(3);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await expect(page.locator('.ll-game')).toBeVisible();await page.screenshot({path:'test-results/love-letter-four-player-portrait.png'});
  const rotatedDeck=await page.locator('.draw-pile').boundingBox();
  expect(Math.abs(rotatedDeck.x+rotatedDeck.width/2-195)).toBeLessThan(3);
  await page.setViewportSize({width:568,height:320});
  g.actor=0;g.players[0].hand=[card(5),card(4)];g.players[3].out=false;g.players[3].hand=[card(2)];
  g.players.slice(1).forEach((p,i)=>{p.name=`Long display name ${i+1}`;p.protected=false;});
  g.activity++;await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  const seatCards=page.locator('.opponent').last();
  expect((await seatCards.locator('.opponent-cards').boundingBox()).x).toBeGreaterThan((await seatCards.locator('.avatar').boundingBox()).x);
  await page.locator('.opponent [data-ll-inspect]').first().press('Enter');
  const preview=page.locator('.ll-preview'),previewSize=()=>preview.getByRole('img').evaluate(e=>[e.offsetWidth,e.offsetHeight,e.getBoundingClientRect().top]);
  const readOnlySize=await previewSize();
  await expect(preview.getByRole('button')).toHaveCount(0);
  await page.locator('.hand [aria-label="View Prince (5)"]').click();
  expect(await previewSize()).toEqual(readOnlySize);
  await page.locator('.game-actions').getByRole('button',{name:'Play',exact:true}).click();
  await expect(page.locator('[data-player-choice]')).toHaveCount(4);
  expect(await page.locator('.ll-played-cards .ll-card').evaluate(e=>[e.offsetWidth,e.offsetHeight])).toEqual(await page.locator('.hand .ll-card').first().evaluate(e=>[e.offsetWidth,e.offsetHeight]));
  await expect(preview).toHaveCount(0);
  await expect(page.locator('.choice-player .avatar')).toHaveCount(4);
  const overlap=await page.locator('.ll-game').evaluate(board=>{
   const played=board.querySelector('.ll-played-cards .ll-card').getBoundingClientRect();
   return [...board.querySelectorAll('.ll-seat-cards .ll-card')].some(card=>{
    const pile=card.getBoundingClientRect();
    return played.left<pile.right&&played.right>pile.left&&played.top<pile.bottom&&played.bottom>pile.top;
   });
  });
  expect(overlap).toBe(false);
  g.pendingPlay=null;
  g.finished=true;g.phase='finished';g.winners=[g.players[0].id];g.actor=-1;g.activity++;await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));await expect(page.locator('.game-result')).toBeVisible();await expect(page.locator('.game-result')).toHaveCSS('background-color','rgba(0, 0, 0, 0)');expect(await page.locator('.game-result-content').evaluate(e=>new DOMMatrix(getComputedStyle(e).transform).a)).toBeGreaterThanOrEqual(.7);
 }finally{await page.goto('about:blank');await party.close();}
});

test('Love Letter keeps its normal card size and shows Handmaid protection in both phone orientations',async({browser})=>{
 test.setTimeout(60000);
 const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${party.http.address().port}`,context=await browser.newContext({viewport:{width:1440,height:900},hasTouch:true,isMobile:true});
 try{
  const pages=[];
  for(const game of ['durak','love-letter']){const p=await context.newPage();pages.push(p);await p.goto(`${base}/?game=${game}`);await p.getByRole('button',{name:'Host game',exact:true}).click();await p.locator('[data-action=bot]').first().click();await p.getByRole('button',{name:'Ready',exact:true}).click();await p.getByRole('button',{name:'Play game',exact:true}).click();await expect(p.locator('.hand .playing-card').first()).toBeVisible();}
  for(const size of [{width:1440,height:900},{width:844,height:390},{width:390,height:844}]){
   for(const p of pages)await p.setViewportSize(size);
   const handSize=await pages[1].locator('.hand .playing-card').first().evaluate(e=>({width:e.offsetWidth,height:e.offsetHeight}));
   expect(await pages[1].locator('.draw-pile>.card-back').evaluate(e=>({width:e.offsetWidth,height:e.offsetHeight}))).toEqual(handSize);
  }
  const p=pages[1],room=party.rooms.get(await p.evaluate(()=>state.code)),g=room.game,cdp=await context.newCDPSession(p);
  for(const size of [{width:844,height:390},{width:390,height:844}]){
   await p.setViewportSize(size);g.actor=0;g.phase='play';g.presentation=null;g.players.forEach(player=>{player.out=false;player.protected=false;player.discards=[];});g.players[0].hand=[card(4),card(8)];g.players[1].hand=[card(2)];g.deck=[card(1),card(3)];g.activity++;
   await p.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));await expect(p.locator('.flying-card')).toHaveCount(0);
   const id=g.players[0].hand[0].id,from=await p.locator(`.hand [data-card="${id}"]`).evaluate(e=>{const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,sideways:innerHeight>innerWidth};});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:from.x,y:from.y,id:1}]});
   if(from.sideways)await expect(p.locator('.hand-preview')).toHaveAttribute('data-card',id);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:from.x+(from.sideways?52:0),y:from.y-(from.sideways?0:52),id:1}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   expect(g.players[0].discards).toHaveLength(0);
   await p.locator(`.hand [data-card="${id}"]`).tap();
   await expect(p.locator(`.hand [data-card="${id}"]`)).toHaveAttribute('aria-pressed','true');
   await p.locator('.game-actions [data-ll-discard]').tap();
   await expect(p.locator('.ll-play-scene[data-phase="reveal"]')).toBeVisible();
   await expect(p.locator('.dashboard-avatar-control .ll-shield')).toHaveCount(0);
   await expect(p.locator('.dashboard-avatar-control .ll-shield-appearing')).toBeVisible();
   await expect(p.locator('.hand .ll-card')).toHaveCSS('box-shadow',/rgb\(115, 202, 255\)/);
   await expect.poll(()=>g.players[0].discards.length).toBe(1);expect(g.players[0].discards[0].value).toBe(4);expect(g.players[0].hand[0].value).toBe(8);expect(g.players[0].protected).toBe(true);await expect(p.locator('.ll-preview')).toHaveCount(0);
  }
 }finally{await context.close();await party.close();}
});
