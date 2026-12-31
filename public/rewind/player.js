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
    if (tracks.length) draw(button);
    else picker.click();
  };
  deck.append(button);
}

const saveButton = document.querySelector('#save');
const forgetButton = document.querySelector('#forget');
const storageStatus = document.querySelector('#storage-status');

function useTracks(files) {
  stop('Ready to play');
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
deck.inert = true;
updateLibrary('get').finally(() => { deck.inert = false; });
stopButton.onclick = () => stop('Ready to play');
window.addEventListener('pagehide', () => stop('Ready to play'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop('Ready to play');
});
if ('mediaSession' in navigator && 'MediaMetadata' in window) {
  navigator.mediaSession.metadata = new MediaMetadata({ title: 'Mystery record', artist: 'Rewind' });
}
