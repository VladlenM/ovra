/** `ov_e38d289c…9e8f` → `ov_e38d••••••••9e8f`. Never shows the middle of a secret. */
export const maskKey = (key: string) => (key.length > 12 ? `${key.slice(0, 7)}••••••••${key.slice(-4)}` : '••••••••');
