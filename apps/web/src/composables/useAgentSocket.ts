import { io, Socket } from 'socket.io-client';
import { ref, onUnmounted } from 'vue';

let socket: Socket | null = null;

export function useAgentSocket() {
  const connected = ref(false);

  if (!socket) {
    socket = io(window.location.origin, { transports: ['websocket', 'polling'] });
    socket.on('connect', () => { connected.value = true; });
    socket.on('disconnect', () => { connected.value = false; });
  }

  onUnmounted(() => {
    // Don't disconnect - reuse the global socket instance
  });

  return { socket, connected };
}
