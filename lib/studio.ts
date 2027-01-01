/**
 * @seam studio
 * Purpose: Apply local clock, scene and generation eligibility rules
 * Inputs: Decimal hours, scene indexes, scene count, random fraction, status flags and cents
 * Outputs: Lighting label, clock text, scene index and submission eligibility
 * Steps:
 *  1. Map the dial to a local light preset
 *  2. Round and format wall clock minutes
 *  3. Exclude recent scenes before random selection
 *  4. Validate every explicit submission requirement
 * Promises:
 *  P-studio-1: Select the matching lighting preset.
 *  P-studio-2: Display the rounded and wrapped hour and minute.
 *  P-studio-3: Prefer a scene outside recent history.
 *  P-studio-4: Require confirmed eligible and affordable generation.
 */

export function lightFor(hour: number): string {
  // Step 1: Map the dial to a local light preset
  // Step 2: Round and format wall clock minutes
  // Step 3: Exclude recent scenes before random selection
  // Step 4: Validate every explicit submission requirement
  const wrapped = hour % 24;
  const local = wrapped < 0 ? wrapped + 24 : wrapped;
  if (local >= 6 && local < 17) return "Daylight";
  if (local >= 17 && local < 20) return "Sunset";
  if (local >= 20 && local < 22) return "Twilight";
  return "Moonlight";
}

export function clockText(hour: number): string {
  // Step 1: Map the dial to a local light preset
  // Step 2: Round and format wall clock minutes
  // Step 3: Exclude recent scenes before random selection
  // Step 4: Validate every explicit submission requirement
  const raw = Number.isFinite(hour) ? (hour % 24) * 60 : 0;
  // Half-minute values can land just below the tie after conversion from hours.
  const rounded = Math.round(raw + Math.abs(raw) * Number.EPSILON);
  const minutes = (rounded + 1440) % 1440;
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return hh + ":" + mm;
}

export function chooseScene(current: number, recent: number[], count: number, random: number): number {
  // Step 1: Map the dial to a local light preset
  // Step 2: Round and format wall clock minutes
  // Step 3: Exclude recent scenes before random selection
  // Step 4: Validate every explicit submission requirement
  if (!Number.isSafeInteger(count) || count <= 0) return -1;
  if (count === 1) return 0;
  const avoid = new Set<number>();
  for (const scene of [current, ...recent.slice(0, 3)]) {
    if (avoid.size === count - 1) break;
    if (Number.isInteger(scene) && scene >= 0 && scene < count) avoid.add(scene);
  }
  const size = count - avoid.size;
  const bucket = Number.isFinite(random) ? Math.floor(random * size) : 0;
  let choice = Math.max(0, Math.min(bucket, size - 1));
  for (const excluded of Array.from(avoid).sort((a, b) => a - b)) {
    if (excluded <= choice) choice++;
  }
  return choice;
}

export function maySubmit(hasPhoto: boolean, confirmed: boolean, enabled: boolean, pending: boolean, available: number, price: number): boolean {
  // Step 1: Map the dial to a local light preset
  // Step 2: Round and format wall clock minutes
  // Step 3: Exclude recent scenes before random selection
  // Step 4: Validate every explicit submission requirement
  return hasPhoto === true && confirmed === true && enabled === true && pending === false
    && Number.isSafeInteger(available) && Number.isSafeInteger(price)
    && price > 0 && available >= price;
}
