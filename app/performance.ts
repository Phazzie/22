// Chromium rounds deviceMemory down to broad buckets. Android sometimes
// withholds the model and RAM, so prefer a light preview in that case.
const memory = (navigator as Navigator & {deviceMemory?: number}).deviceMemory
export const lightDevice = (typeof memory === 'number' && memory <= 4) ||
  (/Android/i.test(navigator.userAgent) && !memory) ||
  /moto[\s_()-]*g[\s_()-]*play/i.test(navigator.userAgent)
