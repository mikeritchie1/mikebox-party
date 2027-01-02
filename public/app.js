const gameCatalog=JSON.parse(document.querySelector('#game-catalog').textContent);
const gameDefinition=id=>gameCatalog.find(g=>g.id===(id||'durak'));
let siegeMember=localStorage.getItem('wildkeep-key');
if(!/^[a-f0-9]{64}$/.test(siegeMember??'')){
  siegeMember=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
  localStorage.setItem('wildkeep-key',siegeMember);
}
const socket = io({ reconnectionDelay: 500, reconnectionDelayMax: 2000,auth:{wildkeepMember:siegeMember} });
const app = document.querySelector('#app');
const modal = document.querySelector('#modal');
const gameStage = document.createElement('div'); gameStage.className = 'game-stage';
const siteHeader = document.querySelector('.site-header'); siteHeader.before(gameStage); gameStage.append(siteHeader, app);
const orientationNotice = document.createElement('aside');
orientationNotice.className='game-orientation';
orientationNotice.hidden=true;
gameStage.after(orientationNotice);
// Existing tabs must reload updated code as well as fetch fresh files on navigation.
const loadedClientVersion = document.body.dataset.clientVersion;
let checkingUpdate = false;
async function checkForUpdates() {
  if (!loadedClientVersion || checkingUpdate || document.visibilityState === 'hidden' || busy) return;
  checkingUpdate = true;
  try {
    const response = await fetch('/api/version', { cache: 'no-store' });
    if (response.ok && (await response.json()).version !== loadedClientVersion) location.reload();
  } catch { /* Keep playing through temporary network interruptions. */ }
  finally { checkingUpdate = false; }
}
setInterval(checkForUpdates, 10000);
window.addEventListener('focus', checkForUpdates);
document.addEventListener('visibilitychange', checkForUpdates);
const symbols = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' };
const labels = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (name, size = 20) => {
  const paths = {
    arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M15 3.13a4 4 0 0 1 0 7.75"/><circle cx="9" cy="7" r="4"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/>',
    bot: '<rect x="4" y="7" width="16" height="14" rx="4"/><path d="M12 3v4M2 12h2m16 0h2m-13 5h6"/><circle cx="9" cy="12" r=".7"/><circle cx="15" cy="12" r=".7"/>',
    settings: '<path d="m4 20 4-1 11-11-4-4L4 15v5Zm9-14 4 4M4 4l2 2m12 12 2 2M3 10h3m12 4h3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h4"/>',
    tv: '<rect x="2" y="3" width="20" height="14" rx="3"/><path d="M8 21h8m-4-4v4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    book: '<path d="M12 5c-4-3-7-2-10-1v15c3-1 6-2 10 1 4-3 7-2 10-1V4c-3-1-6-2-10 1v15"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    skull: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M12 2a9 9 0 0 0-6.2 15.5V21l2 1h1.4v-2h1.6v2h2.4v-2h1.6v2h1.4l2-1v-3.5A9 9 0 0 0 12 2Zm-6 9.2c0-1.4 1-2.2 2.3-2.2s2.5.9 2.5 2.2-1.1 2.4-2.5 2.4S6 12.6 6 11.2Zm7.2 0c0-1.4 1.1-2.2 2.5-2.2s2.3.9 2.3 2.2-1 2.4-2.3 2.4-2.5-1-2.5-2.4ZM12 13.9l1.6 2.8h-3.2L12 13.9Z"/>',
    shield: '<path fill="currentColor" d="M12 22S4 18 4 11V5l8-3 8 3v6c0 7-8 11-8 11z"/>',
    rotate: '<rect x="6" y="3" width="12" height="18" rx="2" transform="rotate(30 12 12)"/><path d="M2 6V2h4m16 16v4h-4"/>',
    wifi: '<path d="M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0m-10 4a5 5 0 0 1 6 0"/><circle cx="12" cy="20" r=".5"/>',
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.arrow}</svg>`;
};
let state = null;
let busy = false;
let sortMode = sessionStorage.getItem('mikebox-sort') || 'rank';
let emojiOpen = false;
let headerHidden = sessionStorage.getItem('mikebox-header-hidden') === 'true';
const reactions = new Map(Object.entries(JSON.parse(document.querySelector('#reaction-catalog').textContent))
  .map(([id, code]) => [id, String.fromCodePoint(code) + (id === 'heart' ? '\uFE0F' : '')]));
let audioContext, soundOutput;
const roomVoice = window.createRoomVoice(socket, {
  getAudioContext: () => {
    unlockAudio();
    return audioContext;
  },
  notify: toast,
  updateVideoPanel,
  updateControls: () => {
    if (soundOutput) soundOutput.gain.value = Number(roomVoice.soundOn);
    for (const group of document.querySelectorAll('.voice-controls')) {
      const focused = group.contains(document.activeElement) ? document.activeElement.dataset.action : null;
      group.innerHTML = voiceButtons();
      if (focused) group.querySelector(`[data-action="${focused}"]`)?.focus({ preventScroll: true });
    }
  },
});
const soundBuffers = new Map();
function loadSound(name) {
  if (soundBuffers.has(name)) return soundBuffers.get(name);
  const buffer = fetch(`/sounds/${name}.mp3`)
    .then(response => {
      if (!response.ok) throw new Error('Sound unavailable');
      return response.arrayBuffer();
    })
    .then(bytes => audioContext.decodeAudioData(bytes))
    .catch(() => {
      soundBuffers.delete(name);
      return null;
    });
  soundBuffers.set(name, buffer);
  return buffer;
}
function resumeAudio() {
  if (audioContext && ['suspended', 'interrupted'].includes(audioContext.state)) {
    return audioContext.resume().catch(() => {});
  }
}
function resumeVisibleAudio() {
  if (document.visibilityState === 'visible') resumeAudio();
}
function unlockAudio() {
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    if (!soundOutput) {
      soundOutput = audioContext.createGain();
      soundOutput.gain.value = Number(roomVoice.soundOn);
      soundOutput.connect(audioContext.destination);
    }
    for (const name of ['ready', 'game-over', 'reaction']) loadSound(name);
    return resumeAudio();
  } catch { /* Audio is optional. */ }
}
async function playSound(name) {
  if (audioContext?.state !== 'running') return;
  const buffer = await loadSound(name);
  if (!buffer || audioContext.state !== 'running') return;
  const source = audioContext.createBufferSource();
  source.buffer = buffer;
  source.connect(soundOutput);
  source.start();
}
function playReadySound() { return playSound('ready'); }
socket.on('time-up', () => {
  if (!audioContext || audioContext.state !== 'running') return;
  const now=audioContext.currentTime;
  [[880,.09],[1760,.025]].forEach(([frequency,level])=>{
    const tone=audioContext.createOscillator(),gain=audioContext.createGain();tone.type='sine';tone.frequency.setValueAtTime(frequency,now);
    gain.gain.setValueAtTime(.001,now);gain.gain.exponentialRampToValueAtTime(level,now+.01);gain.gain.exponentialRampToValueAtTime(.001,now+.7);
    tone.connect(gain).connect(soundOutput);tone.start(now);tone.stop(now+.71);tone.onended=()=>{tone.disconnect();gain.disconnect();};
  });
});
document.addEventListener('pointerdown', event => {
  if (event.pointerType === 'mouse') unlockAudio();
}, { passive: true, capture: true });
document.addEventListener('pointerup', event => {
  if (event.pointerType !== 'mouse') unlockAudio();
}, { passive: true, capture: true });
document.addEventListener('keydown', unlockAudio, true);
document.addEventListener('visibilitychange', resumeVisibleAudio);
window.addEventListener('pageshow', resumeVisibleAudio);
window.addEventListener('focus', resumeVisibleAudio);
function playMenuSound(menu) {
  if (!roomVoice.soundOn || audioContext?.state !== 'running') return;
  const start=audioContext.currentTime,duration=menu ? .12 : .075;
  const tone=audioContext.createOscillator(),volume=audioContext.createGain();
  tone.type='triangle';
  tone.frequency.setValueAtTime(menu?440:720,start);
  tone.frequency.exponentialRampToValueAtTime(menu?660:480,start+duration);
  volume.gain.setValueAtTime(.001,start);
  volume.gain.exponentialRampToValueAtTime(.09,start+.008);
  volume.gain.exponentialRampToValueAtTime(.001,start+duration);
  tone.connect(volume).connect(soundOutput);
  tone.start(start);tone.stop(start+duration);
  tone.onended=()=>{tone.disconnect();volume.disconnect();};
}
document.addEventListener('click', async event => {
  const control=event.target.closest('button, summary, a[href], input:is([type="button"],[type="submit"],[type="reset"],[type="checkbox"],[type="radio"]), select, [role="button"], [role="menuitem"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"]');
  if(!control||control.matches(':disabled')||control.closest('[aria-disabled="true"], [inert]')||event.defaultPrevented)return;
  if(control.matches('.corridor-step,[data-corridor-confirm],[data-corridor-move^="pass:"],[data-p-action="play-card"]'))return;
  const menu=control.matches('.game-tile, summary, a, [data-action="back"], [data-action="close"], [data-action="rules"], [data-action="how"], [data-ll-reference]');
  await unlockAudio();
  if (control.matches('[data-action="emoji"]')) {
    playSound('reaction');
    return;
  }
  playMenuSound(menu);
},true);
function knockoutSound() {
  const start=audioContext.currentTime,end=start+.22;
  const tone=audioContext.createOscillator(),volume=audioContext.createGain();
  tone.type='triangle';
  tone.frequency.setValueAtTime(145,start);
  tone.frequency.exponentialRampToValueAtTime(62,start+.15);
  volume.gain.setValueAtTime(.001,start);
  volume.gain.exponentialRampToValueAtTime(.24,start+.012);
  volume.gain.exponentialRampToValueAtTime(.001,end);
  tone.connect(volume).connect(soundOutput);
  tone.start(start);tone.stop(end);
  tone.onended=()=>{tone.disconnect();volume.disconnect();};
}
function cardSound(kind) {
  if (!audioContext || audioContext.state !== 'running') return;
  if(kind==='piece'){
    const tone=audioContext.createOscillator(),gain=audioContext.createGain(),now=audioContext.currentTime;
    tone.type='triangle';
    tone.frequency.setValueAtTime(265,now);
    tone.frequency.exponentialRampToValueAtTime(105,now+.065);
    gain.gain.setValueAtTime(.16,now);
    gain.gain.exponentialRampToValueAtTime(.001,now+.08);
    tone.connect(gain).connect(soundOutput);
    tone.start();tone.stop(now+.08);
    tone.onended=()=>{tone.disconnect();gain.disconnect();};
    return;
  }
  if(kind==='knockout')return knockoutSound();
  if(kind==='player-selected')return cueNotes([587.33,783.99]);
  if(kind==='shield-on')return cueNotes([523.25,659.25,1046.5]);
  if(kind==='shield-off')return cueNotes([659.25,392]);
  const duration = kind === 'page' ? .14 : kind === 'discard' ? .16 : kind === 'collect' ? .22 : kind==='deal' ? .055 : .09;
  const buffer = audioContext.createBuffer(1, Math.ceil(audioContext.sampleRate * duration), audioContext.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / samples.length, 2);
  const source = audioContext.createBufferSource(); source.buffer = buffer;
  const filter = audioContext.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = kind === 'page' ? 1450 : kind === 'discard' ? 800 : kind === 'collect' ? 1100 : kind==='deal' ? 1700 : 2200;
  const gain = audioContext.createGain(); gain.gain.value = .15;
  source.connect(filter).connect(gain).connect(soundOutput); source.start();
  source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
}
function drawingSound(kind){
  if(kind==='page'||kind==='booklet')return cardSound('page');
  if(kind==='handoff')return cardSound('collect');
  if(kind==='volunteer')return playReadySound();
  if(!audioContext||audioContext.state!=='running')return;
  cueNotes([659.25,880]);
}
function cueNotes(notes){
  const now=audioContext.currentTime;
  notes.forEach((frequency,index)=>{const oscillator=audioContext.createOscillator(),gain=audioContext.createGain(),start=now+index*.075;oscillator.type='sine';oscillator.frequency.setValueAtTime(frequency,start);gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(.075,start+.012);gain.gain.exponentialRampToValueAtTime(.001,start+.19);oscillator.connect(gain).connect(soundOutput);oscillator.start(start);oscillator.stop(start+.2);oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};});
}
function showReaction({ playerId, emoji, spectator = false }) {
  if (state?.status !== 'playing') return;
  const reaction = reactions.get(emoji);
  const anchor = spectator ? document.querySelector(spectatorsOpen ? `[data-spectator-id="${playerId}"]` : '.spectator-toggle') : playerId === state.selfId ? document.querySelector('.hand, .drawing-page, .pandemic-hand, .sh-hand, .corridor-game, .ct-hand')||document.querySelector('.emoji-toggle') : document.querySelector(`[data-player-id="${playerId}"]`);
  if (!reaction || !anchor || !anchor.getClientRects().length) return;
  const rect = anchor.getBoundingClientRect();
  const bubble = document.createElement('div'); bubble.className = `floating-reaction ${spectator?'spectator-reaction':''}`; bubble.textContent = reaction;
  bubble.setAttribute('role', 'status'); bubble.setAttribute('aria-label', `${[...state.players,...(state.spectators||[])].find(p => p.id === playerId)?.name || ''}: ${emoji}`);
  const sideways = sidewaysStage();
  const width = sideways ? innerHeight : innerWidth;
  const x = sideways ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
  const y = sideways ? innerWidth - (spectator ? rect.left : rect.right) : spectator ? rect.bottom : rect.top;
  bubble.style.left = `${Math.max(30, Math.min(width - 30, x))}px`;
  bubble.style.top = `${spectator ? y + 8 : Math.max(75, y - 12)}px`;
  (sideways ? gameStage : document.body).append(bubble); setTimeout(() => bubble.remove(), 2400);
}
socket.on('reaction', showReaction);
let handOnly = sessionStorage.getItem('mikebox-hand-only') === 'true';
let urls = [];
let toastTimer;
let session = null;
try { session = JSON.parse(sessionStorage.getItem('mikebox-session')); } catch { /* new session */ }
const avatarOptions = [['fox',0x1f98a],['cat',0x1f431],['alien',0x1f47d],['bear',0x1f43b],['dog',0x1f436],['panda',0x1f43c],['frog',0x1f438],['owl',0x1f989],['lion',0x1f981],['unicorn',0x1f984]].map(([id,code])=>({id,symbol:String.fromCodePoint(code)}));
let profile = {};
try { profile = JSON.parse(localStorage.getItem('mikebox-profile')) || {}; } catch {}
let savedName = typeof profile.name === 'string' && profile.name.trim() ? profile.name.slice(0,20) : sessionStorage.getItem('mikebox-name') || 'Player';
const cardSkins = [{id:'classic',name:'Classic red'},{id:'blue',name:'Classic blue'},{id:'night',name:'Midnight'},{id:'emerald',name:'Emerald'},{id:'cosmic',name:'Cosmic'},{id:'gold',name:'Gold'}];
let cardSkin=localStorage.getItem('mikebox-card-skin') || 'classic';
if(!cardSkins.some(s=>s.id===cardSkin)) cardSkin='classic';
document.body.dataset.cardSkin=cardSkin;
let skinMenuOpen=false, gameSkinsOpen=false;
let spectatorsOpen=false,onlineOpen=false,onlinePlayers=[],pendingInvitation=null;
function onlineControl(){
  return `<div class="spectator-control online-control ${onlineOpen?'expanded':''}" style="--spectator-count:${onlinePlayers.length}"><div class="spectator-roster online-roster" aria-label="Online players" aria-hidden="${!onlineOpen}" ${!onlineOpen?'inert':''}>${onlinePlayers.map(p=>`<button class="spectator-avatar" data-action="online-player" data-id="${esc(p.id)}" title="${esc(p.name)}" aria-label="${esc(p.name)}">${avatarContent(p.avatar,p.avatarImage)}</button>`).join('')}</div><button class="icon-button spectator-toggle" data-action="online-toggle" aria-label="Online players" aria-expanded="${onlineOpen}">${icon('users',21)}<span class="spectator-count" aria-label="${onlinePlayers.length} online players">${onlinePlayers.length}</span></button></div>`;
}
function onlinePerson(p){return `<div class="online-person"><span class="avatar avatar-0">${avatarContent(p.avatar,p.avatarImage)}</span><strong>${esc(p.name)}</strong></div>`;}
function profilePreview(person, memberId){
  return `<h2 id="modal-title">${esc(person.name)}</h2><div class="avatar avatar-0 profile-preview" ${memberId?'data-voice-member="'+esc(memberId)+'"':''}>${avatarContent(person.avatar,person.avatarImage)}</div>`;
}
function onlineGameStatus(player){
  const game = player.gameId && gameDefinition(player.gameId);
  if (!game || player.status === 'dashboard') return '<span class="online-location">On dashboard</span>';
  return `<span class="online-game"><img src="/images/games/${encodeURIComponent(game.id)}.webp" alt="" width="40" height="40"><span><strong>${esc(game.title)}</strong><small>${player.status==='playing'?'In game':'In lobby'}</small></span></span>`;
}
function openOnlinePlayer(id){
  const player=onlinePlayers.find(p=>p.id===id);if(!player)return toast('This player is no longer online.');
  openModal(`<div class="online-dialog person-dialog">${profilePreview(player)}${onlineGameStatus(player)}<div class="dialog-actions"><button class="button outline" data-action="close">Cancel</button><button class="button dark" data-action="follow-player" data-id="${esc(id)}" ${player.status==='dashboard'?'disabled':''}>Join game</button></div></div>`);
}
function openRoomPlayer(id){
  const player = [...(state?.players || []), ...(state?.spectators || [])].find(person => person.id === id);
  if (!player || id === state.selfMemberId) return;
  const info = { ...player, avatar: player.bot ? 'robot' : player.avatar, gameId: state.gameId, status: state.status };
  const mute = player.bot ? '' : `<button class="button dark" data-action="mute-person" data-id="${esc(id)}">${roomVoice.isMuted(id)?'Unmute':'Mute'}</button>`;
  openModal(`<div class="online-dialog person-dialog">${profilePreview(info,id)}${onlineGameStatus(info)}<div class="dialog-actions">${mute}<button class="button outline" data-action="close">Close</button></div></div>`);
}
function openInvitePlayers(){
  const candidates=onlinePlayers.filter(p=>!p.sameRoom);
  openModal(`<div class="online-dialog"><h2 id="modal-title">Add player</h2><div class="online-invite-list">${candidates.length?candidates.map(p=>`<button class="online-invite-row" data-action="send-invite" data-id="${esc(p.id)}">${onlinePerson(p)}${onlineGameStatus(p)}</button>`).join(''):'<p>No other players are online.</p>'}</div><div class="dialog-actions"><button class="button outline" data-action="close">Cancel</button></div></div>`);
}
function showInvitation(){
  if(!pendingInvitation)return;
  const invite=pendingInvitation;
  const game=gameDefinition(invite.gameId),title=invite.worldName||game?.title||'Game',cover=game?.id==='rewind'?'/rewind/cover.svg':game?`/images/games/${encodeURIComponent(game.id)}.webp`:'';
  openModal(`<div class="online-dialog"><h2 id="modal-title">Game invitation</h2><div class="invitation-route">${onlinePerson(invite)}<span class="invitation-arrow" aria-hidden="true">&#8594;</span><div class="online-person"><img class="invitation-game-image" src="${cover}" alt=""><strong>${esc(title)}</strong></div></div>${state?'<p>Joining will leave your current room.</p>':''}<div class="dialog-actions"><button class="button outline" data-action="decline-invitation">Cancel</button><button class="button dark" data-action="accept-invitation">Join game</button></div></div>`);
}
function renderInvitation(){
  gameStage.querySelector('.invitation-notice')?.remove();if(!pendingInvitation)return;
  gameStage.insertAdjacentHTML('beforeend',`<button class="invitation-notice" data-action="open-invitation"><span class="invitation-notice-avatar" aria-hidden="true">${avatarContent(pendingInvitation.avatar,pendingInvitation.avatarImage)}</span><span>${esc(pendingInvitation.name)} invited you to play &middot; View</span></button>`);
}

function roomHeaderPrefix(extra='') {
  return `<span class="header-room" title="Room code">${state.code}</span>${extra}${spectatorControl()}`;
}
function spectatorControl() {
  const spectators=state.spectators||[];
  return `<div class="spectator-control ${spectatorsOpen?'expanded':''}" style="--spectator-count:${spectators.length}"><div class="spectator-roster" aria-label="Spectators" aria-hidden="${!spectatorsOpen}" ${!spectatorsOpen?'inert':''}>${spectators.map(p=>`<span class="spectator-avatar" data-spectator-id="${p.id}" data-voice-member="${esc(p.id)}" title="${esc(p.name)}" aria-label="${esc(p.name)}">${avatarContent(p.avatar,p.avatarImage)}</span>`).join('')}</div><button class="icon-button spectator-toggle" data-action="spectators" aria-label="Spectators" aria-expanded="${spectatorsOpen}">${icon('users',21)}<span class="spectator-count" aria-label="${spectators.length} spectators">${spectators.length}</span></button></div>`;
}
function setSpectatorsOpen(open) {
  spectatorsOpen=open;
  const control=document.querySelector('.spectator-control');if(!control)return;
  control.classList.toggle('expanded',open);control.querySelector('.spectator-toggle').setAttribute('aria-expanded',String(open));
  const roster=control.querySelector('.spectator-roster');roster.inert=!open;roster.setAttribute('aria-hidden',String(!open));
}
let videoPanel, videoPanelRoom, videoPanelId, videoPanelSince = 0, videoQuietSince = 0;
const videoSpeakingSince = new Map();
let videoPanelBounds;

function placeVideoPanel(bounds = videoPanelBounds) {
  if (!videoPanel) return;
  const width = sidewaysStage() ? innerHeight : innerWidth;
  const height = sidewaysStage() ? innerWidth : innerHeight;
  const max = Math.max(1, Math.min(width, height) - 16);
  const size = Math.max(Math.min(140, max), Math.min(bounds?.size ?? 240, max));
  const x = Math.max(8, Math.min(bounds?.x ?? width - size - 24, width - size - 8));
  const y = Math.max(8, Math.min(bounds?.y ?? 76, height - size - 8));
  videoPanelBounds = { x, y, size };
  Object.assign(videoPanel.style, { left: x + 'px', top: y + 'px', width: size + 'px' });
}
window.addEventListener('resize', () => placeVideoPanel());

function toggleVideoPanel() {
  if (videoPanel) {
    videoPanel.querySelector('video').srcObject = null;
    videoPanel.remove();
    videoPanel = null;
  } else {
    if (!state?.selfMemberId) return;
    videoPanelRoom = state.code;
    videoPanelId = null;
    videoPanelSince = videoQuietSince = performance.now();
    videoSpeakingSince.clear();
    videoPanel = document.createElement('aside');
    videoPanel.className = 'floating-video-panel';
    videoPanel.setAttribute('aria-label', 'Video panel');
    videoPanel.innerHTML = `<div class="floating-video-avatar"></div><video muted autoplay playsinline hidden></video>
      <button type="button" class="floating-video-drag" aria-label="Move video panel">&#10021;</button>
      <button type="button" class="floating-video-close" aria-label="Close video panel">&times;</button>
      <span class="floating-video-name">Waiting for others</span>
      <button type="button" class="floating-video-resize" aria-label="Resize video panel">&#10530;</button>`;
    gameStage.append(videoPanel);
    videoPanel.querySelector('.floating-video-close').onclick = toggleVideoPanel;
    placeVideoPanel();
    for (const [selector, resizing] of [['.floating-video-drag', false], ['.floating-video-resize', true]]) {
      const handle = videoPanel.querySelector(selector);
      let drag;
      const change = (start, dx, dy) => placeVideoPanel(resizing
        ? { ...start, size: start.size + (Math.abs(dx) >= Math.abs(dy) ? dx : dy) }
        : { ...start, x: start.x + dx, y: start.y + dy });
      handle.onpointerdown = event => {
        if (!event.isPrimary || event.button !== 0) return;
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: videoPanelBounds };
        handle.setPointerCapture(event.pointerId);
      };
      handle.onpointermove = event => {
        if (drag?.id !== event.pointerId) return;
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
        if (sidewaysStage()) change(drag.start, dy, -dx);
        else change(drag.start, dx, dy);
      };
      handle.onlostpointercapture = () => { drag = null; };
      handle.onkeydown = event => {
        const delta = { ArrowUp:[0,-16], ArrowDown:[0,16], ArrowLeft:[-16,0], ArrowRight:[16,0] }[event.key];
        if (!delta) return;
        event.preventDefault();
        change(videoPanelBounds, ...delta);
      };
    }
    roomVoice.sync(state);
  }
  for (const button of document.querySelectorAll('[data-action="toggle-video-panel"]')) {
    button.setAttribute('aria-pressed', String(!!videoPanel));
  }
}

function updateVideoPanel(peers, now) {
  if (!videoPanel) return;
  if (!socket.connected || !state?.selfMemberId || state.code !== videoPanelRoom) {
    toggleVideoPanel();
    return;
  }
  const roomMembers = [...state.players, ...(state.spectators || [])];
  const people = peers.filter(peer => peer.id !== state.selfMemberId && roomMembers.some(person => person.id === peer.id));
  const active = people.filter(person => person.speaking);
  const activeIds = new Set(active.map(person => person.id));
  for (const id of videoSpeakingSince.keys()) if (!activeIds.has(id)) videoSpeakingSince.delete(id);
  for (const id of activeIds) if (!videoSpeakingSince.has(id)) videoSpeakingSince.set(id, now);
  active.sort((a,b) => videoSpeakingSince.get(a.id) - videoSpeakingSince.get(b.id));
  const cameras = people.filter(person => person.stream);
  const pool = active.length ? active : cameras.length ? cameras : people;
  const index = pool.findIndex(person => person.id === videoPanelId);
  if (active.length) videoQuietSince = now;
  const next = pool[(index + 1) % pool.length];
  const rotate = active.length ? active.length > 1 && now - videoPanelSince >= 4000 && now - videoSpeakingSince.get(next.id) >= 1500
    : now - Math.max(videoPanelSince, videoQuietSince) >= 6000;
  const current = pool[index < 0 ? 0 : rotate ? (index + 1) % pool.length : index];
  const id = current?.id ?? null;
  if (id !== videoPanelId || rotate) videoPanelSince = now;
  videoPanelId = id;
  const person = roomMembers.find(member => member.id === id);
  const avatar = videoPanel.querySelector('.floating-video-avatar');
  const name = videoPanel.querySelector('.floating-video-name');
  if (avatar.dataset.member !== (id ?? '') || name.textContent !== (person?.name ?? 'Waiting for others')) {
    avatar.dataset.member = id ?? '';
    avatar.innerHTML = person ? avatarContent(person.avatar, person.avatarImage) : '';
    name.textContent = person?.name ?? 'Waiting for others';
  }
  const video = videoPanel.querySelector('video');
  const stream = current?.stream ?? null;
  if (video.srcObject !== stream) {
    video.srcObject = stream;
    video.hidden = !stream;
    if (stream) video.play().catch(() => {});
  }
}

function voiceButtons(){
  const sound = roomVoice.soundOn, mic = roomVoice.microphoneOn, camera = roomVoice.cameraOn;
  const cameraPending = roomVoice.cameraPending;
  const inRoom = socket.connected && !!state?.selfMemberId;
  const cameraTitle = !inRoom ? 'Join a room to use your camera' : camera ? 'Turn camera off' :
    cameraPending ? 'Cancel camera request' : 'Share camera with this room';
  return `<button class="icon-button voice-toggle" data-action="toggle-sound" aria-label="Sound" title="Sound ${sound?'on':'off'}" aria-pressed="${sound}"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/>${sound?'<path d="M16 9a5 5 0 0 1 0 6M19 6a9 9 0 0 1 0 12"/>':'<path d="m16 9 5 6m0-6-5 6"/>'}</svg></button>
    <button class="icon-button voice-toggle" data-action="toggle-mic" aria-label="Microphone" title="Microphone ${mic?'on':'off'}" aria-pressed="${mic}"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3m-3 0h6"/>${mic?'':'<path d="M3 3l18 18"/>'}</svg></button>
    <button class="icon-button voice-toggle" data-action="toggle-camera" aria-label="Camera" title="${cameraTitle}" aria-pressed="${camera}" aria-busy="${cameraPending}" ${inRoom ? '' : 'disabled'}><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>${camera?'':'<path d="M3 3l18 18"/>'}</svg></button>
    ${inRoom ? `<button class="icon-button voice-toggle" data-action="toggle-video-panel" aria-label="Video panel" title="Video panel" aria-pressed="${!!videoPanel}"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><rect x="12" y="12" width="6" height="5" rx="1"/></svg></button>` : ''}`;
}
function skinPicker() { return `<div class="voice-controls">${voiceButtons()}</div><div class="customization-control ${skinMenuOpen?'expanded':''} ${gameSkinsOpen?'skins-expanded':''}"><button class="icon-button customization-toggle" data-action="skin-toggle" aria-label="${skinMenuOpen?'Close customization':'Customization'}" aria-expanded="${skinMenuOpen}">${icon('settings',21)}</button><div class="customization-games" ${!skinMenuOpen?'inert':''} aria-hidden="${!skinMenuOpen}"><button class="game-skins-toggle" data-action="game-skins" aria-label="Durak skins" aria-expanded="${gameSkinsOpen}"><span aria-hidden="true">♠</span></button><div class="custom-skin-row" ${!skinMenuOpen||!gameSkinsOpen?'inert':''} aria-hidden="${!skinMenuOpen||!gameSkinsOpen}">${cardSkins.map(s=>`<button class="skin-option" data-skin="${s.id}" data-action="choose-skin" aria-label="${s.name}" aria-pressed="${s.id===cardSkin}"><span class="skin-swatch"></span><small>${s.name}</small></button>`).join('')}</div></div></div>`; }
function setSkinMenu(open) {
  skinMenuOpen=open;if(!open)gameSkinsOpen=false;const control=document.querySelector('.customization-control');if(!control)return;
  control.classList.toggle('expanded',open);control.classList.toggle('skins-expanded',gameSkinsOpen);const button=control.querySelector('.customization-toggle');button.setAttribute('aria-expanded',String(open));button.setAttribute('aria-label',open?'Close customization':'Customization');
  const games=control.querySelector('.customization-games');games.inert=!open;games.setAttribute('aria-hidden',String(!open));
  const options=control.querySelector('.custom-skin-row');options.inert=!open||!gameSkinsOpen;options.setAttribute('aria-hidden',String(!open||!gameSkinsOpen));
  control.querySelector('.game-skins-toggle').setAttribute('aria-expanded',String(gameSkinsOpen));
}
let avatarMenuOpen = false;
let savedAvatarImage = typeof profile.avatarImage==='string' && profile.avatarImage.length<=40000 && profile.avatarImage.startsWith('data:image/jpeg;base64,') ? profile.avatarImage : null;
let savedAvatar = profile.avatar==='custom' && savedAvatarImage ? 'custom' : avatarOptions.some(a=>a.id===profile.avatar) ? profile.avatar : 'fox';
function persistProfile() { localStorage.setItem('mikebox-profile', JSON.stringify({name:savedName,avatar:savedAvatar,avatarImage:savedAvatarImage})); sessionStorage.setItem('mikebox-name',savedName); }
function profileSymbol(id) { if (id === 'robot') return String.fromCodePoint(0x1f916); return avatarOptions.find(a=>a.id===id)?.symbol || avatarOptions[0].symbol; }
function avatarContent(id,image) { return id==='custom' && typeof image==='string' && image.startsWith('data:image/jpeg;base64,') ? `<img class="avatar-photo" src="${esc(image)}" alt="">` : profileSymbol(id); }
function customPhotoOption() { return `<button data-action="custom-photo" class="custom-photo-option" aria-label="Use your own photo">${icon('plus',24)}</button>`; }
function renderProfile() {
  let element=document.querySelector('.dashboard-profile');
  if (!element) { element=document.createElement('div'); element.className='dashboard-profile'; document.querySelector('.site-header').append(element); }
  const menuScroll=element.querySelector('.dashboard-avatar-options')?.scrollTop||0;
  element.innerHTML=`${!state?onlineControl():''}${state?.status!=='playing'?'<button class="header-join-room" data-action="join">Join room</button>':''}${state?.status==='playing'?'':skinPicker()}<div data-voice-member="${esc(state?.selfMemberId||'')}" class="dashboard-avatar-control ${avatarMenuOpen ? 'expanded' : ''}"><div class="dashboard-avatar-drawer"><button class="profile-avatar" data-action="avatar-menu" aria-label="${avatarMenuOpen ? 'Close avatar choices' : 'Choose avatar'}" aria-expanded="${avatarMenuOpen}">${avatarContent(savedAvatar,savedAvatarImage)}</button><div class="avatar-scroll-frame"><span class="menu-scroll-hint menu-scroll-up" aria-hidden="true">&#9650;</span><div class="dashboard-avatar-options" aria-hidden="${!avatarMenuOpen}" ${!avatarMenuOpen ? 'inert' : ''}>${customPhotoOption()}${avatarOptions.map(a=>`<button data-action="choose-avatar" data-avatar="${a.id}" aria-label="${a.id}" class="${savedAvatar===a.id?'selected':''}">${a.symbol}</button>`).join('')}</div><span class="menu-scroll-hint menu-scroll-down" aria-hidden="true">&#9660;</span></div></div></div><button class="profile-name" data-action="edit-name" aria-label="Change name">${esc(savedName)}</button>`;
  element.querySelector('.profile-avatar').style.backgroundColor = seatColor(state?.selfId);
  if (state?.status === 'playing' && state.selfId && finishPlace(state.game, state.selfId)) {
    element.querySelector('.dashboard-avatar-control').insertAdjacentHTML('beforeend', finishBadge(state.selfId));
  }
  if(state?.status==='playing'&&state.selfId){
    const control=element.querySelector('.dashboard-avatar-control');
    if(state.takingPlayerId===state.selfId)control.insertAdjacentHTML('beforeend',takeBadge(state.selfId));
    else if(state.gameId==='durak'&&state.game?.passedIds?.includes(state.selfId))control.insertAdjacentHTML('beforeend',passBadge(state.selfId));
    else if(state.gameId==='shithead'&&state.game?.phase==='planning'&&state.game.players.find(p=>p.id===state.selfId)?.ready)control.insertAdjacentHTML('beforeend','<span class="sh-ready-badge" aria-label="Ready">&#128077;</span>');
    if(state.gameId==='drawing'){
      const g=state.game,id=state.selfId,ready=g.readyIds?.includes(id),shown=!g.finished&&g.shownIds?.includes(id),position=(g.volunteerQueue||[]).indexOf(id)+1;
      const badges=`${ready||shown?`<span class="drawing-ready-badge" role="img" aria-label="${ready?'Ready':'Booklet shown'}">&#10003;</span>`:''}${g.volunteerId===id?'<span class="drawing-volunteer-badge" role="img" aria-label="Volunteering">&#9995;</span>':''}${position?`<span class="drawing-queue-badge" role="img" aria-label="Queue position ${position}">${position}</span>`:''}`;
      if(badges)control.insertAdjacentHTML('beforeend',`<span class="header-game-badges">${badges}</span>`);
      if(g.likes)control.insertAdjacentHTML('beforeend',window.DrawingGame.likeTally(g.likes[id]));
    }
  }
  if(loveLetterPresentation()&&state.selfId){
    const {game,selfId,serverNow}=state;
    const player=game.players.find(p=>p.id===selfId);
    element.querySelector('.dashboard-avatar-control').insertAdjacentHTML('beforeend',
      window.LoveLetterGame.shieldBadge(game,player,'Protection',icon,serverNow));
  }
  const options=element.querySelector('.dashboard-avatar-options');options.scrollTop=menuScroll;options.addEventListener('scroll',updateMenuScrollHints,{passive:true});
  requestAnimationFrame(updateMenuScrollHints);
}
function updateMenuScrollHints(){
  const options=document.querySelector('.dashboard-avatar-options');if(!options)return;
  const frame=options.closest('.avatar-scroll-frame');if(!frame)return;
  frame.classList.toggle('has-above',options.scrollTop>1);
  frame.classList.toggle('has-below',options.scrollTop+options.clientHeight<options.scrollHeight-1);
}
window.addEventListener('resize',()=>requestAnimationFrame(updateMenuScrollHints));
function setAvatarMenu(open) {
  avatarMenuOpen = open;
  const control = document.querySelector('.dashboard-avatar-control');
  if (!control) return;
  control.classList.toggle('expanded', open);
  const toggle = control.querySelector('.profile-avatar');
  toggle.setAttribute('aria-label', open ? 'Close avatar choices' : 'Choose avatar');
  toggle.setAttribute('aria-expanded', String(open));
  const options = control.querySelector('.dashboard-avatar-options'); options.inert = !open; options.setAttribute('aria-hidden', String(!open));
  requestAnimationFrame(updateMenuScrollHints);setTimeout(updateMenuScrollHints,300);
}
async function saveProfile(name, avatar, image = savedAvatarImage) {
  const avatarImage=avatar==='custom'?image:null;
  if (state?.selfMemberId) await request('update-profile',{name,avatar,avatarImage});
  savedName=name; savedAvatar=avatar; savedAvatarImage=avatarImage; persistProfile(); if(!state)await request('presence-profile',{name:savedName,avatar:savedAvatar,avatarImage:savedAvatarImage}); render();
}
function editName() { openModal(`<h2 id="modal-title">Your name</h2><form id="profile-form"><label for="profile-name">Name</label><input id="profile-name" name="name" maxlength="20" value="${esc(savedName)}" required><p class="form-error" role="alert"></p><button type="submit" class="button dark">Save</button></form>`); }
function chooseAvatar() { openModal(`<h2 id="modal-title">Choose avatar</h2><div class="avatar-options">${customPhotoOption()}${avatarOptions.map(a=>`<button data-action="choose-avatar" data-avatar="${a.id}" class="${savedAvatar===a.id?'selected':''}" aria-label="${a.id}">${a.symbol}</button>`).join('')}</div><p class="form-error" role="alert"></p>`); }

let avatarCamera = null;
let cameraAttempt = 0;
function stopAvatarCamera() { cameraAttempt++; avatarCamera?.getTracks().forEach(track=>track.stop()); avatarCamera=null; }
function openPhotoChoices(error = '') {
  openModal(`<h2 id="modal-title">Your photo</h2><div class="photo-options"><button class="button dark" data-action="take-photo">Take photo</button><button class="button outline" data-action="choose-photo-file">Choose file</button></div><input type="file" id="avatar-photo-file" accept="image/*" hidden><input type="file" id="avatar-camera-file" accept="image/*" capture="user" hidden><p class="form-error photo-error" role="alert">${esc(error)}</p>`);
}
function photoError(message) { const error=document.querySelector('.photo-error'); if(error) error.textContent=message; else toast(message); }
function avatarFromSource(source,width,height) {
  if (!width || !height) throw new Error('The photo is not ready. Try again.');
  const canvas=document.createElement('canvas');canvas.width=192;canvas.height=192;
  const context=canvas.getContext('2d');const side=Math.min(width,height);
  context.fillStyle='#fff';context.fillRect(0,0,192,192);
  context.drawImage(source,(width-side)/2,(height-side)/2,side,side,0,0,192,192);
  let image=canvas.toDataURL('image/jpeg',.8);
  if(image.length>40000) image=canvas.toDataURL('image/jpeg',.5);
  if(image.length>40000) throw new Error('Choose a smaller photo.');
  return image;
}
async function useAvatarFile(file) {
  if (file.size>15*1024*1024) {photoError('Choose a photo smaller than 15 MB.');return;}
  const url=URL.createObjectURL(file);
  try {
    const image=new Image();image.src=url;await image.decode();
    const data=avatarFromSource(image,image.naturalWidth,image.naturalHeight);
    await saveProfile(savedName,'custom',data);modal.close();
  } catch(error) {photoError(error.message.includes('decode')||error.name==='EncodingError'?'Choose a JPG, PNG, or WebP photo.':error.message);}
  finally {URL.revokeObjectURL(url);}
}
async function startAvatarCamera() {
  if(!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {document.querySelector('#avatar-camera-file').click();return;}
  openModal(`<h2 id="modal-title">Take photo</h2><video id="avatar-camera-preview" autoplay muted playsinline></video><div class="photo-options"><button class="button outline" data-action="photo-back">Back</button><button class="button dark" data-action="capture-photo" disabled>Capture</button></div><p class="form-error photo-error" role="alert"></p>`);
  const attempt=++cameraAttempt;
  try {
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:640}},audio:false});
    if(attempt!==cameraAttempt||!modal.open) {stream.getTracks().forEach(t=>t.stop());return;}
    avatarCamera=stream;const video=document.querySelector('#avatar-camera-preview');video.srcObject=stream;await video.play();
    if(attempt===cameraAttempt) document.querySelector('[data-action=capture-photo]').disabled=false;
  } catch(error) {
    if(attempt!==cameraAttempt)return;
    openPhotoChoices(error.name==='NotAllowedError'?'Camera access was declined. You can choose a file instead.':'Camera unavailable. You can choose a file instead.');
  }
}
async function captureAvatarPhoto() {
  try {
    const video=document.querySelector('#avatar-camera-preview');const image=avatarFromSource(video,video.videoWidth,video.videoHeight);
    await saveProfile(savedName,'custom',image);modal.close();
  } catch(error) {photoError(error.message);}
}

const params = new URLSearchParams(location.search);
let watchCode = params.get('watch');
let pendingInviteCode = (params.get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
let lastRoom = null;
try { lastRoom = JSON.parse(localStorage.getItem('mikebox-last-room')); } catch {}
let userChoseLibrary = false;
const requestedGame = params.has('game') ? gameDefinition(params.get('game')) : null;
let selectedGame = requestedGame && (!requestedGame.comingSoon||requestedGame.entryOnly) ? requestedGame.id : null;
let roomPage=0;
let dashboardViewKey=null, dashboardTransition=null,dashboardChanging=false;
function animateDashboardTiles() {
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  app.querySelectorAll('.simple-home>button').forEach((tile,i)=>tile.animate(dashboardChanging?[{opacity:0},{opacity:1}]:[{opacity:0,transform:'translateY(24px) scale(.92)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:360,delay:Math.min(i,7)*40,easing:'cubic-bezier(.2,.8,.2,1)',fill:'backwards'}));
}
function switchDashboard(game) {
  dashboardChanging=true;document.body.classList.add('dashboard-transitioning');
  const update=()=>{if(state)return;roomPage=0;selectedGame=game;renderHome();};
  if(document.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    dashboardTransition?.skipTransition();dashboardTransition=document.startViewTransition(update);const transition=dashboardTransition;transition.finished.then(()=>{if(dashboardTransition===transition){dashboardTransition=null;dashboardChanging=false;document.body.classList.remove('dashboard-transitioning');}},()=>{});
  }else{update();dashboardChanging=false;document.body.classList.remove('dashboard-transitioning');}
}
function rememberRoom(code,game) {
  if(lastRoom?.code===code)return;
  roomPage=0;lastRoom={code,game:game||'durak'};
  try{localStorage.setItem('mikebox-last-room',JSON.stringify(lastRoom));}catch{/* The active room still works without saved history. */}
}
let availableRooms = [];
socket.on('online-players',players=>{
  onlinePlayers=players;
  if(!state){const old=document.querySelector('.online-control');if(old)old.outerHTML=onlineControl();}
});
socket.on('room-invitation',invite=>{pendingInvitation=invite;renderInvitation();});
socket.on('rooms', rooms => { availableRooms = rooms; if (!state) { if(!selectedGame && !userChoseLibrary && !gameDefinition(lastRoom?.game)?.comingSoon&&rooms.some(r=>r.code===lastRoom?.code)) selectedGame=lastRoom.game; renderHome(); } });
fetch('/api/network').then(r => r.json()).then(data => { urls = data.urls; if (state?.status === 'lobby') render(); }).catch(() => {});

function toast(message) {
  const el = document.querySelector('#toast');
  el.textContent = message;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 4500);
}
function request(event, data = {}) {
  return new Promise((resolve, reject) => {
    if (!socket.connected) return reject(new Error('Reconnecting to the server. Try again in a moment.'));
    socket.timeout(6000).emit(event, data, (error, response) => {
      if (error) reject(new Error('The server did not respond. Please try again.'));
      else if (!response.ok) reject(new Error(response.error));
      else resolve(response);
    });
  });
}
function clearSession() { session = null; sessionStorage.removeItem('mikebox-session'); }
function persistRoomSession() {
  try{sessionStorage.setItem('mikebox-session',JSON.stringify(session));}catch{/* Keep the session in memory. */}
}
function home() {
  watchCode=null;roomPage=0;state = null; selectedGame = availableRooms.some(r=>r.code===lastRoom?.code) ? lastRoom.game : null; userChoseLibrary=false; pendingInviteCode = '';
  document.body.classList.remove('in-game', 'tv-mode');
  history.replaceState(null, '', '/');
  render();
}
socket.on('connect', async () => {
  connection(true);
  try {
    await request('presence-profile',{name:savedName,avatar:savedAvatar,avatarImage:savedAvatarImage});
    if (watchCode) await request('watch-room', { code: watchCode, name:savedName,avatar:savedAvatar,avatarImage:savedAvatarImage });
    else if (session) {
      const response=await request('join-room', { ...session, name: savedName });
      if(response.worldId)enterSiegeWorld(response.worldId);
    }
  } catch (error) { clearSession(); home(); toast(error.message); }
});
socket.on('disconnect', () => connection(false));
socket.on('connect_error', () => connection(false));
function finishPlace(g,id) {
  if (!g || !id) return 0;
  if (state.gameId === 'drawing') return g.places?.[id] || 0;
  if (state.gameId === 'pandemic') return g.finished ? (g.won ? 1 : -1) : 0;
  if (state.gameId === 'love-letter') {
    if (g.roundWinners.includes(id) || g.winners.includes(id)) return 1;
    return g.players.find(p => p.id === id)?.out || g.finished ? -1 : 0;
  }
  if (!['durak','shithead','corridor'].includes(state.gameId)) return 0;
  if (g.loser === id) return -1;
  const place = g.winners.indexOf(id) + 1;
  return !place && g.winner ? -1 : place;
}

const jesterHat = `<svg viewBox="0 0 36 32" aria-hidden="true">
  <path fill="#9854db" stroke="#41214f" d="M7 25Q5 10 3 14Q4 4 13 12Q17 1 20 4L24 13Q34 4 33 16Q29 12 28 25Z"/>
  <path fill="#ff586e" d="M13 24Q12 11 20 4Q17 12 23 24Z"/>
  <g fill="#ffd75c" stroke="#603718"><rect x="6" y="22" width="23" height="6" rx="2"/>
  <circle cx="3.5" cy="15" r="3"/><circle cx="20" cy="4" r="3"/><circle cx="32.5" cy="16" r="3"/></g>
</svg>`;

function finishBadge(id) {
  const place = finishPlace(state?.game,id);
  if (!place) return '';
  if(place<0&&state.gameId==='love-letter'&&state.game.players.find(p=>p.id===id)?.out){
    return `<span role="img" aria-label="Eliminated" class="finish-badge ll-skull" data-place="-1">${icon('skull',24)}</span>`;
  }
  const label = place < 0 ? 'Lost' : 'Finished in position ' + place;
  const style = place < 0 ? 'finish-loss' : place <= 3 ? 'finish-crown' : 'finish-number';
  return `<span role="img" aria-label="${label}" class="finish-badge ${style}" data-place="${place}">${place < 0 ? jesterHat : place}</span>`;
}

// Screens rebuild their seats during play. Resume an in-progress animation
// on replacement badges, and only start a new one when the status changes.
const badgeSelector = '.finish-badge,.passed-badge,.ll-player-badge,.sh-ready-badge,.drawing-ready-badge,.seat-ready';
const readyBadgeSelector = '.passed-badge,.sh-ready-badge,.drawing-ready-badge,.seat-ready';
const badgeMotion = new Map();
let previousBadgeScreen;
new MutationObserver(() => {
  const badges = new Map();
  const screen = JSON.stringify([state?.code, state?.game?.id, state?.selfMemberId]);
  let playCue = false;
  const now = performance.now();
  const duration = 480;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const badge of app.querySelectorAll(badgeSelector)) {
    const playerId = badge.dataset.badgePlayer || badge.closest('[data-player-id]')?.dataset.playerId;
    if (!playerId) continue;
    const key = JSON.stringify([screen,playerId,badge.className,badge.getAttribute('aria-label')]);
    const prior = badgeMotion.get(key);
    const startedAt = prior?.startedAt ?? now;
    badges.set(key,{badge,startedAt});
    if (!prior && screen === previousBadgeScreen && badge.matches(readyBadgeSelector)
      && (!badge.matches('.seat-ready') || !state.players.find(p => p.id === playerId)?.bot)) playCue = true;
    if (reduceMotion || prior?.badge === badge || now-startedAt >= duration) continue;
    const animation = badge.animate([
      {scale:.25,opacity:0},
      {scale:1.4,opacity:1,offset:.48},
      {scale:.9,offset:.8},
      {scale:1}
    ], {duration,easing:'ease-out'});
    animation.currentTime = now-startedAt;
  }
  badgeMotion.clear();
  for (const [key,motion] of badges) badgeMotion.set(key,motion);
  previousBadgeScreen = screen;
  if (playCue) playReadySound();
}).observe(app,{childList:true,subtree:true});

function celebrateFinish(before, after, gameId) {
  if (!before || !after || before.id !== after.id || (gameId === 'love-letter' && before.round !== after.round)) return;
  const changes = state.players.filter(p => finishPlace(after,p.id) && finishPlace(before,p.id) !== finishPlace(after,p.id));
  if (!changes.length) return;
  const lost = changes.some(p => finishPlace(after,p.id) < 0);
  if (lost && !(gameId === 'love-letter' && after.lastPlay?.eliminatedId)) cardSound('knockout');
  if (changes.some(p => finishPlace(after,p.id) > 0) && audioContext?.state === 'running') {
    const start = audioContext.currentTime + (lost ? .2 : 0);
    [523, 659, 784, 1047].forEach((frequency, i) => {
      const tone = audioContext.createOscillator(), gain = audioContext.createGain(), at = start + i * .09;
      tone.type = 'triangle'; tone.frequency.value = frequency;
      gain.gain.setValueAtTime(.001, at); gain.gain.exponentialRampToValueAtTime(.08, at + .015); gain.gain.exponentialRampToValueAtTime(.001, at + .16);
      tone.connect(gain).connect(soundOutput); tone.start(at); tone.stop(at + .16);
      tone.onended = () => { tone.disconnect(); gain.disconnect(); };
    });
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const player of changes) {
    const anchor = player.id === state.selfId ? document.querySelector('.dashboard-avatar-control') : document.querySelector(`[data-player-id="${CSS.escape(player.id)}"] .avatar`);
    if (!anchor) continue;
    if (finishPlace(after,player.id) < 0) {
      anchor.animate([0,-6,5,-4,3,0].map(x => ({transform:'translateX('+x+'px)'})), {duration:420});
      continue;
    }
    const rect = anchor.getBoundingClientRect();
    if (!rect.width) continue;
    for (let i = 0; i < 32; i++) {
      const piece = document.createElement('span'), angle = 2 * Math.PI * i / 32, distance = 48 + (i % 5) * 15;
      piece.className = 'finish-confetti'; piece.style.left = `${rect.left + rect.width / 2}px`; piece.style.top = `${rect.top + rect.height / 2}px`;
      piece.style.setProperty('--dx', `${Math.cos(angle) * distance}px`); piece.style.setProperty('--dy', `${Math.sin(angle) * distance}px`);
      piece.style.background = ['#ffd66b', '#f47d79', '#79d898', '#a9bfff'][i % 4];
      document.body.appendChild(piece); piece.addEventListener('animationend', () => piece.remove(), {once:true});
    }
  }
}
let pendingDurakResult;
function receiveRoomState(data) {
  if(data.gameId==='siegefall'&&data.status==='playing'&&data.selfId)return enterSiegeWorld(data.options.worldId);
  const previousStatus=state?.code===data.code?state?.status:null;
  const priorOpening=state?.code===data.code?state?.opening?.phase:null;
  const geometry=captureCardLayout();
  if(data.gameId==='love-letter')geometry.loveLetter=window.LoveLetterGame?.capture?.();
  if(data.serverNow)serverClockOffset=data.serverNow-Date.now();
  if(data.code) rememberRoom(data.code,data.gameId);
  if (session?.code===data.code && data.selfMemberId) { session.spectator = data.spectating; persistRoomSession(); }
  const before = state?.code === data.code ? state.game : null;
  const after = data.game;
  if (data.gameId === 'durak' && after?.finished && before?.id === after.id && !before.finished) {
    pendingDurakResult = after.id;
    setTimeout(() => {
      if (pendingDurakResult !== after.id) return;
      pendingDurakResult = null;
      if (state?.code !== data.code || state.game?.id !== after.id || !state.game.finished) return;
      app.querySelector('.durak-page').insertAdjacentHTML('beforeend', gameResult(state.game));
      fitGameLayout();
      playSound('game-over');
    }, 1000);
  }
  queueDurakArrivals(data,before,geometry,previousStatus,priorOpening);
  state = data;sharedPlayerChoice=data.playerChoice||null; render();
  completePlayerChoice();
  celebrateFinish(before, after, data.gameId);
  const action = after?.lastAction;
  if (data.gameId === 'corridor' && before && after && before.id === after.id && action?.activity === after.activity &&
      action.activity !== before.activity && ['advance','wall'].includes(action.type) && audioContext?.state === 'running') {
    playSound('corridor-' + action.type);
  }
  if(data.gameId!=='drawing'&&data.opening?.phase!=='waiting'&&after?.draw?.cards?.length&&matchMedia('(prefers-reduced-motion: reduce)').matches&&(!before||before.draw?.id!==after.draw.id||priorOpening==='waiting'))cardSound('deal');
  if(!['drawing','card-table','dead-drop'].includes(data.gameId)&&data.opening?.phase!=='waiting'){
    const startingDeal=data.gameId==='love-letter'&&data.opening?.phase==='dealing'&&priorOpening!=='dealing';
    animateStateCards(startingDeal?null:before,after,geometry,startingDeal?'lobby':previousStatus);
  }
}
socket.on('state',receiveRoomState);
socket.on('removed', () => { clearSession(); home(); toast('The host removed your seat. You can join another room.'); });
socket.on('session-replaced', () => { clearSession(); home(); toast('Your seat was opened in another tab.'); });
function connection(online) {
  const el = document.querySelector('#connection');
  el.innerHTML = `<i></i> ${online ? 'LOCAL & LIVE' : 'RECONNECTING'}`;
  el.classList.toggle('offline', !online);
}

function artCards(small = false, defaultBack = false) {
  return `<div class="card-art ${small ? 'small' : ''}" aria-hidden="true"><span class="art-spark spark-one">✳</span><span class="art-spark spark-two">✧</span><span class="art-dash dash-one"></span><span class="art-dash dash-two"></span><div class="art-card back-card" ${defaultBack?'data-skin="classic"':''}><div class="back-pattern"></div></div><div class="art-card red-card"><span class="art-corner">K<small>♥</small></span><span class="art-suit">♥</span><span class="art-corner bottom">K<small>♥</small></span></div><div class="art-card ace-card"><span class="art-corner">A<small>♠</small></span><span class="art-suit">♠</span><span class="art-corner bottom">A<small>♠</small></span></div><span class="art-caption">A CLASSIC. WITH A FEW ENEMIES.</span></div>`;
}
function renderBrand(inGame) {
  document.querySelector('.brand').innerHTML = `<span class="brand-mikebox">Mikebox</span> <span class="brand-party-word">Party</span>${inGame ? `<span class="brand-game-title"> - <span class="game-script">${gameDefinition(state?.gameId)?.title||'Durak'}</span></span>` : ''}`;
}
async function createLobby() {
  if (busy) return;
  busy = true;
  try {
    const response = await request('create-room',{game:selectedGame||'durak',name:savedName || 'Player',avatar:savedAvatar,avatarImage:savedAvatarImage});
    session={code:response.code,token:response.token,spectator:response.spectator};
    if(response.state&&state?.code!==response.code)receiveRoomState(response.state);
    persistRoomSession();
    try{persistProfile();}catch{/* The room does not depend on saving the profile. */}
    history.replaceState(null,'',`/?room=${response.code}`);
  } catch(error) { toast(error.message); } finally {busy=false;}
}
function enterSiegeWorld(id){
  sessionStorage.removeItem('mikebox-session');
  location.assign('/siegefall/?world='+encodeURIComponent(id));
}
function createSiegeWorld(){
  openModal('<h2 id="modal-title">Create world</h2><form id="siege-create-form"><label for="siege-world-name">World name</label><input id="siege-world-name" name="worldName" maxlength="32" required><p class="form-error" role="alert"></p><button class="button dark" type="submit">Create world</button></form>');
}
async function manageSiegeWorlds(){
  const {worlds}=await request('siege-worlds');
  openModal(`<h2 id="modal-title">Your worlds</h2><div class="siege-world-list">${worlds.length?worlds.map(world=>
    `<div><strong>${esc(world.name)}</strong><span>${world.wave?'Wave '+world.wave:'New world'}</span>${world.owner?
      `<button class="button" data-action="siege-confirm-delete" data-id="${esc(world.id)}" data-name="${esc(world.name)}" ${world.playing?'disabled':''}>Delete</button>`:''}</div>`).join(''):
      '<p>Create a world or join one through a lobby.</p>'}</div>`);
}
function renderHome() {
  document.body.classList.remove('drawing-theme','pandemic-theme','pandemic-playing','shithead-theme','shithead-playing','love-letter-theme','corridor-theme','colander-theme');
  // Room-list updates must not replace the library and interrupt its entrance.
  if(!selectedGame&&dashboardViewKey==='library'&&app.querySelector('.game-library .game-tile'))return;
  const key=selectedGame||'library';const entering=dashboardViewKey!==key||!app.querySelector('.simple-home');dashboardViewKey=key;
  if (!selectedGame) {
    app.innerHTML = `<div class="game-picker-top"><h1 class="game-script">Pick a Game</h1></div>
      <div class="game-library-frame">
        <section class="simple-home game-library" aria-label="Choose a game">
          ${gameCatalog.map(g=>`<button class="game-tile ${g.id}-tile" data-action="select-game" data-game="${g.id}" aria-label="${esc(g.title)}${g.comingSoon?' - Coming Soon':''}" ${g.comingSoon&&!g.entryOnly?'disabled':''}><img class="game-cover" src="${g.id==='rewind'?'/rewind/cover.svg':'/images/games/'+g.id+'.webp'}?v=${encodeURIComponent(loadedClientVersion||'')}" width="1254" height="1254" alt="" decoding="async" draggable="false"><h2>${g.comingSoon?'<small aria-hidden="true">Coming Soon</small>':''}${esc(g.title)}</h2></button>`).join('')}</section>
        <button class="game-scroll previous" data-action="games-previous" aria-label="Previous games">${icon('arrow',17)}</button>
        <button class="game-scroll next" data-action="games-next" aria-label="Next games">${icon('arrow',17)}</button>
      </div>`;
    const library = app.querySelector('.game-library');
    const update = () => {
      const frame = library.parentElement;
      if (!frame) return;
      frame.toggleAttribute('data-previous', library.scrollLeft > 2);
      frame.toggleAttribute('data-next', library.scrollLeft < library.scrollWidth - library.clientWidth - 2);
    };
    library.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(() => {
      if (library.isConnected) update();
      else observer.disconnect();
    });
    observer.observe(library);
    update();
    if(entering)animateDashboardTiles();
    return;
  }
  if (gameDefinition(selectedGame)?.entryOnly) {
    app.innerHTML = `<div class="game-picker-top"><button class="back-games-button" data-action="game-library" aria-label="Back to games">${icon('arrow')}<span>Back</span></button><h1 class="game-script">${esc(gameDefinition(selectedGame).title)}</h1></div>
      <section class="simple-home room-browser"><button class="host-tile" data-action="join">Join game</button></section>`;
    return;
  }
  const rooms = availableRooms.filter(r => r.game === selectedGame).sort((a,b)=>Number(b.code===lastRoom?.code)-Number(a.code===lastRoom?.code));
  const pages=Math.max(1,Math.ceil(rooms.length/7));roomPage=Math.max(0,Math.min(roomPage,pages-1));
  const pageRooms=rooms.slice(roomPage*7,roomPage*7+7);
  const pager=pages>1?`<div class="room-pagination"><button data-action="rooms-previous" aria-label="Previous rooms" ${roomPage===0?'disabled':''}>${icon('arrow',17)}</button><span>${roomPage+1}/${pages}</span><button data-action="rooms-next" aria-label="Next rooms" ${roomPage===pages-1?'disabled':''}>${icon('arrow',17)}</button></div>`:'';
  app.innerHTML = `<div class="game-picker-top"><button class="back-games-button" data-action="game-library" aria-label="Back to games">${icon('arrow')}<span>Back</span></button><h1 class="game-script">${gameDefinition(selectedGame).title}</h1>${pager}</div><section class="simple-home room-browser"><button class="host-tile" data-action="host">${icon('plus',36)}<span>Host game</span></button>${selectedGame==='siegefall'?'<div class="siege-world-tools"><button class="button" data-action="siege-create">Create world</button><button class="button" data-action="siege-worlds">Your worlds</button></div>':''}${pageRooms.map(r=>`<button class="room-tile ${selectedGame}-room ${r.code===lastRoom?.code?'last-room':''}" data-action="join-listed" data-code="${r.code}" data-spectator="${r.status==='playing'||r.players>=r.maxPlayers}" aria-label="Join ${esc(r.host)} room ${r.code}"><span class="room-tile-top"><span class="room-tile-code">${r.code}</span><span class="room-status">${r.status==='playing'?'In game':'In lobby'}</span></span><span class="room-host">Host: <strong>${esc(r.host)}</strong>${r.code===lastRoom?.code?'<span class="last-room-label">Last joined</span>':''}</span><span class="room-players">${(r.roster||[]).map((p,i)=>`<span class="room-player"><span class="avatar avatar-${i%8} room-player-avatar">${avatarContent(p.bot?'robot':p.avatar,p.avatarImage)}</span><span class="room-player-name">${esc(p.name)}</span></span>`).join('')}</span><span class="room-tile-footer"><span>${r.players}/${r.maxPlayers} players</span><span class="room-join-label">Join game ${icon('arrow',16)}</span></span></button>`).join('')}</section>`;
  if(entering)animateDashboardTiles();
}
function openJoin(code = '', error = '') {
  openModal(`<h2 id="modal-title">Join room</h2><form id="join-form"><label for="join-code">Room code</label><input id="join-code" name="code" value="${esc(code || pendingInviteCode)}" maxlength="4" required autocomplete="off"><label for="join-name">Player name</label><input id="join-name" name="name" value="${esc(savedName)}" maxlength="20" required autocomplete="nickname"><p class="form-error" role="alert">${esc(error)}</p><button class="button dark" type="submit">Join</button></form>`);
}
async function joinListed(code, spectator) {
  if (busy) return;
  busy = true;
  try {
    const response=await request('join-room',{code,name:savedName,avatar:savedAvatar,avatarImage:savedAvatarImage,spectator});
    if(response.worldId)return enterSiegeWorld(response.worldId);
    watchCode=null;session={code:response.code,token:response.token,spectator:response.spectator};persistProfile();
    sessionStorage.setItem('mikebox-session',JSON.stringify(session));history.replaceState(null,'',`/?room=${response.code}`);
  } catch(error) { openJoin(code,error.message); } finally {busy=false;}
}
function host() { return !!state?.isHost; }
function joinUrl() {
  const local = ['localhost', '127.0.0.1', '::1'].includes(location.hostname);
  const best = urls.find(u => /\/\/192\.168\./.test(u)) || urls.find(u => /\/\/10\./.test(u)) || urls[0];
  return `${local && best ? best : location.origin}/?room=${state.code}`;
}
function seatColor(id) {
  const index = state?.players.findIndex(player => player.id === id) ?? -1;
  const slot = state?.players[index]?.slot ?? index;
  return slot < 0 ? '' : `var(--seat-${slot})`;
}
function avatar(player, n, passed=false) {
  const connection=state?.status==='playing'||player.connected?'':'<i></i>';
  return `<span class="avatar avatar-${(player.slot ?? n) % 8}" data-voice-member="${esc(player.id)}">${avatarContent(player.bot ? 'robot' : player.avatar || 'fox',player.bot?null:player.avatarImage)}${connection}${finishBadge(player.id)}${state?.takingPlayerId===player.id?takeBadge(player.id):passed ? passBadge(player.id) : ''}</span>`;
}
function takeBadge(playerId) { return `<span class="take-badge" data-badge-player="${esc(playerId)}" role="img" aria-label="Taking cards">&#128078;</span>`; }
function passBadge(playerId) {
  return finishPlace(state.game, playerId) ? '' : `<span class="passed-badge" data-badge-player="${esc(playerId)}" role="img" aria-label="Passed">&#128077;</span>`;
}
function lobbySeat(player, slot) {
  if (player) {
    const canRemove = host() && player.id !== state.hostId;
    return `<div class="seat ${canRemove ? 'has-kick' : ''}" data-slot="${slot}" data-player-id="${esc(player.id)}">${avatar(player, slot)}<strong>${esc(player.name)}${player.strategyRank?` <small class="siege-bot-rank">Rank ${player.strategyRank}</small>`:''}</strong>
      ${player.ready ? `<span class="seat-ready is-ready" data-badge-player="${esc(player.id)}" aria-label="Ready">${icon('check',17)}</span>` : ''}
      ${canRemove ? `<button class="icon-button" data-action="remove" data-id="${player.id}" aria-label="Remove ${esc(player.name)}">${icon('close',16)}</button>` : ''}</div>`;
  }
  const join = state.spectating;
  return `<div class="empty-seat-slot" data-slot="${slot}">
    ${state.selfMemberId ? `<button data-action="move-slot" data-slot="${slot}" aria-label="${join ? 'Join' : 'Move to'} empty slot ${slot+1}">${join ? 'Join slot' : 'Move slot'}</button>` : ''}
    ${host() ? `<button data-action="bot" data-slot="${slot}" aria-label="Add bot to empty slot ${slot+1}">+ Add bot</button>` : ''}
  </div>`;
}
function renderLobby() {
  const siegefall=state.gameId==='siegefall';
  const controls=document.createElement('div');controls.className='game-header-controls lobby-header-controls';
  controls.innerHTML=siegefall?`<span class="header-room" title="Room code">${state.code}</span>`:roomHeaderPrefix();
  const profile=document.querySelector('.dashboard-profile');
  if(siegefall)profile.querySelector('.header-join-room')?.remove();
  controls.append(...profile.querySelectorAll('.header-join-room,.voice-controls,.customization-control'));
  controls.insertAdjacentHTML('beforeend',leaveGameButton());
  siteHeader.insertBefore(controls,profile);
  const url=joinUrl(); const me=state.players.find(p=>p.id===state.selfId);
  const playersBySlot = new Map(state.players.map((player, index) => [player.slot ?? index, player]));
  app.innerHTML=`<section class="simple-lobby${siegefall?' siege-lobby':''}">
    <div class="lobby-toolbar"><div class="lobby-title"><h1 class="game-script">${gameDefinition(state.gameId).title}</h1><p class="lobby-player-range">${state.minimumPlayers}&ndash;${state.maxPlayers} players${state.gameId==='calendar'?' &middot; Two teams':''}</p></div><div class="room-invite"><div class="visibility-options"><label><input id="option-public" type="checkbox" ${state.isPublic?'checked':''} ${!host()?'disabled':''}>Public</label><label><input id="option-private" type="checkbox" ${!state.isPublic?'checked':''} ${!host()?'disabled':''}>Private</label></div><button class="room-code" data-action="code">${state.code}</button><button class="icon-button" data-action="share" aria-label="Copy invite">${icon('copy')}</button><img src="/api/qr?url=${encodeURIComponent(url)}" alt="Join room" width="76" height="76"></div></div>
    <div class="game-options">${gameScreen(state.gameId).lobbyOptions()}</div>
    <div class="lobby-controls">
      <button class="button lobby-leave" data-action="leave">Leave</button>
      <button class="button lobby-help" data-action="rules">How to play</button>
      ${state.gameId==='siegefall'?'':`<button class="button role-button ${state.spectating?'is-spectating':'is-playing'}" data-action="toggle-role" aria-pressed="${!state.spectating}" ${!state.selfMemberId?'disabled':''}>${state.spectating?'Spectating':'Playing'}</button>`}
      <button class="button ready-button ${me?.ready?'is-ready':''}" data-action="ready" aria-pressed="${!!me?.ready}" ${!me?'disabled':''}>Ready</button>
      ${host()?`<button class="button dark lobby-play" data-action="start" ${!state.canStart?'disabled':''}>${siegefall||state.gameId==='rewind'?'Start game':'Play game'}</button>`:''}
      <button class="button add-player" data-action="invite-players">+ Add player</button>
    </div>
    <div class="seats">${(siegefall?state.players.map(player=>lobbySeat(player,player.slot)):
      Array.from({length:state.maxPlayers}, (_, slot) => lobbySeat(playersBySlot.get(slot),slot))).join('')}</div>
    </section>`;
  if(siegefall)drawSiegePreview(app.querySelector('.siege-preview'));
}
let serverClockOffset=0;
let cardFlights=[], shitheadBurnPresentation=null;
let durakArrivals=[];
function cardMotionScale() { return Number(document.body.dataset.cardMotionScale) || 2.2; }
function cardMotionDuration(ms) { return Math.round(ms * cardMotionScale()); }
function cardRect(element){
  if(!element||!element.getClientRects().length)return null;
  const r=element.getBoundingClientRect(),stage=gameStage.getBoundingClientRect();
  const sideways=sidewaysStage();
  return sideways?{x:r.top-stage.top,y:stage.right-r.right,w:r.height,h:r.width}:{x:r.left-stage.left,y:r.top-stage.top,w:r.width,h:r.height};
}
function captureHandLayout() {
  return new Map([...app.querySelectorAll('.hand .playing-card')].map(card => [card.dataset.card, cardRect(card)]));
}
function captureCardLayout(){
  const table = new Map([...app.querySelectorAll('.battlefield [data-visible-card]')].map(c => [c.dataset.visibleCard, {rect:cardRect(c),transform:getComputedStyle(c).transform} ]));
  const hand = captureHandLayout();
  const cardTableGame = ['durak','shithead'].includes(state?.gameId);
  const handView = cardTableGame && document.body.classList.contains('hand-only');
  if (cardTableGame) {
    for (const {node, animation, target} of cardFlights) {
      const timing = animation.effect.getComputedTiming();
      const tableId = target?.dataset.visibleCard;
      if (tableId && table.has(tableId) && timing.progress !== null) {
        table.set(tableId, {...table.get(tableId),rect:cardRect(node)});
      }
    }
  }
  const faceUp=new Map([...app.querySelectorAll('.sh-up-row :is([data-visible-card],[data-card])')].map(c=>[c.dataset.visibleCard||c.dataset.card,cardRect(c)]));
  const faceDown = new Map([...app.querySelectorAll('[data-player-id] .sh-down-row,.sh-own-table .sh-down-row')]
    .filter(row=>row.getClientRects().length)
    .map(row=>[row.closest('[data-player-id]')?.dataset.playerId||state.selfId,[...row.children].map(cardRect)]));
  return {table,hand,handView,players:new Map([...app.querySelectorAll('[data-player-id]')].map(p=>[p.dataset.playerId,cardRect(p.querySelector('.opponent-cards i:last-of-type')||p.querySelector('.opponent-cards')||p)])),faceUp,faceDown,pile:cardRect(app.querySelector('.sh-pile-stack,.battlefield')),discard:cardRect(app.querySelector('.discard-pile>.card-back,.discard-pile>.empty-pile')),deck:cardRect(app.querySelector('.draw-pile>.card-back,.draw-pile>.empty-pile')),trump:cardRect(app.querySelector('.trump-under'))};
}
function loveLetterPresentation(){
  return state?.gameId==='love-letter'&&state.game?`${state.game.id}:${state.game.round}`:null;
}
function trackLoveLetterFlight(flight){
  const presentation=loveLetterPresentation();
  if(!presentation)return;
  flight.presentation=presentation;
  const target=flight.target;
  if(!target)return;
  if(target.dataset.card){
    flight.selector=`.hand [data-card="${CSS.escape(target.dataset.card)}"]`;
  }else if(target.dataset.visibleCard){
    flight.selector=`[data-visible-card="${CSS.escape(target.dataset.visibleCard)}"]`;
  }else if(target.matches('.ll-guard-card > .card-back')){
    flight.selector='.ll-guard-card > .card-back';
  }else if(target.matches('.opponent-cards > i')){
    const seat=target.closest('[data-player-id]');
    const index=[...target.parentElement.querySelectorAll('i')].indexOf(target);
    flight.selector=`[data-player-id="${CSS.escape(seat.dataset.playerId)}"] .opponent-cards > i:nth-of-type(${index+1})`;
  }
}
function syncLoveLetterFlights(){
  const presentation=loveLetterPresentation();
  for(const flight of cardFlights){
    if(flight.presentation!==presentation||!flight.selector||flight.target?.isConnected)continue;
    flight.target=app.querySelector(flight.selector);
    flight.target?.classList.add('draw-arriving');
  }
}
function clearCardFlights(handGameId=null, arrivalGameId=null){
  const presentation=loveLetterPresentation();
  cardFlights=cardFlights.filter(flight=>{
    if (handGameId && flight.leavingHandOf === handGameId) return true;
    if (arrivalGameId && flight.arrivalOf === arrivalGameId) return true;
    if (arrivalGameId && flight.tableGameId===arrivalGameId && flight.tableActivity===state.game.activity) return true;
    if (presentation && flight.presentation === presentation) return true;
    flight.animation.cancel();
    flight.node.remove();
    flight.target?.classList.remove('draw-arriving');
    return false;
  });
}
function tableCards(game){return game?.pile||[...(game?.table||[]).flatMap(p=>[p.attack,p.defense].filter(Boolean)),...(game?.transfers||[]).map(t=>t.card),...(game?.leadJokers||[])];}
function beyondHand(rect) {
  return {...rect, y: -rect.h - 16};
}
function flyTableCard(c,from,to,kind,delay=0,target=null,renderCard=card,duration=380,flip=null){
  if(!from||!to||from.w<=0||from.h<=0||to.w<=0||to.h<=0)return;
  if(kind==='collect'){
    const cardShape=rect=>{
      if(rect.w/rect.h>=.3&&rect.w/rect.h<=1.2)return rect;
      const width=rect.h/1.43;
      return {...rect,x:rect.x+(rect.w-width)/2,w:width};
    };
    from=cardShape(from);to=cardShape(to);
  }
  const flipDiscard=kind==='discard'&&renderCard!==opponentCardBack&&c?.rank!==undefined;
  if(kind==='discard')renderCard=opponentCardBack;
  const matchDeal=kind==='deal'&&state.gameId==='shithead'&&target?.matches('.playing-card')&&c;
  const template=document.createElement('template');if(!matchDeal)template.innerHTML=renderCard(c,{tabletop:true});
  const node=matchDeal?target.cloneNode(true):template.content.firstElementChild;
  if(matchDeal){
    node.classList.remove('draw-arriving','playable','sh-selected');node.removeAttribute('disabled');node.removeAttribute('data-card');node.removeAttribute('data-visible-card');
    const copy=(from,to,properties)=>{const style=getComputedStyle(from);for(const property of properties)to.style.setProperty(property,style.getPropertyValue(property));};
    copy(target,node,['background','border-color','border-radius','color','font-family']);
    const originals=target.querySelectorAll('.card-corner,.card-corner small,.card-center'),copies=node.querySelectorAll('.card-corner,.card-corner small,.card-center');
    originals.forEach((original,index)=>copy(original,copies[index],['font-size','font-family','font-weight','line-height','top','right','bottom','left','gap','color']));
  }
  node.classList.add('flying-card');node.dataset.flightKind=kind;node.setAttribute('aria-hidden','true');node.inert=true;
  if(target?.matches('.hand .playing-card')&&!node.classList.contains('card-back'))node.style.filter=getComputedStyle(target).filter;
  const covered=target?.classList.contains('cover-card');
  const pileTarget=kind==='play'&&state.gameId==='shithead'&&target?.closest('.sh-pile-stack');
  const rotated=covered||pileTarget;
  const sourceSized=kind==='collect'||kind==='deal'&&!matchDeal,width=sourceSized?from.w:matchDeal||rotated?target.offsetWidth:to.w,height=sourceSized?from.h:matchDeal||rotated?target.offsetHeight:to.h;
  const angle=rotated?Math.atan2(new DOMMatrix(getComputedStyle(target).transform).b,new DOMMatrix(getComputedStyle(target).transform).a)*180/Math.PI:0;
  const x=to.x+(to.w-width)/2,y=to.y+(to.h-height)/2;
  Object.assign(node.style,{left:`${x}px`,top:`${y}px`,width:`${width}px`,height:`${height}px`});node.style.setProperty('--flight-width',`${width}px`);
  target?.classList.add('draw-arriving');gameStage.append(node);
  const dx=from.x+from.w/2-to.x-to.w/2,dy=from.y+from.h/2-to.y-to.h/2;
  const start=`translate(${dx}px,${dy}px) scale(${from.w/width},${from.h/height})`;
  node.style.opacity=delay&&kind!=='play'?'0':'1';
  const finalScale=`scale(${matchDeal||rotated?target.offsetWidth/width:to.w/width},${matchDeal||rotated?target.offsetHeight/height:to.h/height})`;
  const frames=[{transform:start,opacity:1}];
  if(kind==='play'&&state.gameId==='shithead')frames.push({transform:`translate(${dx*.35}px,${dy*.35}px) rotate(${angle}deg) ${finalScale}`,opacity:1,offset:.65});
  frames.push({transform:`translate(0,0) rotate(${angle}deg) ${finalScale}`,opacity:1});
  const animation=node.animate(frames,{duration:cardMotionDuration(duration),delay,easing:'cubic-bezier(.35,.05,.3,1)',fill:kind==='play'?'both':'forwards'});
  if(flipDiscard)animateCardFlip(node,animation,'discard',c);
  if(flip)animateCardFlip(node,animation,flip,c,to.x+to.w/2<from.x+from.w/2?-1:1);
  const leavingHandOf=kind==='play'&&to.y+to.h<0?state.game?.id:null;
  const flight={node,animation,target,leavingHandOf};
  if(['durak','shithead'].includes(state.gameId)){
    flight.tableGameId=state.game?.id;flight.tableActivity=state.game?.activity;
    if(target?.dataset.visibleCard)flight.tableSelector=`.battlefield [data-visible-card="${CSS.escape(target.dataset.visibleCard)}"]`;
    else if(target?.dataset.card)flight.tableSelector=`.hand [data-card="${CSS.escape(target.dataset.card)}"]`;
  }
  trackLoveLetterFlight(flight);cardFlights.push(flight);
  const finish=()=>{node.remove();flight.target?.classList.remove('draw-arriving');cardFlights=cardFlights.filter(f=>f!==flight);};animation.finished.then(finish,finish);
  return flight;
}
function opponentCardBack(){return '<div class="card-back"></div>';}
function animateCardFlip(node,animation,direction,face,travelDirection=0){
  const template=document.createElement('template');
  template.innerHTML=direction==='draw'||direction==='reveal'?opponentCardBack():card(face,{tabletop:true});
  const side=template.content.firstElementChild;side.classList.add('flight-flip-side');side.removeAttribute('data-visible-card');side.setAttribute('aria-hidden','true');node.append(side);
  const {duration,delay}=animation.effect.getTiming(),timing={duration,delay,fill:'both',easing:'linear'};
  node.dataset.flip=direction;
  // Independent translation keeps the card on a straight path while it rotates.
  animation.effect.setKeyframes(animation.effect.getKeyframes().map(frame=>{
    if(!frame.transform)return frame;
    const matrix=new DOMMatrix(frame.transform);
    return {...frame,translate:`${matrix.m41}px ${matrix.m42}px`,transform:`rotate(${Math.atan2(matrix.b,matrix.a)*180/Math.PI}deg) scale(${Math.hypot(matrix.a,matrix.b)},${Math.hypot(matrix.c,matrix.d)})`};
  }));
  const angle=travelDirection?(direction==='reveal'?90:-90)*travelDirection:(direction==='draw'?90:-90);
  node.animate([{rotate:'y 0deg'},{rotate:`y ${angle}deg`,offset:.18},{rotate:'y 0deg',offset:.36},{rotate:'y 0deg'}],timing);
  side.animate([{opacity:1,offset:0},{opacity:1,offset:.179},{opacity:0,offset:.18},{opacity:0,offset:1}],timing);
}

function tableCardOrigin(geometry){
  const pile=geometry.pile;if(!pile)return null;
  const width=Math.min(pile.w,app.querySelector('.table-size-probe')?.offsetWidth||geometry.deck?.w||pile.w);
  const height=Math.min(pile.h,width*1.43);
  return {x:pile.x+(pile.w-width)/2,y:pile.y+(pile.h-height)/2,w:width,h:height};
}
function queueDurakArrivals(data,before,geometry,previousStatus,priorOpening) {
  const game=data.game;
  if(data.gameId!=='durak'||!game||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  if(data.opening?.phase==='waiting')return;
  const sameGame=before?.id===game.id;
  const now=performance.now();
  function enqueue(kind,playerId,cardId,face,from,delay,duration,faceUp=false) {
    const entry={gameId:game.id,kind,playerId,cardId,face,from,duration,faceUp,landsAt:now+delay+cardMotionDuration(duration)};
    // Keep each public table card in place until its staggered flight begins.
    if(kind==='collect'&&face&&from&&!geometry.handView&&geometry.table.has(face.id)){
      const template=document.createElement('template');template.innerHTML=card(face,{tabletop:true});
      const source=template.content.firstElementChild;source.classList.add('flying-card','pickup-source');
      source.removeAttribute('data-visible-card');source.setAttribute('aria-hidden','true');
      Object.assign(source.style,{left:`${from.x}px`,top:`${from.y}px`,width:`${from.w}px`,height:`${from.h}px`});
      source.style.setProperty('--flight-width',`${from.w}px`);gameStage.append(source);entry.source=source;
    }
    durakArrivals.push(entry);
    entry.timer=setTimeout(()=>startDurakArrival(entry),delay);
  }
  const pickup=game.pickup;
  if(sameGame&&pickup&&pickup.id!==before.pickup?.id){
    const table=before.table.flatMap(pair=>[pair.attack,pair.defense].filter(Boolean));
    const latest=game.lastCardPlay?.activity!==before.lastCardPlay?.activity?game.lastCardPlay?.card:null;
    if(latest&&table.length<pickup.count&&!table.some(c=>c.id===latest.id))table.push(latest);
    for(let i=0;i<pickup.count;i++){
      const face=pickup.cards?.[i]??table[i];
      const from=geometry.table.get(face?.id)?.rect??tableCardOrigin(geometry);
      enqueue('collect',pickup.playerId,face?.id,face,from,i*70,540);
    }
  }
  const openingDeal=data.opening?.phase==='dealing'&&priorOpening!=='dealing';
  const newDeal=openingDeal||(sameGame?before.draw?.id!==game.draw?.id:!!before||previousStatus==='lobby');
  if(newDeal&&game.draw?.cards.length){
    const timing=game.draw.opening||game.draw.refill;
    const elapsed=openingDeal?Math.max(0,data.serverNow-data.opening.startedAt):0;
    game.draw.cards.forEach((draw,index)=>{
      const face=draw.playerId===data.selfId?game.hand.find(c=>c.id===draw.cardId):null;
      const delay=(timing?.delay??0)+index*(timing?.interval??65);
      const flight=timing?.flight??610,elapsedFlight=openingDeal?Math.max(0,elapsed-delay):0;
      if(elapsedFlight>=cardMotionDuration(flight))return;
      enqueue('deal',draw.playerId,draw.cardId,face,draw.faceUp?geometry.trump:geometry.deck,
        Math.max(0,delay-elapsed),Math.max(1,flight-elapsedFlight/cardMotionScale()),!!draw.faceUp);
    });
  }
}

function showDurakArrivals(page, through=-Infinity) {
  const incoming=durakArrivals.filter(entry=>entry.gameId===state.game.id&&entry.landsAt>through);
  const ownCards=new Map(incoming.filter(entry=>entry.playerId===state.selfId).map(entry=>[entry.cardId,entry]));
  for(const card of page.querySelectorAll('.hand [data-card]')){const entry=ownCards.get(card.dataset.card);card.hidden=!!entry&&!entry.reserved;card.classList.toggle('draw-arriving',!!entry&&!!entry.reserved);}
  for(const row of page.querySelectorAll('.opponent-cards[data-total-cards]')){
    const playerId=row.closest('[data-player-id]').dataset.playerId;
    const count=Math.max(0,Number(row.dataset.totalCards)-incoming.filter(entry=>entry.playerId===playerId).length);
    row.querySelector('.opponent-count').textContent=count;
    row.setAttribute('aria-label',`${count} cards`);
    row.querySelectorAll('i').forEach((back,index)=>{back.hidden=index>=count;});
  }
  fitCardRows(page);
}

function startDurakArrival(entry) {
  const page=app.querySelector('.durak-page');
  if(!page||state?.game?.id!==entry.gameId){entry.source?.remove();return;}
  const own=entry.playerId===state.selfId;
  const row=page.querySelector(`[data-player-id="${entry.playerId}"] .opponent-cards`);
  let target,to;
  if(own){
    const previous=new Map([...page.querySelectorAll('.hand .playing-card:not([hidden]):not(.draw-arriving)')].map(node=>[node,cardRect(node)]));
    for(const node of previous.keys())for(const animation of node.getAnimations())if(animation.id==='card-reflow')animation.cancel();
    for(const pending of durakArrivals)if(pending.gameId===entry.gameId&&pending.playerId===entry.playerId)pending.reserved=true;
    entry.started=true;showDurakArrivals(page);
    target=page.querySelector(`.hand [data-card="${CSS.escape(entry.cardId)}"]`);to=cardRect(target);
    for(const [node,from] of previous)if(from)animateCardReflow(node,from,240);
  }else{
    showDurakArrivals(page,entry.landsAt);target=[...(row?.querySelectorAll('i:not([hidden])')??[])].at(-1);to=cardRect(target);showDurakArrivals(page);
  }
  const handView=document.body.classList.contains('hand-only');
  const deck=page.querySelector('.draw-pile');
  const source=entry.from??cardRect(deck.querySelector('.card-back')??deck.querySelector('.trump-under,.empty-pile'));
  if(entry.kind==='deal'){
    entry.started=true;
    const count=durakDeckCount(state.game);
    deck.classList.toggle('last-trump',count===1);
    deck.innerHTML=durakDeckContents(state.game,count);syncPileCounts();
  }
  if(!to){entry.source?.remove();landDurakArrival(entry);return;}
  const deckWidth=parseFloat(getComputedStyle(page.querySelector('.piles-group')).getPropertyValue('--pile-card-w'))||page.querySelector('.table-size-probe')?.offsetWidth*.8||to.w;
  const from=handView&&entry.kind==='deal'&&!own?{x:to.x+to.w/2-deckWidth/2,y:-deckWidth*1.43-16,w:deckWidth,h:deckWidth*1.43}:handView?beyondHand(to):source??beyondHand(to);
  const hidePickup=entry.kind==='collect'&&!own;
  const flight=flyTableCard(entry.face,from,to,entry.kind,0,null,hidePickup||!entry.face?opponentCardBack:card,entry.duration,hidePickup&&entry.face?'collect':null);
  entry.source?.remove();
  if(!flight){landDurakArrival(entry);return;}
  if(own&&entry.kind==='deal'&&entry.face&&!entry.faceUp)animateCardFlip(flight.node,flight.animation,'draw');
  if(own&&entry.face){const playable=state.opening||state.game.legal.some(a=>a.cardId===entry.cardId);flight.node.style.filter=playable?'none':'brightness(.78)';}
  flight.arrivalOf=entry.gameId;
  if(entry.kind==='deal'){
    if(entry.cardId)flight.node.dataset.drawCard=entry.cardId;
    cardSound('deal');
  }
  const land=()=>landDurakArrival(entry);
  flight.animation.finished.then(land,land);
}

function durakDeckCount(game) {
  return game.deckCount+(state?.opening?.phase==='waiting'?(game.draw?.cards.length||0):durakArrivals.filter(entry=>entry.gameId===game.id&&entry.kind==='deal'&&!entry.started).length);
}

function durakDeckContents(game,count) {
  if(!count)return '<div class="empty-pile"><span class="pile-count" aria-label="0 cards in deck">0</span></div>';
  const trump=`<div class="trump-under"${count===1?' aria-label="1 card in deck"':''}>${card(game.trumpCard,{tabletop:true})}</div>`;
  return trump+(count>1
    ?`<div class="card-back"><span class="pile-count" aria-label="${count} cards in deck">${count}</span></div>`
    :'');
}

function landDurakArrival(entry) {
  if(!durakArrivals.includes(entry))return;
  durakArrivals=durakArrivals.filter(other=>other!==entry);
  const page=app.querySelector('.durak-page');
  if(!page||state?.game?.id!==entry.gameId)return;
  if(entry.playerId===state.selfId){showDurakArrivals(page);return;}
  const selector=entry.playerId===state.selfId?'.hand .playing-card':`[data-player-id="${entry.playerId}"] .opponent-cards i`;
  const previous=new Map([...page.querySelectorAll(selector)].filter(node=>!node.hidden).map(node=>[node,cardRect(node)]));
  for(const node of previous.keys()){
    for(const animation of node.getAnimations())if(animation.id==='card-reflow')animation.cancel();
  }
  showDurakArrivals(page);
  for(const [node,from] of previous)if(from)animateCardReflow(node,from,240);
}
function animateTableMoves(before,after,geometry){
  if(!before||!after||before.id!==after.id||!['durak','shithead'].includes(state.gameId))return;
  if(before.activity===after.activity&&before.finished===after.finished)return;
  const oldCards=tableCards(before),newCards=tableCards(after),oldIds=new Set(oldCards.map(c=>c.id)),newIds=new Set(newCards.map(c=>c.id));
  const sh=state.gameId==='shithead',last=sh&&after.lastPlay;
  const durakPlay=!sh&&after.lastCardPlay?.activity!==before.lastCardPlay?.activity?after.lastCardPlay:null;
  const played=sh&&last&&JSON.stringify(last)!==JSON.stringify(before.lastPlay)&&['play','flip'].includes(last.type)?last.cards||[]:newCards.filter(c=>!oldIds.has(c.id));
  if (durakPlay && !played.some(card => card.id === durakPlay.card.id)) played.push(durakPlay.card);
  const pickup=!sh&&after.pickup&&after.pickup.id!==before.pickup?.id;
  const discarded=sh?after.burnedCount>before.burnedCount:!pickup&&after.discardCount>before.discardCount;
  const removed=oldCards.filter(c=>!newIds.has(c.id));
  const collector=sh?last?.playerId:before.defenderId;
  const collecting=(removed.length||played.length&&last?.failed)&&!discarded;
  const flipOrigin=last?.type==='flip'?geometry.faceDown.get(last.playerId)?.[last.slot]:null;
  if(played.length)cardSound('play');
  const burnStack=sh&&discarded&&played.length?app.querySelector('.sh-pile-stack'):null;
  const burnHold=1000;
  if(burnStack){
    const hold=matchMedia('(prefers-reduced-motion: reduce)').matches?burnHold:cardMotionDuration(380)+Math.max(0,played.length-1)*260+burnHold;
    const presentation=shitheadBurnPresentation={gameId:after.id,activity:after.activity,cards:[...before.pile,...played],endsAt:Date.now()+hold};
    burnStack.innerHTML=window.ShitheadGame.pileMarkup(presentation.cards);
    setTimeout(()=>{
      if(shitheadBurnPresentation!==presentation)return;
      shitheadBurnPresentation=null;
      if(state?.game?.id===presentation.gameId&&state.game.activity===presentation.activity){
        const stack=app.querySelector('.sh-pile-stack');if(stack)stack.innerHTML='<div class="empty-pile"></div>';
      }
    },hold);
  }
  if(discarded)cardSound('discard');else if(collecting)cardSound('collect');
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Move exposed cards into the pile while the next card is travelling.

  if(!reducedMotion&&sh&&played.length&&!geometry.handView){
    const stack=app.querySelector('.sh-pile-stack');
    for(const node of stack?.querySelectorAll('[data-visible-card]')||[]){
      const previous=geometry.table.get(node.dataset.visibleCard);
      if(!previous?.transform)continue;
      const target=getComputedStyle(node).transform;
      if(previous.transform===target)continue;
      const animation=node.animate([{transform:previous.transform},{transform:target}],{duration:cardMotionDuration(320),easing:'ease-in-out'});
      animation.id='sh-pile-reflow';
    }
  }
  if(reducedMotion)return;
  if (geometry.handView) {
    for (const [index,c] of played.entries()) {
      const from = geometry.hand.get(c.id)||geometry.faceUp.get(c.id)||flipOrigin;
      if (from) flyTableCard(c, from, beyondHand(from), 'play', index*260, null, card, 520);
    }
    if(sh&&collecting&&collector===state.selfId){
      const pickedUp=[...new Map([...removed,...played].map(c=>[c.id,c])).values()];
      pickedUp.forEach((c,index)=>{
        const target=app.querySelector(`.hand [data-card="${c.id}"]`);
        const to=cardRect(target);
        if(to)flyTableCard(c,beyondHand(to),to,'collect',index*35,target);
      });
    }
    return;
  }
  const playerHand=id=>id===state.selfId?cardRect(app.querySelector('.hand .playing-card,.hand')):cardRect(app.querySelector(`[data-player-id="${id}"] .opponent-cards i:last-of-type`));
  const pile=cardRect(app.querySelector('.sh-pile-stack'))||geometry.pile;
  const cardWidth=app.querySelector('.table-size-probe')?.offsetWidth;
  const landing=!sh&&pile&&cardWidth
    ? {x:pile.x+(pile.w-cardWidth)/2,y:pile.y+pile.h-cardWidth*1.43-8,w:cardWidth,h:cardWidth*1.43}
    : pile;
  const playDuration=sh?380:600;
  const clearDelay=cardMotionDuration(playDuration)+Math.max(0,played.length-1)*260+(burnStack?burnHold:0);
  played.forEach((c,i)=>{
    const owner=sh?last?.playerId||before.actorId:durakPlay?.playerId||before.actorId;
    const from=geometry.hand.get(c.id)||geometry.faceUp.get(c.id)||flipOrigin||geometry.players.get(owner)||(owner===state.selfId?cardRect(app.querySelector('.sh-own-table,.hand')):null);
    const target=app.querySelector(`.battlefield [data-visible-card="${c.id}"]`);
    const fromCovered=durakPlay?.coveredId&&geometry.table.get(durakPlay.coveredId)?.rect;
    const to=cardRect(target)||(fromCovered?{...fromCovered,y:fromCovered.y+fromCovered.h*.2}:landing);
    const hiddenSource=owner!==state.selfId&&!geometry.faceUp.has(c.id)&&!flipOrigin;
    flyTableCard(c,from,to,'play',i*260,target,card,playDuration,hiddenSource?'reveal':null);
    if(!newIds.has(c.id)&&(discarded||sh&&collecting))flyTableCard(c,to,discarded?cardRect(app.querySelector('.discard-pile>.card-back')):playerHand(collector),discarded?'discard':'collect',clearDelay+i*35,null,!discarded&&collector!==state.selfId?opponentCardBack:card,380,!discarded&&collector!==state.selfId?'collect':null);
  });
  removed.forEach((c,i)=>{
    if(pickup&&before.table.some(pair=>pair.attack.id===c.id||pair.defense?.id===c.id))return;
    if(pickup){
      flyTableCard(c,geometry.table.get(c.id)?.rect,cardRect(app.querySelector('.discard-pile>.card-back')),'discard');
      return;
    }
    const from=burnStack?cardRect(burnStack.querySelector(`[data-visible-card="${CSS.escape(c.id)}"]`))||tableCardOrigin(geometry):geometry.table.get(c.id)?.rect||tableCardOrigin(geometry);
    const target=collecting&&collector===state.selfId?app.querySelector(`.hand [data-card="${c.id}"]`):null;
    const to=discarded?cardRect(app.querySelector('.discard-pile>.card-back')):cardRect(target)||playerHand(collector);
    flyTableCard(c,from,to,discarded?'discard':'collect',(played.length?clearDelay:0)+Math.min(i,10)*25,target,!discarded&&collector!==state.selfId?opponentCardBack:card,380,!discarded&&collector!==state.selfId?'collect':null);
  });
}
function animateStateCards(before,after,geometry,previousStatus){
  const loveLetter=state.gameId==='love-letter';
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const drawDelay=loveLetter?window.LoveLetterGame.animate(before,after,geometry,previousStatus,reducedMotion):0;
  if(!loveLetter)animateTableMoves(before,after,geometry);
  if(!after||reducedMotion)return;
  if (['durak','shithead'].includes(state.gameId) && before?.id === after.id) {
    for (const node of app.querySelectorAll('.battlefield [data-visible-card]')) {
      if(state.gameId==='shithead'&&node.closest('.sh-pile-stack'))continue;
      const from = geometry.table.get(node.dataset.visibleCard)?.rect;
      if (from) animateCardReflow(node, from, 300);
    }
  }
  animateHandOrder(geometry.hand);
  if(state.gameId!=='durak')animateDraws(before,after,geometry,previousStatus,drawDelay);
}
function animateHandOrder(previousHand, duration=240) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for(const node of app.querySelectorAll('.hand .playing-card')){
    const from=previousHand.get(node.dataset.card);
    if (from) animateCardReflow(node, from, duration);
  }
}
function animateCardReflow(node, from, duration) {
  const to = cardRect(node);
  if (!to?.w || !to.h || !from.w || !from.h) return;
  const dx = from.x+from.w/2-to.x-to.w/2, dy = from.y+from.h/2-to.y-to.h/2;
  const sx = from.w/to.w, sy = from.h/to.h;
  if (Math.abs(dx)+Math.abs(dy)<1 && Math.abs(sx-1)+Math.abs(sy-1)<.02) return;
  const base = getComputedStyle(node).transform;
  node.animate([{transform:`translate(${dx}px,${dy}px) scale(${sx},${sy}) ${base==='none'?'':base}`},{transform:base}],{duration:cardMotionDuration(duration),easing:'cubic-bezier(.35,.05,.3,1)'}).id='card-reflow';
}
function syncLoveLetterHandCounts(){
  if(state?.gameId!=='love-letter')return;
  for(const row of app.querySelectorAll('.ll-game .opponent-cards')){
    const label=row.querySelector('.opponent-count');if(!label)continue;
    const count=state.opening?.phase==='waiting'?0:row.querySelectorAll('i:not(.draw-arriving)').length;
    label.textContent=count;row.setAttribute('aria-label',`${count} hidden character cards`);
  }
}
function animateDraws(before,after,geometry,previousStatus,drawDelay) {
  const loveLetter=state.gameId==='love-letter';
  const freshGame=before?before.id!==after.id:previousStatus==='lobby';
  const newDraw=freshGame||before&&before.draw?.id!==after.draw?.id;
  const draws=newDraw?after.draw?.cards||[]:[];
  if(!draws.length)return;
  const stagger=loveLetter?260:Math.min(35,280/draws.length);
  draws.forEach((draw,index)=>{
    const delay=drawDelay+index*stagger;
    const soundGame=after.id;setTimeout(()=>{if(state?.game?.id===soundGame)cardSound('deal');},delay);
    const own=draw.playerId===state.selfId;
    const seat=`[data-player-id="${draw.playerId}"]`;
    const target=own?app.querySelector(`.hand [data-card="${draw.cardId}"]`)
      :loveLetter?[...app.querySelectorAll(`${seat} .opponent-cards i`)].at(-draws.slice(index).filter(d=>d.playerId===draw.playerId).length)
      :app.querySelector(`${seat} .opponent-cards i:last-of-type`);
    const to=cardRect(target);if(!to)return;
    const from=(draw.faceUp?geometry.trump:geometry.deck)||cardRect(app.querySelector('.draw-pile>.card-back')||app.querySelector('.draw-pile .trump-under')||app.querySelector('.draw-pile>.empty-pile'))||(loveLetter?window.LoveLetterGame.drawOrigin():null);
    if(!from)return;
    let node;
    if(own){node=target.cloneNode(true);node.removeAttribute('data-action');node.disabled=false;node.inert=true;}
    else{node=document.createElement('div');node.className='card-back';}
    node.removeAttribute('data-card');if(draw.cardId)node.dataset.drawCard=draw.cardId;
    node.classList.add('flying-card');node.classList.remove('draw-arriving','playable','cover-card');node.setAttribute('aria-hidden','true');
    if(own){const legal=after.legal||[];node.style.filter=state.opening||legal.some(a=>a.cardId===draw.cardId||a.cardIds?.includes(draw.cardId))?'none':'brightness(.78)';}
    if(own||loveLetter)target.classList.add('draw-arriving');
    const width=own?target.offsetWidth:from.w,height=own?target.offsetHeight:from.h;
    const x=to.x+(to.w-width)/2,y=to.y+(to.h-height)/2;
    Object.assign(node.style,{left:`${x}px`,top:`${y}px`,width:`${width}px`,height:`${height}px`});node.style.setProperty('--flight-width',`${width}px`);
    gameStage.append(node);
    const dx=from.x+from.w/2-x-width/2,dy=from.y+from.h/2-y-height/2;
    node.style.opacity=delay?'0':'1';
    const animation=node.animate([{transform:`translate(${dx}px,${dy}px) scale(${from.w/width},${from.h/height})`,opacity:1},{transform:`translate(0,0) scale(${to.w/width},${to.h/height})`,opacity:1}],{duration:cardMotionDuration(loveLetter?570:320),delay,easing:'cubic-bezier(.35,.05,.3,1)',fill:'forwards'});
    if(own&&!draw.faceUp)animateCardFlip(node,animation,'draw');
    const flight={node,animation,target:own||loveLetter?target:null};if(loveLetter)trackLoveLetterFlight(flight);cardFlights.push(flight);
    const finish=()=>{node.remove();flight.target?.classList.remove('draw-arriving');cardFlights=cardFlights.filter(f=>f!==flight);if(loveLetter)syncLoveLetterHandCounts();};
    animation.finished.then(finish,finish);
  });
  if(loveLetter)syncLoveLetterHandCounts();
}
function timerBar(playerId,own=false){
  const timer=state?.game?.timer;if(!timer?.playerIds.includes(playerId))return '';
  const remaining=timer.paused?timer.remaining:Math.max(0,timer.endsAt-Date.now()-serverClockOffset);
  return `<div class="turn-timer ${own?'own-timer':''} ${timer.paused?'timer-paused':''}" role="timer" aria-label="${Math.ceil(remaining/1000)} seconds remaining" data-deadline="${timer.endsAt}" style="--time-left:${remaining}ms;--time-fraction:${Math.min(1,remaining/timer.duration)};--time-duration:${timer.duration}ms;--time-delay:${Math.min(0,remaining-timer.duration)}ms"><span></span></div>`;
}
function card(c, { playable = false, tabletop = false, covered = false } = {}) {
  const red = ['hearts', 'diamonds'].includes(c.suit) || c.suit==='jokers'&&c.rank===16;
  const joker=c.suit==='jokers';
  const rank = joker ? 'JK' : labels[c.rank] || c.rank;
  const symbol = joker ? String.fromCodePoint(0x1f0cf) : symbols[c.suit];
  const classes = `playing-card ${red ? 'red' : 'black'} ${c.suit === state.game.trump ? 'trump-card' : ''} ${joker ? 'joker-card' : ''} ${playable ? 'playable' : ''} ${tabletop ? 'table-card' : ''} ${covered ? 'cover-card' : ''}`;
  const content = `<span class="card-corner">${rank}<small>${symbol}</small></span><span class="card-center">${symbol}</span><span class="card-corner bottom">${rank}<small>${symbol}</small></span>`;
  return tabletop ? `<div class="${classes}" data-visible-card="${c.id}" aria-label="${rank} of ${c.suit}">${content}</div>` : `<button class="${classes}" data-action="play" data-card="${c.id}" data-rank="${c.rank}" data-suit="${c.suit}" ${!playable ? 'disabled' : ''} aria-label="Play ${rank} of ${c.suit}">${content}</button>`;
}
function renderCardHand(hand,playable,classes='',renderCard=card){
return `<div class="hand-section ${classes}">${timerBar(state.selfId,true)}<div class="hand" aria-label="Your cards">${hand.length?hand.map(c=>renderCard(c,{playable:playable(c)})).join(''):'<div class="empty-hand"></div>'}</div></div>`;
}
function reactionControl(){
  return `<div class="emoji-control ${emojiOpen ? 'expanded' : ''}">
    <div class="emoji-drawer">
      <button class="rail-button emoji-toggle" data-action="emoji-toggle" aria-label="${emojiOpen ? 'Close reactions' : 'Reactions'}" aria-expanded="${emojiOpen}">${emojiOpen ? icon('close',22) : reactions.get('smile')}</button>
      <div class="emoji-options" role="group" aria-label="Choose reaction" aria-hidden="${!emojiOpen}" ${!emojiOpen ? 'inert' : ''}>
        <button class="emoji-arrow" data-action="emoji-scroll" data-direction="-1" aria-label="Scroll reactions left">&#8249;</button>
        <div class="emoji-picker">${[...reactions].map(([id,symbol])=>`<button data-action="emoji" data-emoji="${id}" aria-label="${id}" title="${id}">${symbol}</button>`).join('')}</div>
        <button class="emoji-arrow" data-action="emoji-scroll" data-direction="1" aria-label="Scroll reactions right">&#8250;</button>
      </div>
    </div>
  </div>`;
}
function reactionPicker(){
  return (host()?'<button class="rail-button pause-button" data-action="pause-game" aria-label="Pause game" title="Pause game">&#10074;&#10074;</button>':'')+reactionControl();
}
function cardActionRail(actions='', { sort = true } = {}){
  return `<aside class="game-actions card-action-rail">${reactionPicker()}
    ${sort&&state.selfId?`<button class="rail-button" data-action="sort" aria-label="Sort cards: ${sortMode==='rank'?'Numbers':'Suits'}">${sortMode==='rank'?'123':symbols.spades+symbols.hearts}<small>${sortMode==='rank'?'Numbers':'Suits'}</small></button>`:''}
    <div class="turn-actions">${actions}</div></aside>`;
}
function discardPile(count){
  const empty=count===0;
  return `<div class="pile-area discard-area"><span class="pile-caption">Discard Pile</span><div class="discard-pile"><div class="${empty?'empty-pile':'card-back discarded'}"><span class="pile-count" aria-label="${count} discarded cards">${count}</span></div></div></div>`;
}
let playerPicker, sharedPlayerChoice=null, playerChoiceOverlay=null;
function removeChoiceOverlay(animate=false){
  const overlay=playerChoiceOverlay;if(!overlay)return;
  playerChoiceOverlay=null;
  overlay.querySelectorAll('[data-player-choice]').forEach(node=>node.removeAttribute('data-player-choice'));
  const finish=()=>{overlay.remove();if(!playerChoiceOverlay)document.querySelectorAll('.choice-source-hidden').forEach(node=>node.classList.remove('choice-source-hidden'));};
  if(!animate||matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return;}
  const flights=[...overlay.querySelectorAll('.choice-player')].map(node=>{
    const id=node.dataset.choiceId,origin=choiceOrigin(id),from=cardRect(node);
    if(!origin||!from)return null;
    const dx=origin.x+origin.w/2-from.x-from.w/2,dy=origin.y+origin.h/2-from.y-from.h/2;
    return node.animate([{transform:'none',opacity:1},{transform:`translate(${dx}px,${dy}px) scale(.4)`,opacity:0}],{duration:350,easing:'ease-in',fill:'forwards'}).finished.catch(()=>{});
  }).filter(Boolean);
  Promise.all(flights).then(finish);
}
function clearPlayerPicker(){const old=playerPicker;playerPicker=null;if(old||!sharedPlayerChoice)removeChoiceOverlay();if(old&&!old.selecting&&state?.status==='playing')request('player-choice-cancel').catch(()=>{});}
function choiceOrigin(id){
  return cardRect(id===state?.selfId?document.querySelector('.dashboard-profile .profile-avatar'):app.querySelector(`[data-player-id="${CSS.escape(id)}"] .avatar`))||cardRect(id===state?.selfId?app.querySelector('.hand-section,.pandemic-hand'):null);
}
function hideChoiceSources(ids){
  for(const id of ids){
    const seat=app.querySelector(`[data-player-id="${CSS.escape(id)}"]`);
    const source=id===state?.selfId?document.querySelector('.dashboard-profile'):seat?.querySelector('.opponent-identity');
    source?.classList.add('choice-source-hidden');
  }
}
function showPlayerChoice(choice){
  if(!choice||state?.status!=='playing'){removeChoiceOverlay(true);return;}
  const key=`${choice.actorId}:${choice.activity}:${choice.ids.join(',')}`;
  if(playerChoiceOverlay?.dataset.choiceKey===key){
    hideChoiceSources(choice.ids);
    if(choice.selectedId&&!playerChoiceOverlay.classList.contains('has-choice'))cardSound('player-selected');
    playerChoiceOverlay.classList.toggle('has-choice',!!choice.selectedId);
    playerChoiceOverlay.querySelectorAll('.choice-player').forEach(node=>{node.classList.toggle('chosen',node.dataset.choiceId===choice.selectedId);if(node.matches('button'))node.disabled=!!choice.selectedId;});
    const title=playerChoiceOverlay.querySelector('.choice-heading');
    if(choice.selectedId){const selected=state.players.find(p=>p.id===choice.selectedId);title.textContent=`${selected?.name||'Player'} selected`;}
    return;
  }
  removeChoiceOverlay();
  const overlay=document.createElement('div');overlay.className='choice-stage';overlay.dataset.choiceKey=key;
  const actor=state.players.find(p=>p.id===choice.actorId),interactive=choice.actorId===state.selfId&&!!playerPicker;
  overlay.innerHTML=`<div class="choice-heading" role="status">${interactive?'Choose a player':`${esc(actor?.name||'A player')} is choosing a player`}</div><div class="choice-players">${choice.ids.map(id=>{
    const index=state.players.findIndex(p=>p.id===id),player=state.players[index];if(!player)return '';
    const tag=interactive?'button':'div',label=id===state.selfId?'Choose yourself':`Choose ${player.name}`;
    return `<${tag} class="choice-player" data-choice-id="${esc(id)}" ${interactive?`data-player-choice="${esc(id)}" aria-label="${esc(label)}"`:''}><div class="choice-avatar">${avatar(player,index)}</div><span>${esc(player.name)}${id===state.selfId?' (you)':''}</span></${tag}>`;
  }).join('')}</div>${interactive&&playerPicker.extra?`<div class="choice-extra">${playerPicker.extra}</div>`:''}`;
  gameStage.append(overlay);playerChoiceOverlay=overlay;
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)overlay.querySelectorAll('.choice-player').forEach(node=>{
    const from=choiceOrigin(node.dataset.choiceId),to=cardRect(node);if(!from||!to)return;
    const dx=from.x+from.w/2-to.x-to.w/2,dy=from.y+from.h/2-to.y-to.h/2;
    node.animate([{transform:`translate(${dx}px,${dy}px) scale(.4)`,opacity:.5},{transform:'none',opacity:1}],{duration:420,easing:'cubic-bezier(.2,.8,.2,1)'});
  });
  hideChoiceSources(choice.ids);
  if(choice.selectedId)showPlayerChoice(choice);
}
function choosePlayers(ids, select, {required=false, extra=''}={}){
  const uniqueIds=[...new Set(ids)];if(!uniqueIds.length)return;
  if(playerPicker?.selecting)return;
  const key=`${state.game.id}:${state.game.activity}:${uniqueIds.join(',')}`;
  if(playerPicker?.key===key){playerPicker.select=select;renderPlayerPicker();return;}
  playerPicker={ids:uniqueIds,select,required,extra,id:state.game.id,activity:state.game.activity,key,selecting:false};
  const picker=playerPicker;
  picker.openPromise=request('player-choice-open',{ids:uniqueIds}).catch(error=>{if(playerPicker===picker){clearPlayerPicker();toast(error.message);}throw error;});
  picker.openPromise.catch(()=>{});
  showPlayerChoice({actorId:state.selfId,ids:uniqueIds,activity:state.game.activity,selectedId:null});
}
function renderPlayerPicker(){
  if(playerPicker&&(state?.status!=='playing'||state.game.id!==playerPicker.id||state.game.activity!==playerPicker.activity||state.game.finished)){clearPlayerPicker();}
  if(sharedPlayerChoice)showPlayerChoice(sharedPlayerChoice);
}
socket.on('player-choice',choice=>{sharedPlayerChoice=choice;showPlayerChoice(choice);});
function completePlayerChoice(){
  const picker=playerPicker;
  if(!picker?.confirmedId||state?.status!=='playing'||state.choiceSettling||state.playerChoice)return;
  if(state.game.id!==picker.id||state.game.activity!==picker.activity)return;
  playerPicker=null;
  Promise.resolve().then(()=>picker.select(picker.confirmedId)).catch(error=>toast(error.message));
}
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-player-choice]'),picker=playerPicker;
  if(!button||!picker||picker.selecting||!picker.ids.includes(button.dataset.playerChoice))return;
  event.preventDefault();event.stopImmediatePropagation();
  const id=button.dataset.playerChoice;picker.selecting=true;
  Promise.resolve(picker.openPromise).then(()=>request('player-choice-select',{id})).then(()=>{
    picker.confirmedId=id;
    completePlayerChoice();
  }).catch(error=>{picker.selecting=false;toast(error.message);});
},true);
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&playerPicker&&!playerPicker.required&&!playerPicker.selecting)clearPlayerPicker();
});
function syncCardSelection(cardIds){
  if(!state?.game||!state.selfId)return;
  request('select-cards',{gameId:state.game.id,activity:state.game.activity,cardIds}).catch(()=>{});
}
let durakSelection=[],durakSelectionGame=null,durakSelectionActivity=null;
function durakSelectable(c){
  const g=state.game,moves=g.legal.filter(a=>a.cardId===c.id);
  if(!moves.length)return false;
  if(!durakSelection.length||durakSelection.includes(c.id))return true;
  const first=g.hand.find(card=>card.id===durakSelection[0]);
  const pending=g.table.filter(pair=>!pair.defense).length,defender=g.players.find(p=>p.id===g.defenderId);
  const capacity=Math.min(g.limit-g.table.length,(defender?.count??0)-pending);
  return !!first&&first.rank===c.rank&&g.legal.some(a=>a.type==='attack'&&a.cardId===first.id)&&moves.some(a=>a.type==='attack')&&durakSelection.length<capacity;
}
function renderGame() {
  const g = state.game;
  if(durakSelectionGame!==g.id||durakSelectionActivity!==g.activity){durakSelection=[];durakSelectionGame=g.id;durakSelectionActivity=g.activity;}
  if(durakSelection.some(id=>!g.legal.some(a=>a.cardId===id)))durakSelection=[];
  const watch = !state.selfId;
  const isTurn = g.actorId === state.selfId;
  const defender = state.players.find(p => p.id === g.defenderId);
  const canAttack = g.legal.some(a => a.type === 'attack');
  const attackSlots = !state.opening && durakSelection.length &&
    durakSelection.every(id => g.legal.some(move => move.type === 'attack' && move.cardId === id))
    ? durakSelection.map((id,index) => `<div class="card-pair durak-attack-slot">${index===0
        ? '<button class="durak-attack-target" data-action="durak-play-attack-here" aria-label="Play selected attack here"></button>'
        : '<span class="durak-attack-target" aria-hidden="true"></span>'}</div>`).join('')
    : '';
  const needsDefense = isTurn && g.phase === 'defend';
  const defenderText = g.defenderId === state.selfId ? "You're defending" : `${defender?.name || 'Someone'} is defending`;
  const status = state.opening?'Dealing cards…':g.finished ? g.loser ? `${state.players.find(p => p.id === g.loser)?.name} is the Durak` : 'Draw'
    : g.resolvingPass ? 'Everyone passed'
    : needsDefense ? "You're being attacked"
    : canAttack ? `${defenderText}. ${g.table.length ? 'You can add to the attack' : 'You can attack'}`
    : g.phase==='joker-lead' ? (isTurn?'Play a joker or pass':`${state.players.find(p=>p.id===g.actorId)?.name || ''} is passing jokers`) : defenderText;
  const statusClass = state.opening?'':needsDefense ? 'needs-defense-action' : canAttack ? 'can-attack-action' : '';
  const suits = ['clubs', 'diamonds', 'hearts', 'spades', 'jokers'];
  if(sortMode==='suit') { suits.splice(suits.indexOf(g.trump),1); suits.push(g.trump); }
  const hand = [...g.hand].sort((a,b) => sortMode === 'rank' ? a.rank - b.rank || suits.indexOf(a.suit) - suits.indexOf(b.suit) : suits.indexOf(a.suit) - suits.indexOf(b.suit) || a.rank - b.rank);
  document.body.classList.add('in-game');
  document.body.classList.toggle('tv-mode', watch);
  document.body.classList.toggle('hand-only', handOnly && !watch && !g.finished);
  renderBrand(true);
  let controls = document.querySelector('.game-header-controls');
  if (!controls) { controls = document.createElement('div'); controls.className = 'game-header-controls'; document.querySelector('.site-header').insertBefore(controls,document.querySelector('.dashboard-profile')); }
  controls.innerHTML=gameHeaderActions(`${!watch ? `<button class="icon-button" data-action="hand-toggle" aria-label="${handOnly ? 'Show table' : 'Hand only'}" title="${handOnly ? 'Show table' : 'Hand only'}">${icon(handOnly ? 'tv' : 'phone',21)}</button>` : ''}`);
  const visiblePlayers = state.players.filter(p => p.id !== state.selfId);
  const rowSize = watch ? Math.ceil(visiblePlayers.length / 2) : visiblePlayers.length;
  const deckCount = durakDeckCount(g);
  const roster = (players, bottom = false) => `<div class="opponents player-roster${bottom ? ' opponents-bottom' : ''}" style="--opponent-count:${Math.max(1,rowSize)}">${players.map(p => {
      const gp = g.players.find(gp => gp.id === p.id);
      return `<div data-player-id="${p.id}" class="opponent ${!state.opening&&p.id === g.actorId ? 'current-player' : ''} ${!state.opening&&!g.finished&&p.id===g.defenderId?'is-defending':!state.opening&&!g.finished&&(g.attackerIds||[g.attackerId]).includes(p.id)?'is-attacking':''} ${gp.out ? 'player-out' : ''}">
        <div class="opponent-identity"><strong>${esc(p.name)}</strong>${avatar(p, state.players.findIndex(seat => seat.id === p.id),g.passedIds?.includes(p.id))}</div><div class="opponent-cards" data-total-cards="${gp.count}" aria-label="${gp.count} cards">${Array.from({length:Math.min(gp.count,12)},()=>'<i aria-hidden="true"></i>').join('')}<span class="opponent-count">${gp.count}</span></div>${timerBar(p.id)}
        ${host() && !p.bot && !p.connected ? `<button class="icon-button" data-action="replace" data-id="${p.id}" aria-label="Replace ${esc(p.name)} with bot">${icon('bot',17)}</button>` : ''}</div>`;
    }).join('')}</div>`;
  app.innerHTML = `<section class="game-page durak-page ${g.finished?'game-finished':''}" data-opening="${state.opening?.phase||''}"><i class="table-size-probe" aria-hidden="true"></i>
    ${roster(visiblePlayers.slice(0,rowSize))}
    <div class="game-table">
      <div class="table-center"><div class="piles-group">
        ${discardPile(g.discardCount)}
        <div class="pile-area deck-pile"><span class="trump-label" aria-label="Trump: ${esc(g.trump)}"><b class="${['hearts','diamonds'].includes(g.trump) ? 'warm-suit' : ''}">${symbols[g.trump]}</b></span><div class="draw-pile ${deckCount===1?'last-trump':''}">${durakDeckContents(g,deckCount)}</div><span class="pile-caption">Deck</span></div>
      </div><div class="battlefield">${(g.leadJokers||[]).map(c=>`<div class="joker-play">${card(c,{tabletop:true})}</div>`).join('')}${(g.transfers||[]).map(t=>`<div class="joker-play">${card(t.card,{tabletop:true})}</div>`).join('')}${g.table.length ? g.table.map((pair,index) => `<div class="card-pair ${!pair.defense && g.phase === 'defend' ? 'needs-defense' : ''}">${card(pair.attack,{tabletop:true}).replace('data-visible-card=',`data-table-target="${index}" data-visible-card=`)}${pair.defense ? card(pair.defense,{tabletop:true,covered:true}) : ''}</div>`).join('') : attackSlots ? '' : '<div class="empty-table"></div>'}${attackSlots}</div></div>
    </div>
    <div class="game-status ${statusClass}" role="status">${esc(status)}${g.passedIds?.includes(state.selfId) ? passBadge(state.selfId) : ''}</div>
    ${cardActionRail(state.opening?'':`${g.legal.some(a=>a.type==='take') ? '<button class="rail-button take-button" data-action="take">Take</button>' : ''}${g.legal.some(a=>a.type==='pass') ? `<button class="rail-button pass-button" data-action="pass">${g.taking ? 'Done' : 'Pass'}</button>` : ''}${durakSelection.length?'<button class="rail-button" data-action="durak-play-selected">Play</button>':''}`)}
    ${watch ? roster(visiblePlayers.slice(rowSize), true) : renderCardHand(hand,c=>!state.opening&&durakSelectable(c),state.opening?'':!g.finished&&g.defenderId===state.selfId?'is-defending':!g.finished&&(canAttack||g.legal.some(a=>a.type==='lead-joker'))?'is-attacking':'')}
    ${gameResult(g)}
  </section>`;
  if(durakSelection.length===1){
    const targets=new Set(g.legal.filter(move=>move.type==='defend'&&move.cardId===durakSelection[0]).map(move=>move.target));
    if(g.defenderId===state.selfId)app.querySelectorAll('.battlefield [data-table-target]').forEach(node=>{
      const enabled=targets.has(Number(node.dataset.tableTarget));node.classList.add(enabled?'legal-table-target':'invalid-table-target');
      if(enabled){node.setAttribute('role','button');node.setAttribute('tabindex','0');node.setAttribute('aria-label','Defend this attack');}
    });
  }
  for(const id of durakSelection)app.querySelectorAll(`.hand [data-card="${CSS.escape(id)}"]`).forEach(card=>{card.classList.add('durak-selected');card.setAttribute('aria-pressed','true');});
  if(state.opening?.phase==='waiting'){
    app.querySelectorAll('.hand .playing-card,.opponent-cards i').forEach(card=>{card.hidden=true;});
    app.querySelectorAll('.opponent-count').forEach(count=>{count.textContent='0';});
  }
  if(durakArrivals.length)showDurakArrivals(app.querySelector('.durak-page'));
  bindHandBrowsing();
  observeGameLayout();
}
let handSwipePointer=null,handSwipeSuppressUntil=0;
document.addEventListener('pointerdown',()=>{if(handSwipePointer===null)handSwipeSuppressUntil=0;},true);
for(const type of ['pointerup','pointercancel'])document.addEventListener(type,event=>{
  if(event.pointerId===handSwipePointer){handSwipePointer=null;handSwipeSuppressUntil=Date.now()+500;}
},true);
document.addEventListener('click',event=>{
  if(event.isTrusted&&(handSwipePointer!==null||Date.now()<handSwipeSuppressUntil)&&event.target.closest('.hand .playing-card,.pandemic-page')){event.preventDefault();event.stopImmediatePropagation();}
},true);
function bindHandBrowsing({handSelector='.hand',cardSelector='.playing-card',canFlick,touchTap=false}={}){
  const hand=app.querySelector(handSelector);if(!hand||state?.game?.phase==='planning')return;
  const handLabel=hand.getAttribute('aria-label')||'Your cards';
  const canPlay=canFlick||(card=>state?.game?.legal.some(a=>a.cardId===card.dataset.card||a.cardIds?.includes(card.dataset.card)));
  let pointer=null,start=null,held=false,holdTimer,suppressUntil=0,selected=null,anchor=null,swiped=false;
  const point=event=>{
    const stage=gameStage.getBoundingClientRect(),sideways=document.body.classList.contains('phone-device')&&innerHeight>innerWidth;
    return sideways?{x:event.clientY-stage.top,y:stage.right-event.clientX}:{x:event.clientX-stage.left,y:event.clientY-stage.top};
  };
  const preview=event=>{
    const p=point(event),x=p.x;
    const cards=[...hand.querySelectorAll(cardSelector)].filter(card=>!card.hidden);
    if(!cards.length)return;
    let next=cards[0];for(const card of cards){if(cardRect(card).x<=x)next=card;}
    if(next!==selected){selected=next;anchor=p;}
    cards.forEach(card=>card.classList.toggle('hand-preview',card===selected));
    if(selected)hand.setAttribute('aria-label',`${handLabel}: ${selected.getAttribute('aria-label').replace(/^Play /,'')}`);
  };
  const begin=event=>{held=true;suppressUntil=Date.now()+700;try{hand.setPointerCapture(event.pointerId);}catch{}preview(event);};
  hand.addEventListener('pointerdown',event=>{
    if(pointer!==null||!event.target.closest(cardSelector))return;
    suppressUntil=0;pointer=event.pointerId;start=event;held=false;selected=null;anchor=null;swiped=false;holdTimer=setTimeout(()=>begin(start),240);
  },true);
  hand.addEventListener('pointermove',event=>{
    if(event.pointerId!==pointer)return;
    if(!held&&Math.hypot(event.clientX-start.clientX,event.clientY-start.clientY)>8){clearTimeout(holdTimer);begin(canFlick||state?.gameId==='love-letter'?start:event);}
    if(held){
      event.preventDefault();if(swiped)return;preview(event);
      const p=point(event),up=anchor.y-p.y;
      if(up>=36&&up>Math.abs(p.x-anchor.x)*.8&&!busy&&selected&&!selected.disabled&&canPlay(selected)){
        swiped=true;handSwipePointer=event.pointerId;handSwipeSuppressUntil=Date.now()+1500;
        selected.click();
      }
    }
  },{passive:false});
  const end=event=>{
    if(event.pointerId!==pointer)return;clearTimeout(holdTimer);
    const tapped=touchTap&&event.type==='pointerup'&&event.pointerType==='touch'&&!held
      ? start.target.closest(cardSelector):null;
    if(held){suppressUntil=Date.now()+700;event.preventDefault();}
    pointer=null;held=false;hand.querySelectorAll('.hand-preview').forEach(c=>c.classList.remove('hand-preview'));hand.setAttribute('aria-label',handLabel);
    if(tapped&&!tapped.disabled){
      event.preventDefault();
      handSwipeSuppressUntil=Date.now()+500;
      tapped.click();
    }
  };
  hand.addEventListener('pointerup',end);hand.addEventListener('pointercancel',end);
  hand.addEventListener('contextmenu',event=>event.preventDefault());
  hand.addEventListener('click',event=>{if(event.isTrusted&&Date.now()<suppressUntil){event.preventDefault();event.stopImmediatePropagation();}},true);
}
let gameResizeObserver;
function fitCardRows(page) {
  for(const row of page.querySelectorAll('.opponent-cards')){
    const backs=row.querySelectorAll('i:not([hidden])');if(!backs.length)continue;
    const width=backs[0].offsetWidth,available=row.clientWidth-8;
    const step=backs.length>1?Math.max(0,Math.min(width*.55,(available-width)/(backs.length-1))):width;
    row.style.setProperty('--opponent-back-step',`${step}px`);
  }
  const hand=page.querySelector('.hand');const cards=hand?.querySelectorAll('.playing-card:not([hidden])');
  if(cards?.length){
    hand.style.removeProperty('--hand-card-w');
    const style=getComputedStyle(hand),available=hand.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-8;
    cards.forEach((card,index)=>card.style.setProperty('--card-layer',index+1));
    const originalWidth=cards[0].offsetWidth;
    const cornerWidth=Math.max(...[...cards].map(card=>{const corner=card.querySelector('.card-corner:not(.bottom)');return corner?corner.offsetLeft+corner.offsetWidth:originalWidth*.35;}));
    const minStepRatio=Math.min(1,(cornerWidth+originalWidth*.04)/originalWidth);
    const width=Math.min(originalWidth,Math.max(1,available)/(1+(cards.length-1)*minStepRatio));
    hand.style.setProperty('--hand-card-w',`${width}px`);
    const step=cards.length>1?Math.max(0,Math.min(width+12,(available-width)/(cards.length-1))):width;
    hand.style.setProperty('--hand-step',`${step}px`);
  }
}
function syncPileCounts(){
  gameStage.querySelectorAll('.pile-count-overlay').forEach(node=>node.remove());
  for(const count of app.querySelectorAll(':is(.draw-pile,.discard-pile) .pile-count')){
    if(getComputedStyle(count).visibility==='hidden')continue;
    const box=cardRect(count);if(!box)continue;
    const style=getComputedStyle(count),overlay=document.createElement('span');
    overlay.className='pile-count-overlay';overlay.setAttribute('aria-hidden','true');overlay.textContent=count.textContent;
    Object.assign(overlay.style,{left:`${box.x}px`,top:`${box.y}px`,width:`${box.w}px`,height:`${box.h}px`,font:style.font,color:style.color,textShadow:style.textShadow,lineHeight:style.lineHeight});
    gameStage.append(overlay);
  }
}
function fitGameLayout() {
  const page=app.querySelector('.game-page');if(!page)return;
  if(page.classList.contains('ll-game'))window.LoveLetterGame.fitStatus(page);
  const status=page.querySelector('.game-status'),piles=page.querySelector('.piles-group');
  const bottomRoster=page.querySelector('.opponents-bottom');
  const space=bottomRoster ? page.querySelector('.game-table').clientHeight : Math.max(100,status.offsetTop+status.offsetHeight-18);
  const trumpLabel=page.querySelector('.trump-label'),suit=trumpLabel?.offsetHeight||0;
  const marginSum=e=>{const s=getComputedStyle(e);return parseFloat(s.marginTop)+parseFloat(s.marginBottom);};
  const pileSpacing=(parseFloat(getComputedStyle(piles).rowGap)||0)+(trumpLabel?marginSum(trumpLabel):0)+[...page.querySelectorAll('.pile-caption')].reduce((sum,e)=>sum+marginSum(e),0);
  const captions=[...page.querySelectorAll('.pile-caption')].reduce((total,e)=>total+e.offsetHeight,0);
  const cardWidth=page.querySelector('.table-size-probe').offsetWidth;
  const pileWidth=Math.min(cardWidth*.8,Math.max(26,(space-suit-captions-pileSpacing)/2/1.43));
  piles.style.setProperty('--pile-space',`${space}px`);piles.style.setProperty('--pile-card-w',`${pileWidth}px`);
  page.style.setProperty('--pile-rail-width',`${Math.ceil(pileWidth*1.95)+18}px`);
  fitCardRows(page);
  const table=page.querySelector('.battlefield');const groups=[...(table?.children||[])].filter(e=>e.matches('.card-pair,.joker-play'));
  if(groups.length){
    table.style.removeProperty('--table-card-w');
    const style=getComputedStyle(table),available=Math.max(1,table.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-12);
    const widths=groups.reduce((sum,e)=>sum+e.offsetWidth,0);
    const fittedWidth=cardWidth*Math.min(1,available/widths);
    table.style.setProperty('--table-card-w',`${fittedWidth}px`);
    const card=groups[0].querySelector('.table-card'),height=card.offsetHeight;
    const bottomGap=Math.max(4,Math.min(10,table.clientHeight-height));
    const availableHeight=Math.max(height,table.clientHeight-bottomGap);
    const compact=availableHeight<fittedWidth*1.97;
    table.style.setProperty('--battle-bottom-gap',`${bottomGap}px`);
    table.style.setProperty('--battle-pair-height',`${Math.min(fittedWidth*1.97,availableHeight)}px`);
    table.style.setProperty('--defense-offset',`${Math.min(fittedWidth*.44,Math.max(0,availableHeight-height))}px`);
    table.style.setProperty('--attack-angle',compact?'0deg':'-5deg');
    table.style.setProperty('--defense-angle',compact?'0deg':'6deg');
    const fittedWidths=groups.reduce((sum,e)=>sum+e.getBoundingClientRect().width,0);
    table.style.setProperty('--battle-gap',`${groups.length>1?Math.max(0,Math.min(24,(available-fittedWidths)/(groups.length-1))):0}px`);
  }
  syncPileCounts();
  const result=page.querySelector('.game-result');
  if(result){
    const opponents=page.querySelector('.opponents'),hand=page.querySelector('.hand-section');
    const identity=state.gameId==='love-letter'?opponents.querySelector('.opponent-identity'):null;
    const top=opponents.offsetTop+(identity?.offsetHeight||opponents.offsetHeight)+8;
    const bottom=bottomRoster?bottomRoster.offsetTop-8:hand?hand.offsetTop-18:page.clientHeight-12;
    const height=Math.max(36,bottom-top);
    result.style.top=`${top}px`;result.style.height=`${height}px`;
    const content=result.querySelector('.game-result-content');
    content.style.transform=`scale(${Math.min(1,height/(content.offsetHeight+4))})`;
  }
}
function observeGameLayout(){
  gameResizeObserver?.disconnect();const page=app.querySelector('.game-page');if(!page)return;
  fitGameLayout();gameResizeObserver??=new ResizeObserver(fitGameLayout);gameResizeObserver.observe(page);
}
function resultWindow(announcement,actions='<button class="button result-restart" data-action="restart">Play again</button><button class="button result-lobby" data-action="rematch">Go to lobby</button>'){return `<div class="game-result"><div class="game-result-content"><div class="result-announcement" role="status">${announcement}</div>${host()&&actions?`<div class="result-actions">${actions}</div>`:''}</div></div>`;}
function resultPeople(ids,message){
  const players=ids.map(id=>state.players.find(p=>p.id===id)).filter(Boolean);
  const names=players.map(p=>`<span class="result-person">${avatar(p,state.players.indexOf(p))}<span>${esc(p.name)}</span></span>`).join('');
  return players.length?`<h1 class="result-with-players"><span class="result-people">${names}</span> <span class="result-message">${message}</span></h1>`:`<h1>${message}</h1>`;
}
function gameResult(g) {
  if(!g.finished || pendingDurakResult === g.id)return '';
  const loser=state.players.find(p=>p.id===g.loser);
  return resultWindow(loser?resultPeople([loser.id],'is the <em class="game-script">Durak</em>'):resultPeople(g.winners,'Draw'));
}
function mountGameHeaderToggle() {
  if(!gameStage.querySelector('.header-toggle')){
    const toggle=document.createElement('button');
    toggle.className='icon-button header-toggle';
    toggle.dataset.action='header-toggle';
    gameStage.append(toggle);
  }
  setHeaderHidden(headerHidden);
}
function setHeaderHidden(hidden) {
  headerHidden = hidden;
  document.body.classList.toggle('header-hidden', hidden);
  const header = document.querySelector('.site-header'); header.inert = hidden||document.body.classList.contains('drawing-focus');
  const toggle = document.querySelector('.header-toggle');
  if (toggle) {
    toggle.setAttribute('aria-label', hidden ? 'Show top bar' : 'Hide top bar');
    toggle.setAttribute('aria-expanded', String(!hidden));
    toggle.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${hidden ? 'm6 9 6 6 6-6' : 'm6 15 6-6 6 6'}"/></svg>`;
  }
}
function setEmojiOpen(open) {
  emojiOpen = open;
  const control = document.querySelector('.emoji-control');
  if (!control) return;
  control.classList.toggle('expanded', open);
  const toggle = control.querySelector('.emoji-toggle');
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close reactions' : 'Reactions');
  toggle.innerHTML = open ? icon('close',22) : reactions.get('smile');
  const picker = control.querySelector('.emoji-options');
  picker.setAttribute('aria-hidden', String(!open));
  picker.inert = !open;
}
async function lockLandscape() {
  if(state?.status!=='playing')return;
  try { if (document.fullscreenElement && screen.orientation?.lock) await screen.orientation.lock('landscape'); }
  catch { /* Unsupported browsers use the rotate prompt. */ }
}
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else document.webkitExitFullscreen?.();
    } else if (document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
      await lockLandscape();
    } else if (document.documentElement.webkitRequestFullscreen) {
      document.documentElement.webkitRequestFullscreen();
    } else toast('Fullscreen is not available in this browser.');
  } catch { toast('Fullscreen is not available in this browser.'); }
}
document.addEventListener('fullscreenchange', () => { lockLandscape(); if (state?.status === 'playing') render(); });
document.addEventListener('webkitfullscreenchange', () => { if (state?.status === 'playing') render(); });
document.body.classList.toggle('phone-device', /Android|iPhone|iPod|iPad/i.test(navigator.userAgent) || matchMedia('(pointer: coarse)').matches);
const portrait=matchMedia('(orientation: portrait)');
function sidewaysStage(){
  const classes=document.body.classList;
  return portrait.matches&&innerWidth<=1100&&classes.contains('phone-device');
}
const zoomViewport = window.visualViewport;
let pinnedRail;
function releaseZoomRail() {
  if (!pinnedRail) return;
  const { rail } = pinnedRail;
  if (rail.matches(':popover-open')) rail.hidePopover();
  rail.removeAttribute('popover');
  rail.classList.remove('zoom-action-rail');
  for (const property of ['--zoom-rail-width','--zoom-rail-transform']) {
    rail.style.removeProperty(property);
  }
  pinnedRail = null;
}
function syncZoomRail() {
  const zoom = zoomViewport.scale;
  if (zoom <= 1.01 || state?.status !== 'playing' || modal.open) {
    releaseZoomRail();
    return;
  }
  const rail = app.querySelector('.game-actions,.drawing-actions,.pandemic-page > .pandemic-actions') ||
    app.querySelector('.card-table-pause');
  const sideways = sidewaysStage();
  if (pinnedRail && (pinnedRail.rail !== rail || pinnedRail.sideways !== sideways)) releaseZoomRail();
  if (!rail?.offsetWidth) return;
  if (!pinnedRail) {
    const rect = rail.getBoundingClientRect();
    pinnedRail = {
      rail, sideways, width: rail.offsetWidth,
      rightGap: Math.max(6, sideways ? innerHeight - rect.bottom : innerWidth - rect.right),
      center: sideways ? (innerWidth - (rect.left + rect.right) / 2) / innerWidth
        : (rect.top + rect.bottom) / (2 * innerHeight)
    };
    rail.classList.add('zoom-action-rail');
    rail.style.setProperty('--zoom-rail-width', `${pinnedRail.width}px`);
  }
  const { width, rightGap, center } = pinnedRail;
  const viewportWidth = sideways ? zoomViewport.height : zoomViewport.width;
  const viewportHeight = sideways ? zoomViewport.width : zoomViewport.height;
  const height = rail.offsetHeight / zoom, inset = 4 / zoom;
  const left = Math.max(inset, viewportWidth - (rightGap + width) / zoom);
  const top = Math.max(inset, Math.min(viewportHeight - height - inset, viewportHeight * center - height / 2));
  const x = zoomViewport.offsetLeft + (sideways ? zoomViewport.width - top : left);
  const y = zoomViewport.offsetTop + (sideways ? left : top);
  rail.style.setProperty('--zoom-rail-transform', `translate3d(${x}px, ${y}px, 0) rotate(${sideways ? 90 : 0}deg) scale(${1 / zoom})`);
  if (!rail.matches(':popover-open')) {
    rail.setAttribute('popover', 'manual');
    rail.showPopover();
  }
}
if (zoomViewport && typeof HTMLElement.prototype.showPopover === 'function') {
  // Keep the live controls in the top layer so the zoomed board cannot clip them.
  const updateZoomRail = () => {
    if (pinnedRail || zoomViewport.scale > 1.01) syncZoomRail();
  };
  zoomViewport.addEventListener('resize', updateZoomRail);
  zoomViewport.addEventListener('scroll', updateZoomRail);
  window.addEventListener('resize', updateZoomRail);
  const railObserver = new MutationObserver(updateZoomRail);
  railObserver.observe(app, { childList: true, subtree: true });
  railObserver.observe(modal, { attributes: true, attributeFilter: ['open'] });
}
function updateOrientation(){ orientationNotice.hidden=true; gameStage.inert=false; }
portrait.addEventListener('change',updateOrientation);
// Browser adapters supply only game-specific pieces; the surrounding platform is shared.
function deckOptions(){return `<div class="starting-hand deck-options"><span>Decks</span><button data-action="decks-minus" aria-label="Decrease decks" ${!host()||state.options.decks===1?'disabled':''}>-</button><output aria-label="Number of decks">${state.options.decks??1}</output><button data-action="decks-plus" aria-label="Increase decks" ${!host()||state.options.decks===2?'disabled':''}>+</button></div>`;}
const cardTurnChoices=[null,15,30,45,60],shitheadTurnChoices=[null,'default',15,30,45,60];
const cardTurnLabel=value=>value===null?'No time limit':value==='default'?'Default':value===60?'1 minute':`${value} seconds`;
const turnChoicesForGame=()=>state.gameId==='calendar'?[15,30,45,60]:state.gameId==='shithead'?shitheadTurnChoices:cardTurnChoices;
function cardTurnOptions(){const choices=turnChoicesForGame(),index=Math.max(0,choices.indexOf(state.options.turnSeconds));return `<div class="starting-hand drawing-turn-options"><span>Time per turn</span><button data-action="card-time-minus" aria-label="Previous turn duration" ${!host()||index===0?'disabled':''}>&#8249;</button><output aria-label="Turn duration">${cardTurnLabel(choices[index])}</output><button data-action="card-time-plus" aria-label="Next turn duration" ${!host()||index===choices.length-1?'disabled':''}>&#8250;</button></div>`;}
function siegeLobbyOptions(){
  const worlds=state.siegeWorlds??[],current=worlds.find(world=>world.id===state.options.worldId);
  return `<div class="siege-lobby-options">
    <div class="siege-world-select">${host()?`<label for="siege-world">World</label>
      <select id="siege-world"><option value="" ${current?'':'selected'} disabled>Choose a world</option>${worlds.map(world=>
        `<option value="${esc(world.id)}" ${world.id===current?.id?'selected':''} ${world.playing?'disabled':''}>${esc(world.name)} · ${world.wave?'Wave '+world.wave:'New world'}</option>`).join('')}</select>
      <button class="button" data-action="siege-create">Create world</button>`:current?`<strong>${esc(current.name)}</strong>`:'<span>Waiting for the host to choose a world.</span>'}</div>
    ${host()&&state.players.length<8?`<button class="button" data-action="siege-bot">+ Add bot</button>`:''}
    <p class="siege-spawn-hint">Enemies spawn only from occupied branches.</p>
    <div class="siege-lane-map" aria-label="Pick a branch on the Siegefall map">
      <canvas class="siege-preview" aria-label="Map preview"></canvas>
      ${['West','East','North','South'].map((lane,index)=>{
        return `<div class="siege-lane siege-lane-${lane.toLowerCase()}" role="group" aria-label="${lane} lane">
          <strong>${lane}</strong><div class="siege-branches">${['A','B'].map((label,branch)=>{
            const player=state.players.find(p=>p.slot===index+branch*4);
            const selected=player?.id===state.selfId;
            return `<button class="siege-branch" data-action="siege-lane" data-lane="${index}" data-branch="${branch}"
              aria-label="${lane} lane, branch ${label}${player?', '+esc(player.name):''}"
              aria-pressed="${selected}" ${player&&!selected?'disabled':''}>
              <span>${label}</span>${player?`<span class="avatar avatar-${player.slot}" title="${esc(player.name)}">${avatarContent(player.avatar,player.avatarImage)}</span>`:
                '<span class="siege-open-lane-seat" aria-hidden="true"></span>'}</button>`;
          }).join('')}</div></div>`;
      }).join('')}
    </div>
  </div>`;
}
let siegeTerrain;
async function drawSiegePreview(canvas){
  const {siegeSites:sites,players}=state;
  const {map:base,gates}=await (siegeTerrain??=import('/keep/rules.js').then(({width,height,terrain,gates})=>{
    const map=document.createElement('canvas');
    map.width=width;
    map.height=height;
    const brush=map.getContext('2d');
    const colors={grass:'#365943',road:'#cfa96d',stone:'#a5aaa3',keep:'#f0d58c',gate:'#c67164'};
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      brush.fillStyle=colors[terrain(x,y)];
      brush.fillRect(x,y,1,1);
    }
    return {map,gates};
  }));
  if(!canvas?.isConnected)return;
  canvas.width=base.width;
  canvas.height=base.height;
  const brush=canvas.getContext('2d');
  brush.drawImage(base,0,0);
  brush.fillStyle='#ffeb9a';
  for(const site of sites??[])brush.fillRect(site.x-.5,site.y-.5,2,2);
  brush.textAlign='center';
  brush.textBaseline='middle';
  brush.font='bold 6px system-ui';
  gates.forEach(([x,y],slot)=>{
    const active=players.some(player=>player.slot===slot);
    const labelX=Math.min(canvas.width-6,Math.max(6,x));
    const labelY=Math.min(canvas.height-6,Math.max(6,y));
    brush.fillStyle=active?'#f9e0a0':'#283b33';
    brush.fillRect(labelX-4,labelY-4,8,8);
    brush.fillStyle=active?'#262619':'#dacdb4';
    brush.fillText(slot<4?'A':'B',labelX,labelY);
  });
}
function rewindOption(key, values, label, format = String) {
  const index = values.indexOf(state.options[key]);
  const arrow = delta => `<button data-action="rewind-option" data-option="${key}" data-delta="${delta}"
    aria-label="${delta < 0 ? 'Decrease' : 'Increase'} ${label.toLowerCase()}"
    ${!host() || values[index + delta] === undefined ? 'disabled' : ''}>${delta < 0 ? '&#8249;' : '&#8250;'}</button>`;
  return `<div class="starting-hand"><span>${label}</span>${arrow(-1)}
    <output aria-label="${label}">${format(values[index])}</output>${arrow(1)}</div>`;
}
const gameScreens={
  'dead-drop':{
    lobbyOptions:()=>window.DeadDrop.lobbyOptions(state),
    render:()=>{
      renderSharedGameHeader();
      window.DeadDrop.render({app,state,esc,request,avatar,toast,reactionPicker,rect:cardRect,sound:cardSound});
    },
    rules:()=>openModal(window.DeadDrop.help()),
    unmount:()=>window.DeadDrop.unmount()
  },
  rewind:{
    lobbyOptions:()=>`<div class="rw-intro"><label for="rewind-pack">Song pack</label>
      <select id="rewind-pack" ${host()?'':'disabled'}>${state.songPacks.map(pack=>
        `<option value="${esc(pack.id)}" ${state.options.pack===pack.id?'selected':''}>${esc(pack.label)} (${pack.count} songs)</option>`).join('')}</select>
      </div>${rewindOption('cardTarget',state.cardTargets,'Cards to win')}
      ${rewindOption('clipSeconds',state.clipDurations,'Song duration',seconds=>seconds+'s')}`,
    render:()=>renderRewindGame(), rules:()=>openModal(window.RewindGame.help()), unmount:()=>window.RewindGame.unmount()
  },
  siegefall:{lobbyOptions:siegeLobbyOptions,rules:()=>openModal('<h2 id="modal-title">How to play Siegefall</h2><p>Pick a lane, ready up, and defend the castle against 100 waves. Build on the dirt paths and gather resources from the high ground.</p>')},
  calendar:{lobbyOptions:()=>`<div class="starting-hand"><span>Number of rounds</span><button data-action="colander-rounds" data-delta="-1" aria-label="Decrease rounds" ${!host()||state.options.rounds===1?'disabled':''}>-</button><output aria-label="Number of rounds">${state.options.rounds}</output><button data-action="colander-rounds" data-delta="1" aria-label="Increase rounds" ${!host()||state.options.rounds===3?'disabled':''}>+</button></div>${cardTurnOptions()}`,render:()=>renderColanderGame(),rules:()=>openModal(window.ColanderGame.help()),unmount:()=>window.ColanderGame.unmount()},
  corridor:{lobbyOptions:()=>cardTurnOptions()+window.CorridorGame.lobbyOptions(state,host()),render:()=>renderCorridorGame(),rules:()=>openModal(window.CorridorGame.help())},
  'card-table':{
    lobbyOptions:()=>window.CardTableGame.lobbyOptions(state,host()),
    render:()=>renderCardTableGame(),
    rules:()=>openModal(window.CardTableGame.help())
  },
  'love-letter':{tileArt:()=>'<div class="ll-tile-art" aria-hidden="true">&#9829;</div>',lobbyOptions:()=>cardTurnOptions()+window.LoveLetterGame.lobbyOptions(state,host()),render:()=>renderLoveLetterGame(),rules:()=>openModal(window.LoveLetterGame.help()),unmount:()=>window.LoveLetterGame.unmount()},
  durak:{tileArt:()=>artCards(false,true),lobbyOptions:()=>`${deckOptions()}${cardTurnOptions()}<div class="starting-hand ${state.options.startingHand*state.players.length>state.deckSize?'invalid-deal':''}"><span>Starting hand</span><button data-action="starting-minus" aria-label="Decrease starting hand" ${!host()||state.options.startingHand<=1?'disabled':''}>-</button><output>${state.options.startingHand}</output><button data-action="starting-plus" aria-label="Increase starting hand" ${!host()||state.options.startingHand>=54*(state.options.decks??1)?'disabled':''}>+</button></div><label><input id="option-jokers" type="checkbox" ${state.options.jokers?'checked':''} ${!host()?'disabled':''}>Jokers included</label><div class="attack-options"><label><input id="option-neighbors" type="checkbox" ${state.options.attackMode==='neighbors'?'checked':''} ${!host()?'disabled':''}>Neighbors attack</label><label><input id="option-everyone" type="checkbox" ${state.options.attackMode==='everyone'?'checked':''} ${!host()?'disabled':''}>Everyone attacks</label></div>`,render:()=>renderGame(),rules:()=>durakRules(),unmount:()=>gameResizeObserver?.disconnect()},
  drawing:{tileArt:()=>'<div class="drawing-art" aria-hidden="true">&#9998;<span>&#12336;</span></div>',lobbyOptions:()=>window.DrawingGame.lobbyOptions(state,host()),render:()=>renderDrawingGame(),rules:()=>openModal(window.DrawingGame.help()),unmount:()=>window.DrawingGame.unmount()},
  shithead:{tileArt:()=>window.ShitheadGame.tileArt(),lobbyOptions:()=>deckOptions()+cardTurnOptions()+window.ShitheadGame.lobbyOptions(state,host()),render:()=>renderShitheadGame(),rules:()=>openModal(window.ShitheadGame.help()),unmount:()=>window.ShitheadGame.unmount()},
  pandemic:{tileArt:()=>window.PandemicGame.tileArt(),lobbyOptions:()=>window.PandemicGame.lobbyOptions(state,host()),render:()=>renderPandemicGame(),rules:()=>openModal(window.PandemicGame.help()),unmount:()=>window.PandemicGame.unmount()}
};
function gameScreen(id='durak'){return gameScreens[id];}
let activeScreen=null;
function leaveGameButton(){return `<button class="icon-button" data-action="leave" aria-label="Leave game" title="Leave game"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H4v16h5m5-12 4 4-4 4m-6-4h14"/></svg></button>`;}
function gameHeaderActions(extra=''){return `<span class="header-room" title="Room code">${state.code}</span>${spectatorControl()}<button class="icon-button" data-action="rules" aria-label="How to play" title="How to play"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 3h.01"/></svg></button>${extra}<button class="icon-button" data-action="fullscreen" aria-label="${document.fullscreenElement || document.webkitFullscreenElement ? 'Exit fullscreen' : 'Fullscreen'}" title="Fullscreen"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg></button>${skinPicker()}${leaveGameButton()}`;}
function renderRewindGame(){
  renderSharedGameHeader();
  window.RewindGame.render({app,state,esc,avatar,request,toast,offset:serverClockOffset,rect:cardRect,reflow:animateCardReflow,sideways:sidewaysStage()});
}
function renderSharedGameHeader(){
  document.body.classList.add('in-game');
  document.body.classList.toggle('tv-mode',!state.selfId);
  document.body.classList.remove('hand-only');
  renderBrand(true);
  let controls=document.querySelector('.game-header-controls');
  if(!controls){
    controls=document.createElement('div');
    controls.className='game-header-controls';
    siteHeader.insertBefore(controls,document.querySelector('.dashboard-profile'));
  }
  controls.innerHTML=gameHeaderActions();
}
function renderColanderGame(){
  renderSharedGameHeader();
  const team=state.game.players.find(player=>player.id===state.selfId)?.team;
  if(team!==undefined){
    const profile=siteHeader.querySelector('.profile-avatar');
    profile.style.backgroundColor=`var(--seat-${team})`;
    profile.classList.add(`avatar-${team}`);
  }
  window.ColanderGame.render({app,state,request,esc,avatar,toast,resultWindow,reactionPicker,rect:cardRect,offset:serverClockOffset,
    bowlSound:playOpeningCue,paperSound:()=>cardSound('deal')});
}
function renderCorridorGame(){
  document.body.classList.add('in-game');
  document.body.classList.toggle('tv-mode', !state.selfId);
  document.body.classList.remove('hand-only');
  renderBrand(true);
  let controls=document.querySelector('.game-header-controls');
  if(!controls){
    controls=document.createElement('div');controls.className='game-header-controls';
    siteHeader.insertBefore(controls,document.querySelector('.dashboard-profile'));
  }
  controls.innerHTML=gameHeaderActions();
  window.CorridorGame.render({app,state,request,esc,avatar,seatColor,timerBar,cardActionRail,toast,resultWindow,resultPeople,rect:cardRect,animateCardReflow,host:host()});
}
function renderCardTableGame() {
  document.body.classList.remove('in-game','tv-mode','hand-only');
  renderBrand(true);
  let controls = document.querySelector('.game-header-controls');
  if (!controls) {
    controls = document.createElement('div');
    controls.className = 'game-header-controls';
    siteHeader.insertBefore(controls, document.querySelector('.dashboard-profile'));
  }
  controls.innerHTML = gameHeaderActions(state.selfId?`<button class="icon-button" data-action="hand-toggle" aria-label="${handOnly?'Show table':'Hand only'}">${icon(handOnly?'tv':'phone',21)}</button>`:'');
  window.CardTableGame.render({ app, state, esc, avatar, rect:cardRect, fly:flyTableCard, flip:animateCardFlip, reactionControl, handOnly:handOnly&&!!state.selfId });
}
function renderDrawingGame() {
  document.body.classList.remove('in-game','tv-mode','hand-only');
  gameResizeObserver?.disconnect();
  renderBrand(true);
  let controls=document.querySelector('.game-header-controls');
  if(!controls){controls=document.createElement('div');controls.className='game-header-controls';siteHeader.insertBefore(controls,document.querySelector('.dashboard-profile'));}
  controls.innerHTML=gameHeaderActions();
  window.DrawingGame.render({app,state,request,esc,avatar,seatColor,reactionPicker,offset:serverClockOffset,toast,sound:drawingSound,resultWindow,rect:cardRect,sideways:sidewaysStage});
}
function renderShitheadGame(){
  document.body.classList.add('in-game');document.body.classList.toggle('tv-mode',!state.selfId);
  document.body.classList.toggle('hand-only',handOnly&&!!state.selfId&&!state.game.finished);
  renderBrand(true);
  let controls=document.querySelector('.game-header-controls');
  if(!controls){controls=document.createElement('div');controls.className='game-header-controls';siteHeader.insertBefore(controls,document.querySelector('.dashboard-profile'));}
  controls.innerHTML=gameHeaderActions(state.selfId?`<button class="icon-button" data-action="hand-toggle" aria-label="${handOnly?'Show table':'Hand only'}">${icon(handOnly?'tv':'phone',21)}</button>`:'');
  window.ShitheadGame.render({app,state,request,esc,avatar,rect:cardRect,fly:flyTableCard,cardActionRail,discardPile,choosePlayers,host:host(),offset:serverClockOffset,toast,card,renderCardHand,timerBar,sortMode,handOnly,resultWindow,resultPeople,bindHandBrowsing,fit:fitGameLayout});
  if(state.cardFlightEndsAt&&state.game.finished){const result=app.querySelector('.game-result');if(result)result.style.visibility='hidden';}
  const burn=shitheadBurnPresentation;
  if(burn&&burn.gameId===state.game.id&&burn.activity===state.game.activity&&Date.now()<burn.endsAt){
    const stack=app.querySelector('.sh-pile-stack');if(stack)stack.innerHTML=window.ShitheadGame.pileMarkup(burn.cards);
  }
  bindHandBrowsing();observeGameLayout();fitGameLayout();
  cardFlights=cardFlights.filter(flight=>{if(!flight.shOpening)return true;flight.animation.cancel();flight.node.remove();return false;});
  if(state.opening?.phase==='dealing')window.ShitheadGame.animateOpening(state,app);
}
function renderLoveLetterGame(){
  document.body.classList.add('in-game');document.body.classList.toggle('tv-mode',!state.selfId);
  const roundEnded=state.game.phase==='round-over'||state.game.finished;
  document.body.classList.toggle('hand-only',handOnly&&!!state.selfId&&!roundEnded);
  renderBrand(true);
  let controls=document.querySelector('.game-header-controls');
  if(!controls){controls=document.createElement('div');controls.className='game-header-controls';siteHeader.insertBefore(controls,document.querySelector('.dashboard-profile'));}
  controls.innerHTML=gameHeaderActions(state.selfId&&!roundEnded?`<button class="icon-button" data-action="hand-toggle" aria-label="${handOnly?'Show table':'Hand only'}">${icon(handOnly?'tv':'phone',21)}</button>`:'');
  const browseHand=()=>bindHandBrowsing({canFlick:()=>false,touchTap:true});
  window.LoveLetterGame.render({app,state,request,esc,avatar,icon,reactionPicker,choosePlayers,clearPlayerPicker,host:host(),toast,renderCardHand,sound:cardSound,fit:fitGameLayout,bindHandBrowsing:browseHand,openModal,closeModal:()=>modal.close(),resultWindow,resultPeople,rect:cardRect,fly:flyTableCard,syncFlights:syncLoveLetterFlights,offset:serverClockOffset});
  syncLoveLetterHandCounts();browseHand();observeGameLayout();
}
function pandemicBoardView(){
  const preference=sessionStorage.getItem('mikebox-pandemic-board');
  return preference===null?document.body.classList.contains('phone-device'):preference==='true';
}
function renderPandemicGame(){
  const showBoard=!state.selfId||pandemicBoardView();
  const viewLabel=showBoard?'Hand only':'Show board';
  document.body.classList.add('in-game');document.body.classList.toggle('tv-mode',!state.selfId);
  document.body.classList.remove('hand-only');
  gameResizeObserver?.disconnect();renderBrand(true);
  let controls=document.querySelector('.game-header-controls');
  if(!controls){controls=document.createElement('div');controls.className='game-header-controls';siteHeader.insertBefore(controls,document.querySelector('.dashboard-profile'));}
  controls.innerHTML=gameHeaderActions(state.selfId?`<button class="icon-button" data-action="pandemic-view" aria-label="${viewLabel}" title="${viewLabel}">${icon(showBoard?'phone':'tv',21)}</button>`:'');
  window.PandemicGame.render({app,state,rect:cardRect,sideways:sidewaysStage,request,esc,avatar,icon,reactionPicker,choosePlayers,clearPlayerPicker,openModal,closeModal:()=>modal.close(),host:host(),toast,showBoard,resultWindow,resultPeople,bindHandBrowsing,sound:cardSound});
}
function syncTurnHighlights(){
  const g=state?.game,active=new Set();
  if(state?.status==='playing'&&g&&!state.opening){
    if(state.gameId==='drawing'){
      if(['text','drawing'].includes(g.phase)){for(const player of g.players)if(!g.readyIds.includes(player.id))active.add(player.id);}
      else if(g.phase==='volunteering'&&g.volunteerId)active.add(g.volunteerId);
      else if(g.phase==='reveal'&&g.reveal?.ownerId)active.add(g.reveal.ownerId);
    }else if(!g.finished&&!(state.gameId==='shithead'&&g.phase==='planning')&&!(state.gameId==='pandemic'&&g.setup)&&g.actorId)active.add(g.actorId);
  }
  for(const seat of app.querySelectorAll('[data-player-id]'))seat.toggleAttribute('data-turn-active',active.has(seat.dataset.playerId));
  document.querySelector('.dashboard-avatar-control')?.toggleAttribute('data-turn-active',active.has(state?.selfId));
  app.querySelector('.game-page,.pandemic-page,.drawing-game,.corridor-game')?.toggleAttribute('data-own-turn',active.has(state?.selfId));
}
let turnHighlightFrame;
new MutationObserver(()=>{
  syncOpeningReveal();
  if(!turnHighlightFrame)turnHighlightFrame=requestAnimationFrame(()=>{turnHighlightFrame=null;syncTurnHighlights();});
}).observe(app,{childList:true,subtree:true});

const openingReveals=new Map();
let openingCueKey, openingCuePhase;
const openingCueTimers=[];
const playedOpeningCues=new Set();

function playOpeningCue(){
  if (!roomVoice.soundOn || audioContext?.state !== 'running') return;
  const duration=.25;
  const buffer=audioContext.createBuffer(1,Math.ceil(audioContext.sampleRate*duration),audioContext.sampleRate);
  const samples=buffer.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
  const source=audioContext.createBufferSource(), filter=audioContext.createBiquadFilter(), gain=audioContext.createGain();
  const start=audioContext.currentTime;
  source.buffer=buffer;
  filter.type='bandpass';
  filter.Q.value=1.5;
  filter.frequency.setValueAtTime(480,start);
  filter.frequency.exponentialRampToValueAtTime(1850,start+.09);
  filter.frequency.exponentialRampToValueAtTime(650,start+duration);
  gain.gain.setValueAtTime(.001,start);
  gain.gain.linearRampToValueAtTime(.23,start+.055);
  gain.gain.exponentialRampToValueAtTime(.001,start+duration);
  source.connect(filter).connect(gain).connect(soundOutput);
  source.start(start);
  source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};
}

function syncOpeningCues(opening){
  const gameId=opening ? state.game.id : null;
  const placing=opening?.phase==='placing';
  const booklet=placing&&state.gameId==='drawing';
  const pawn=placing&&state.gameId==='corridor';
  const phaseKey=opening ? JSON.stringify([gameId,opening.phase]) : null;
  const key=opening ? JSON.stringify([phaseKey,opening.startedAt,opening.pausedAt]) : null;
  if(key===openingCueKey)return;
  openingCueKey=key;
  openingCueTimers.splice(0).forEach(clearTimeout);
  if(!opening)return;
  if(openingCuePhase!==phaseKey){
    openingCuePhase=phaseKey;
    playedOpeningCues.clear();
  }
  if(opening.pausedAt)return;
  if(pawn&&audioContext) loadSound('corridor-advance');
  const elapsed=Date.now()+serverClockOffset-opening.startedAt;
  const order=openingRevealOrder();
  for(const [id,index] of order){
    const delay=opening.reveal.lead+index*opening.reveal.step-elapsed;
    if(delay < -50 || playedOpeningCues.has(id))continue;
    openingCueTimers.push(setTimeout(()=>{
      playedOpeningCues.add(id);
      if(booklet) drawingSound('booklet');
      else if(pawn) playSound('corridor-advance');
      else playOpeningCue();
    },Math.max(0,delay)));
  }
}

function openingRevealOrder(){
  const ids = state.gameId === 'rewind'
    ? ['song-panel', ...state.game.players.map(player=>player.id)]
    : state.players.map(player=>player.id);
  return new Map(ids.map((id,index)=>[id,index]));
}

function syncOpeningReveal(){
  const opening=state?.opening,reveal=opening?.reveal;
  const waiting=reveal&&opening.phase==='waiting';
  syncOpeningCues(waiting || (['corridor','drawing'].includes(state?.gameId) && opening?.phase==='placing') ? opening : null);
  app.toggleAttribute('data-revealing-players',!!waiting);
  if(!reveal&&!openingReveals.size)return;
  const targets=new Map();
  if(reveal){
    if(waiting){
      for(const seat of app.querySelectorAll('[data-player-id]'))targets.set(seat,seat.dataset.playerId);
      if(state.gameId==='rewind'){
        const panel=app.querySelector('.rw-console');
        if(panel)targets.set(panel,'song-panel');
      }
      if(state.selfId){
        for(const identity of siteHeader.querySelectorAll('.dashboard-avatar-control,.profile-name'))targets.set(identity,state.selfId);
      }
    }else{
      for(const piece of app.querySelectorAll('[data-opening-piece],[data-booklet-station],.held-booklet [data-book-owner]')){
        targets.set(piece,piece.dataset.openingPiece||piece.dataset.bookletStation||piece.dataset.bookOwner);
      }
    }
  }
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const key=reveal?JSON.stringify([state.game.id,opening.phase,opening.startedAt,opening.pausedAt,reduced]):null;
  for(const [node,entry] of openingReveals){
    if(key===entry.key&&targets.has(node))continue;
    entry.animation.cancel();
    openingReveals.delete(node);
  }
  if(!reveal)return;
  const order=openingRevealOrder();
  const elapsed=Math.max(0,(opening.pausedAt??Date.now()+serverClockOffset)-opening.startedAt);
  for(const [node,id] of targets){
    if(openingReveals.has(node)||!order.has(id))continue;
    const delay=reveal.lead+order.get(id)*reveal.step;
    if(elapsed>=delay+reveal.duration)continue;
    const frames=reduced?[{visibility:'hidden'},{visibility:'visible'}]:[
      {visibility:'hidden',opacity:0,translate:waiting?'0 10px':'0 -13px',scale:waiting?'.94':'.78'},
      {visibility:'visible',opacity:1,translate:'0 0',scale:'1'}
    ];
    const animation=node.animate(frames,{delay,duration:reduced?1:reveal.duration,fill:'backwards',easing:'cubic-bezier(.18,.8,.28,1)'});
    if(opening.pausedAt)animation.pause();
    animation.currentTime=elapsed;
    openingReveals.set(node,{key,animation});
  }
}
function render() {
  if(state?.game?.finished&&modal.open&&modal.querySelector('.card-action-choices,.joker-targets'))modal.close();
  document.body.classList.toggle('rewind-theme',state?.gameId==='rewind');
  document.body.classList.toggle('colander-theme',state?.gameId==='calendar');
  document.body.classList.toggle('dd-theme',state?.gameId==='dead-drop');
  document.body.classList.toggle('corridor-theme',state?.gameId==='corridor');
  document.body.classList.toggle('love-letter-theme',!!state&&state.gameId==='love-letter');
  document.body.classList.toggle('drawing-theme',!!state&&state.gameId==='drawing');
  document.body.classList.toggle('drawing-playing',state?.status==='playing'&&state.gameId==='drawing');
  document.body.classList.toggle('shithead-theme',!!state&&state.gameId==='shithead');
  document.body.classList.toggle('shithead-playing',state?.status==='playing'&&state.gameId==='shithead');
  document.body.classList.toggle('pandemic-theme',!!state&&state.gameId==='pandemic');
  document.body.classList.toggle('pandemic-playing',state?.status==='playing'&&state.gameId==='pandemic');
  const nextScreen=state?.status==='playing'?gameScreen(state.gameId):null;
  if(activeScreen&&!nextScreen)screen.orientation?.unlock?.();
  if(activeScreen!==nextScreen)activeScreen?.unmount?.();activeScreen=nextScreen;
  const handGameId = ['durak','shithead'].includes(state?.gameId)&&state.status==='playing'&&state.selfId&&handOnly&&!state.game.finished?state.game.id:null;
  const arrivalGameId = ['durak','shithead'].includes(state?.gameId)&&state.status==='playing'?state.game?.id:null;
  durakArrivals=durakArrivals.filter(entry=>{
    if(entry.gameId===arrivalGameId)return true;
    clearTimeout(entry.timer);entry.source?.remove();
    return false;
  });
  clearCardFlights(handGameId,arrivalGameId);
  document.body.classList.toggle('in-lobby', state?.status === 'lobby');
  if (state?.status !== 'playing') { gameResizeObserver?.disconnect(); document.body.classList.remove('hand-only', 'header-hidden'); document.querySelector('.site-header').inert = false; document.querySelector('.header-toggle')?.remove(); document.querySelector('.game-header-controls')?.remove(); renderBrand(false); }
  renderProfile();
  const scroll = document.querySelector('.hand')?.scrollLeft || 0;
  const reactionScroll = app.querySelector('.emoji-picker')?.scrollLeft || 0;
  if (!state) { spectatorsOpen=false; document.body.classList.remove('in-game', 'tv-mode'); renderHome(); }
  else if (state.status === 'lobby') { document.body.classList.remove('in-game', 'tv-mode'); renderLobby(); }
  else {mountGameHeaderToggle();activeScreen.render();}
  if (emojiOpen && reactionScroll) {
    const picker = app.querySelector('.emoji-picker');
    if (picker) picker.scrollLeft = reactionScroll;
  }
  syncOpeningReveal();
  for(const flight of cardFlights){
    if(flight.tableGameId!==state?.game?.id||flight.tableActivity!==state?.game?.activity||!flight.tableSelector||flight.target?.isConnected)continue;
    flight.target=app.querySelector(flight.tableSelector);flight.target?.classList.add('draw-arriving');
  }
  syncTurnHighlights();
  if(state?.status==='playing'&&host()&&!app.querySelector('.pause-button'))app.insertAdjacentHTML('beforeend','<button class="rail-button card-table-pause" data-action="pause-game" aria-label="Pause game">&#10074;&#10074;</button>');
  if(state?.paused){
    const role=host()?'host':'guest';
    if(!modal.open||modal.dataset.pauseRole!==role){modal.dataset.pauseRole=role;openModal(`<div class="leave-confirm pause-confirm"><h2 id="modal-title">Game Paused</h2>${host()?'<div class="dialog-actions"><button class="button confirm-stay" data-action="resume-game">Resume</button><button class="button confirm-lobby" data-action="pause-lobby">Return to lobby</button></div>':'<p>Waiting for host to resume.</p>'}</div>`,{closable:false});}
  }else if(modal.dataset.pauseRole){delete modal.dataset.pauseRole;if(modal.open&&modal.querySelector('.pause-confirm'))modal.close();}
  renderPlayerPicker();
  roomVoice.sync(state);
  updateOrientation();
  if(state?.status==='playing')syncPileCounts();else gameStage.querySelectorAll('.pile-count-overlay').forEach(node=>node.remove());
  const hand = document.querySelector('.hand');
  if (hand) hand.scrollLeft = scroll;
  if (pendingInviteCode && !session && !state && !modal.open) { const code=pendingInviteCode; pendingInviteCode=''; openJoin(code); }
}
function openModal(content, { closable = true } = {}) {
  stopAvatarCamera();
  document.querySelector('#modal-content').innerHTML = `${closable ? `<button class="icon-button modal-close" data-action="close" aria-label="Close dialog">${icon('close')}</button>` : ''}${content}`;
  if (!modal.open) modal.showModal();
}
function rules(){gameScreen(state?.gameId).rules();}
function durakRules(){
  openModal(`<h2 id="modal-title">How to play Durak</h2><ul class="quick-rules"><li><b>Goal:</b> get rid of your cards. The last player holding cards loses.</li><li><b>Deal:</b> the host chooses the starting hand. The face-up card sets trump; trump cards are gold.</li><li><b>Attack:</b> select cards and press Play. Lead any card; matching cards can be played together. Add cards matching any rank already on the table.</li><li><b>Defend:</b> use a higher card of the same suit, or a trump. Beat a trump with a higher trump.</li><li><b>Pass on:</b> before any card is defended, play the opening rank to add an attack and pass the whole attack left. The next active player must have enough cards; matching ranks can chain. A matching trump may offer Defend or Pass on.</li><li><b>Take:</b> pick up the entire table and skip your attack. Attackers may add matching cards first.</li><li><b>Pass:</b> stop adding cards. If everyone passes after a full defense, discard the table and the defender attacks next.</li><li><b>Limit:</b> six attacks per bout, or the defender's starting hand size if smaller. The host chooses neighbors-only or everyone attacking.</li><li><b>Timer:</b> Turns last 30 seconds by default; the lobby can change or disable turn timers. Playing a card resets the clock. Defense timeout means taking; a missed opening skips your turn.</li><li><b>Refill:</b> draw up to the starting hand size, starting with the original attacker and continuing clockwise. When the deck is empty, play until one person has cards. Everyone empty means a draw.</li></ul><p class="help-variant">2-6 players: 36 cards per deck; 7-8: 52 per deck. Choose one or two decks. Jokers add two per deck when enabled. A defending joker passes all outstanding attacks to an eligible player; the first joker player leads the next bout. With only jokers in hand, lead one or both and Pass to discard them. No teams or trump swaps.</p><button class="button dark full" data-action="close">Close</button>`);
}
async function copy(value, message) {
  try { await navigator.clipboard.writeText(value); toast(message); }
  catch { openModal(`<h2 id="modal-title">Pass it on.</h2><p>Copy this and send it to your people.</p><input class="copy-field" readonly value="${esc(value)}" aria-label="Invite to copy"><button class="button dark full" data-action="close">Done</button>`); document.querySelector('.copy-field').select(); }
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') app.querySelector('.ct-preview')?.remove();
});
document.addEventListener('click', async event => {
  if(!event.target.closest('.customization-control'))setSkinMenu(false);
  if(!event.target.closest('.dashboard-avatar-control'))setAvatarMenu(false);
  if(!event.target.closest('.emoji-control,.header-toggle'))setEmojiOpen(false);
  if (!event.target.closest('.ct-preview,[data-action=ct-preview]')) app.querySelector('.ct-preview')?.remove();
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const action = button.dataset.action;
  if (action === 'custom-photo') { setAvatarMenu(false); return openPhotoChoices(); }
  if (action === 'choose-photo-file') { document.querySelector('#avatar-photo-file').click(); return; }
  if (action === 'take-photo') return startAvatarCamera();
  if (action === 'capture-photo') return captureAvatarPhoto();
  if (action === 'photo-back') return openPhotoChoices();
  if (action === 'edit-name') return editName();
  if (action === 'avatar-menu') { setAvatarMenu(!avatarMenuOpen); return; }
  if (action === 'avatar-picker') return chooseAvatar();
  if (action === 'choose-avatar') { try { await saveProfile(savedName,button.dataset.avatar); modal.close(); } catch(error) { const errorElement=document.querySelector('.form-error'); if(errorElement) errorElement.textContent=error.message; else toast(error.message); } return; }
  if (action === 'close') return modal.close();
  if (action === 'rules') return rules();
  if (action === 'ct-preview') {
    const preview = window.CardTableGame.preview(state, button, esc);
    const previous = app.querySelector('.ct-preview');
    const sameCard = previous?.dataset.card === button.dataset.card;
    previous?.remove();
    if (preview && !sameCard) app.querySelector('.ct-game')?.insertAdjacentHTML('beforeend', preview);
    return;
  }
  if (action === 'how') return openModal(`<span class="eyebrow">LESS SETUP. MORE PLAY.</span><h2 id="modal-title">Game night,<br><span class="serif-word">unboxed.</span></h2><ol class="rules-list"><li><b>Host a room.</b> Pick Durak and enter your name. No accounts or downloads.</li><li><b>Gather your people.</b> Everyone uses the same Wi-Fi and opens the invite link on their phone. Join with the four-letter room code.</li><li><b>Fill the seats.</b> Mix friends and bots, up to eight players. Even one person and one bot is a party.</li><li><b>Make your move.</b> Your hand is private. The table is shared on every device. Turn your phone sideways for more card room.</li></ol><p>Want the big screen? Open the TV view from your lobby. It shows the table and keeps everyone’s hands on their phones.</p><button class="button dark full" data-action="close">Sounds like a plan ${icon('arrow')}</button>`);
  if (action === 'header-toggle') { setHeaderHidden(!headerHidden); sessionStorage.setItem('mikebox-header-hidden', String(headerHidden)); return; }
  if (action === 'fullscreen') { await toggleFullscreen(); return; }
  if (action === 'spectators') { setSpectatorsOpen(!spectatorsOpen); return; }
  if (action === 'online-toggle') {onlineOpen=!onlineOpen;const control=document.querySelector('.online-control');if(control)control.outerHTML=onlineControl();return;}
  if (action === 'online-player') return openOnlinePlayer(button.dataset.id);
  if (action === 'invite-players') return openInvitePlayers();
  if (action === 'open-invitation') {if(state?.paused)return toast('Resume the game to view your invitation.');return showInvitation();}
  if (action === 'decline-invitation') {pendingInvitation=null;renderInvitation();modal.close();return;}

  if (action === 'toggle-sound') { roomVoice.toggleSound(); return; }
  if (action === 'toggle-mic') { roomVoice.toggleMicrophone(); return; }
  if (action === 'toggle-camera') { roomVoice.toggleCamera(); return; }
  if (action === 'toggle-video-panel') { toggleVideoPanel(); return; }
  if (action === 'mute-person') {
    button.textContent = roomVoice.toggleMute(button.dataset.id) ? 'Unmute' : 'Mute';
    return;
  }
  if (action === 'skin-toggle') { setSkinMenu(!skinMenuOpen); return; }
  if (action === 'game-skins') { gameSkinsOpen=!gameSkinsOpen; setSkinMenu(true); return; }
  if (action === 'choose-skin') { cardSkin=button.dataset.skin; document.body.dataset.cardSkin=cardSkin; localStorage.setItem('mikebox-card-skin',cardSkin); document.querySelectorAll('.skin-option').forEach(option=>option.setAttribute('aria-pressed',String(option.dataset.skin===cardSkin))); return; }
  if (action === 'sort') {
    const previousHand = captureHandLayout();
    sortMode = sortMode === 'rank' ? 'suit' : 'rank';
    sessionStorage.setItem('mikebox-sort', sortMode);
    render();
    animateHandOrder(previousHand, 440);
    app.querySelector('[data-action=sort]')?.focus({preventScroll: true});
    return;
  }
  if (action === 'emoji-toggle') { setEmojiOpen(!emojiOpen); return; }
  if (action === 'emoji-scroll') {
    const picker = button.parentElement.querySelector('.emoji-picker');
    const itemWidth = picker.firstElementChild.offsetWidth;
    const step = Math.max(1, Math.floor(picker.clientWidth / itemWidth)) * itemWidth;
    picker.scrollBy({ left: step * Number(button.dataset.direction), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    return;
  }
  if (action === 'emoji') { try { await request('reaction', { emoji: button.dataset.emoji }); } catch (error) { toast(error.message); } return; }
  if (action === 'hand-toggle') { handOnly = !handOnly; sessionStorage.setItem('mikebox-hand-only', handOnly); render(); return; }
  if (action === 'pandemic-view' && state?.gameId === 'pandemic' && state.status === 'playing' && state.selfId) {
    sessionStorage.setItem('mikebox-pandemic-board',!pandemicBoardView());
    render();
    if(event.detail===0)siteHeader.querySelector('[data-action="pandemic-view"]')?.focus({preventScroll:true});
    return;
  }
  if (action === 'join') return openJoin();
  if (action === 'select-game') { history.replaceState(null,'',`/?game=${button.dataset.game}`); switchDashboard(button.dataset.game); return; }
  if (action === 'game-library') { userChoseLibrary=true; history.replaceState(null,'','/'); switchDashboard(null); return; }
  if(action==='games-previous'||action==='games-next'){
    const library=app.querySelector('.game-library');
    const step=library.firstElementChild.offsetWidth+parseFloat(getComputedStyle(library).columnGap);
    library.scrollBy({left:step*(action==='games-next'?1:-1),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    return;
  }
  if(action==='rooms-previous'||action==='rooms-next'){roomPage+=action==='rooms-next'?1:-1;dashboardViewKey=null;renderHome();return;}
  if (action === 'join-listed') return joinListed(button.dataset.code,button.dataset.spectator==='true');
  if (action === 'host') return createLobby();
  if(action==='siege-create')return createSiegeWorld();
  if (action === 'home') { if (state) return toast('Use “Leave room” to leave your current game.'); return home(); }
  if (action === 'share') return copy(joinUrl(), 'Invite link copied. Send it to your people.');
  if (action === 'code') return copy(state.code, 'Room code copied.');
  if (action === 'tv') { window.open(`/?watch=${state.code}`, '_blank', 'noopener'); return; }
  if (action === 'leave') return openModal(`<div class="leave-confirm"><h2 id="modal-title">Are you sure?</h2><div class="dialog-actions"><button class="button confirm-stay" data-action="close">Stay here</button>${host()&&state?.status==='playing'?'<button class="button confirm-lobby" data-action="return-lobby">Return to lobby</button><button class="button confirm-restart" data-action="restart-from-menu">Restart</button>':''}<button class="button confirm-leave" data-action="confirm-leave">Leave room</button></div></div>`, {closable:false});
  if (busy) return;
  busy = true;
  try {
    if (action === 'follow-player') {const result=await request('follow-player',{id:button.dataset.id});modal.close();busy=false;await joinListed(result.code,result.spectator);return;}
    if (action === 'send-invite') {await request('invite-player',{id:button.dataset.id});modal.close();toast('Invitation sent.');}
    if (action === 'accept-invitation') {const invite=pendingInvitation;if(!invite)return;pendingInvitation=null;renderInvitation();modal.close();busy=false;if(invite.worldId&&['siegefall','wildkeep'].includes(invite.gameId)){enterSiegeWorld(invite.worldId);return;}await joinListed(invite.code,false);return;}
    if(action==='siege-bot')await request('add-bot',{});
    if(action==='siege-worlds')await manageSiegeWorlds();
    if(action==='siege-lane')await request('siege-lane',{lane:Number(button.dataset.lane),branch:Number(button.dataset.branch)});
    if(action==='siege-confirm-delete')openModal(`<h2 id="modal-title">Delete ${esc(button.dataset.name)}?</h2><p>This permanently removes the saved world.</p><button class="button confirm-leave" data-action="siege-delete" data-id="${esc(button.dataset.id)}">Delete world</button>`);
    if(action==='siege-delete'){await request('siege-delete-world',{id:button.dataset.id});await manageSiegeWorlds();}
    if (action === 'return-lobby') {await request('back-to-lobby');modal.close();}
    if (action === 'restart-from-menu') {
      try{await request('restart-game');}catch(error){
        if(error.message==='Finish this game first.')throw new Error('The game server needs to be restarted to enable restarting an active game.');
        throw error;
      }
      modal.close();
    }
    if (action === 'confirm-leave') { await request('leave-room'); clearSession(); modal.close(); home(); }
    if (action === 'toggle-role') await request('set-spectating',{spectator:!state.spectating});
    if(action==='choose-card-action'){
      const move=state.game.legal.find(a=>a.type===button.dataset.move&&a.cardId===button.dataset.card);
      if(!move)throw new Error('That move is no longer available.');
      await request('move',move);modal.close();
    }
    if(action==='pause-game')await request('pause-game');
    if(action==='resume-game')await request('resume-game');
    if(action==='pause-lobby')await request('back-to-lobby');
    if(action==='card-time-minus'||action==='card-time-plus'){const choices=turnChoicesForGame(),index=Math.max(0,choices.indexOf(state.options.turnSeconds));await request('set-options',{...state.options,turnSeconds:choices[Math.max(0,Math.min(choices.length-1,index+(action==='card-time-plus'?1:-1)))]});}
    if(action==='rewind-option'&&state.gameId==='rewind'){
      const {option,delta}=button.dataset;
      const choices=option==='cardTarget'?state.cardTargets:state.clipDurations;
      const value=choices[choices.indexOf(state.options[option])+Number(delta)];
      if(value!==undefined)await request('set-options',{[option]:value});
    }
    if(action==='decks-minus'||action==='decks-plus'){const decks=(state.options.decks??1)+(action==='decks-plus'?1:-1);await request('set-options',{...state.options,decks,startingHand:state.gameId==='shithead'?null:Math.min(state.options.startingHand,54*decks)});}
    if(action==='colander-rounds')await request('set-options',{...state.options,rounds:state.options.rounds+Number(button.dataset.delta)});
    if(action==='corridor-walls')await request('set-options',{...state.options,startingWalls:state.options.startingWalls+Number(button.dataset.delta)});
    if(action==='pandemic-difficulty')await request('set-options',{...state.options,difficulty:+button.dataset.difficulty});
    if (action === 'starting-minus' || action === 'starting-plus') await request('set-options',{...state.options,startingHand:state.options.startingHand+(action==='starting-plus'?1:-1)});
    if (action === 'bot') await request('add-bot', { slot: Number(button.dataset.slot) });
    if (action === 'move-slot') await request('move-slot', { slot: Number(button.dataset.slot) });
    if (action === 'remove') await request('remove-player', { id: button.dataset.id });
    if (action === 'replace') await request('replace-bot', { id: button.dataset.id });
    if (action === 'ready') await request('set-ready',{ready:!state.players.find(p=>p.id===state.selfId)?.ready});
    if(action==='start'&&state.gameId==='pandemic'&&!state.supportsSetup){
      return openModal(`<h2 id="modal-title">Pandemic setup needs the updated server</h2>${window.PandemicGame.setupServerNotice()}`);
    }
    if (action === 'start') await request('start-game');
    if (action === 'restart') await request('restart-game');
    if (action === 'ct-draw') await request('move', { type: 'draw' });
    if (action === 'ct-move') {
      await request('move', { type: button.dataset.move, cardId: button.dataset.card });
      app.querySelector('.ct-preview')?.remove();
    }
    if (action === 'rematch') await request('back-to-lobby');
    if (['take', 'pass'].includes(action)) await request('move', { type: action });
    if(action==='durak-play-selected'||action==='durak-play-attack-here'){
      clearPlayerPicker();
      if(durakSelection.length>1){await request('move',{type:'attack-multiple',cardIds:[...durakSelection]});return;}
      const id=durakSelection[0],moves=state.game.legal.filter(a=>a.cardId===id);
      const move=moves[0],defend=moves.find(a=>a.type==='defend'),passOn=moves.find(a=>a.type==='pass-on');
      if(defend&&passOn)openModal(`<h2 id="modal-title">Defend or pass on?</h2><div class="card-action-choices"><button class="button defend-choice" data-action="choose-card-action" data-move="defend" data-card="${id}">Defend</button><button class="button pass-on-choice" data-action="choose-card-action" data-move="pass-on" data-card="${id}">Pass on</button></div>`);
      else if(move?.type==='transfer'){const targets=moves.filter(a=>a.type==='transfer');choosePlayers(targets.map(a=>a.targetId),targetId=>request('move',targets.find(a=>a.targetId===targetId)));}
      else if(move)await request('move',move);
    }
    if (action === 'play') {
      if(state.gameId==='love-letter'){window.LoveLetterGame.selectCard(button.dataset.card);return;}
      if(state.gameId==='shithead'){if(state.game.phase==='planning')window.ShitheadGame.planCard(button.dataset.card);else window.ShitheadGame.selectCard(button.dataset.card);return;}
      const id=button.dataset.card,c=state.game.hand.find(card=>card.id===id);
      if(c&&durakSelectable(c)){durakSelection=durakSelection.includes(id)?durakSelection.filter(cardId=>cardId!==id):[...durakSelection,id];syncCardSelection(durakSelection);renderGame();}
    }
  } catch (error) { toast(error.message); }
  finally { busy = false; }
});
document.addEventListener('click',event=>{
  const field=event.target.closest('.durak-page .battlefield');
  if(!field||!state?.game||!durakSelection.length)return;
  const node=event.target.closest('[data-table-target]');
  const defense=node&&durakSelection.length===1&&state.game.legal.find(action=>action.type==='defend'&&action.cardId===durakSelection[0]&&action.target===Number(node.dataset.tableTarget));
  const attacks=durakSelection.every(id=>state.game.legal.some(action=>action.type==='attack'&&action.cardId===id));
  const move=defense||(attacks?(durakSelection.length>1?{type:'attack-multiple',cardIds:[...durakSelection]}:{type:'attack',cardId:durakSelection[0]}):null);
  if(move)request('move',move).catch(error=>toast(error.message));
});
document.addEventListener('keydown',event=>{
  const node=event.target.closest?.('.legal-table-target');
  if(node&&['Enter',' '].includes(event.key)){event.preventDefault();node.click();}
});
document.addEventListener('click', event => {
  if (!state || event.defaultPrevented || event.target.closest('button, a, input, [data-player-choice], .player-choice-seat')) return;
  const seat = event.target.closest('.seat[data-player-id], .opponent[data-player-id], .pandemic-opponent[data-player-id], .pandemic-hand-seat[data-player-id], .ct-seats [data-player-id], .corridor-seat[data-player-id]');
  if (!seat) return;
  if (state.status === 'playing' && !event.target.closest('.avatar, .opponent-identity strong, .pandemic-player-info strong, .pandemic-hand-identity strong, .ct-seats strong, .corridor-seat strong')) return;
  openRoomPlayer(seat.dataset.playerId);
});
document.addEventListener('change', async event => {
  if(event.target.name==='dd-word-deck' && state?.gameId==='dead-drop' && state.status==='lobby' && host()){
    const {value, checked} = event.target;
    if (!checked) return;
    try { await request('set-options',{wordDeck:value}); }
    catch(error){toast(error.message);render();}
    return;
  }
  if(event.target.id==='rewind-pack' && state?.gameId==='rewind'){
    event.target.disabled=true;
    try{await request('set-options',{pack:event.target.value});}
    catch(error){toast(error.message);render();}
    return;
  }
  if(event.target.id==='siege-world'){
    try{await request('siege-select-world',{id:event.target.value});}
    catch(error){toast(error.message);render();}
    return;
  }
  if(['pandemic-shared-hands','pandemic-private-hands'].includes(event.target.id)){
    await request('set-options',{...state.options,openHands:event.target.id==='pandemic-shared-hands'}).catch(error=>{toast(error.message);render();});
    return;
  }
  if(['option-public','option-private'].includes(event.target.id)) {
    const isPublic=event.target.id==='option-public'?event.target.checked:!event.target.checked;
    document.querySelector('#option-public').checked=isPublic;document.querySelector('#option-private').checked=!isPublic;
    try{await request('set-visibility',{isPublic});}catch(error){toast(error.message);render();}return;
  }
  if (['option-jokers','option-neighbors','option-everyone'].includes(event.target.id)) {
    const options={...state.options};if(event.target.id==='option-jokers')options.jokers=event.target.checked;else options.attackMode=event.target.id==='option-everyone'?(event.target.checked?'everyone':'neighbors'):(event.target.checked?'neighbors':'everyone');
    document.querySelector('#option-neighbors').checked=options.attackMode==='neighbors';document.querySelector('#option-everyone').checked=options.attackMode==='everyone';
    try {await request('set-options',options);}catch(error){toast(error.message);render();}return;
  }
  if (['avatar-photo-file','avatar-camera-file'].includes(event.target.id)) { const file=event.target.files?.[0]; if(file) await useAvatarFile(file); return; }

});
document.addEventListener('input', event => {
  const error = event.target.closest('form')?.querySelector('.form-error'); if (error) error.textContent = '';
  if (event.target.name === 'name' && event.target.closest('form')?.id !== 'profile-form') { savedName = event.target.value; sessionStorage.setItem('mikebox-name', savedName); }
  if (event.target.id === 'join-code') event.target.value = event.target.value.replace(/[^A-Za-z]/g, '').toUpperCase();
});
document.addEventListener('submit', async event => {
  if (!['host-form', 'join-form', 'profile-form','siege-create-form'].includes(event.target.id)) return;
  event.preventDefault();
  if (busy) return;
  busy = true;
  const submit = event.target.querySelector('button[type=submit]');
  submit.disabled = true;
  try {
    const form = new FormData(event.target);
    if(event.target.id==='siege-create-form'){
      const {id}=await request('siege-create-world',{name:form.get('worldName'),player:savedName||'Player'});
      if(state?.gameId==='siegefall'&&host())await request('siege-select-world',{id});
      modal.close();
      toast('World created.');
      return;
    }
    const enteredName = form.get('name').trim();
    if (event.target.id === 'profile-form') { await saveProfile(enteredName,savedAvatar); modal.close(); return; }
    savedName = enteredName;
    sessionStorage.setItem('mikebox-name', savedName);
    const listing=availableRooms.find(r=>r.code===String(form.get('code')).trim().toUpperCase());
    const spectator=!!listing&&(listing.status==='playing'||listing.players>=listing.maxPlayers);
    const response = await request(event.target.id === 'host-form' ? 'create-room' : 'join-room', { name: savedName || 'Player', avatar: savedAvatar, avatarImage: savedAvatarImage, code: form.get('code'), spectator });
    if(response.worldId)return enterSiegeWorld(response.worldId);
    persistProfile();
    session = { code: response.code, token: response.token, spectator: response.spectator };
    sessionStorage.setItem('mikebox-session', JSON.stringify(session));
    history.replaceState(null, '', `/?room=${response.code}`);
    modal.close();
  } catch (error) { const inline=event.target.querySelector('.form-error'); if(inline) inline.textContent=error.message; else toast(error.message); }
  finally { busy = false; submit.disabled = false; }
});
modal.addEventListener('close',stopAvatarCamera);
modal.addEventListener('cancel',event=>{stopAvatarCamera();if(state?.paused)event.preventDefault();});
modal.addEventListener('click', event => { if (event.target === modal&&!state?.paused) { const r = modal.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) modal.close(); } });
render();
