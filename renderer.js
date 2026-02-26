// Generar un ID simple y legible para el usuario (ej: 4215-98)
function generatePeerId() {
    return Math.floor(1000 + Math.random() * 9000) + '-' + Math.floor(10 + Math.random() * 90);
}

const myPeerId = generatePeerId();
let targetPeerId = null;

// UI Elements
const homeView = document.getElementById('home-view');
const remoteView = document.getElementById('remote-view');
const myPeerIdDisplay = document.getElementById('my-peer-id');
const targetIdInput = document.getElementById('target-id-input');
const connectBtn = document.getElementById('connect-btn');
const disconnectBtn = document.getElementById('disconnect-btn');
const remoteVideo = document.getElementById('remote-video');
const remoteHostId = document.getElementById('remote-host-id');
const statusIndicator = document.getElementById('connection-status');

myPeerIdDisplay.textContent = myPeerId;

// 1. Conexión al servidor de señalización (ajustarla aquí tras desplegar en Render)
// Ejemplo: 'https://tu-app-en-render.onrender.com'
const SIGNALING_SERVER_URL = 'https://remoto-signaling.onrender.com'; // <-- REEMPLAZAR ESTO LUEGO
const socket = io(SIGNALING_SERVER_URL);

// WebRTC State
let peerConnection;
let localStream;

// 2. Configuración de STUN y TURN
// Reemplazar con las credenciales obtenidas de Metered.ca u otro servicio TURN
const config = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        // Añade aquí tu servidor TURN:
        // {
        //     urls: "turn:xxx.metered.ca:80",
        //     username: "username",
        //     credential: "password"
        // }
    ]
};

socket.on('connect', () => {
    statusIndicator.textContent = 'Conectado al servidor';
    statusIndicator.classList.add('connected');

    // Registrar nuestro ID
    socket.emit('register', myPeerId);
});

socket.on('disconnect', () => {
    statusIndicator.textContent = 'Desconectado del servidor';
    statusIndicator.classList.remove('connected');
});

// 2. WebRTC Lógica Común
function createPeerConnection() {
    peerConnection = new RTCPeerConnection(config);

    peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
            socket.emit('webrtc-ice-candidate', {
                target: targetPeerId,
                candidate: event.candidate
            });
        }
    };

    peerConnection.ontrack = (event) => {
        // Recibimos el video de la otra PC
        remoteVideo.srcObject = event.streams[0];
    };

    peerConnection.onconnectionstatechange = () => {
        console.log('WebRTC Connection State:', peerConnection.connectionState);
        if (peerConnection.connectionState === 'disconnected' || peerConnection.connectionState === 'failed') {
            endSession();
        }
    };

    return peerConnection;
}

// 3. Flujo para el HOST (Quien comparte la pantalla)
async function startSharing() {
    try {
        const sourceId = await window.electronAPI.getDesktopSources();
        if (!sourceId) {
            console.error('No se encontró fuente de captura');
            return;
        }

        localStream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
                mandatory: {
                    chromeMediaSource: 'desktop',
                    chromeMediaSourceId: sourceId,
                    minWidth: 1280,
                    maxWidth: 1920,
                    minHeight: 720,
                    maxHeight: 1080
                }
            }
        });

        // Configurar WebRTC y agregar pistas
        createPeerConnection();
        localStream.getTracks().forEach(track => {
            peerConnection.addTrack(track, localStream);
        });

        // Responder a la oferta del cliente
        socket.on('webrtc-offer', async (data) => {
            targetPeerId = data.from; // Memorizar con quién nos conectamos
            await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));
            const answer = await peerConnection.createAnswer();
            await peerConnection.setLocalDescription(answer);

            socket.emit('webrtc-answer', {
                target: targetPeerId,
                from: myPeerId,
                answer: answer
            });
            console.log('Enviada respuesta WebRTC a', targetPeerId);
        });

        socket.on('webrtc-ice-candidate', async (data) => {
            if (data.candidate) {
                await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
            }
        });

        // Escuchar eventos de control y pasárselos a Electron main process
        socket.on('control-event', (data) => {
            if (data.type === 'mouse') {
                window.electronAPI.sendMouseEvent(data.payload);
            } else if (data.type === 'keyboard') {
                window.electronAPI.sendKeyboardEvent(data.payload);
            }
        });

    } catch (err) {
        console.error('Error al capturar la pantalla:', err);
    }
}

// Iniciar la espera para compartir automáticamente (El Host siempre está listo)
startSharing();

// 4. Flujo para el CLIENTE (Quien controla)
connectBtn.addEventListener('click', async () => {
    const idToConnect = targetIdInput.value.trim();
    if (!idToConnect) return;

    targetPeerId = idToConnect;

    createPeerConnection();

    // Explicitly add a video transceiver to ensure the offer explicitly requests video.
    peerConnection.addTransceiver('video', { direction: 'recvonly' });

    // Crear oferta
    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);

    socket.emit('webrtc-offer', {
        target: targetPeerId,
        from: myPeerId,
        offer: offer
    });

    // Cambiar vista
    homeView.classList.remove('active');
    remoteView.classList.add('active');
    remoteHostId.textContent = `Conectado a: ${targetPeerId}`;
    remoteVideo.focus(); // Focus the video so keyboard events work
});

socket.on('webrtc-answer', async (data) => {
    if (data.answer && peerConnection.signalingState !== 'stable') {
        await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
    }
});

// Manejo de eventos de ratón para el Cliente
function sendControlEvent(type, payload) {
    if (!targetPeerId) return;
    socket.emit('control-event', {
        target: targetPeerId,
        type: type,
        payload: payload
    });
}

// Calcula las coordenadas porcentuales del mouse sobre el video
function getRelativeMousePosition(e) {
    const rect = remoteVideo.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    return { x, y };
}

remoteVideo.addEventListener('mousemove', (e) => {
    const { x, y } = getRelativeMousePosition(e);
    // Para no saturar el websocket, podríamos hacer un throttle aquí, pero en red local está ok
    sendControlEvent('mouse', { action: 'move', x, y, button: e.button });
});

remoteVideo.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const { x, y } = getRelativeMousePosition(e);
    sendControlEvent('mouse', { action: 'down', x, y, button: e.button });
});

remoteVideo.addEventListener('mouseup', (e) => {
    e.preventDefault();
    const { x, y } = getRelativeMousePosition(e);
    sendControlEvent('mouse', { action: 'up', x, y, button: e.button });
});

remoteVideo.addEventListener('click', (e) => {
    e.preventDefault();
    const { x, y } = getRelativeMousePosition(e);
    sendControlEvent('mouse', { action: 'click', x, y, button: e.button });
});

remoteVideo.addEventListener('contextmenu', (e) => {
    e.preventDefault(); // Evitar menú del navegador
    const { x, y } = getRelativeMousePosition(e);
    sendControlEvent('mouse', { action: 'click', x, y, button: 2 });
});

// Manejo de teclado
remoteVideo.addEventListener('keydown', (e) => {
    e.preventDefault();
    sendControlEvent('keyboard', { action: 'down', keyId: e.key });
});

remoteVideo.addEventListener('keyup', (e) => {
    e.preventDefault();
    sendControlEvent('keyboard', { action: 'up', keyId: e.key });
});

// Desconectar
disconnectBtn.addEventListener('click', endSession);

function endSession() {
    if (peerConnection) {
        peerConnection.close();
        peerConnection = null;
    }
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
    }

    // Restaurar el Host para que pueda volver a ser host
    remoteVideo.srcObject = null;
    targetPeerId = null;
    remoteView.classList.remove('active');
    homeView.classList.add('active');

    // Reiniciar stream
    startSharing();
}
