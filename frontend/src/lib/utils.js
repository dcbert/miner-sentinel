import { clsx } from "clsx";
import { twMerge } from "tailwind-merge"

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

/** Makes the hit area of a text link 44 px high on phones, without changing its look. */
export const touchTarget = 'relative max-sm:after:absolute max-sm:after:-inset-x-2 max-sm:after:-inset-y-3.5'
