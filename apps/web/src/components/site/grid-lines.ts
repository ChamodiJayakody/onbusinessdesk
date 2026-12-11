/**
 * The faint grid on the white cards of the pages outside a business: 44px like the page
 * background, pinned to the window (bg-fixed) and moved to (22, 22), so each card line continues
 * the background's grid lines. A plain module so server and client components can share it.
 */
export const CARD_GRID =
  "bg-[linear-gradient(to_right,rgb(23_24_28/0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgb(23_24_28/0.05)_1px,transparent_1px)] bg-[size:44px_44px] bg-fixed bg-[position:22px_22px]";
