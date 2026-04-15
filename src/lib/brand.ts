import brand from "../../brand/brand.json";

export type Brand = typeof brand;

export function getBrand(): Brand {
  return brand;
}

export const BRAND = brand;
