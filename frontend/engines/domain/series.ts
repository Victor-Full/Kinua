type Sample = { timestamp_ms: number };

/** Índice da amostra mais próxima do instante. */
export function closestSample(samples: Sample[], time: number): number {
  let closest = 0;
  samples.forEach((sample, index) => {
    if (
      Math.abs(sample.timestamp_ms - time) <
      Math.abs(samples[closest].timestamp_ms - time)
    )
      closest = index;
  });
  return closest;
}

/** A mesma medida do outro lado do corpo, quando ela tem lado. */
export function oppositeKey(key: string): string | null {
  if (key.startsWith("left_")) return key.replace("left_", "right_");
  if (key.startsWith("right_")) return key.replace("right_", "left_");
  return null;
}

/** Menor e maior valor medidos; 0 a 1 quando não há nenhum. */
export function valueRange(values: (number | null)[]): [number, number] {
  const measured = values.filter((value) => value !== null);
  return measured.length
    ? [Math.min(...measured), Math.max(...measured)]
    : [0, 1];
}

/** Traço SVG que se interrompe nas lacunas: valor ausente não é interpolado. */
export function linePath(
  values: (number | null)[],
  x: (index: number) => number,
  y: (value: number) => number,
): string {
  let path = "";
  let command = "M";
  values.forEach((value, index) => {
    if (value === null) {
      command = "M";
      return;
    }
    path += `${command}${x(index)},${y(value)} `;
    command = "L";
  });
  return path;
}
