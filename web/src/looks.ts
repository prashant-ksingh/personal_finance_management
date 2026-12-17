import type { pickOf } from './profile'

/** Names and a short line for each look (owner 2026-12-17). 'dark' is shown as Black. */
export const LOOK_LABEL: Record<ReturnType<typeof pickOf>, { name: string; sub: string; swatch: [string, string] }> = {
  device: { name: 'Same as this device', sub: 'Peach by day, Plum when the device is dark', swatch: ['#fbf2ea', '#241828'] },
  peach: { name: 'Peach', sub: 'Warm and light', swatch: ['#fbf2ea', '#b04a24'] },
  light: { name: 'Light', sub: 'Grey and blue', swatch: ['#eef1f5', '#1f5fd6'] },
  plum: { name: 'Plum', sub: 'Warm and dark', swatch: ['#241828', '#ffb08c'] },
  dark: { name: 'Black', sub: 'The default: darkest, saves battery', swatch: ['#000000', '#8ab4ff'] },
}
