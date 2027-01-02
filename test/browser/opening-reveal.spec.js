import { test, expect } from '@playwright/test';
import { catalog } from '../../games/index.js';

const setupItems={
  'dead-drop':'.dd-tile',
  corridor:'.corridor-pawn',
  drawing:'[data-booklet-station]',
  durak:'.opponent-cards',
  shithead:'.opponent-cards',
  'love-letter':'.opponent-cards',
  pandemic:'.pandemic-checklist[aria-label="Setup checklist"]',
};

for(const {id,comingSoon,entryOnly} of catalog){
  if(comingSoon||entryOnly||id==='calendar')continue;
  test(`${id} reveals the roster in slot order before setup`,async({page:host,browser,baseURL})=>{
    const context=await browser.newContext({baseURL});
    try{
      await host.goto('/?game='+id);
      await host.getByRole('button',{name:'Host game',exact:true}).click();
      const code=await host.locator('.room-code').innerText();
      const lobbySeats=host.locator('.seat[data-player-id]');
      await host.getByRole('button',{name:'Add bot to empty slot 4',exact:true}).click();
      await expect(lobbySeats).toHaveCount(2);
      await host.getByRole('button',{name:'Add bot to empty slot 2',exact:true}).click();
      await expect(lobbySeats).toHaveCount(3);
      if(id==='dead-drop'){
        await host.getByRole('button',{name:'Add bot to empty slot 3',exact:true}).click();
        await expect(lobbySeats).toHaveCount(4);
      }
      const expected=await lobbySeats.evaluateAll(seats=>seats.map(seat=>seat.dataset.playerId));
      const spectator=await context.newPage();
      await spectator.goto('/?watch='+code);
      await expect(spectator.locator('.room-code')).toBeVisible();
      await spectator.evaluate(({count,setupItems,places})=>{
        const cues=[],bookletCues=[];
        playOpeningCue=()=>cues.push(performance.now());
        const cue=drawingSound;
        drawingSound=kind=>{if(kind==='booklet')bookletCues.push(performance.now());else cue(kind);};
        const visible=node=>getComputedStyle(node).visibility==='visible';
        const seats=new Map(),pieces=new Map();
        let sawEmptyRoster=false, setupBeforeRoster=false;
        let frame;
        const sample=()=>{
          const order=[...document.querySelectorAll('#app [data-player-id]')];
          if(order.length!==count)return;
          const shown=order.filter(visible);
          sawEmptyRoster||=shown.length===0;
          shown.forEach(seat=>{if(!seats.has(seat.dataset.playerId))seats.set(seat.dataset.playerId,performance.now());});
          const setup=[...document.querySelectorAll(setupItems)].filter(visible);
          setupBeforeRoster||=!!setup.length&&seats.size<count;
          for(const piece of setup){
            const id=piece.dataset.openingPiece||piece.dataset.bookletStation;
            if(id&&!pieces.has(id))pieces.set(id,performance.now());
          }
          if(seats.size===count&&(places?pieces.size===count:setup.length)){
            window.openingObservation={sawEmptyRoster,setupBeforeRoster,seats:[...seats],pieces:[...pieces],cues,bookletCues};
            cancelAnimationFrame(frame);
          }
        };
        const tick=()=>{frame=requestAnimationFrame(tick);if(state?.status==='playing')sample();};
        frame=requestAnimationFrame(tick);
      },{count:expected.length,setupItems:setupItems[id],places:['drawing','corridor'].includes(id)});
      await host.getByRole('button',{name:'Ready',exact:true}).click();
      await host.getByRole('button',{name:'Play game',exact:true}).click();
      await expect.poll(()=>spectator.evaluate(()=>window.openingObservation)).toBeTruthy();
      const result=await spectator.evaluate(()=>window.openingObservation);
      expect(result.sawEmptyRoster).toBe(true);
      expect(result.setupBeforeRoster).toBe(false);
      expect(result.seats.map(([id])=>id)).toEqual(expected);
      expect(result.cues).toHaveLength(expected.length);
      result.seats.forEach(([,time], index)=>expect(Math.abs(time-result.cues[index])).toBeLessThan(180));
      for(const entries of [result.seats,result.pieces]){
        for(let index=1;index<entries.length;index++)expect(entries[index][1]-entries[index-1][1]).toBeGreaterThan(80);
      }
      if(result.pieces.length)expect(result.pieces.map(([id])=>id)).toEqual(expected);
      if(id==='drawing'){
        expect(result.bookletCues).toHaveLength(expected.length);
        result.pieces.forEach(([,time],index)=>expect(Math.abs(time-result.bookletCues[index])).toBeLessThan(180));
      }
    }finally{
      await context.close();
    }
  });
}
