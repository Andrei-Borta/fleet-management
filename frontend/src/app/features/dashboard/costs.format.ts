const moneyFormat = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatRon(value: number): string {
  return `${moneyFormat.format(value)} RON`;
}
