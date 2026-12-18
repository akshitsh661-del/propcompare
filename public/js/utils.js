/**
 * Utility helpers: Indian currency formatting, XSS escaping,
 * and Smart Best-Value Scoring Engine.
 */

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatINR(amount) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatLakhs(amount) {
  const num = Number(amount) || 0;
  if (num >= 10000000) {
    return `₹${(num / 10000000).toFixed(2)} Cr`;
  }
  if (num >= 100000) {
    return `₹${(num / 100000).toFixed(2)} L`;
  }
  return formatINR(num);
}

/**
 * Computes a 0-100 Smart Value Score for every property in the current search results
 * and marks the #1 winner as `isBestValue = true`.
 *
 * Weights:
 *  - 45% Lowest Price per Sq. Ft. ratio within current results
 *  - 35% Maximum Amenities count (out of total available amenities)
 *  - 20% Larger Area (Sq. Ft.) within current results
 */
export function scoreProperties(properties, totalAvailableAmenities = 8) {
  if (!Array.isArray(properties) || properties.length === 0) {
    return [];
  }

  const ppsfList = properties.map((p) => p.price_per_sqft);
  const areaList = properties.map((p) => p.area_sqft);

  const minPpsf = Math.min(...ppsfList);
  const maxPpsf = Math.max(...ppsfList);
  const minArea = Math.min(...areaList);
  const maxArea = Math.max(...areaList);

  const scored = properties.map((prop) => {
    // Lower price-per-sq-ft => higher score
    const ppsfScore =
      maxPpsf === minPpsf
        ? 100
        : ((maxPpsf - prop.price_per_sqft) / (maxPpsf - minPpsf)) * 100;

    // More amenities => higher score
    const amenityScore = Math.min(
      100,
      ((prop.amenities?.length || 0) / Math.max(totalAvailableAmenities, 1)) * 100
    );

    // Larger area => higher score
    const areaScore =
      maxArea === minArea
        ? 100
        : ((prop.area_sqft - minArea) / (maxArea - minArea)) * 100;

    const total = Math.round(
      ppsfScore * 0.45 + amenityScore * 0.35 + areaScore * 0.2
    );

    return {
      ...prop,
      valueScore: total,
      scoreBreakdown: {
        ppsfScore: Math.round(ppsfScore),
        amenityScore: Math.round(amenityScore),
        areaScore: Math.round(areaScore),
      },
      isBestValue: false,
    };
  });

  // Pick single best property using deterministic tie-breakers
  let bestIdx = 0;
  for (let i = 1; i < scored.length; i++) {
    const cand = scored[i];
    const curr = scored[bestIdx];
    if (
      cand.valueScore > curr.valueScore ||
      (cand.valueScore === curr.valueScore &&
        cand.amenities.length > curr.amenities.length) ||
      (cand.valueScore === curr.valueScore &&
        cand.amenities.length === curr.amenities.length &&
        cand.price_per_sqft < curr.price_per_sqft) ||
      (cand.valueScore === curr.valueScore &&
        cand.amenities.length === curr.amenities.length &&
        cand.price_per_sqft === curr.price_per_sqft &&
        cand.area_sqft > curr.area_sqft)
    ) {
      bestIdx = i;
    }
  }

  scored[bestIdx].isBestValue = true;
  return scored;
}
