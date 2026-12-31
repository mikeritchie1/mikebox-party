const deck = document.querySelector('section');
const statusLine = document.querySelector('output');
const meter = document.querySelector('.meter div');
const stopButton = document.querySelector('#stop');
const picker = document.querySelector('input');
const demos = ['1.mp3', '2.mp3', '3.mp3'];
let tracks = demos;
let lastTrack;
let active;

function stop(message) {
  if (active) {
    const { audio, url, button, frame } = active;
    active = null;
    cancelAnimationFrame(frame);
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    if (url) URL.revokeObjectURL(url);
    button.setAttribute('aria-pressed', 'false');
  }
  meter.style.width = '0';
  stopButton.hidden = true;
  statusLine.textContent = message;
}

function draw(button) {
  stop('Loading…');
  const pool = tracks.length > 1 ? tracks.filter(track => track !== lastTrack) : tracks;
  const track = pool[Math.floor(Math.random() * pool.length)];
  const url = track instanceof File ? URL.createObjectURL(track) : null;
  const audio = new Audio();
  const clip = active = { audio, url, button };
  button.setAttribute('aria-pressed', 'true');
  stopButton.hidden = false;

  function failed() {
    if (active !== clip) return;
    tracks = tracks.filter(item => item !== track);
    if (!tracks.length) saveButton.hidden = true;
    document.querySelector('strong').textContent = sourceLabel();
    stop(tracks.length ? 'Unsupported file skipped. Pick again.' : 'Choose playable audio or video files.');
  }

  audio.onerror = failed;
  audio.onended = () => {
    if (active === clip) stop('Pick another record');
  };
  audio.onloadedmetadata = () => {
    if (active !== clip) return;
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return failed();
    const length = Math.min(12, audio.duration * 0.8);
    const start = Math.random() * (audio.duration - length);
    audio.currentTime = start;
    function update() {
      if (active !== clip) return;
      const elapsed = Math.max(0, audio.currentTime - start);
      if (elapsed >= length) return stop('Pick another record');
      meter.style.width = (elapsed / length * 100) + '%';
      clip.frame = requestAnimationFrame(update);
    }
    audio.play().then(() => {
      if (active !== clip) return;
      lastTrack = track;
      statusLine.textContent = 'Playing record ' + button.textContent;
      update();
    }).catch(error => {
      if (active !== clip) return;
      if (error.name === 'NotAllowedError') stop('Allow audio and try again.');
      else failed();
    });
  };
  audio.src = url || track;
  audio.load();
}

function sourceLabel() {
  const kind = typeof tracks[0] === 'string' ? 'demo instrumental' : 'local file';
  return tracks.length + ' ' + kind + (tracks.length === 1 ? '' : 's');
}

for (let n = 1; n <= 5; n++) {
  const button = document.createElement('button');
  button.innerHTML = '<span>0' + n + '</span>';
  button.setAttribute('aria-label', 'Play mystery record ' + n);
  button.setAttribute('aria-pressed', 'false');
  button.onclick = () => {
    if (source.value === 'custom') playVideo(n);
    else if (tracks.length) draw(button);
    else picker.click();
  };
  deck.append(button);
}

const saveButton = document.querySelector('#save');
const forgetButton = document.querySelector('#forget');
const storageStatus = document.querySelector('#storage-status');

function useTracks(files) {
  if (source.value === 'local') stop('Ready to play');
  tracks = files;
  lastTrack = null;
  document.querySelector('strong').textContent = sourceLabel();
}

picker.onchange = () => {
  if (!picker.files.length) return;
  useTracks(Array.from(picker.files));
  picker.value = '';
  saveButton.hidden = false;
  storageStatus.textContent = '';
};

// Store the selection as one atomic playlist, scoped to this browser.
function playlist(operation, files) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('rewind', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('music');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('music', operation === 'get' ? 'readonly' : 'readwrite');
        const store = tx.objectStore('music');
        const request = operation === 'put' ? store.put(files, 'deck') : store[operation]('deck');
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

async function updateLibrary(operation) {
  picker.disabled = saveButton.disabled = forgetButton.disabled = true;
  try {
    const saved = await playlist(operation, tracks);
    if (operation === 'get' && saved?.length) useTracks(saved);
    if (operation === 'delete' && saveButton.hidden) useTracks(demos);
    const hasSaved = operation === 'put' || Boolean(saved?.length);
    forgetButton.hidden = !hasSaved;
    saveButton.textContent = hasSaved ? 'Replace saved files' : 'Save on this device';
    if (operation === 'put') saveButton.hidden = true;
    storageStatus.textContent = hasSaved ? 'Saved in this browser' : '';
  } catch {
    storageStatus.textContent = operation === 'delete'
      ? 'Could not remove saved files.'
      : 'Browser storage unavailable. You can still play selected files.';
  } finally {
    picker.disabled = saveButton.disabled = forgetButton.disabled = false;
  }
}
saveButton.onclick = () => updateLibrary('put');
forgetButton.onclick = () => updateLibrary('delete');

stopButton.onclick = () => stop('Ready to play');
window.addEventListener('pagehide', () => stop('Ready to play'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && active) stop('Ready to play');
});
if ('mediaSession' in navigator && 'MediaMetadata' in window) {
  navigator.mediaSession.metadata = new MediaMetadata({ title: 'Mystery record', artist: 'Hitster' });
}

const setup = document.querySelector('#setup');
const watch = document.querySelector('#watch');
const screenBox = document.querySelector('#screen');
const configure = document.querySelector('#configure');
const source = document.querySelector('#source');
const answer = document.querySelector('#answer');
const playerButtons = Array.from(deck.children);
let records = [];
let libraryReady = false;
const problem = document.querySelector('#problem');
const storageKey = 'rewind-youtube';

let videos = [];

function seconds(value) {
  if (!/^\d+(:[0-5]?\d){0,2}$/.test(value)) return NaN;
  return value.split(':').reduce((time, part) => time * 60 + Number(part), 0);
}

function videoClip(link, from, to) {
  const url = new URL(link);
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const parts = url.pathname.split('/');
  let id;
  if (host === 'youtu.be') id = parts[1];
  if (host === 'youtube.com') {
    if (parts[1] === 'watch') id = url.searchParams.get('v');
    if (['shorts','embed','live'].includes(parts[1])) id = parts[2];
  }
  if (!/^https?:$/.test(url.protocol) || !/^[\w-]{11}$/.test(id || '')) throw Error();
  const params = url.searchParams;
  const offset = params.get('start') || params.get('t') || '0';
  const units = offset.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  const start = from ? seconds(from) : units
    ? Number(units[1] || 0)*3600 + Number(units[2] || 0)*60 + Number(units[3] || 0)
    : seconds(offset);
  const until = to || params.get('end');
  const end = until ? seconds(until) : start + 12;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end <= start) throw Error();
  return {id,start,end};
}

function setMode(mode) {
  source.value = mode;
  const external = mode === 'youtube' || mode === 'spotify';
  document.body.classList.toggle('local', mode === 'local');
  answer.hidden = true;
  answer.open = false;
  configure.hidden = mode !== 'custom';
  configure.textContent = videos.some(Boolean) ? 'Edit YouTube clips' : 'Set up YouTube';
  deck.inert = mode === 'local' && !libraryReady;
  if (external) {
    stop(records.length ? 'Open a record in ' + source.selectedOptions[0].text : 'Loading records...');
    deck.replaceChildren(...records.map((record, index) => {
      const link = document.createElement('a');
      link.href = mode === 'spotify' ? record.spotifyUrl : record.youtubeUrl + '&t=' + record.startTime + 's';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label', 'Open record ' + (index+1) + ' in ' + source.selectedOptions[0].text);
      link.append(playerButtons[index].firstElementChild.cloneNode(true));
      link.onclick = () => {
        answer.open = false;
        answer.hidden = false;
        answer.querySelector('p').textContent = [record.title, record.artist, record.year].join(' · ');
        statusLine.textContent = 'Record 0' + (index+1) + (mode === 'youtube'
          ? ' · Pause at ' + timestamp(record.startTime + record.duration)
          : ' · Seek to ' + timestamp(record.startTime) + ' in Spotify');
      };
      return link;
    }));
    return;
  }
  deck.replaceChildren(...playerButtons);
  stop(mode === 'custom' ? 'YouTube · ' + videos.filter(Boolean).length + ' of 5 linked' : 'Ready to play');
}

function timestamp(value) {
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
}

function persistMode() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({videos, mode:source.value}));
  } catch {
    statusLine.textContent = 'Settings apply to this session only.';
  }
}

const rows = Array.from(deck.children, (_, index) => {
  const row = document.createElement('div');
  row.textContent = '0' + (index + 1);
  document.querySelector('#rows').append(row);
  return ['YouTube URL','Start','End'].map(name => {
    const field = document.createElement('input');
    field.placeholder = name;
    field.setAttribute('aria-label', 'Record ' + (index + 1) + ' ' + name);
    field.inputMode = name === 'YouTube URL' ? 'url' : 'text';
    row.append(field);
    return field;
  });
});

function editVideos(index = 0) {
  if (active) stop('Ready to play');
  problem.textContent = '';
  rows.forEach(([link, start, end], i) => {
    const clip = videos[i];
    link.value = clip ? 'https://youtu.be/' + clip.id : '';
    start.value = clip?.start ?? '';
    end.value = clip?.end ?? '';
  });
  setup.showModal();
  rows[index][0].focus();
}

configure.onclick = () => editVideos();
source.onchange = () => { setMode(source.value); persistMode(); };
document.querySelector('#cancel').onclick = () => setup.close();
setup.querySelector('form').onsubmit = event => {
  event.preventDefault();
  const clips = [];
  for (const [i, row] of rows.entries()) {
    const values = row.map(field => field.value.trim());
    try {
      clips.push(values[0] ? videoClip(...values) : null);
    } catch {
      problem.textContent = 'Check record ' + (i+1) + '. Use a YouTube video link and an end time after the start.';
      row[0].focus();
      return;
    }
  }
  if (!clips.some(Boolean)) {
    problem.textContent = 'Add at least one YouTube link.';
    return;
  }
  videos = clips;
  setup.close();
  setMode('custom');
  persistMode();
};

function playVideo(n) {
  const clip = videos[n-1];
  if (!clip) return editVideos(n-1);
  const frame = document.createElement('iframe');
  frame.title = 'YouTube record ' + n;
  frame.allow = 'autoplay; encrypted-media; fullscreen';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  const params = new URLSearchParams({start:clip.start, end:clip.end, autoplay:1, playsinline:1});
  frame.src = 'https://www.youtube.com/embed/' + clip.id + '?' + params;
  document.querySelector('#now').textContent = 'Record 0' + n;
  screenBox.replaceChildren(frame);
  watch.showModal();
}

document.querySelector('#close-video').onclick = () => watch.close();
watch.onclose = () => screenBox.replaceChildren();
window.addEventListener('pagehide', () => {
  if (watch.open) watch.close();
  screenBox.replaceChildren();
});

let initialMode = 'youtube';
try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (Array.isArray(saved?.videos)) {
    videos = saved.videos.slice(0, 5).map(clip => clip &&
      videoClip('https://youtu.be/' + clip.id, String(clip.start), String(clip.end)));
    if (['youtube','spotify','local','custom'].includes(saved.mode)) initialMode = saved.mode;
  }
} catch { /* Use the default records if storage is unavailable. */ }

setMode(initialMode);
updateLibrary('get').finally(() => {
  libraryReady = true;
  deck.inert = false;
});
fetch('records.json').then(response => {
  if (!response.ok) throw Error();
  return response.json();
}).then(data => {
  records = data.slice();
  for (let i = records.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [records[i], records[j]] = [records[j], records[i]];
  }
  records = records.slice(0, playerButtons.length);
  if (['youtube','spotify'].includes(source.value)) setMode(source.value);
}).catch(() => {
  if (['youtube','spotify'].includes(source.value)) statusLine.textContent = 'Reload to retry loading records.';
});
