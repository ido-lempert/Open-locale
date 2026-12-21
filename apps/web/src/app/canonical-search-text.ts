// Normalize a comparison copy only. Never store the result in the query or source data.
export const canonicalSearchText = (value: string): string => value.normalize('NFC').toLowerCase().normalize('NFC');
