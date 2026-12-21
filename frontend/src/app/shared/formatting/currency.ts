const randFormatter = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });

export function formatRand(cents: number): string {
  return randFormatter.format(cents / 100);
}
