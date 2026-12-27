import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
import {act} from '../../games/drawing.js';
for(const initialViewport of [{width:1280,height:800},{width:844,height:390},{width:390,height:844}])test(`sketchbook previews, focused drawing and framed reveals at ${initialViewport.width}x${initialViewport.height}`,async({browser})=>{
 test.setTimeout(60000);
 const portrait=initialViewport.width<initialViewport.height;
 const viewport=portrait?{width:initialViewport.height,height:initialViewport.width}:initialViewport;
 const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));const mobile=viewport.width<1000,context=await browser.newContext({viewport:initialViewport,isMobile:mobile,hasTouch:mobile}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const layoutBox=async locator=>{
  const box=await locator.boundingBox();
  return portrait?{x:box.y,y:initialViewport.width-box.x-box.width,width:box.height,height:box.width}:box;
 };
 try{
  await page.goto(`http://127.0.0.1:${party.http.address().port}`);await page.getByRole('button',{name:'Drawing Game',exact:true}).click();await page.getByRole('button',{name:'Host game',exact:true}).click();await page.locator('[data-action=bot]').first().click();await page.locator('[data-action=ready]').click();await page.locator('[data-action=start]').click();
  if(portrait){
   await expect(page.getByText('Turn your phone sideways')).toBeHidden();
   await expect(page.locator('.game-stage')).toHaveCSS('transform','matrix(0, 1, -1, 0, 0, 0)');
  }
  if(!mobile){
   await expect(page.locator('[data-booklet-station]')).toHaveCount(1);
   await page.evaluate(()=>{
    const latest=state.game;
    const {bookletOwners,shownIds,phraseLimit,...older}=latest;
    state.game=older;render();state.game=latest;
   });
   await expect(page.locator('[data-booklet-station]')).toHaveCount(1);
  }
  await expect(page.locator('#drawing-phrase')).toHaveAttribute('maxlength','64');
  await expect(page.locator('#drawing-phrase')).toBeVisible();await expect(page.locator('.word-splash')).toHaveCount(0);expect(await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundImage)).not.toBe('none');await expect(page.locator('.drawing-page #drawing-phrase')).toBeVisible();await expect(page.locator('#drawing-phrase')).not.toHaveAttribute('placeholder',/.+/);await expect(page.locator('.drawing-progress,.drawing-round')).toHaveCount(0);await expect(page.locator('form #drawing-ready')).toBeVisible();await expect(page.locator('.drawing-actions #drawing-ready,.booklet-nav')).toHaveCount(0);await expect(page.locator('.drawing-workspace .drawing-page-number')).toHaveText('1 / 2');
  const square=async locator=>{
   const box=await layoutBox(locator);
   expect(box.width).toBeCloseTo(box.height,0);
   if(await locator.evaluate(el=>el.tagName==='BUTTON'))expect(await locator.evaluate(el=>{
    const text=[...el.childNodes].find(node=>node.nodeType===Node.TEXT_NODE&&node.textContent.trim());
    if(!text)return true;const range=document.createRange();range.selectNodeContents(text);
    const box=el.getBoundingClientRect();return [...range.getClientRects()].every(rect=>rect.left>=box.left+5&&rect.right<=box.right-5&&rect.top>=box.top+4&&rect.bottom<=box.bottom-4);
   })).toBe(true);
   return box.width;
  };
  const buttonSize=await square(page.locator('form #drawing-ready'));
  expect(await square(page.locator('.drawing-actions .emoji-control'))).toBeCloseTo(buttonSize,0);
  const order=await page.locator('.game-header-controls').evaluate(e=>[...e.children].slice(0,2).map(c=>c.className));expect(order[0]).toBe('header-room');expect(order[1]).toContain('spectator-control');
  await expect(page.locator('.drawing-workspace .drawing-page-timer')).toBeHidden();expect(await page.evaluate(()=>state.game.timer)).toBeNull();
  await expect(page.locator('.booklet-opening,.turn-sheet')).toHaveCount(0);
  const pageSize=await layoutBox(page.locator('.drawing-workspace > .drawing-page'));await page.evaluate(()=>{window.pageSounds=[];const sound=drawingSound;drawingSound=kind=>{pageSounds.push(kind);sound(kind);};});
  await page.screenshot({path:`test-results/sketchbook-word-${initialViewport.width}.png`});
  const room=party.rooms.get(await page.evaluate(()=>state.code)),g=room.game,self=g.players[0].id,bot=g.players[1].id;
  act(g,bot,{type:'submit',round:0,text:'A kite in the clouds'});const phrase=portrait?'Three cheerful ducks carry a red umbrella through the forest.':'A sleepy fox';await page.locator('#drawing-phrase').fill(phrase);await page.locator('#drawing-ready').click();await expect(page.locator('.booklet-exchange')).toHaveCount(2);await expect(page.locator('.booklet-exchange')).toHaveCount(0);await expect(page.locator('.drawing-workspace .revealed-phrase strong')).toHaveText('A kite in the clouds');
  await expect(page.locator('.booklet-opening,.booklet-turning')).toHaveCount(0);
  await page.locator('[data-turn]:enabled').click();await expect(page.locator('.turn-sheet')).toHaveCount(0);const scale=()=>page.locator('.drawing-page-timer i').evaluate(e=>new DOMMatrixReadOnly(getComputedStyle(e).transform).a);const initial=await scale();await expect.poll(scale).toBeLessThan(initial-.002);
  const drawingPage=await layoutBox(page.locator('.drawing-workspace > .drawing-page'));expect(drawingPage.width).toBe(pageSize.width);expect(drawingPage.height).toBe(pageSize.height);const preview=await layoutBox(page.locator('canvas'));
  await expect(page.locator('.booklet-next')).toHaveText('Ready');
  expect(await square(page.locator('.booklet-next'))).toBeCloseTo(buttonSize,0);
  await page.getByRole('button',{name:'Back',exact:true}).click();
  await expect(page.locator('.booklet-next')).toHaveText('Next');
  expect(await square(page.locator('.booklet-next'))).toBeCloseTo(buttonSize,0);
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await expect(page.locator('.drawing-tools')).toBeHidden();
  await expect(page.getByText('Click on page to draw',{exact:true})).toBeVisible();
  await expect(page.locator('[data-draw-focus]')).toHaveCSS('animation-name','drawing-mode-glow');
  const previewCanvas=await page.locator('canvas').boundingBox();
  await page.mouse.move(previewCanvas.x+previewCanvas.width*.3,previewCanvas.y+previewCanvas.height*.4);
  await page.mouse.down();await page.mouse.move(previewCanvas.x+previewCanvas.width*.7,previewCanvas.y+previewCanvas.height*.6,{steps:10});await page.mouse.up();
  await expect(page.locator('body')).not.toHaveClass(/drawing-focus/);
  expect(g.drafts[self]?.strokes.length||0).toBe(0);
  await page.locator('canvas').click();
  await expect(page.locator('body')).toHaveClass(/drawing-focus/);
  await expect(page.getByText('Click on page to draw',{exact:true})).toBeHidden();
  expect(g.drafts[self]?.strokes.length||0).toBe(0);
  await expect(page.getByRole('button',{name:'Exit Draw Mode',exact:true})).toHaveCSS('animation-name','drawing-mode-glow');
  await page.getByRole('button',{name:'Exit Draw Mode',exact:true}).click();
  await page.getByRole('button',{name:'Draw Mode',exact:true}).click();
  await expect(page.locator('body')).toHaveClass(/drawing-focus/);
  await expect(page.locator('.site-header')).toBeHidden();await expect(page.locator('.drawing-opponents .drawing-booklet')).toHaveCount(1);await expect(page.locator('.drawing-opponents')).toBeVisible();await expect(page.locator('.drawing-actions')).toBeVisible();await expect(page.locator('.drawing-actions .emoji-control')).toBeVisible();
  await expect(page.locator('.booklet-nav:not(.drawing-ready):visible')).toHaveCount(0);
  await expect(page.locator('.drawing-actions > #drawing-ready')).toBeVisible();
  const exitBox=await layoutBox(page.locator('[data-draw-focus]')),readyBox=await layoutBox(page.locator('#drawing-ready')),emojiBox=await layoutBox(page.locator('.drawing-actions .emoji-control'));
  expect(readyBox.x).toBeCloseTo(emojiBox.x,0);expect(readyBox.width).toBeCloseTo(emojiBox.width,0);
  expect(exitBox.height).toBeCloseTo(buttonSize,0);
  await square(page.locator('#drawing-ready'));
  const colorPicker=page.getByLabel('Brush color',{exact:true});
  await expect(colorPicker).toBeVisible();
  await expect(page.locator('.history-tools > *').nth(1)).toHaveText('Color');
  expect(await page.locator('.drawing-colors').evaluate(colors=>getComputedStyle(colors).gridTemplateColumns.split(' ').length)).toBe(4);
  await colorPicker.fill('#7153c9');
  await expect(page.locator('.drawing-tools input[type=range]')).toHaveCount(0);
  for(const name of ['Small','Large','Medium']){await page.getByRole('button',{name:`${name} brush`,exact:true}).click();await expect(page.getByRole('button',{name:`${name} brush`,exact:true})).toHaveAttribute('aria-pressed','true');}
  expect(readyBox.y).toBeGreaterThanOrEqual(exitBox.y+exitBox.height);expect(readyBox.x+readyBox.width).toBeCloseTo(exitBox.x+exitBox.width,0);
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const canvas=await layoutBox(page.locator('canvas')),tools=await layoutBox(page.locator('.drawing-tools'));
  if(mobile){expect(await page.locator('.drawing-tools').evaluate(e=>e.scrollHeight<=e.clientHeight+1)).toBe(true);expect(canvas.height).toBeGreaterThan(viewport.height-70);expect(canvas.width).toBeGreaterThan(viewport.width-250);expect(tools.x+tools.width).toBeLessThanOrEqual(canvas.x);const brushTarget=await page.getByRole('button',{name:'Brush',exact:true}).boundingBox();expect(brushTarget.width).toBeGreaterThanOrEqual(44);expect(brushTarget.height).toBeGreaterThanOrEqual(44);}else {expect(canvas.height).toBeGreaterThan(preview.height);expect(tools.y).toBeGreaterThanOrEqual(canvas.y+canvas.height);}
  const onscreen=await page.locator('canvas').boundingBox();
  await page.mouse.move(onscreen.x+onscreen.width*.25,onscreen.y+onscreen.height*.3);await page.mouse.down();await page.mouse.move(onscreen.x+onscreen.width*.7,onscreen.y+onscreen.height*.65,{steps:12});await page.mouse.up();
  await expect.poll(()=>g.drafts[self]?.strokes.length||0).toBe(1);const saved=structuredClone(g.drafts[self].strokes);
  expect(saved[0].color).toBe('#7153c9');
  await page.screenshot({path:`test-results/sketchbook-focus-${initialViewport.width}.png`});await page.getByRole('button',{name:'Exit Draw Mode',exact:true}).click();await expect(page.locator('.site-header')).toBeVisible();await expect(page.locator('.drawing-opponents')).toBeVisible();
  expect(g.drafts[self].strokes).toEqual(saved);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const ink=await page.locator('canvas').evaluate(c=>{const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let x0=c.width,y0=c.height,x1=0,y1=0;for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(pixels[(y*c.width+x)*4+3]){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}return{x0,y0,x1,y1,w:c.width,h:c.height};});
  expect(ink.x0).toBeGreaterThan(5);expect(ink.y0).toBeGreaterThan(5);expect(ink.x1).toBeLessThan(ink.w-5);expect(ink.y1).toBeLessThan(ink.h-5);expect(ink.x1).toBeGreaterThan(ink.x0);
  await page.screenshot({path:`test-results/sketchbook-preview-${initialViewport.width}.png`});await page.locator('#drawing-ready').click();
  await expect(page.locator('.booklet-closing')).toHaveCount(0);
  const heldTimer=page.locator('.held-booklet-timer');await expect(heldTimer).toBeVisible();
  const heldScale=()=>heldTimer.locator('i').evaluate(e=>new DOMMatrixReadOnly(getComputedStyle(e).transform).a);const heldInitial=await heldScale();await expect.poll(heldScale).toBeLessThan(heldInitial-.002);
  act(g,bot,{type:'submit',round:1,strokes:saved});await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await expect(page.locator('.booklet-exchange[data-exchange="incoming"] .book-cover')).toHaveAttribute('data-book-owner',self);
  await expect(page.locator('.drawing-workspace')).toHaveCount(0);
  const booklet=page.locator('.drawing-workspace > .drawing-page');
  const content=booklet.locator('.drawing-page-content:not(.booklet-flipping-leaf)');
  await expect(page.getByRole('button',{name:'Volunteer',exact:true})).toBeVisible();
  const held=page.locator('.held-booklet');
  await expect(held).toContainText("Player's booklet");
  const heldBounds=await layoutBox(held);
  const volunteerBounds=await layoutBox(page.getByRole('button',{name:'Volunteer',exact:true}));
  expect(volunteerBounds.height).toBeCloseTo(buttonSize,0);
  expect(volunteerBounds.width).toBeGreaterThanOrEqual(buttonSize);
  if(mobile)expect(volunteerBounds.width).toBeGreaterThan(buttonSize);
  expect(volunteerBounds.y+volunteerBounds.height).toBeLessThan(heldBounds.y);
  expect(volunteerBounds.x+volunteerBounds.width/2).toBeCloseTo(heldBounds.x+heldBounds.width/2,0);
  expect(heldBounds.y).toBeLessThan(viewport.height);
  expect(heldBounds.y+heldBounds.height).toBeGreaterThan(viewport.height);
  await expect(page.locator('[data-booklet-station]')).toHaveCount(1);
  expect(await page.locator('[data-booklet-station]').evaluateAll(nodes=>nodes.every(node=>node.dataset.owner===node.dataset.bookletStation))).toBe(true);
  await page.getByRole('button',{name:'Volunteer',exact:true}).click();
  await expect(held.getByRole('img',{name:'Volunteering'})).toBeVisible();
  await expect(page.locator('.drawing-workspace .drawing-page')).toHaveCount(0);
  await expect(page.locator('.booklet-opening')).toBeVisible();
  await expect(held).toHaveCount(0);
  await expect(page.locator('.booklet-opening')).toHaveCount(0);
  await expect(content.locator('.revealed-phrase strong')).toHaveText(phrase);
  await expect(page.locator('.turn-sheet')).toHaveCount(0);
  const back=page.getByRole('button',{name:'Back',exact:true}),next=page.getByRole('button',{name:'Next',exact:true});
  const [paper,left,right]=await Promise.all([booklet,back,next].map(layoutBox));
  expect(left.x+left.width).toBeLessThan(paper.x);
  expect(right.x).toBeGreaterThan(paper.x+paper.width);
  for(const button of [left,right])expect(button.y+button.height/2).toBeCloseTo(paper.y+paper.height/2,0);
  await back.click();
  await expect(content.locator('.book-cover')).toBeVisible();
  await expect(back).toHaveCount(0);
  await page.screenshot({path:`test-results/book-cover-${initialViewport.width}.png`});
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await expect(content.locator('.booklet-heading')).toContainText("Player's booklet");
  await expect(page.locator('.turn-sheet')).toHaveCount(0);
  await expect(content.locator('.booklet-heading')).not.toContainText(/Booklet \d+ of/);
  await expect(page.getByRole('button',{name:'Like page'})).toHaveCount(0);
  await expect(page.locator('.drawing-workspace .drawing-page-number')).toHaveText('1 / 2');
  await expect(page.locator('.drawing-opponents')).toBeVisible();
  await expect(content.locator('.revealed-phrase strong')).toHaveText(phrase);
  expect(await content.locator('.revealed-phrase').evaluate(e=>e.scrollHeight<=e.clientHeight+1&&e.scrollWidth<=e.clientWidth+1)).toBe(true);
  if(mobile){
   const book=await booklet.boundingBox();
   if(portrait){
    await page.mouse.move(book.x+book.width*.5,book.y+book.height*.8);await page.mouse.down();await page.mouse.move(book.x+book.width*.5,book.y+book.height*.2,{steps:6});await page.mouse.up();
   }else{
    await page.mouse.move(book.x+book.width*.8,book.y+book.height*.5);await page.mouse.down();await page.mouse.move(book.x+book.width*.2,book.y+book.height*.5,{steps:6});await page.mouse.up();
   }
  }else{
   await booklet.hover();
   await page.mouse.wheel(0,100);
  }
  await expect(page.locator('[data-flip=forward]')).toBeVisible();
  await expect(content.locator('canvas')).toBeVisible();
  const fill=await content.locator('canvas').evaluate(canvas=>{
    const {width,height}=canvas;
    const pixels=canvas.getContext('2d').getImageData(0,0,width,height).data;
    let left=width,right=0,top=height,bottom=0;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      if(!pixels[(y*width+x)*4+3])continue;
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    return Math.max((right-left+1)/width,(bottom-top+1)/height);
  });
  expect(fill).toBeGreaterThan(.86);
  expect(fill).toBeLessThan(.98);
  const like=page.getByRole('button',{name:'Like page'});
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed','true');
  await expect(content.locator('.booklet-likes')).toHaveAttribute('aria-label','1 like');
  await expect(page.locator('.drawing-opponents .drawing-like-tally')).toHaveAttribute('aria-label','1 like');
  await page.getByRole('button',{name:'Back',exact:true}).click();
  await expect(page.locator('[data-flip=backward]')).toBeVisible();
  await expect(content.locator('.revealed-phrase strong')).toHaveText(phrase);
  expect(await page.evaluate(()=>pageSounds)).toEqual(expect.arrayContaining(['handoff','page','volunteer']));
  await page.screenshot({path:`test-results/sketchbook-reveal-${initialViewport.width}.png`});
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await expect(next).toHaveCount(0);
  await page.getByRole('button',{name:'Finish',exact:true}).click();
  await expect(page.locator('.booklet-landing')).toBeVisible();
  await expect(page.locator('.booklet-cover-flight')).toBeVisible();
  await expect(content.locator('.booklet-heading')).not.toContainText(/Booklet \d+ of/);
  await expect(content.locator('.booklet-heading')).not.toContainText("Player's booklet");
  await expect(page.locator('.booklet-nav')).toHaveCount(0);
  await expect(content.locator('canvas')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Game complete'})).toBeVisible({timeout:10000});
  await expect(page.locator('.result-announcement h1')).toHaveCSS('color','rgb(65, 40, 23)');
  const replay=page.getByRole('button',{name:'Volunteer',exact:true});
  await expect(replay).toBeEnabled();
  const resultBounds=await layoutBox(page.locator('.game-result-content'));
  expect(resultBounds.y+resultBounds.height).toBeLessThan((await layoutBox(replay)).y);
  await expect(page.locator('.drawing-opponents')).toBeVisible();
  await expect(booklet).toHaveCount(0);
  await page.screenshot({path:`test-results/drawing-result-room-${initialViewport.width}.png`});
  if(!mobile){
   const spectator=await context.newPage();
   await spectator.goto(`http://127.0.0.1:${party.http.address().port}/?watch=${room.code}`);
   await expect(spectator.locator('.drawing-spectating')).toBeVisible();
   room.hostId=await spectator.evaluate(()=>state.selfMemberId);
   await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
   await expect(page.locator('.game-result')).toHaveCount(0);
   await expect(spectator.getByRole('button',{name:'Play again',exact:true})).toBeVisible();
   await expect(spectator.getByRole('button',{name:'Volunteer',exact:true})).toHaveCount(0);
   await spectator.getByRole('button',{name:'Go to lobby',exact:true}).click();
   await expect(page.locator('.simple-lobby')).toBeVisible();
  }
  expect(errors).toEqual([]);
 }finally{await context.close();await party.close();}
});
