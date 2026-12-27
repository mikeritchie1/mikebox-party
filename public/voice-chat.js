window.createRoomVoice = function createRoomVoice(socket, { getAudioContext, notify, updateControls, updateVideoPanel }) {
  const peers = new Map();
  const mutedMembers = new Set();
  const cameraViews = new Map();
  let roomCode, ownId, localStream, localMeter, meterTimer, microphoneRequest;
  let cameraStream, cameraRequest;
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
    const avatars = document.querySelectorAll('[data-voice-member]');
    for (const avatar of avatars) {
      avatar.classList.toggle('voice-speaking', speakers.has(avatar.dataset.voiceMember));
    }
    if (cameraStream || cameraViews.size || [...peers.values()].some(peer => peer.cameraOn)) updateAvatarVideos(avatars);
    updateVideoPanel?.([...peers.values()].map(peer => ({
      id: peer.memberId,
      speaking: speakers.has(peer.memberId) && !mutedMembers.has(peer.memberId),
      stream: peer.cameraOn && peer.pc.connectionState === 'connected' ? peer.videoStream : null,
    })), now);
  }

  function updateAvatarVideos(avatars) {
    const streams = new Map();
    if (cameraStream) streams.set(ownId, cameraStream);
    for (const peer of peers.values()) {
      if (peer.cameraOn && peer.pc.connectionState === 'connected' && peer.videoStream) {
        streams.set(peer.memberId, peer.videoStream);
      }
    }

    // Reuse playing elements when a game redraws a roster or shows a second avatar for a player.
    const used = new Map();
    for (const avatar of avatars) {
      const id = avatar.dataset.voiceMember;
      const stream = streams.get(id);
      if (!stream || avatar.closest('[inert],dialog:not([open])')) continue;
      const face = avatar.querySelector('.profile-avatar') || avatar;
      const index = used.get(id) || 0;
      used.set(id, index + 1);
      if (!cameraViews.has(id)) cameraViews.set(id, []);
      const views = cameraViews.get(id);
      if (!views[index]) {
        const video = document.createElement('video');
        video.className = 'avatar-video';
        video.setAttribute('aria-hidden', 'true');
        video.autoplay = video.muted = video.playsInline = true;
        video.toggleAttribute('data-local-camera', id === ownId);
        video.addEventListener('loadeddata', () => video.toggleAttribute('data-playing', video.videoWidth > 0));
        video.addEventListener('playing', () => video.toggleAttribute('data-playing', video.videoWidth > 0));
        views[index] = video;
      }
      const video = views[index];
      if (video.srcObject !== stream) {
        video.removeAttribute('data-playing');
        video.srcObject = stream;
      }
      if (video.parentElement !== face) face.append(video);
      if (video.paused && face.getClientRects().length) video.play().catch(() => {});
    }
    for (const [id, views] of cameraViews) {
      for (const video of views.splice(used.get(id) || 0)) {
        video.srcObject = null;
        video.remove();
      }
      if (!views.length) cameraViews.delete(id);
    }
  }

  function announceCamera(peer) {
    if (peer.cameraChannel?.readyState !== 'open') return;
    const track = peer.videoSender?.track;
    const enabled = track?.readyState === 'live' && track === cameraStream?.getVideoTracks()[0];
    if (enabled === peer.announcedCamera) return;
    peer.cameraChannel.send(enabled ? 'on' : 'off');
    peer.announcedCamera = enabled;
  }

  function updateCameraTrack(peer) {
    announceCamera(peer);
    return peer.videoSender?.replaceTrack(cameraStream?.getVideoTracks()[0] || null)
      .then(() => announceCamera(peer), () => announceCamera(peer));
  }

  function bindCameraChannel(peer, channel) {
    if (channel.label !== 'avatar-camera' || peer.cameraChannel) return;
    // Share camera availability directly so receivers can restore the avatar as soon as capture stops.
    peer.cameraChannel = channel;
    channel.onopen = () => announceCamera(peer);
    channel.onmessage = ({ data }) => {
      if (data !== 'on' && data !== 'off') return;
      peer.cameraOn = data === 'on';
      updateIndicators();
    };
    channel.onclose = () => {
      peer.cameraOn = false;
      updateIndicators();
    };
    announceCamera(peer);
  }

  function stopCamera() {
    cameraRequest = null;
    cameraStream?.getTracks().forEach(track => track.stop());
    cameraStream = null;
    for (const peer of peers.values()) updateCameraTrack(peer);
    updateIndicators();
  }

  async function startCamera() {
    const attempt = {};
    cameraRequest = attempt;
    updateControls();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires HTTPS.');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 320, max: 480 }, height: { ideal: 240, max: 360 }, frameRate: { ideal: 12, max: 15 } },
        audio: false,
      });
      if (cameraRequest !== attempt) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const track = stream.getVideoTracks()[0];
      if (track?.readyState !== 'live') {
        stream.getTracks().forEach(item => item.stop());
        throw new Error('Camera track unavailable.');
      }
      cameraStream = stream;
      track.addEventListener('ended', () => {
        if (cameraStream !== stream) return;
        stopCamera();
        updateControls();
      });
      for (const peer of peers.values()) updateCameraTrack(peer);
      updateIndicators();
    } catch (error) {
      if (cameraRequest !== attempt) return;
      notify(error.name === 'NotAllowedError' ? 'Camera permission was declined. Check your browser permissions to try again.' :
        !window.isSecureContext ? 'Open the game over HTTPS to use your camera.' : 'Camera unavailable. Tap Camera to try again.');
    } finally {
      if (cameraRequest === attempt) {
        cameraRequest = null;
        updateControls();
      }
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
    pc.ondatachannel = ({ channel }) => bindCameraChannel(peer, channel);
    pc.ontrack = ({ track }) => {
      const stream = new MediaStream([track]);
      if (track.kind === 'video') {
        peer.videoStream = stream;
        track.addEventListener('ended', () => {
          if (peer.videoStream === stream) peer.videoStream = null;
          updateIndicators();
        });
        updateIndicators();
        return;
      }
      peer.meter?.source.disconnect();
      peer.meter = meter(stream);
      if (!peer.audio) {
        peer.audio = document.createElement('audio');
        peer.audio.autoplay = true;
        peer.audio.setAttribute('playsinline', '');
        document.body.append(peer.audio);
      }
      peer.audio.muted = !soundOn || mutedMembers.has(peer.memberId);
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
      // Either participant can toggle a video track later without sending another offer.
      peer.videoSender = pc.addTransceiver('video', { direction: 'sendrecv' }).sender;
      bindCameraChannel(peer, pc.createDataChannel('avatar-camera'));
      updateTracks();
      updateCameraTrack(peer);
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
          const transceivers = pc.getTransceivers();
          const audio = transceivers.find(t => t.receiver.track.kind === 'audio');
          const video = transceivers.find(t => t.receiver.track.kind === 'video');
          if (audio) audio.direction = 'sendrecv';
          if (video) video.direction = 'sendrecv';
          peer.sender = audio?.sender;
          peer.videoSender = video?.sender;
          await peer.sender?.replaceTrack(localStream?.getAudioTracks()[0] || null);
          await updateCameraTrack(peer);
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
      const hadCamera = cameraStream || cameraRequest;
      peers.forEach((_, id) => removePeer(id));
      clearInterval(meterTimer);
      stopMicrophone();
      stopCamera();
      microphoneError = false;
      roomCode = nextRoom;
      if (roomCode) meterTimer = setInterval(updateIndicators, 100);
      if (hadCamera) updateControls();
    }
    if (!roomCode) return;
    ownId = state.selfMemberId;
    const roster = state.voicePeers || [];
    for (const id of peers.keys()) if (!roster.some(entry => entry.connectionId === id)) removePeer(id);
    for (const entry of roster) if (!peers.has(entry.connectionId)) addPeer(entry);
    startMicrophone();
    updateIndicators();
  }

  socket.on('disconnect', () => {
    sync(null);
    updateControls();
  });
  window.addEventListener('pagehide', () => {
    if (!cameraStream && !cameraRequest) return;
    stopCamera();
    updateControls();
  });
  document.addEventListener('click', () => {
    if (soundOn) for (const peer of peers.values()) peer.audio?.play().catch(() => {});
  }, true);

  return {
    sync,
    get soundOn() { return soundOn; },
    get microphoneOn() { return microphoneOn && !microphoneError; },
    get cameraOn() { return Boolean(cameraStream); },
    get cameraPending() { return Boolean(cameraRequest); },
    isMuted: id => mutedMembers.has(id),
    toggleMute(id) {
      const muted = !mutedMembers.has(id);
      if (muted) mutedMembers.add(id);
      else mutedMembers.delete(id);
      for (const peer of peers.values()) {
        if (peer.memberId === id && peer.audio) peer.audio.muted = !soundOn || muted;
      }
      return muted;
    },
    toggleSound() {
      soundOn = !soundOn;
      localStorage.setItem('mikebox-sound', soundOn ? 'on' : 'off');
      for (const peer of peers.values()) {
        if (!peer.audio) continue;
        peer.audio.muted = !soundOn || mutedMembers.has(peer.memberId);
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
    toggleCamera() {
      if (!roomCode) return;
      if (cameraStream || cameraRequest) {
        stopCamera();
        updateControls();
      } else startCamera();
    },
  };
};
