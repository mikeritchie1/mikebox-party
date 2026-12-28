import {test,expect} from '@playwright/test';

test('Wildkeep models have finite transforms including batched parts and flying enemies',async({page})=>{
  await page.route('**/keep/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
  await page.goto('/keep/');
  const invalid=await page.evaluate(async()=>{
    const {castle,building,character,walk,drawBow}=await import('./models.js');
    const {plans,waveRules}=await import('./rules.js');
    const models={castle:castle()};
    for(const type of Object.keys(plans))models[type]=building(type);
    const {head,gun}=models.bolt.userData;
    const [string]=head.userData.strings;
    drawBow(head,.5,plans.bolt.reload);
    const released=string.position.x;
    drawBow(head,plans.bolt.reload,plans.bolt.reload);
    if(string.position.x>=released||gun.parent!==head||string.parent!==head){
      throw new Error('Ballista must draw back independently of the rotating carriage');
    }
    for(const kind of ['builder','wolf','goblin','ogre']){
      for(const flying of [false,true]){
        const unit=character(kind,0x278bea,flying,kind==='ogre');
        walk(unit,1,true);
        models[kind+(flying?' flying':'')]=unit;
      }
    }
    for(const wave of [7,14,21,28]){
      const {flyer}=waveRules(wave);
      const unit=character(flyer,undefined,true,false);
      walk(unit,.5,true);
      if(unit.userData.wings?.length!==2||unit.userData.legs.length)throw new Error(flyer);
      models[flyer]=unit;
    }
    const errors=[];
    for(const [name,model] of Object.entries(models)){
      model.updateMatrixWorld();
      model.traverse(part=>{
        if(!part.matrixWorld.elements.every(Number.isFinite)||
          (part.isInstancedMesh&&!part.instanceMatrix.array.every(Number.isFinite)))errors.push(name);
      });
    }
    return errors;
  });
  expect(invalid).toEqual([]);
});
