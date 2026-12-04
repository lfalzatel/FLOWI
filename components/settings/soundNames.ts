// Nombre bonito de cada sonido (Configuración → Notificaciones y Sonidos)
export function getSoundName(val: string) {
    const dict: Record<string, string> = {
      'mario_1up': '🍄 Mario Bros 1-UP',
      'mario_coin': '🪙 Mario Bros Coin',
      'mario_jump': '🍄 Mario Bros Jump',
      'mario_pipe': '🍄 Mario Bros Pipe',
      'synth': '🎵 Arpegio / Acorde Sintetizado',
      'bass': '🔊 Bajo Ciberpunk',
      'bell': '🔔 Campanada Clásica',
      'soft': '🔔 Campanada Suave',
      'rover': '🚀 Rover Landing',
      'pop': '🍿 Pop / Burbuja (Estilo iOS)',
      'click': '⚡ Click Digital',
      'chime': '🎵 Campana Armónica',
      'haptic': '📳 Toque Háptico',
      'arcade': '✨ Chime Brillos',
      'crystal': '🔮 Cristalino Pentatónico',
      'marimba': '🪵 Marimba Acústica',
      'synth_laser': '⚡ Neón Ciberpunk',
      'synth_dissolve': '🌌 Disolución Armónica',
      'boomstick': '💣 Boomstick Ciberpunk',
      'notification.mp3': '🫧 Suave (Burbuja)',
      'notification-sound.mp3': '🔔 Clásico (Campana)',
      'silent': '🔇 Silencioso'
    };
    return dict[val] || val;
}
