import { getIO } from '../socket/io';

export function emitEvent(event: string, data: unknown): void {
  const io = getIO();
  io?.emit(event, data);
}
