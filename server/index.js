const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*", // Permitir conexiones locales del cliente Electron
    methods: ["GET", "POST"]
  }
});

io.on('connection', (socket) => {
  console.log('Un cliente se ha conectado:', socket.id);

  // El cliente informa su ID de conexión personalizada
  socket.on('register', (peerId) => {
    socket.join(peerId);
    console.log(`Cliente registrado con Peer ID: ${peerId} (Socket ID: ${socket.id})`);
  });

  // Reenviar mensaje de oferta WebRTC de Cliente a Host
  socket.on('webrtc-offer', (data) => {
    console.log(`Reenviando oferta de ${data.from} a ${data.target}`);
    socket.to(data.target).emit('webrtc-offer', data);
  });

  // Reenviar mensaje de respuesta WebRTC de Host a Cliente
  socket.on('webrtc-answer', (data) => {
    console.log(`Reenviando respuesta de ${data.from} a ${data.target}`);
    socket.to(data.target).emit('webrtc-answer', data);
  });

  // Reenviar candidatos ICE para establecer la conexión directa
  socket.on('webrtc-ice-candidate', (data) => {
    socket.to(data.target).emit('webrtc-ice-candidate', data);
  });

  // Reenviar eventos de control (ratón/teclado) a través de Socket.io (fallback si no usamos datachannel)
  socket.on('control-event', (data) => {
    // data.target es el peerId del host
    socket.to(data.target).emit('control-event', data);
  });

  socket.on('disconnect', () => {
    console.log('Cliente desconectado:', socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Servidor de señalización escuchando en el puerto ${PORT}`);
});
