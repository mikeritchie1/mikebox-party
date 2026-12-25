window.createRoomVoice = function createRoomVoice(socket, { getAudioContext, notify, updateControls }) {
  const peers = new Map();
  let roomCode, ownId, localStream, localMeter, meterTimer, microphoneRequest;
  let microphoneOn = localStorage.getItem('mikebox-mic') !== 'off';
  let soundOn = localStorage.getItem('mikebox-sound') !== 'off';
  let microphoneError = false;

  function meter(stream) {
    try {
      const context = getAudioContext();
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      return { source, analyser, samples: new Float32Array(analyser.fftSize), lastSpeech: -Infinity };
    } catch { return null; }
  }

  function speaking(input, now) {
    if (!input || input.analyser.context.state !== 'running') return false;
    input.analyser.getFloatTimeDomainData(input.samples);
    const rms = Math.sqrt(input.samples.reduce((sum, sample) => sum + sample * sample, 0) / input.samples.length);
    if (rms > 0.025) input.lastSpeech = now;
    return now - input.lastSpeech < 320;
  }

  function updateIndicators() {
    const now = performance.now();
    const speakers = new Set();
    if (localStream && speaking(localMeter, now)) speakers.add(ownId);
    for (const peer of peers.values()) {
      if (peer.pc.connectionState === 'connected' && speaking(peer.meter, now)) speakers.add(peer.memberId);
    }
    for (const avatar of document.querySelectorAll('[data-voice-member]')) {
      avatar.classList.toggle('voice-speaking', speakers.has(avatar.dataset.voiceMember));
    }
  }

  function updateTracks() {
    const track = localStream?.getAudioTracks()[0] || null;
    for (const peer of peers.values()) peer.sender?.replaceTrack(track).catch(() => {});
  }

  function stopMicrophone() {
    microphoneRequest = null;
    localStream?.getTracks().forEach(track => track.stop());
    localStream = null;
    localMeter?.source.disconnect();
    localMeter = null;
    updateTracks();
    updateIndicators();
  }

  async function startMicrophone() {
    if (!roomCode || !microphoneOn || localStream || microphoneRequest || microphoneError) return;
    const attempt = {};
    microphoneRequest = attempt;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access needs HTTPS.');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (microphoneRequest !== attempt) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      localStream = stream;
      localMeter = meter(stream);
      stream.getAudioTracks()[0].addEventListener('ended', () => {
        if (localStream !== stream) return;
        microphoneError = true;
        stopMicrophone();
        updateControls();
      });
      updateTracks();
    } catch (error) {
      if (microphoneRequest !== attempt) return;
      microphoneError = true;
      notify(error.name === 'NotAllowedError' ? 'Microphone permission was declined. Check your browser permissions to try again.' :
        !window.isSecureContext ? 'Open the game over HTTPS to use your microphone.' : 'Microphone unavailable. Tap the mic to try again.');
    } finally {
      if (microphoneRequest === attempt) {
        microphoneRequest = null;
        updateControls();
      }
    }
  }

  function removePeer(id) {
    const peer = peers.get(id);
    peers.delete(id);
    peer.pc.close();
    peer.meter?.source.disconnect();
    if (peer.audio) {
      peer.audio.srcObject = null;
      peer.audio.remove();
    }
  }

  function send(peer, signal) {
    if (peers.get(peer.id) === peer && socket.connected) {
      socket.emit('voice-signal', { roomCode, to: peer.id, ...signal });
    }
  }

  function addPeer({ connectionId: id, memberId }) {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    const initiator = socket.id < id;
    const peer = { id, memberId, pc, initiator, candidates: [], signaling: Promise.resolve() };
    peers.set(id, peer);
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) send(peer, { candidate: candidate.toJSON() });
    };
    pc.ontrack = ({ track }) => {
      const stream = new MediaStream([track]);
      peer.meter?.source.disconnect();
      peer.meter = meter(stream);
      if (!peer.audio) {
        peer.audio = document.createElement('audio');
        peer.audio.autoplay = true;
        peer.audio.setAttribute('playsinline', '');
        document.body.append(peer.audio);
      }
      peer.audio.muted = !soundOn;
      peer.audio.srcObject = stream;
      peer.audio.play().catch(() => {});
    };
    if (initiator) {
      pc.onnegotiationneeded = async () => {
        try {
          await pc.setLocalDescription();
          send(peer, { description: pc.localDescription.toJSON() });
        } catch { /* A room change can close the connection while negotiating. */ }
      };
      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed' && !peer.retried) {
          peer.retried = true;
          pc.restartIce();
        }
      };
      peer.sender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
      updateTracks();
    }
  }

  socket.on('voice-signal', ({ roomCode: code, from, description, candidate }) => {
    const peer = peers.get(from);
    if (code !== roomCode || !peer) return;
    peer.signaling = peer.signaling.then(async () => {
      const { pc } = peer;
      if (pc.signalingState === 'closed') return;
      if (description) {
        if (description.type !== (peer.initiator ? 'answer' : 'offer')) return;
        await pc.setRemoteDescription(description);
        for (const queued of peer.candidates.splice(0)) await pc.addIceCandidate(queued).catch(() => {});
        if (description.type === 'offer') {
          const audio = pc.getTransceivers()[0];
          if (audio) audio.direction = 'sendrecv';
          peer.sender = audio?.sender;
          await peer.sender?.replaceTrack(localStream?.getAudioTracks()[0] || null);
          await pc.setLocalDescription();
          send(peer, { description: pc.localDescription.toJSON() });
        }
      } else if (candidate) {
        if (pc.remoteDescription) await pc.addIceCandidate(candidate);
        else if (peer.candidates.length < 64) peer.candidates.push(candidate);
      }
    }).catch(() => {});
  });

  function sync(state) {
    const nextRoom = socket.connected && window.RTCPeerConnection && state?.selfMemberId ? state.code : null;
    if (nextRoom !== roomCode) {
      peers.forEach((_, id) => removePeer(id));
      clearInterval(meterTimer);
      stopMicrophone();
      microphoneError = false;
      roomCode = nextRoom;
      if (roomCode) meterTimer = setInterval(updateIndicators, 100);
    }
    if (!roomCode) return;
    ownId = state.selfMemberId;
    const roster = state.voicePeers || [];
    for (const id of peers.keys()) if (!roster.some(entry => entry.connectionId === id)) removePeer(id);
    for (const entry of roster) if (!peers.has(entry.connectionId)) addPeer(entry);
    startMicrophone();
    updateIndicators();
  }

  socket.on('disconnect', () => sync(null));
  document.addEventListener('click', () => {
    if (soundOn) for (const peer of peers.values()) peer.audio?.play().catch(() => {});
  }, true);

  return {
    sync,
    get soundOn() { return soundOn; },
    get microphoneOn() { return microphoneOn && !microphoneError; },
    toggleSound() {
      soundOn = !soundOn;
      localStorage.setItem('mikebox-sound', soundOn ? 'on' : 'off');
      for (const peer of peers.values()) {
        if (!peer.audio) continue;
        peer.audio.muted = !soundOn;
        if (soundOn) peer.audio.play().catch(() => {});
      }
      updateControls();
    },
    toggleMicrophone() {
      microphoneOn = microphoneError || !microphoneOn;
      microphoneError = false;
      localStorage.setItem('mikebox-mic', microphoneOn ? 'on' : 'off');
      if (microphoneOn) startMicrophone();
      else stopMicrophone();
      updateControls();
    },
  };
};
