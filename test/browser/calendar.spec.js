import { test, expect } from '@playwright/test';
import { createPartyServer } from '../../server.js';

function clueSlipLayout(page) {
  return page.evaluate(() => {
    const rect = selector => cardRect(document.querySelector(selector));
    const folded = rect('.calendar-clue-book .calendar-paper-bottom');
    const upper = rect('.calendar-clue-book .calendar-paper-hinge');
    const name = rect('.calendar-clue-giver strong');
    const avatar = rect('.calendar-clue-giver .avatar');
    const rule = rect('.calendar-round-rule');
    return {
      width:folded.w,
      height:folded.h,
      nameGap:folded.y-name.y-name.h,
      avatarCovered:upper.y<=avatar.y && upper.y+upper.h>=avatar.y+avatar.h,
      ruleClear:upper.y>=rule.y+rule.h
    };
  });
}

test('Colander keeps clues private, rotates teams and scores the same slips across three rounds', async ({ browser }) => {
  test.setTimeout(60000);
  const party = createPartyServer({ timerScale: .15 });
  await new Promise(resolve => party.http.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${party.http.address().port}`;
  const contexts = await Promise.all(Array.from({ length: 5 }, (_, index) => browser.newContext({
    reducedMotion: index === 0 || index === 4 ? 'no-preference' : 'reduce',
    ...(index === 1 ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {})
  })));
  try {
    const pages = await Promise.all(contexts.map(context => context.newPage()));
    const [host, guest, next, last, spectator] = pages;
    await host.goto(base);
    await host.getByRole('button', { name: 'Colander', exact: true }).click();
    await host.getByRole('button', { name: 'Host game' }).click();
    const code = await host.locator('.room-code').innerText();
    for (const [index, page] of [guest, next, last].entries()) {
      await page.goto(`${base}/?room=${code}`);
      await page.locator('#join-name').fill('Guest ' + index);
      await page.getByRole('dialog').getByRole('button', { name: 'Join', exact: true }).click();
    }
    await spectator.goto(`${base}/?watch=${code}`);
    await expect(spectator.locator('.room-code')).toBeVisible();
    await spectator.evaluate(() => {
      window.entranceCueCount = 0;
      playOpeningCue = () => { window.entranceCueCount++; };
      window.returningSlips = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function(frames,options) {
        if (this.dataset.paperMotion === 'return') window.returningSlips.push(Number(this.dataset.paperSlot));
        return animate.call(this,frames,options);
      };
      window.paperDealSeen = false;
      const observer = new MutationObserver(() => {
        if (document.querySelector('.calendar-flying-slip')) {
          window.paperDealSeen = true;
          observer.disconnect();
        }
      });
      observer.observe(document.querySelector('.game-stage'), { childList: true, subtree: true });
    });
    await host.evaluate(() => {
      window.setupBowl = null;
      window.shuffle = { cues: 0, papersMoving: false, position: null };
      window.secondSlip = {grows:false,unfoldsAfterLift:false};
      const animate = Element.prototype.animate;
      Element.prototype.animate = function(frames,options) {
        if (this.matches('form.calendar-slip[data-slip-index="1"]') && frames[0]?.transform?.startsWith('translate')) {
          const closed = new DOMMatrix(frames[0].transform);
          window.secondSlip.grows = closed.a < 1 && closed.d < 1 && frames.at(-1).transform === 'none';
          window.secondSlip.liftDuration = options.duration;
        }
        if (this.matches('form.calendar-slip[data-slip-index="1"] .calendar-paper-hinge') && frames[0]?.transform === 'rotateX(-180deg)') {
          window.secondSlip.unfoldsAfterLift = options.delay === window.secondSlip.liftDuration &&
            frames.at(-1).transform === 'rotateX(0deg)';
        }
        return animate.call(this,frames,options);
      };
      const cue = playOpeningCue;
      playOpeningCue = () => {
        if (state.game?.phase === 'shuffle') window.shuffle.cues++;
        cue();
      };
      socket.on('state', next => {
        if (next.game?.phase !== 'shuffle') return;
        window.shuffle.position = cardRect(document.querySelector('.calendar-bowl-area'));
        window.shuffle.papersMoving = [...document.querySelectorAll('.calendar-bowl-slips i')]
          .some(paper => paper.getAnimations().some(animation =>
            animation.effect.getKeyframes().some(frame => frame.translate !== '0px')));
      });
      const observer = new MutationObserver(() => {
        if (state.opening?.phase !== 'dealing') return;
        window.setupBowl = cardRect(document.querySelector('.calendar-bowl-area'));
        observer.disconnect();
      });
      observer.observe(document.querySelector('#app'), { childList: true, subtree: true });
    });
    for (const page of pages.slice(0, 4)) await page.getByRole('button', { name: 'Ready', exact: true }).click();
    await host.getByRole('button', { name: 'Play game', exact: true }).click();
    await expect.poll(() => spectator.evaluate(() => window.paperDealSeen)).toBe(true);
    expect(await spectator.evaluate(() => window.entranceCueCount)).toBe(5);
    await expect(spectator.locator('.calendar-spectator .calendar-team h2')).toHaveText([/Team Red/, /Team Blue/]);
    const bowlCount = spectator.getByLabel('Slips in colander');
    await expect(bowlCount).toHaveText('0', { timeout: 5000 });
    await expect(host.locator('form.calendar-slip')).toBeVisible();
    const placement = await host.evaluate(() => ({
      before: window.setupBowl,
      after: cardRect(document.querySelector('.calendar-bowl-area')),
      editor: cardRect(document.querySelector('form.calendar-slip'))
    }));
    expect(placement.after).toEqual(placement.before);
    expect(placement.editor.y).toBeGreaterThan(placement.after.y + placement.after.h);
    const mobileWriting = await guest.evaluate(() => {
      const board = document.querySelector('.calendar-game');
      const rule = cardRect(board.querySelector('.calendar-round-rule'));
      const bowl = cardRect(board.querySelector('.calendar-bowl-area'));
      const editor = board.querySelector('.calendar-stage-content');
      const hand = board.querySelector('.calendar-local-hand');
      const rim = cardRect(board.querySelector('.calendar-bowl'));
      return {
        ruleClear:rule.y+rule.h<=bowl.y,
        editorOnTop:Number(getComputedStyle(editor).zIndex)>Number(getComputedStyle(hand).zIndex),
        width:rim.w,
        height:rim.h
      };
    });
    expect(mobileWriting).toMatchObject({ruleClear:true,editorOnTop:true,width:175});
    expect(mobileWriting.height).toBeCloseTo(54.6,1);
    const hands = spectator.getByLabel('Slips in hand');
    await expect(hands).toHaveText(['3', '3', '3', '3']);
    await expect(spectator.locator('.calendar-team').nth(0).locator('.avatar').first()).toHaveCSS('background-color', 'rgb(237, 84, 84)');
    await expect(spectator.locator('.calendar-team').nth(1).locator('.avatar').first()).toHaveCSS('background-color', 'rgb(67, 150, 243)');
    for (const [index, page] of pages.slice(0, 4).entries()) {
      for (let slip = 0; slip < 3; slip++) {
        await expect(page.locator('form.calendar-slip')).toHaveAttribute('data-slip-index', String(slip));
        await expect(page.getByRole('button', { name: 'Open next slip' })).toHaveCount(0);
        if (index === 0 && slip === 1) {
          expect(await page.evaluate(()=>window.secondSlip)).toMatchObject({grows:true,unfoldsAfterLift:true});
          const faces = await page.evaluate(() => [
            getComputedStyle(document.querySelector('.calendar-paper-hinge'), '::after'),
            getComputedStyle(document.querySelector('.calendar-local-hand .calendar-paper'), '::before'),
            getComputedStyle(document.querySelector('[data-bowl-slot]'), '::before')
          ].map(face => [face.backgroundImage, face.clipPath]));
          expect(faces[1]).toEqual(faces[0]);
          expect(faces[2]).toEqual(faces[0]);
        }
        const input = page.getByLabel('Type a word or phrase');
        const submit = page.getByRole('button', { name: 'Done', exact: true });
        await expect(submit).toBeDisabled();
        await input.fill(' ');
        await expect(submit).toBeDisabled();
        await input.fill(`Secret ${index}-${slip}`);
        await expect(submit).toBeEnabled();
        await submit.click();
        if (index === 0 && slip === 0) {
          await expect(page.locator('form.calendar-slip')).toHaveAttribute('inert','');
          await expect(page.locator('.calendar-paper-hinge input')).toHaveValue('Secret 0-0');
          await expect(page.locator('.calendar-paper-bottom button')).toBeVisible();
          const folding = await page.locator('form.calendar-slip').evaluate(form =>
            form.querySelector('.calendar-paper-hinge').getAnimations().some(animation =>
              animation.effect.getKeyframes().at(-1).transform === 'rotateX(-180deg)'));
          expect(folding).toBe(true);
          await expect(page.locator('.calendar-flying-slip[data-paper-motion="deposit"]')).toHaveText('');
          const incoming = spectator.locator('.calendar-flying-slip[data-paper-motion="deposit"]');
          await expect(incoming).toBeVisible();
          const flight = await incoming.evaluate(slip => {
            const effect = slip.getAnimations()[0].effect;
            const end = new DOMMatrix(effect.getKeyframes().at(-1).transform);
            const target = cardRect(document.querySelector(`[data-bowl-slot="${slip.dataset.paperSlot}"]`));
            const endX = parseFloat(slip.style.left) + slip.offsetWidth/2 + end.e;
            const endY = parseFloat(slip.style.top) + slip.offsetHeight/2 + end.f;
            return { duration: effect.getTiming().duration, scale: Math.hypot(end.a,end.b), text: slip.textContent,
              offset: Math.hypot(endX-target.x-target.w/2,endY-target.y-target.h/2) };
          });
          expect(flight).toMatchObject({ duration: 750, text: '' });
          expect(flight.scale).toBeGreaterThan(1);
          expect(flight.offset).toBeLessThan(1);
          await expect(spectator.locator('.calendar-bowl-slips i:visible')).toHaveCount(1);
          await expect(hands.first()).toHaveText('2');
        }
        await expect(bowlCount).toHaveText(String(index * 3 + slip + 1));
      }
      await expect(page.locator('#calendar-word')).toHaveCount(0);
      if (index === 0) await expect(spectator.locator('.calendar-seat-avatar .calendar-ready-badge')).toHaveCount(1);
    }
    const start = host.getByRole('button', { name: 'Start', exact: true });
    await expect(start).toBeVisible();
    await expect.poll(()=>host.locator('.calendar-bowl-area').evaluate(bowl=>bowl.getAnimations().length)).toBe(0);
    const shuffled = await host.evaluate(() => window.shuffle);
    expect(shuffled.cues).toBeGreaterThan(0);
    expect(shuffled.papersMoving).toBe(true);
    expect(shuffled.position).toEqual(placement.before);
    const playBowl = await host.locator('.calendar-bowl-area').evaluate(card => cardRect(card));
    expect(playBowl.y).toBeGreaterThan(placement.before.y);
    await expect(spectator.locator('[data-bowl-slot]:visible')).toHaveCount(12);
    const tucked = await spectator.locator('[data-bowl-slot]').evaluateAll(papers => {
      const rim = cardRect(document.querySelector('.calendar-bowl'));
      return papers.every(paper => {
        const {x,y,w,h} = cardRect(paper);
        const angle = parseFloat(getComputedStyle(paper).getPropertyValue('--paper-angle')) * Math.PI / 180;
        const highBottomCorner = y + h / 2 + h / 2 * Math.cos(angle) - w / 2 * Math.abs(Math.sin(angle));
        return x >= rim.x && x + w <= rim.x + rim.w && y < rim.y && highBottomCorner > rim.y;
      });
    });
    expect(tucked).toBe(true);
    const fullBowl = await spectator.locator('[data-bowl-slot]').evaluateAll(papers=>papers.map(paper=>Number(paper.dataset.bowlSlot)));
    await start.click();
    const drawn = spectator.locator('.calendar-flying-slip[data-paper-motion="draw"]').first();
    await expect(drawn).toBeVisible();
    const pickedSlot = Number(await drawn.getAttribute('data-paper-slot'));
    expect(fullBowl).toContain(pickedSlot);
    await expect(spectator.locator(`[data-bowl-slot="${pickedSlot}"]`)).toHaveCount(0);
    await expect(spectator.locator('[data-bowl-slot]:visible')).toHaveCount(11);
    const clueGiver = spectator.locator('.calendar-clue-giver strong');
    await expect(clueGiver).toHaveText('Player');
    const phrase = host.locator('.calendar-clue-text');
    const peek = host.getByRole('button',{name:'Hold to view'});
    await expect(peek).toBeEnabled();
    await expect(peek.locator('.calendar-clue-prompt')).toHaveText('Hold to view');
    await expect(host.getByRole('button',{name:'Hold to peek'})).toHaveCount(0);
    await expect(phrase).toBeHidden();
    const desktopSlip = await clueSlipLayout(host);
    expect(desktopSlip.width).toBeGreaterThan(400);
    expect(desktopSlip.nameGap).toBeGreaterThanOrEqual(0);
    expect(desktopSlip.nameGap).toBeLessThanOrEqual(16);
    const peekRect = await peek.locator('.calendar-paper-bottom').boundingBox();
    await host.mouse.move(peekRect.x+peekRect.width/2,peekRect.y+peekRect.height/2);
    await host.mouse.down();
    await expect(peek).toHaveAttribute('aria-pressed','true');
    await expect(phrase).toBeVisible();
    await expect(phrase).toContainText('Secret');
    await expect.poll(()=>clueSlipLayout(host)).toMatchObject({avatarCovered:true,ruleClear:true});
    const textOffset = await phrase.evaluate(node=>{
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = range.getBoundingClientRect(), note = node.getBoundingClientRect();
      return text.top + text.height / 2 - (note.top + note.height / 2);
    });
    expect(Math.abs(textOffset)).toBeLessThan(3);
    await host.mouse.move(peekRect.x-12,peekRect.y+peekRect.height/2);
    await host.mouse.up();
    await expect(peek).toHaveAttribute('aria-pressed','false');
    await expect(phrase).toBeHidden();
    const center = await host.evaluate(() => ['h1','.calendar-round-rule','.calendar-clue-giver','.calendar-clue','.calendar-bowl-area']
      .map(selector=>cardRect(document.querySelector('.calendar-stage '+selector))));
    expect(center.every((item,index)=>index===0 || item.y>center[index-1].y)).toBe(true);
    expect(center.every(item=>Math.abs(item.x+item.w/2-playBowl.x-playBowl.w/2)<1)).toBe(true);
    const phoneLayout = await guest.evaluate(() => ['h1','.calendar-round-rule','.calendar-clue-giver','.calendar-clue','.calendar-bowl-area']
      .map(selector=>cardRect(document.querySelector('.calendar-stage '+selector))));
    expect(phoneLayout.every((item,index)=>index===0 || item.y>=phoneLayout[index-1].y+phoneLayout[index-1].h-1)).toBe(true);
    const deadline = await host.evaluate(() => state.game.timer.endsAt);
    for (const page of pages.slice(1)) {
      await expect(page.locator('.calendar-clock')).toBeVisible();
      expect(await page.evaluate(() => JSON.stringify(state.game))).not.toContain('Secret');
    }
    await host.getByRole('button', { name: 'Correct', exact: true }).click();
    await expect.poll(() => host.evaluate(() => state.game.remaining)).toBe(11);
    await expect(spectator.getByLabel('Slips won this round').first()).toHaveText('1');
    await expect(spectator.locator(`[data-score-team="0"] [data-scored-slot="${pickedSlot}"]`)).toBeVisible();
    expect(await host.evaluate(() => state.game.timer.endsAt)).toBe(deadline);
    const returnedSlot = await spectator.evaluate(() => state.game.heldSlot);
    await expect.poll(()=>spectator.evaluate(()=>window.returningSlips),{timeout:8000}).toContain(returnedSlot);
    await expect(spectator.locator(`[data-bowl-slot="${returnedSlot}"]`)).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Start', exact: true })).toBeVisible({ timeout: 8000 });
    const clearOfBowl = (page,selector) => page.evaluate(target=>{
      const controls = cardRect(document.querySelector(target));
      const bowl = cardRect(document.querySelector('.calendar-bowl-area'));
      return controls.y+controls.h <= bowl.y;
    },selector);
    expect(await clearOfBowl(guest,'[data-calendar="start"]')).toBe(true);
    await expect(clueGiver).toHaveText('Guest 0');
    const collect = async page => {
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      await expect(page.locator('.calendar-clue')).toBeVisible();
      if (page === guest) {
        expect(await clearOfBowl(page,'.calendar-turn-controls')).toBe(true);
        const touchPeek = page.getByRole('button',{name:'Hold to view'});
        await expect(touchPeek).toBeEnabled();
        const phoneSlip = await clueSlipLayout(page);
        expect(phoneSlip.width).toBeGreaterThan(280);
        expect(phoneSlip.height).toBeGreaterThan(60);
        expect(phoneSlip.nameGap).toBeGreaterThanOrEqual(0);
        expect(phoneSlip.nameGap).toBeLessThanOrEqual(8);
        const {x,y,width,height} = await touchPeek.locator('.calendar-paper-bottom').boundingBox();
        const touch = await page.context().newCDPSession(page);
        await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+width/2,y:y+height/2}]});
        await expect(page.locator('.calendar-clue-text')).toBeVisible();
        expect(await clueSlipLayout(page)).toMatchObject({avatarCovered:true,ruleClear:true});
        await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await expect(page.locator('.calendar-clue-text')).toBeHidden();
        await touch.detach();
      }
      return page.evaluate(async () => {
        const seen = [];
        while (state.game.phase === 'turn') {
          const { id: gameId, activity, clue } = state.game;
          seen.push(clue.id);
          await request('move', { type: 'correct', gameId, activity, slipId: clue.id });
        }
        return seen;
      });
    };
    const roundOne = await collect(guest);
    expect(roundOne).toHaveLength(11);
    await expect(spectator.locator('[data-score-team="1"] [data-score-slip]:visible')).toHaveCount(11);
    expect(await host.locator('.calendar-bowl-area').evaluate(card => cardRect(card))).toEqual(playBowl);
    const redScores = spectator.getByRole('region', {name: 'Team Red score'});
    const blueScores = spectator.getByRole('region', {name: 'Team Blue score'});
    await expect(redScores.locator('dd')).toHaveText(['1']);
    await expect(blueScores.locator('dd')).toHaveText(['11']);
    await expect(spectator.getByText('Total', {exact:true})).toHaveCount(0);
    await guest.getByRole('button', { name: 'Next round' }).click();
    const roundTwo = await collect(next);
    expect(new Set(roundTwo).size).toBe(12);
    expect(roundTwo).toEqual(expect.arrayContaining(roundOne));
    await expect(spectator.locator('[data-score-team="0"] [data-score-slip]:visible')).toHaveCount(12);
    await expect(redScores.locator('dd')).toHaveText(['1', '12']);
    await expect(blueScores.locator('dd')).toHaveText(['11', '0']);
    await next.getByRole('button', { name: 'Next round' }).click();
    expect(await collect(last)).toEqual(expect.arrayContaining(roundTwo));
    await expect(spectator.locator('.calendar-tally-row')).toBeVisible();
    await expect(spectator.getByRole('heading', { name: 'Team Blue wins!' })).toBeVisible();
    await expect(spectator.locator('.calendar-scores tfoot td')).toHaveText(['13', '23']);
    await expect(redScores.locator('dd')).toHaveText(['1', '12', '0', '13']);
    await expect(blueScores.locator('dd')).toHaveText(['11', '0', '12', '23']);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await party.close();
  }
});

test('Colander bots write unique slips and finish the configured rounds while the host watches', async ({ page }) => {
  const party = createPartyServer({ timerScale: .02 });
  await new Promise(resolve => party.http.listen(0, '127.0.0.1', resolve));
  try {
    await page.goto(`http://127.0.0.1:${party.http.address().port}/?game=calendar`);
    await page.getByRole('button', { name: 'Host game' }).click();
    await expect(page.locator('.lobby-player-range')).toContainText('Two teams');
    await expect(page.getByLabel('Number of rounds', { exact: true })).toHaveText('3');
    await expect(page.getByLabel('Turn duration', { exact: true })).toHaveText('30 seconds');
    await page.getByRole('button', { name: 'Decrease rounds' }).click();
    await expect(page.getByLabel('Number of rounds', { exact: true })).toHaveText('2');
    await page.getByRole('button', { name: 'Next turn duration' }).click();
    await expect(page.getByLabel('Turn duration', { exact: true })).toHaveText('45 seconds');
    await page.getByRole('button', { name: 'Playing', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Spectating', exact: true })).toBeVisible();
    for (let count = 1; count <= 8; count++) {
      await page.getByRole('button', { name: /Add bot to empty slot/ }).first().click();
      await expect(page.locator('.seat')).toHaveCount(count);
    }
    await page.evaluate(()=>{
      window.botDeposits=[];
      window.fullPile=[];
      window.botTurn={seen:false,hasSimulationText:false};
      socket.on('state',next=>{
        if(next.game?.phase==='shuffle'){
          window.fullPile=[...document.querySelectorAll('[data-bowl-slot]')].map(paper=>paper.dataset.bowlSlot);
        }
        if(next.game?.phase==='turn'){
          window.botTurn.seen=true;
          window.botTurn.hasSimulationText ||= document.querySelector('.calendar-stage')?.textContent.includes('simulating guesses');
        }
        if(!next.game?.deposited)return;
        const total=Object.values(next.game.deposited).reduce((sum,count)=>sum+count,0);
        if(total && window.botDeposits.at(-1)!==total)window.botDeposits.push(total);
      });
    });
    await page.getByRole('button', { name: 'Play game', exact: true }).click();
    await expect(page.locator('.game-result')).toBeVisible({ timeout: 22000 });
    expect(await page.evaluate(()=>window.botTurn)).toEqual({seen:true,hasSimulationText:false});
    const game = [...party.rooms.values()][0].game;
    expect(game.slips).toHaveLength(24);
    expect(new Set(game.slips.map(slip => slip.text)).size).toBe(24);
    expect(new Set(await page.evaluate(()=>window.fullPile)).size).toBe(24);
    expect(game.options).toEqual({ rounds: 2, turnSeconds: 45 });
    expect(game.scores.map(row => row[0] + row[1])).toEqual([24, 24, 0]);
    expect(await page.evaluate(()=>window.botDeposits)).toEqual([8,16,24]);
    expect(await page.evaluate(() => state.game.clue)).toBeUndefined();
  } finally {
    await party.close();
  }
});
