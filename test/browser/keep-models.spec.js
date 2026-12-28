import {test,expect} from '@playwright/test';

test('Siegefall tower tiers have distinct models and all rigs have finite transforms',async({page})=>{
  await page.route('**/keep/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
  await page.goto('/keep/');
  const invalid=await page.evaluate(async()=>{
    const {castle,building,character,walk,drawBow,foundation,scaffolding,smoke}=await import('./models.js');
    const {plans,waveRules,waveCount}=await import('./rules.js');
    const models={castle:castle(),foundation:foundation(),site:scaffolding(),builder:character('builder',0x278bea)};
    smoke(models.site,.6);
    for(const type of Object.keys(plans))models[type]=building(type);
    const signature=model=>{
      const geometry=[];
      model.traverse(part=>{
        if(part.isMesh)geometry.push([part.geometry.attributes.position.count,part.material.color?.getHex(),
          part.count,part.position.toArray(),part.scale.toArray()]);
      });
      return JSON.stringify(geometry);
    };
    for(const type of ['bolt','cannon','frost','glaive','sniper']){
      models[type+'2']=building(type,2);
      models[type+'3']=building(type,3);
      if(new Set([models[type],models[type+'2'],models[type+'3']].map(signature)).size!==3){
        throw new Error('Tower tiers must differ visually '+type);
      }
    }
    models.damageAura=building('aura',2,'damage');
    models.speedAura=building('aura',2,'speed');
    if(new Set([models.aura,models.damageAura,models.speedAura].map(signature)).size!==3){
      throw new Error('Inactive, damage and speed auras must have distinct models');
    }
    const {head,gun}=models.bolt.userData;
    const [string]=head.userData.strings;
    drawBow(head,.5,plans.bolt.reload);
    const released=string.position.x;
    drawBow(head,plans.bolt.reload,plans.bolt.reload);
    if(string.position.x>=released||gun.parent!==head||string.parent!==head){
      throw new Error('Ballista must draw back independently of the rotating carriage');
    }
    for(let wave=1;wave<=waveCount;wave++){
      const {kind,flying,boss}=waveRules(wave);
      if(models[kind])throw new Error('Duplicate wave model '+kind);
      const unit=character(kind,undefined,flying,boss);
      walk(unit,.5,true);
      if(flying&&(unit.userData.wings?.length!==2||unit.userData.legs.length))throw new Error(kind);
      if(!flying&&!unit.userData.legs.length)throw new Error(kind);
      models[kind]=unit;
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
