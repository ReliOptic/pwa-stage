export interface FidelityDifference {
  key: string;
  reference: unknown;
  candidate: unknown;
  kind: 'exact' | 'near';
}
export function compare(reference: unknown, candidate: unknown): FidelityDifference[];
