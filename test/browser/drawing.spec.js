import {test,expect} from '@playwright/test';

test('Drawing Game passes private pages, preserves canvas edits, fits drawings and synchronizes owner-led reveals',async({page,browser})=>{
  test.setTimeout(100000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');await page.getByRole('button',{name:'Drawing Game',exact:true}).click();
  await page.getByRole('button',{name:'Host game',exact:true}).click();
  await expect(page.locator('.simple-lobby h1')).toHaveText('Drawing Game');
  await expect(page.locator('.starting-hand:not(.drawing-turn-options)')).toHaveCount(0);
  const code=await page.locator('.room-code').innerText();
  const contexts=[];const pages=[page];
  try{
    for(const [name,viewport] of [['Sketcher',{width:844,height:390}],['Guesser',{width:390,height:844}]]){
      const context=await browser.newContext({viewport,hasTouch:true,isMobile:true});contexts.push(context);
      const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));pages.push(p);
      await p.goto(`/?room=${code}`);await p.locator('#join-name').fill(name);await p.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
    }
    for(const p of pages)await p.getByRole('button',{name:'Ready',exact:true}).click();
    const spectatorContext=await browser.newContext({viewport:{width:1100,height:760}});
    contexts.push(spectatorContext);
    const spectator=await spectatorContext.newPage();spectator.on('pageerror',e=>errors.push(e.message));
    await spectator.goto(`/?watch=${code}`);
    await page.getByRole('button',{name:'Play game',exact:true}).click();
    await expect(spectator.locator('.drawing-spectating .drawing-opponents:not(.opponents-bottom) .opponent')).toHaveCount(2);
    await expect(spectator.locator('.drawing-spectating .opponents-bottom .opponent')).toHaveCount(1);
    await spectator.getByRole('button',{name:'Hide top bar'}).click();
    await expect(spectator.locator('.site-header')).toHaveAttribute('inert','');
    await expect(spectator.locator('.site-header')).toHaveCSS('height','0px');
    await spectator.getByRole('button',{name:'Show top bar'}).click();
    await expect(spectator.locator('.site-header')).not.toHaveAttribute('inert','');
    await expect(spectator.locator('.site-header')).toHaveCSS('height','64px');
    const toggle=await spectator.getByRole('button',{name:'Hide top bar'}).boundingBox();
    const brand=await spectator.locator('.brand').boundingBox();
    expect(brand.x).toBeGreaterThanOrEqual(toggle.x+toggle.width);
    await expect(pages[2].getByText('Turn your phone sideways')).toBeHidden();
    await expect(pages[2].locator('#drawing-phrase')).toBeVisible();
    await expect(pages[2].locator('.game-stage')).toHaveCSS('transform','matrix(0, 1, -1, 0, 0, 0)');
    const seatColors=await Promise.all(pages.map(p=>p.locator('.profile-avatar').evaluate(e=>getComputedStyle(e).backgroundColor)));
    expect(new Set(seatColors).size).toBe(3);
    const openingWidths=[];
    for(let i=0;i<3;i++){
      const input=pages[i].locator('#drawing-phrase');
      await expect(input).toBeVisible();
      await expect(pages[i].locator('.drawing-workspace > .drawing-page')).toHaveCSS('outline-color',seatColors[i]);
      openingWidths.push(await input.evaluate(element=>element.offsetWidth));
      await input.fill(`Secret ${i}`);
      await pages[i].locator('#drawing-ready').click();
    }
    for(let i=0;i<3;i++){
      const p=pages[i];await expect(p.locator('.drawing-workspace .revealed-phrase strong')).toHaveText(`Secret ${(i+2)%3}`);
      await expect(p.locator('.drawing-workspace .drawing-page')).toHaveCSS('outline-color',seatColors[(i+2)%3]);
      const stations=await p.locator('.drawing-opponents .opponent').evaluateAll(nodes=>nodes.map(node=>{
        const avatar=node.querySelector('.avatar'),book=node.querySelector('.drawing-booklet'),name=node.querySelector('strong');
        const center=e=>e.offsetLeft+e.offsetWidth/2;
        return {seat:state.players.findIndex(s=>s.id===node.dataset.playerId),avatar:getComputedStyle(avatar).backgroundColor,
          book:getComputedStyle(book).backgroundColor,delta:Math.abs(center(name)-center(node.querySelector('.drawing-seat-items')))};
      }));
      for(const station of stations){
        expect(station.avatar).toBe(seatColors[station.seat]);
        expect(station.book).toBe(seatColors[(station.seat+2)%3]);
        expect(station.delta).toBeLessThanOrEqual(1);
      }
      await expect(p.locator('canvas')).toHaveCount(0);
      await p.locator('[data-turn]:enabled').click();
      await p.getByRole('button',{name:'Draw Mode',exact:true}).click();
      const canvas=p.locator('canvas'),r=await canvas.boundingBox();
      await p.mouse.move(r.x+r.width*.4,r.y+r.height*.4);await p.mouse.down();await p.mouse.move(r.x+r.width*.6,r.y+r.height*.6,{steps:15});await p.mouse.up();
      await expect.poll(()=>p.evaluate(()=>state.game.round)).toBe(1);
      await p.getByRole('button',{name:'Undo',exact:true}).click();await p.getByRole('button',{name:'Redo',exact:true}).click();
      if(i===1){
        const before=await p.locator('.drawing-zoom').innerText();
        const cdp=await p.context().newCDPSession(p),x=r.x+r.width/2,y=r.y+r.height/2;
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-35,y,id:1},{x:x+35,y,id:2}]});
        await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-70,y,id:1},{x:x+70,y,id:2}]});
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await expect(p.locator('.drawing-zoom')).not.toHaveText(before);
        await p.getByRole('button',{name:'Fit',exact:true}).click();await cdp.detach();
      }
    }
    // Looking back cannot replace the draft with the source or discard redo.
    await pages[0].getByRole('button',{name:'Undo',exact:true}).click();
    await pages[0].getByRole('button',{name:'Exit Draw Mode',exact:true}).click();
    await pages[0].locator('[data-turn]:enabled').click();
    await expect(pages[0].locator('.drawing-workspace .revealed-phrase strong')).toHaveText('Secret 2');
    await pages[0].locator('[data-turn]:enabled').click();
    await pages[0].getByRole('button',{name:'Draw Mode',exact:true}).click();
    await pages[0].getByRole('button',{name:'Redo',exact:true}).click();
    await pages[0].getByRole('button',{name:'Exit Draw Mode',exact:true}).click();
    await expect.poll(()=>pages[0].locator('canvas').evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v))).toBe(true);
    // A remote readiness update must leave the other person's live ink intact.
    await pages[0].locator('#drawing-ready').click();
    const holder=pages[0].locator('.held-booklet .book-cover');
    const originalOwner=await pages[2].evaluate(()=>state.selfId);
    await expect(holder).toHaveAttribute('data-book-owner',originalOwner);
    await expect(holder).toContainText("Guesser's booklet");
    await expect(holder).toHaveCSS('background-color',seatColors[2]);
    const inkCount=await pages[1].evaluate(()=>{const c=document.querySelector('canvas');return c.getContext('2d').getImageData(0,0,c.width,c.height).data.filter((v,i)=>i%4===3&&v>0).length;});expect(inkCount).toBeGreaterThan(100);
    await pages[1].getByRole('button',{name:'Eraser',exact:true}).click();await expect(pages[1].getByRole('group',{name:'Eraser size'})).toBeVisible();
    // The browser can reconnect and recover the same private page from autosaved ink.
    await expect.poll(()=>pages[2].evaluate(async()=>{const me=state.players.find(p=>p.id===state.selfId);await request('update-profile',{name:me.name,avatar:me.avatar});return state.game.draft?.strokes?.length||0;})).toBeGreaterThan(0);
    await pages[2].reload();await pages[2].locator('[data-turn]:enabled').click();await expect(pages[2].locator('canvas')).toBeVisible();
    await pages[1].locator('#drawing-ready').click();await pages[2].locator('#drawing-ready').click();
    for(let i=0;i<3;i++){
      await expect(pages[i].locator('canvas')).toBeVisible();await expect(pages[i].locator('#drawing-phrase')).toHaveCount(0);await pages[i].locator('[data-turn]:enabled').click();
      const guess=pages[i].locator('#drawing-phrase');
      await expect(guess).toBeVisible();
      expect(Math.abs(await guess.evaluate(element=>element.offsetWidth)-openingWidths[i])).toBeLessThan(1);
      await expect(pages[i].locator('.drawing-workspace .drawing-page-number')).toBeVisible();
      await pages[i].locator('#drawing-phrase').fill(`Guess ${i}`);
      await pages[i].locator('[data-turn]:enabled').click();
      await expect(pages[i].locator('canvas')).toBeVisible();
      await pages[i].locator('[data-turn]:enabled').click();
      await expect(guess).toHaveValue(`Guess ${i}`);
      await pages[i].locator('#drawing-ready').click();
    }
    for(const p of pages){
      await expect(p.getByRole('button',{name:'Volunteer',exact:true})).toBeVisible();
      await expect(p.locator('.held-booklet')).toBeVisible();
      await expect(p.locator('.dashboard-profile .drawing-like-tally')).toHaveAttribute('aria-label','0 likes');
    }
    await expect(spectator.getByText('Waiting for someone to volunteer next')).toBeVisible();
    await expect(spectator.locator('.drawing-game button')).toHaveCount(0);
    await pages[2].getByRole('button',{name:'Volunteer',exact:true}).click();
    await expect(pages[2].locator('.drawing-workspace .revealed-phrase strong')).toHaveText('Secret 2');
    await pages[0].getByRole('button',{name:'Volunteer',exact:true}).click();
    await pages[1].getByRole('button',{name:'Volunteer',exact:true}).click();
    await expect(spectator.getByRole('img',{name:'Queue position 1'})).toBeVisible();
    await expect(spectator.getByRole('img',{name:'Queue position 2'})).toBeVisible();
    await expect(pages[0].getByRole('button',{name:'Volunteer',exact:true})).toBeDisabled();
    const upper=await spectator.locator('.drawing-opponents:not(.opponents-bottom)').boundingBox();
    const lower=await spectator.locator('.opponents-bottom').boundingBox();
    const table=await spectator.locator('.drawing-workspace .drawing-page').boundingBox();
    expect(table.y).toBeGreaterThanOrEqual(upper.y+upper.height);
    expect(table.y+table.height).toBeLessThanOrEqual(lower.y+1);
    for(const book of [2,1,0]){
      const owner=pages[book];
      await expect(owner.locator('.drawing-workspace .revealed-phrase strong')).toHaveText(`Secret ${book}`);
      const ownerId=await owner.evaluate(()=>state.selfId);
      const station=spectator.locator(`[data-booklet-station="${ownerId}"]`);
      await expect(station).toBeHidden();
      for(const p of pages)await expect(p.locator('.held-booklet')).toHaveCount(0);
      await expect(pages[(book+1)%3].getByRole('button',{name:'Next',exact:true})).toHaveCount(0);
      await expect(spectator.locator('.drawing-game button')).toHaveCount(0);
      await expect(owner.getByRole('button',{name:'Like page'})).toHaveCount(0);
      await owner.getByRole('button',{name:'Next',exact:true}).click();for(const p of pages)await expect(p.locator('.drawing-workspace .drawing-page-content canvas')).toBeVisible();
      if(book===2){
        await expect(pages[0].getByRole('button',{name:'Like page'})).toHaveCount(0);
        for(const voter of [pages[1],pages[2]])await voter.getByRole('button',{name:'Like page'}).click();
        await expect(spectator.locator('.drawing-workspace .booklet-likes > span')).toHaveCount(2);
        await expect(pages[0].locator('.dashboard-profile .drawing-like-tally')).toHaveAttribute('aria-label','2 likes');
      }
      await owner.getByRole('button',{name:'Back',exact:true}).click();for(const p of pages)await expect(p.locator('.drawing-workspace .drawing-page-content .revealed-phrase strong')).toHaveText(`Secret ${book}`);
      await owner.getByRole('button',{name:'Next',exact:true}).click();await owner.getByRole('button',{name:'Next',exact:true}).click();
      if(book===2){
        await expect(pages[1].getByRole('button',{name:'Like page'})).toHaveCount(0);
        await owner.getByRole('button',{name:'Like page'}).click();
        await expect(pages[1].locator('.dashboard-profile .drawing-like-tally')).toHaveAttribute('aria-label','1 like');
      }
      await owner.getByRole('button',{name:'Finish',exact:true}).click();
      if(book)await expect(pages[(book+1)%3].locator(`[data-player-id="${ownerId}"]`).getByRole('img',{name:'Booklet shown'})).toBeVisible();
      await expect(station).toBeVisible();
    }
    for(const p of pages){
      await expect(p.getByRole('heading',{name:'Game complete'})).toHaveCount(p===page?1:0);
      await expect(p.locator('.game-result .avatar')).toHaveCount(0);
      await expect(p.locator('.drawing-workspace')).toHaveCount(0);
      await expect(p.locator('.held-booklet').getByRole('img',{name:'Booklet shown'})).toHaveCount(0);
      await expect(p.getByRole('button',{name:'Volunteer',exact:true})).toBeEnabled();
    }
    for(const [index,label] of ['Finished in position 1','Finished in position 2','Lost'].entries()){
      await expect(pages[index].locator('.dashboard-profile').getByRole('img',{name:label})).toBeVisible();
      await expect(spectator.locator('.drawing-opponents').getByRole('img',{name:label})).toBeVisible();
    }
    await expect(spectator.getByRole('heading',{name:'Game complete'})).toHaveCount(0);
    await expect(spectator.locator('.drawing-game button')).toHaveCount(0);
    const panel=page.locator('.game-result-content');
    const center=await panel.boundingBox();
    for(const book of [0,1]){
      const owner=pages[book];
      await owner.getByRole('button',{name:'Volunteer',exact:true}).click();
      await expect(owner.locator('.drawing-workspace .revealed-phrase strong')).toHaveText(`Secret ${book}`);
      await expect(panel).toHaveCSS('transform','none');
      expect((await panel.boundingBox()).y).toBeGreaterThan(center.y+20);
      await expect(page.getByRole('button',{name:'Play again',exact:true})).toBeEnabled();
      await expect(pages[2].getByRole('button',{name:'Play again',exact:true})).toHaveCount(0);
      await expect(pages[2].getByRole('button',{name:'Volunteer',exact:true})).toBeEnabled();
      await owner.getByRole('button',{name:'Next',exact:true}).click();
      await expect(owner.getByRole('button',{name:'Like page'})).toHaveCount(0);
      await owner.getByRole('button',{name:'Next',exact:true}).click();
      await owner.getByRole('button',{name:'Finish',exact:true}).click();
      await expect(page.locator('.phase-reveal-ready').getByRole('button',{name:'Volunteer',exact:true})).toBeEnabled();
      await expect(panel).toHaveCSS('transform','none');
      expect((await panel.boundingBox()).y).toBeCloseTo(center.y,0);
      expect(await page.evaluate(()=>state.game.shownIds.length)).toBe(3);
    }
    await page.getByRole('button',{name:'Go to lobby',exact:true}).click();for(const p of pages)await expect(p.locator('.seat')).toHaveCount(3);
    expect(errors).toEqual([]);await page.screenshot({path:'test-results/drawing-lobby.png'});
  }finally{for(const c of contexts)await c.close();}
});
