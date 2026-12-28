// Waves 1–30 keep their original roster. The seven chapters below start at 31.
// Each row supplies a unique silhouette, palette, size, combat style, and rig.
const chapters=[
  ['The Drowned Court',[
    ['tidecrab','Tideclaw crab','crab','Standard',0xb84c38,0xffbd75,1],
    ['kelpwraith','Kelp wraith','wraith','Haste',0x315d4a,0x83cf5a,1],
    ['reefguard','Reef bastion','shield','Tank',0x4c8693,0xef785a,1.03],
    ['lamprey','Lantern lamprey','worm','Swarm',0x5b526c,0xea9c94,.91],
    ['shellback','Ballast turtle','turtle','Tank',0x385b6c,0xc6aa70,1.07],
    ['stormeel','Storm eel','eel','Haste',0x287466,0x64f5dc,1],
    ['glassray','Glassfin ray','ray','Standard',0x6b70b5,0x9eebff,1,true],
    ['pearlsiren','Pearl siren','siren','Standard',0x8b5b9d,0xffbadc,1.08],
    ['trenchangler','Trench angler','angler','Tank',0x384372,0xf7ce59,1.16],
    ['leviathan','The Tide Leviathan','wyrm','Tank',0x277882,0x85e4cb,1.22]
  ]],
  ['The Clockwork Foundry',[
    ['brassrat','Brass rat','runner','Haste',0x765439,0xe8bd60,.84],
    ['hammerjack','Hammerjack','hammer','Tank',0x7d392f,0xffbd74,1.11],
    ['steamkettle','Steam kettle','kettle','Standard',0x56747e,0xffeed1,1],
    ['gearmite','Gearmite','spider','Swarm',0x374759,0xe5ab49,.89],
    ['windkey','Windkey skimmer','rotor','Haste',0x858346,0xf2c67a,1,true],
    ['ironwatch','Iron watchman','sentinel','Tank',0x464c6b,0xf96e51,1.12],
    ['chainworm','Chainworm','worm','Standard',0x5b5254,0xc7b773,1.08],
    ['bellowslug','Bellows slug','slug','Immune',0x9a613d,0xff932e,1.04],
    ['bellwalker','Bell walker','bell','Standard',0x376571,0xd6af69,1.12],
    ['siegecolossus','The Siege Colossus','colossus','Tank',0x4b5260,0xffa53e,1.25]
  ]],
  ['The Barrow Host',[
    ['bonerattle','Bone rattle','skeleton','Swarm',0xa89678,0x83d977,.89],
    ['jawskull','Chattering skull','skull','Haste',0xe4cb99,0x8b69d0,.92,true],
    ['tombguard','Sarcophagus guard','coffin','Tank',0x56506b,0xe5bf79,1.13],
    ['pallwraith','Pall wraith','wraith','Haste',0x5a5f8c,0xb6e4e9,1,true],
    ['linenfang','Linenfang','hound','Standard',0xa68b56,0x7ce8bc,.98],
    ['scytherevenant','Scythe revenant','reaper','Standard',0x52416b,0xc8c5d9,1.1],
    ['mourningbell','Mourning bell','bell','Immune',0x535847,0x86eaba,1],
    ['gravepatch','Gravepatch brute','brute','Tank',0x627e59,0xb4d061,1.14],
    ['chainbound','Chainbound knight','chains','Tank',0x433d55,0x9a83df,1.09],
    ['lichsovereign','The Lich Sovereign','lich','Standard',0x41325c,0x93eade,1.18]
  ]],
  ['The Briarwild',[
    ['twigkin','Twigkin','twig','Swarm',0x82523b,0xb4d961,.91],
    ['thornboar','Thornback boar','boar','Haste',0x734a55,0xea7c9f,1.03],
    ['sporecap','Puffcap','mushroom','Swarm',0xc65258,0xffce78,.92],
    ['shearmantis','Shear mantis','mantis','Haste',0x4f8a42,0xc9ee78,1.05],
    ['cedarent','Cedar ent','tree','Tank',0x72503d,0x41895b,1.14],
    ['silkweaver','Silkweaver','spider','Standard',0x76547d,0xe9b0d8,1.07],
    ['briarmaw','Briarmaw','plant','Immune',0x326f4d,0xf49a76,1.04],
    ['ramchimera','Ram chimera','chimera','Tank',0x81613b,0xf3d583,1.12],
    ['thornwing','Thornwing drake','drake','Haste',0x437c58,0xe48853,1.13,true],
    ['rootcrown','The Root-Crowned Ancient','ancient','Tank',0x584239,0x83d466,1.25]
  ]],
  ['The Glacier Throne',[
    ['iceshard','Shard skitter','crystal','Swarm',0x4a89ad,0x9eefff,.91],
    ['rimebear','Rime bear','bear','Tank',0xb5d8e7,0x5286bd,1.09],
    ['avalancher','Avalanche walker','boulder','Tank',0x626e93,0xe4f7ff,1.14],
    ['chimewisp','Chime wisp','prism','Haste',0x6e90d5,0xf1f9ff,1,true],
    ['sleetcoil','Sleetcoil serpent','eel','Standard',0x4b6c9f,0xb0f3ff,1.07],
    ['snowowl','Snowglass owl','owl','Haste',0xbad9ed,0x516ca7,1,true],
    ['tuskrime','Ice-tusk walrus','walrus','Tank',0x507f99,0xe8ecff,1.13],
    ['frostmarshal','Frost marshal','lancer','Immune',0x405484,0x79e4ff,1.12],
    ['glaciermammoth','Glacier mammoth','mammoth','Tank',0x716781,0xb5e8ff,1.19],
    ['wintertitan','The Winter Titan','titan','Tank',0x475a85,0xc9f4ff,1.28]
  ]],
  ['The Outer Rift',[
    ['blinkling','Blinkling','moth','Swarm',0x724385,0xfa92d8,.93,true],
    ['riftgazer','Rift gazer','eye','Standard',0x523d84,0xf7a3fd,1.03,true],
    ['starcarapace','Starcarapace beetle','beetle','Tank',0x293756,0x52bbd0,1.07],
    ['riftstalker','Rift stalker','stalker','Haste',0x413252,0xef5cc8,1.1],
    ['gravityseed','Gravity seed','orb','Immune',0x392d66,0x90a0ff,1.05,true],
    ['prismwasp','Prism wasp','wasp','Haste',0x584571,0x95f2f1,1.03,true],
    ['riftpolyp','Rift polyp','polyp','Swarm',0x77466e,0xff8bb0,1.04],
    ['manyhand','Manyhand horror','manyhand','Tank',0x49406d,0xd8a2ff,1.12],
    ['shardmirror','Mirror shade','mirror','Immune',0x444d70,0xbabfff,1.1],
    ['riftdevourer','The Rift Devourer','wyrm','Tank',0x302351,0xf389ff,1.25]
  ]],
  ['The Infernal Dominion',[
    ['cinderimp','Cinder imp','imp','Swarm',0xad3e39,0xffc269,.94],
    ['hellhound','Hellhound','hound','Haste',0x5e2937,0xff863c,1.1],
    ['fetterfiend','Fetter fiend','chains','Tank',0x693e4a,0xeb6d5a,1.09],
    ['ashharpy','Ash harpy','harpy','Haste',0x84444c,0xffaa5c,1.07,true],
    ['hornreaver','Horned executioner','reaper','Standard',0x75213c,0xd7785a,1.13],
    ['lavamaul','Lava maul','brute','Tank',0x613c37,0xff7f26,1.16],
    ['hellscorpion','Hellglass scorpion','scorpion','Immune',0x50313f,0xff5e4d,1.16],
    ['doomcharger','Doomcharger','charger','Haste',0x493141,0xeaa457,1.17],
    ['archfiend','The Ashen Archfiend','archfiend','Tank',0x7b2639,0xfca258,1.19,true],
    ['satan','Satan','satan','Tank',0x592034,0xff6932,1.52]
  ]]
];

export const campaignThemes=chapters.map(([theme])=>theme);
export const campaignEnemies=Object.fromEntries(chapters.flatMap(([theme,rows])=>rows.map(
  ([kind,name,form,style,body,accent,size,flying=false])=>[kind,{name,theme,form,style,body,accent,size,flying}]
)));
