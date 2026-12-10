// Session-wide record of avatar sources that already painted once.
// Used to skip the placeholder on remount so avatars never blink on tab switches.
export const loadedAvatarSrcs = new Set<string>();
export const isRenderableSrc = (s: string) => /^(https?:|blob:|data:|\/)/i.test(s);
