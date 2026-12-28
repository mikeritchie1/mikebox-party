import {campaignEnemies} from './campaign.js';

const bone=0xe7d5ad,iron=0x292637,dark=0x22182b,brass=0xa67541;
const sides=[-1,1];

// Forms share articulated rigs, but their major masses and attachments are
// laid out individually. Each chapter has ten different profiles.
const forms={
  crab(r){
    r.ball(0,.46,-.05,.54,.27,.47);r.rock(0,.55,-.10,.48,.22,.36);
    r.eyes(.15,.65,.34);r.feet(6,.48,.42,.32);
    for(const s of sides){
      r.rod([s*.31,.48,.13],[s*.72,.42,.41],.10);
      r.ball(s*.75,.44,.55,.22,.15,.23,r.accent);
      for(const dx of [-.1,.1])r.spike(s*.75+dx,.45,.75,.085,.37).rotation.x=Math.PI/2;
    }
  },
  wraith(r){
    r.ball(0,.81,0,.22,.37,.19);r.ball(0,1.14,.13,.19,.19,.17,dark);r.eyes(.07,1.16,.278);
    for(let i=-2;i<=2;i++){
      if(r.kind==='kelpwraith'){
        r.rod([i*.10,.67,-.10],[i*.16,.23,Math.sin(i)*.15],.078);
        r.leaf(i*.16,.33,Math.sin(i)*.15,.16,.25,.09,r.accent);
      }else r.spike(i*.12,.39,-Math.abs(i)*.11,.135,.62,r.accent).rotation.set(Math.PI-.18,0,i*.14);
    }
    for(const s of sides)r.rod([s*.13,.84,0],[s*.48,.72,.12],.075);
    r.hover();
  },
  shield(r){
    r.upright(.43,.67,.24,1.28);r.block(0,.71,.37,.76,.59,.11,r.accent);
    r.ball(0,.71,.46,.26,.24,.07,bone);
    for(const s of sides)r.spike(s*.27,1.31,.08,.108,.42,r.accent).rotation.z=-s*.4;
    r.rod([.49,.17,.23],[.49,1.74,.23],.045,brass);r.spike(.49,1.75,.23,.077,.22,bone);
  },
  worm(r){
    r.coil(.31,.46,7,true);r.ball(0,.53,.62,.29,.28,.24,dark);
    if(r.kind==='chainworm'){
      for(const s of sides){
        r.disk(s*.27,.51,.55,.23,.09,brass).rotation.z=Math.PI/2;
        r.block(s*.19,.57,.80,.25,.18,.17,r.accent);
      }
    }else for(let i=0;i<10;i++){const a=i*Math.PI/5;r.spike(.225*Math.cos(a),.53+.225*Math.sin(a),.83,.044,.15,r.accent).rotation.x=Math.PI/2;}
  },
  turtle(r){
    r.feet(4,.36,.37,.35);r.ball(0,.48,-.12,.53,.36,.61);r.rock(0,.70,-.18,.47,.30,.49,r.accent);
    r.ball(0,.39,.56,.19,.16,.28);r.eyes(.12,.44,.77);
    for(const s of sides)for(let i=0;i<3;i++)r.rock(s*.37,.52,i*.22-.36,.17,.13,.14,r.accent);
  },
  eel(r){
    r.coil(.18,.42,9);r.ball(0,.57,.60,.21,.19,.33);r.eyes(.12,.63,.82);
    for(let i=0;i<6;i++){
      const ice=r.kind==='sleetcoil';
      r.spike(ice?(i%2 ? .09 : -.09):0,.65+i*.019,.48-i*.18,.071,
        ice ? .45-i*.023 : .27-i*.017,r.accent).rotation.x=-.50;
    }
  },
  ray(r){
    r.ball(0,.38,0,.33,.16,.58);r.eyes(.13,.43,.48);
    r.wings(1.12,.20,.69,r.accent);r.rod([0,.29,-.41],[.19,.18,-1.05],.042);
  },
  siren(r){
    r.coil(.19,.26,6);r.ball(0,.72,.28,.28,.41,.16);r.ball(0,1.22,.32,.19,.20,.16);
    r.eyes(.071,1.25,.46);r.horns(.48,1.35);
    for(const s of sides)for(let i=0;i<3;i++)r.spike(s*(.26+.09*i),.66+i*.11,.18,.074,.51,r.accent).rotation.z=-s*1.16;
  },
  angler(r){
    r.feet(4,.35,.44,.41);r.ball(0,.64,-.08,.51,.46,.49);r.ball(0,.52,.41,.43,.22,.28,dark);r.eyes(.27,.75,.42);
    for(let i=-2;i<=2;i++)r.spike(i*.13,.49,.63,.043,.21,bone).rotation.z=Math.PI;
    r.rod([0,.91,.12],[0,1.44,.55],.044);r.ball(0,1.40,.69,.127,.105,.127,r.accent);
  },
  wyrm(r){
    r.coil(.32,.42,9);r.rod([0,.53,.27],[0,1.06,.44],.25);r.ball(0,1.23,.58,.35,.24,.39);
    r.eyes(.21,1.28,.87);r.horns(.55,1.47);
    for(const s of sides)for(let i=0;i<3;i++){
      if(r.kind==='riftdevourer'){
        r.rod([s*.22,1.12,.34],[s*(.43+.12*i),1.29+.15*i,.22-i*.19],.072);
        r.ball(s*(.43+.12*i),1.29+.15*i,.22-i*.19,.098,.107,.097,r.accent);
      }else r.spike(s*(.29+.12*i),1.05-.12*i,.42-.12*i,.10,.50,r.accent).rotation.z=-s*1.03;
    }
  },
  runner(r){
    r.quad(.28,.32,.45,.28);r.block(0,.42,-.1,.47,.29,.53);r.eyes(.12,.51,.65);
    r.rod([0,.35,-.33],[.31,.59,-.82],.037,r.accent);r.disk(0,.66,-.14,.22,.05,r.accent);
    r.block(0,.82,-.14,.34,.075,.11,brass);
  },
  hammer(r){
    r.upright(.44,.72,.28,1.28,true);r.arm(1,.38,.99,.53);
    r.block(.57,.37,.31,.51,.30,.36,r.accent);r.arm(-1,.37,.96,.44);
    r.rod([-.16,.85,.25],[.21,.45,.28],.08,brass);
  },
  kettle(r){
    r.feet(4,.37,.28,.31);r.ball(0,.64,0,.50,.50,.45);r.disk(0,1.02,0,.46,.10,r.accent);
    r.rod([0,.82,.26],[0,.99,.75],.115,iron);r.ball(0,.98,.78,.115,.10,.11,r.accent);
    r.rod([-.36,.59,-.17],[-.44,1.46,-.23],.10,r.accent);r.disk(-.44,1.46,-.23,.19,.09,iron);
  },
  spider(r){
    r.feet(8,.50,.38,.37,true);r.ball(0,.55,-.22,.44,.36,.49);r.ball(0,.47,.31,.28,.25,.28);
    r.eyes(.13,.53,.52);
    if(r.kind==='gearmite')for(let i=-1;i<=1;i++)r.disk(i*.23,.83,-.24,.136,.09,r.accent);
    else{
      r.ball(0,.74,-.42,.37,.37,.37);
      for(let i=-1;i<=1;i++)r.rock(i*.22,.94,-.44,.12,.15,.21,r.accent);
    }
  },
  rotor(r){
    r.ball(0,.38,0,.29,.28,.44);r.eyes(.12,.43,.37);r.block(0,.12,.04,.46,.15,.10,r.accent);
    r.rod([0,.59,0],[0,.91,0],.059);r.rotor(.91);
  },
  sentinel(r){
    r.upright(.70,.66,.31,1.23,true);r.block(0,1.24,.14,.52,.34,.39,iron);
    r.block(0,1.24,.365,.34,.055,.031,r.accent);
    for(const s of sides){r.arm(s,.63,1.01,.53);r.block(s*.52,1.06,0,.28,.23,.44);}
  },
  slug(r){
    r.coil(.26,.33,6,true);r.ball(0,.50,.43,.37,.27,.36);r.eyes(.19,.56,.65);
    for(let i=0;i<5;i++)r.disk(0,.70,-.56+i*.17,.34,.075,i%2?r.accent:iron).rotation.x=Math.PI/2;
  },
  bell(r){
    r.feet(4,.32,.34,.43);r.disk(0,.49,0,.53,.16,r.accent);r.ball(0,.72,0,.47,.40,.45);
    r.disk(0,1.13,0,.14,.13,iron);r.ball(0,.34,.40,.13,.19,.10,r.accent);
    r.rod([-.51,.49,0],[-.40,1.32,0],.064);r.rod([.51,.49,0],[.40,1.32,0],.064);
    r.rod([-.40,1.32,0],[.40,1.32,0],.065);
    if(r.kind==='mourningbell')r.skull(1.22,.28);
    else for(const s of sides)r.block(s*.52,.70,.13,.21,.19,.24,brass);
  },
  colossus(r){
    r.upright(.82,.80,.37,1.63,true);r.block(0,1.61,.17,.36,.33,.37,iron);
    r.block(0,.99,.34,.36,.30,.08,r.accent);
    for(const s of sides){
      r.block(s*.45,1.18,0,.32,.35,.53);r.arm(s,.52,1.23,.71);
      r.rod([s*.19,1.26,-.14],[s*.24,1.99,-.20],.093,brass);
      r.disk(s*.24,1.99,-.20,.16,.11,iron);
    }
  },
  skeleton(r){
    r.feet(2,.15,0,.40);r.rod([0,.33,0],[0,1.08,0],.069,bone);
    for(let i=0;i<5;i++)r.ball(0,.54+i*.077,0,.22-i*.009,.026,.12,bone);
    r.skull(1.10,.12);
    for(const s of sides)r.arm(s,.22,.87,.39);
  },
  skull(r){
    r.skull(.58,.12);r.block(0,.30,.19,.31,.086,.32,bone);
    for(const s of sides)r.rod([s*.14,.48,.08],[s*.39,.64,-.35],.076,r.accent);
    r.hover();
  },
  coffin(r){
    r.feet(2,.18,0,.41);r.block(0,.78,0,.51,.75,.31);
    r.block(0,1.13,0,.62,.21,.33,r.accent);r.block(0,.63,.22,.35,.59,.085,r.accent);
    r.rod([0,.39,.29],[0,1.13,.29],.034,dark);r.skull(1.41,.06);
    for(const s of sides)r.arm(s,.31,.89,.44);
  },
  hound(r){
    r.quad(.30,.38,.52,.36);r.ball(0,.66,.55,.23,.23,.24);r.ball(0,.53,.75,.20,.11,.27,dark);
    r.eyes(.14,.68,.72);
    for(const s of sides)r.spike(s*.14,.87,.44,.085,.33).rotation.z=-s*.39;
    for(let i=0;i<4;i++){
      if(r.kind==='hellhound')r.spike(0,.84,-.40+i*.20,.084,.41,r.accent).rotation.x=-.55;
      else r.ball(0,.65,-.40+i*.20,.34,.057,.085,r.accent);
    }
  },
  reaper(r){
    r.upright(.35,.79,.25,1.54);r.ball(0,1.48,.11,.27,.26,.22,dark);r.eyes(.081,1.49,.309);
    r.rod([.53,.29,.28],[.42,1.87,.22],.045);
    if(r.kind==='hornreaver'){
      r.horns(.64,1.69);
      r.rock(.46,1.65,.28,.29,.37,.104,r.accent);
    }else{
      r.rod([.42,1.84,.22],[.11,1.97,.22],.079,r.accent);
      r.spike(-.14,1.92,.22,.10,.57,r.accent).rotation.z=1.33;
    }
  },
  brute(r){
    r.upright(.78,.77,.34,1.27);r.ball(0,.67,.12,.41,.33,.27);
    for(const s of sides){r.arm(s,.48,.96,.59);r.ball(s*.42,.96,.02,.23,.22,.22,r.accent);}
    if(r.kind==='lavamaul'){
      for(const s of sides)r.rock(s*.46,1.20,.08,.30,.31,.31,r.accent);
      r.rock(0,.79,.35,.24,.24,.09,r.accent);
    }else for(let i=0;i<5;i++)r.rod([-.20+i*.084,.55,.34],[-.15+i*.084,.71,.34],.026,dark);
  },
  chains(r){
    r.upright(.52,.76,.26,1.37,true);r.horns(.42,1.47);
    for(let i=0;i<8;i++){
      const s=i%2?1:-1;
      r.disk(s*(.28+Math.floor(i/2)*.05),.69-Math.floor(i/2)*.13,.38,.104,.038,i%2?r.accent:iron)
        .rotation.x=Math.PI/2;
    }
    if(r.kind==='fetterfiend'){
      r.rock(-.44,.71,.31,.25,.30,.23,r.accent);
      r.rod([.32,.44,.15],[.67,.20,.56],.053,iron);
      r.ball(.71,.21,.57,.19,.21,.19,iron);
    }
  },
  lich(r){
    r.feet(2,.15,0,.40);r.spike(0,.64,0,.48,1);r.ball(0,1.09,0,.38,.30,.24);r.skull(1.49,.16);r.horns(.48,1.63);
    for(const s of sides){
      r.rod([s*.31,1.10,.06],[s*.55,1.39,.40],.083,bone);
      r.ball(s*.58,1.52,.41,.126,.155,.126,r.accent);
    }
  },
  twig(r){
    r.feet(2,.12,0,.46);r.rod([0,.31,0],[0,.89,0],.13);r.rock(0,.91,.11,.22,.22,.19);
    r.eyes(.084,.92,.25);
    for(const s of sides){r.rod([0,.69,0],[s*.39,.94,.02],.052);r.leaf(s*.37,1,.02,.22,.15,.13,r.accent);}
  },
  boar(r){
    r.quad(.35,.33,.52,.43);r.ball(0,.44,.57,.28,.20,.31);r.eyes(.17,.54,.76);
    for(let i=0;i<6;i++)r.spike(0,.78-i*.026,.32-i*.14,.102,.42-i*.035,r.accent).rotation.x=-.44;
    for(const s of sides)r.spike(s*.20,.39,.77,.064,.31,bone).rotation.set(.74,0,-s*.37);
  },
  mushroom(r){
    r.feet(2,.14,0,.34);r.disk(0,.46,0,.15,.44,bone);r.eyes(.07,.54,.153);
    r.ball(0,.80,0,.56,.26,.46);
    for(let i=0;i<7;i++){const a=i*2.4;r.ball(Math.cos(a)*.35,.96,Math.sin(a)*.27,.072,.03,.072,r.accent);}
  },
  mantis(r){
    r.feet(4,.38,.29,.48,true);r.rod([0,.46,-.24],[0,1.17,.27],.17);
    r.ball(0,1.19,.35,.22,.17,.20);r.eyes(.17,1.22,.43);
    for(const s of sides){
      r.rod([s*.13,.89,.12],[s*.52,.92,.40],.071);
      r.spike(s*.53,1.04,.58,.080,.65,r.accent).rotation.x=1.05;
    }
  },
  tree(r){
    r.feet(2,.23,0,.48);r.rod([0,.28,0],[.06,1.45,0],.31);r.eyes(.14,1.05,.28);
    for(const s of sides){
      r.rod([s*.19,1.09,.01],[s*.63,.64,.11],.13);
      r.rod([s*.18,1.24,-.09],[s*.48,1.65,-.18],.091);
      r.leaf(s*.36,1.53,-.11,.49,.25,.39,r.accent);
    }
  },
  plant(r){
    r.feet(4,.27,.21,.36,true);r.rod([0,.3,0],[.05,.94,.16],.13);r.ball(0,.95,.26,.36,.29,.34);
    r.ball(0,1,.48,.28,.19,.15,dark);
    for(let i=-2;i<=2;i++)r.spike(i*.099,1.15,.55,.048,.19,r.accent).rotation.z=Math.PI;
    for(const s of sides)r.leaf(s*.27,.59,.10,.34,.10,.18,r.accent);
  },
  chimera(r){
    r.quad(.42,.41,.55,.53);
    for(const s of sides){r.ball(s*.25,.75,.49,.22,.24,.29);r.spike(s*.35,1.01,.43,.107,.34,bone).rotation.z=-s*.39;}
    r.eyes(.31,.77,.70);r.rod([0,.58,-.39],[.25,1.09,-.86],.088,r.accent);
    r.ball(.25,1.13,-.87,.13,.17,.14,r.accent);
  },
  drake(r){
    r.ball(0,.43,-.14,.30,.24,.51);r.ball(0,.56,.42,.22,.19,.32);r.eyes(.14,.60,.63);
    r.wings(.97,.35,.44,r.accent);r.horns(.32,.72);
    r.rod([0,.32,-.44],[.29,.34,-1.04],.061);r.spike(.28,.37,-1.14,.085,.29,r.accent).rotation.x=-1.25;
  },
  ancient(r){
    r.feet(2,.34,0,.50);r.rod([0,.37,0],[0,1.53,0],.37);r.eyes(.19,1.15,.31);
    r.rock(0,1.47,0,.39,.23,.35);
    for(const s of sides){
      r.rod([s*.27,1.27,0],[s*.76,.65,.11],.17);
      for(let i=0;i<3;i++){
        r.rod([s*.20,1.27,-.04],[s*(.52+i*.12),1.64+i*.12,.04-i*.22],.081);
        r.leaf(s*(.55+i*.13),1.69+i*.13,.04-i*.22,.40,.21,.30,r.accent);
      }
    }
  },
  crystal(r){
    r.feet(6,.33,.30,.29);r.rock(0,.48,0,.35,.32,.37);r.eyes(.13,.54,.33);
    for(let i=-2;i<=2;i++)r.spike(i*.14,.77,-.04,.11,.56-Math.abs(i)*.08,r.accent).rotation.z=-i*.29;
  },
  bear(r){
    r.quad(.45,.43,.55,.46);r.ball(0,.79,.47,.31,.32,.29);r.ball(0,.64,.69,.22,.17,.30,dark);
    r.eyes(.16,.89,.64);
    for(const s of sides){r.ball(s*.22,1.02,.38,.105,.113,.09);r.rock(s*.35,.74,-.13,.19,.29,.33,r.accent);}
  },
  boulder(r){
    r.feet(2,.24,0,.44);r.rock(0,.8,0,.52,.49,.44);r.rock(0,1.28,.17,.28,.26,.28);r.eyes(.13,1.31,.38);
    for(const s of sides){r.rock(s*.51,.86,0,.33,.33,.31);r.rock(s*.62,.59,.08,.24,.30,.24,r.accent);}
  },
  prism(r){
    r.spike(0,.69,0,.29,.62);r.spike(0,.27,0,.24,.53,r.accent).rotation.z=Math.PI;
    r.eyes(.069,.55,.20);r.wings(.65,.12,.22,r.accent);
  },
  owl(r){
    r.ball(0,.49,0,.30,.34,.29);r.ball(0,.76,.14,.33,.23,.27);
    for(const s of sides)r.ball(s*.139,.77,.35,.14,.15,.06,r.accent);
    r.eyes(.14,.78,.40);r.spike(0,.66,.42,.062,.18,bone).rotation.x=1.36;
    r.wings(1.04,.31,.47,r.accent);
  },
  walrus(r){
    r.feet(4,.32,.24,.25);r.ball(0,.45,-.13,.50,.38,.51);r.ball(0,.57,.42,.36,.29,.32);r.eyes(.17,.68,.659);
    for(const s of sides)r.spike(s*.18,.31,.65,.061,.51,bone).rotation.z=Math.PI+s*.14;
  },
  lancer(r){
    r.upright(.53,.74,.26,1.39,true);r.horns(.44,1.53);
    r.rod([.52,.23,.24],[.58,1.66,.63],.051,brass);
    r.spike(.60,1.79,.68,.106,.34,r.accent);
    r.disk(-.33,.76,.40,.23,.10,r.accent).rotation.x=Math.PI/2;
  },
  mammoth(r){
    r.quad(.55,.49,.58,.64);r.ball(0,.92,.47,.35,.38,.31);r.eyes(.20,1.00,.70);
    r.rod([0,.86,.63],[0,.33,.93],.104);
    for(const s of sides){
      r.ball(s*.33,.83,.44,.16,.34,.23);
      r.spike(s*.27,.65,.98,.086,.65,bone).rotation.set(1.03,0,-s*.39);
    }
  },
  titan(r){
    r.upright(.76,.93,.37,1.70);r.horns(.65,1.86);
    r.rock(0,.96,.28,.39,.30,.20,r.accent);
    for(const s of sides){r.rock(s*.53,1.30,.0,.29,.27,.31);r.rod([s*.52,1.19,0],[s*.76,.62,.15],.14);}
    for(let i=-2;i<=2;i++)r.spike(i*.16,1.80,-.20,.10,.58-Math.abs(i)*.07,r.accent).rotation.z=-i*.19;
  },
  moth(r){
    r.ball(0,.42,0,.18,.20,.39);r.eyes(.105,.48,.268);
    r.wings(.77,.48,.56,r.accent);r.horns(.31,.61);
  },
  eye(r){
    r.ball(0,.60,0,.44,.41,.39);r.ball(0,.61,.35,.31,.30,.08,bone);
    r.ball(0,.61,.425,.157,.21,.047,r.accent);r.ball(0,.61,.464,.068,.159,.034,dark);
    r.hover();r.horns(.45,.88);
  },
  beetle(r){
    r.feet(6,.40,.35,.37,true);r.ball(0,.51,-.13,.50,.39,.58);
    r.ball(0,.42,.42,.29,.23,.27);r.eyes(.17,.51,.60);
    for(const s of sides)r.rock(s*.24,.54,-.16,.26,.28,.43,r.accent);
    r.spike(0,.58,.67,.115,.36).rotation.x=1.31;
  },
  stalker(r){
    r.feet(4,.35,.31,.62,true);r.ball(0,.66,-.25,.31,.21,.47);
    r.rod([0,.67,.07],[0,.93,.43],.11);r.ball(0,.93,.49,.22,.16,.27);
    r.eyes(.16,.97,.65);
    for(const s of sides)r.spike(s*.22,.88,-.19,.078,.52,r.accent).rotation.z=-s*.85;
  },
  orb(r){
    r.rock(0,.60,0,.34,.32,.30);r.ball(0,.60,.26,.22,.23,.06,r.accent);
    for(let i=0;i<7;i++){const a=2*Math.PI*i/7;r.rock(Math.cos(a)*.59,.48+Math.sin(a)*.31,Math.sin(a)*.23,.105,.128,.098,r.accent);}
    r.hover();
  },
  wasp(r){
    r.ball(0,.47,-.16,.20,.16,.49);r.ball(0,.55,.24,.17,.18,.19);r.eyes(.10,.57,.38);
    r.wings(.85,.11,.37,r.accent);r.spike(0,.41,-.70,.078,.34,r.accent).rotation.x=-1.61;
    for(let i=0;i<4;i++)r.disk(0,.46,-i*.123,.20-i*.022,.031,r.accent).rotation.x=Math.PI/2;
  },
  polyp(r){
    r.feet(6,.29,.23,.32,true);r.ball(0,.50,0,.38,.31,.36);
    for(let i=0;i<5;i++){
      const a=2*Math.PI*i/5,x=Math.sin(a),z=Math.cos(a);
      r.rod([x*.16,.54,z*.16],[x*.41,.97,z*.39],.074);
      r.ball(x*.43,.99,z*.40,.120,.102,.11,r.accent);
    }
  },
  manyhand(r){
    r.upright(.56,.67,.31,1.49);r.skull(1.38,.23);
    for(const s of sides)for(let i=0;i<3;i++){
      const y=.63+i*.24;
      r.rod([s*.21,y,0],[s*(.54+i*.09),y+.12,.14],.073);
      r.ball(s*(.59+i*.09),y+.15,.17,.10,.13,.09,r.accent);
    }
  },
  mirror(r){
    r.feet(2,.20,0,.48);r.block(0,.91,0,.66,.86,.13);r.block(0,.91,.103,.54,.73,.082,r.accent);
    r.rock(0,1.38,.13,.31,.10,.18);r.ball(0,.89,.156,.17,.23,.044,dark);r.eyes(.071,.947,.199);
    for(const s of sides)r.spike(s*.37,1.01,.02,.094,.79,r.accent).rotation.z=-s*.39;
  },
  imp(r){
    r.upright(.34,.42,.19,.94);r.horns(.43,1.12);
    r.rod([.07,.51,-.11],[.47,.76,-.54],.047);r.spike(.49,.80,-.58,.08,.24,r.accent).rotation.z=-.52;
  },
  harpy(r){
    r.ball(0,.53,0,.29,.34,.26);r.ball(0,.86,.20,.22,.24,.20);r.eyes(.10,.91,.35);
    r.wings(1.04,.26,.53,r.accent);
    r.spike(0,.81,.40,.101,.29,bone).rotation.x=1.82;
    for(const s of sides){
      r.rod([s*.11,.33,.01],[s*.14,.17,.21],.071);
      r.spike(s*.14,.14,.25,.077,.35,bone).rotation.x=2.69;
    }
  },
  scorpion(r){
    r.feet(8,.47,.40,.37,true);r.ball(0,.44,-.07,.32,.29,.51);r.eyes(.114,.52,.38);
    r.rod([0,.46,-.43],[0,1.10,-.53],.115);r.rod([0,1.10,-.53],[0,1.41,-.10],.10);
    r.spike(0,1.41,.10,.095,.42,r.accent).rotation.x=1.93;
    for(const s of sides){r.ball(s*.49,.42,.49,.23,.13,.20);r.spike(s*.49,.43,.69,.106,.37,r.accent).rotation.x=1.58;}
  },
  charger(r){
    r.quad(.41,.42,.57,.50);r.rod([0,.63,.25],[0,1.15,.48],.19);
    r.ball(0,1.13,.59,.24,.20,.34);r.eyes(.16,1.20,.80);r.horns(.44,1.40);
    r.block(0,.86,-.17,.58,.16,.37,r.accent);r.spike(0,1.24,-.20,.117,.49,iron);
  },
  archfiend(r){
    r.ball(0,.61,0,.38,.42,.29);r.ball(0,1.02,.17,.27,.26,.26);
    r.eyes(.12,1.07,.37);r.horns(.71,1.28);r.wings(.92,.52,.61,r.accent);
    for(let i=-1;i<=1;i++)r.spike(i*.152,1.18,-.255,.092,.44,r.accent).rotation.x=-.77;
    r.rod([0,.49,-.21],[.19,.37,-.86],.089);
    r.spike(.21,.36,-.93,.109,.34,r.accent).rotation.x=-1.68;
    for(const s of sides)r.spike(s*.23,.29,.20,.113,.49,bone).rotation.z=Math.PI-s*.18;
  },
  satan(r){
    r.upright(.83,.93,.32,1.67);r.horns(.83,1.92);
    r.ball(0,1.62,.22,.28,.28,.22,dark);r.eyes(.115,1.67,.41);
    r.rock(0,1.12,.28,.36,.36,.17,iron);
    r.ball(0,1.17,.42,.18,.25,.075,r.accent);
    r.wings(1.44,.65,.65,r.accent,true);
    r.rod([.65,.12,.33],[.65,2.13,.33],.051,iron);
    for(const offset of [-.15,0,.15]){
      r.rod([.65,1.96,.33],[.65+offset,2.21,.33],.038,r.accent);
      r.spike(.65+offset,2.25,.33,.047,.24,r.accent);
    }
    r.rod([0,.55,-.30],[.37,.70,-.90],.082);
    r.spike(.48,.78,-.95,.10,.36,r.accent).rotation.z=-.69;
  }
};

export function campaignModel(root,kind,{group,gem,box,cone,drum,chunk,crown,beam,batchDetails}){
  const unit=campaignEnemies[kind],{body,legs,arms}=root.userData;
  const fixed=group(body);
  const skin=unit.body,accent=unit.accent;
  const r={
    kind,accent,
    ball:(x,y,z,w,h,d,c=skin)=>gem(fixed,c,x,y,z,w,h,d),
    block:(x,y,z,w,h,d,c=skin)=>box(fixed,c,x,y,z,w,h,d),
    spike:(x,y,z,w,h,c=skin)=>cone(fixed,c,x,y,z,w,h),
    disk:(x,y,z,w,h,c=skin)=>drum(fixed,c,x,y,z,w,h),
    rock:(x,y,z,w,h,d,c=skin)=>chunk(fixed,c,x,y,z,w,h,d),
    leaf:(x,y,z,w,h,d,c=skin)=>crown(fixed,c,x,y,z,w,h,d),
    rod:(from,to,w,c=skin)=>beam(fixed,c,from,to,w),
    eyes(x,y,z){for(const s of sides)r.ball(s*x,y,z,.059,.041,.037,accent);},
    skull(y,z){r.ball(0,y,z,.217,.224,.17,bone);r.ball(0,y-.14,z+.075,.149,.103,.12,bone);r.eyes(.09,y+.012,z+.159);},
    horns(length,y){
      for(const s of sides){
        r.spike(s*.20,y,.005,.105,length,accent).rotation.z=-s*.44;
        r.spike(s*.31,y+length*.22,-.04,.071,length*.59,bone).rotation.z=-s*.67;
      }
    },
    feet(count,x,z,h,crawl=false){
      for(let i=0;i<count;i++){
        const s=i%2?1:-1,index=Math.floor(i/2),pairs=count/2;
        const leg=group(body,s*x,h,pairs===1?0:z*(1-2*index/(pairs-1)));
        legs.push(leg);
        if(crawl){
          beam(leg,skin,[0,0,0],[s*.20,.074,0],.061);
          beam(leg,accent,[s*.20,.074,0],[s*.32,-h*.83,.04],.045);
        }else{
          gem(leg,skin,0,-h*.43,0,.108,h*.54,.102);
          gem(leg,iron,0,-h*.86,.049,.125,.058,.15);
        }
      }
    },
    arm(side,x,y,length){
      const limb=group(body,side*x,y,0);
      arms.push(limb);
      gem(limb,skin,0,-length*.35,0,.133,length*.39,.136);
      gem(limb,accent,0,-length*.85,.07,.091,.115,.105);
      return limb;
    },
    upright(w,h,d,head,metal=false){
      r.feet(2,w*.30,0,Math.min(.58,head*.42));
      const torsoY=head-h*.58;
      if(metal)r.block(0,torsoY,0,w,h,d*1.7);
      else r.ball(0,torsoY,0,w*.56,h*.64,d);
      r.ball(0,head,.10,w*.33,.21,d*.70);
      r.eyes(w*.18,head+.04,d*.66+.10);
      for(const s of sides)r.arm(s,w*.61,torsoY+h*.25,h*.67);
    },
    quad(w,h,l,lift){r.feet(4,w*.62,l*.66,lift);r.ball(0,lift+h*.32,-.11,w,h,l);r.ball(0,lift+.12,l*.78,w*.67,h*.71,l*.47);},
    coil(width,y,count,plated=false){
      const tail=group(body);
      root.userData.tail=tail;
      for(let i=0;i<count;i++){
        const t=i/(count-1),weight=width*(1-.62*t);
        const x=.24*Math.sin(t*Math.PI*2),z=.43-i*.20;
        if(plated)drum(tail,i%2?skin:accent,x,y-t*.13,z,weight,.20).rotation.x=Math.PI/2;
        else gem(tail,i%2?skin:accent,x,y-t*.11,z,weight,weight*.78,.24);
      }
      batchDetails(tail);r.hover();
    },
    hover(){root.userData.glide=true;},
    wings(span,height,depth,c,ground=false){
      const wings=sides.map(s=>{
        const wing=group(body,s*(ground?.28:.20),ground?1.24:.54,-.09);
        wing.scale.x=s;
        for(let i=0;i<5;i++){
          const t=i/4;
          gem(wing,i%2?c:skin,.18+span*t*.53,height*(.16+t*.55),-depth*t*.66,
            span*(.41-t*.14),.067,depth*(.85-t*.56)).rotation.set(.18*t,.24+t*.61,-.20-t*.44);
        }
        beam(wing,skin,[0,0,0],[span*.85,height,-depth*.30],.075);
        batchDetails(wing);
        return wing;
      });
      root.userData[ground?'mantleWings':'wings']=wings;
    },
    rotor(y){
      const rotor=group(body,0,y,0);
      root.userData.rotor=rotor;
      drum(rotor,brass,0,0,0,.14,.07);
      for(let i=0;i<4;i++){
        const blade=group(rotor);
        blade.rotation.y=i*Math.PI/2;
        box(blade,accent,.37,0,0,.68,.043,.13);
      }
      batchDetails(rotor);r.hover();
    }
  };
  forms[unit.form](r);
  if(unit.flying&&!root.userData.wings)root.userData.wings=[];
  body.scale.setScalar(unit.size);
  batchDetails(fixed);
  return root;
}
