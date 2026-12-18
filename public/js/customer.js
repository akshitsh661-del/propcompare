/**
 * Customer Portal module:
 * - District, Property Type, Maximum Budget & Keyword search
 * - Automatic Best Value badge & recommendation banner
 * - Side-by-side comparison (2 to 4 properties)
 * - Full Property Details modal with broker contact
 */

import { api } from "./api.js";
import { escapeHtml, formatINR, formatLakhs, scoreProperties } from "./utils.js";

export function initCustomerPortal({ meta, showToast, getAllCachedProperties }) {
  const filterForm = document.getElementById("searchFilterForm");
  const filterDistrict = document.getElementById("filterDistrict");
  const filterType = document.getElementById("filterType");
  const filterBudget = document.getElementById("filterBudget");
  const filterQuery = document.getElementById("filterQuery");
  const filterSort = document.getElementById("filterSort");
  const resetFiltersBtn = document.getElementById("resetFiltersBtn");
  const emptyResetBtn = document.getElementById("emptyResetBtn");
  const presetChips = Array.from(document.querySelectorAll(".budget-presets .chip"));

  const bestValueBanner = document.getElementById("bestValueBanner");
  const resultsHeading = document.getElementById("resultsHeading");
  const resultsSubtext = document.getElementById("resultsSubtext");
  const propertyGrid = document.getElementById("propertyGrid");
  const emptyResults = document.getElementById("emptyResults");

  const compareTray = document.getElementById("compareTray");
  const compareTrayItems = document.getElementById("compareTrayItems");
  const compareCountBadge = document.getElementById("compareCountBadge");
  const clearCompareBtn = document.getElementById("clearCompareBtn");
  const openCompareModalBtn = document.getElementById("openCompareModalBtn");

  const detailsModal = document.getElementById("detailsModal");
  const detailsModalBody = document.getElementById("detailsModalBody");
  const closeDetailsModal = document.getElementById("closeDetailsModal");

  const compareModal = document.getElementById("compareModal");
  const compareModalBody = document.getElementById("compareModalBody");
  const closeCompareModal = document.getElementById("closeCompareModal");

  let currentResults = [];
  let selectedCompareIds = [];
  const propertyMap = new Map();

  // Populate District & Property Type filter dropdowns
  meta.districts.forEach((d) => {
    const opt = document.createElement("option");
    opt.value = d;
    opt.textContent = d;
    filterDistrict.appendChild(opt);
  });

  meta.property_types.forEach((t) => {
    const opt = document.createElement("option");
    opt.value = t;
    opt.textContent = t;
    filterType.appendChild(opt);
  });

  function syncPresetChips() {
    const val = filterBudget.value.trim();
    presetChips.forEach((chip) => {
      chip.classList.toggle("chip-active", chip.dataset.budget === val);
    });
  }

  function sortScoredResults(items) {
    const mode = filterSort.value;
    const copy = [...items];
    if (mode === "price_asc") {
      copy.sort((a, b) => a.price - b.price);
    } else if (mode === "ppsf_asc") {
      copy.sort((a, b) => a.price_per_sqft - b.price_per_sqft);
    } else if (mode === "area_desc") {
      copy.sort((a, b) => b.area_sqft - a.area_sqft);
    } else {
      copy.sort((a, b) => {
        if (a.isBestValue !== b.isBestValue) return a.isBestValue ? -1 : 1;
        return b.valueScore - a.valueScore;
      });
    }
    return copy;
  }

  async function refreshSearch() {
    try {
      const data = await api.listProperties({
        district: filterDistrict.value,
        property_type: filterType.value,
        max_budget: filterBudget.value.trim(),
        q: filterQuery.value.trim(),
      });

      const scored = scoreProperties(data.properties, meta.amenities.length);
      scored.forEach((p) => propertyMap.set(p.id, p));
      currentResults = sortScoredResults(scored);

      // Update global cache if needed for compare tray labels
      if (getAllCachedProperties) {
        getAllCachedProperties(propertyMap);
      }

      renderResults();
    } catch (err) {
      showToast(err.message || "Failed to load properties", "error");
    }
  }

  function renderResults() {
    const budgetVal = Number(filterBudget.value.trim());
    const districtLabel =
      filterDistrict.value === "All" ? "All Districts" : filterDistrict.value;
    const typeLabel =
      filterType.value === "All" ? "Properties" : `${filterType.value}s`;

    resultsHeading.textContent = `${typeLabel} in ${districtLabel}`;
    resultsSubtext.textContent = budgetVal
      ? `Showing ${currentResults.length} listing(s) within ${formatINR(budgetVal)} (${formatLakhs(budgetVal)})`
      : `Showing ${currentResults.length} listing(s) across all budgets`;

    if (currentResults.length === 0) {
      bestValueBanner.classList.add("hidden");
      propertyGrid.innerHTML = "";
      emptyResults.classList.remove("hidden");
      return;
    }

    emptyResults.classList.add("hidden");

    const bestProp = currentResults.find((p) => p.isBestValue);
    if (bestProp) {
      bestValueBanner.classList.remove("hidden");
      const isSelected = selectedCompareIds.includes(bestProp.id);
      bestValueBanner.innerHTML = `
        <div class="best-banner-left">
          <div class="best-trophy" aria-hidden="true">★</div>
          <div>
            <span class="best-tag">Best Value Pick in Current Search</span>
            <h3>${escapeHtml(bestProp.title)} — ${formatINR(bestProp.price)} (${formatLakhs(bestProp.price)})</h3>
            <p>
              Value Score <strong>${bestProp.valueScore}/100</strong> •
              <strong>${bestProp.amenities.length}/${meta.amenities.length}</strong> Amenities •
              <strong>${formatINR(bestProp.price_per_sqft)}/sq. ft.</strong> •
              <strong>${bestProp.area_sqft} sq. ft.</strong> in ${escapeHtml(bestProp.locality)}
            </p>
          </div>
        </div>
        <div class="best-banner-actions">
          <button type="button" class="btn btn-outline btn-sm" data-action="compare" data-id="${bestProp.id}">
            ${isSelected ? "✓ In Compare" : "+ Compare"}
          </button>
          <button type="button" class="btn btn-emerald btn-sm" data-action="details" data-id="${bestProp.id}">
            View Best Deal
          </button>
        </div>
      `;
    } else {
      bestValueBanner.classList.add("hidden");
    }

    propertyGrid.innerHTML = currentResults
      .map((prop) => {
        const isSelected = selectedCompareIds.includes(prop.id);
        const topAmenities = prop.amenities.slice(0, 4);
        const remainingCount = Math.max(0, prop.amenities.length - topAmenities.length);

        return `
          <article class="property-card ${prop.isBestValue ? "is-best-value" : ""} ${
          isSelected ? "is-selected" : ""
        }" data-id="${prop.id}">
            <div class="card-media">
              <img src="${escapeHtml(prop.image_url)}" alt="${escapeHtml(prop.title)}" loading="lazy" />
              <span class="card-type-badge">${escapeHtml(prop.property_type)}</span>
              ${
                prop.isBestValue
                  ? `<span class="card-best-badge">★ BEST VALUE</span>`
                  : ""
              }
              <span class="card-score-pill">Value Score: ${prop.valueScore}/100</span>
            </div>

            <div class="card-body">
              <div class="price-row">
                <div>
                  <div class="price-main">${formatINR(prop.price)}</div>
                  <div class="price-lakhs">${formatLakhs(prop.price)}</div>
                </div>
                <span class="ppsf-badge">${formatINR(prop.price_per_sqft)} / sq. ft.</span>
              </div>

              <h3 class="card-title">${escapeHtml(prop.title)}</h3>
              <div class="card-location">📍 ${escapeHtml(prop.locality)} (${escapeHtml(prop.district)})</div>

              <div class="specs-row">
                <span class="spec-pill">${escapeHtml(prop.configuration)}</span>
                <span class="spec-pill">${prop.area_sqft} sq. ft.</span>
                <span class="spec-pill">${prop.amenities.length}/${meta.amenities.length} Amenities</span>
              </div>

              <div class="amenities-preview">
                ${topAmenities
                  .map((a) => `<span class="amenity-tag">✓ ${escapeHtml(a)}</span>`)
                  .join("")}
                ${
                  remainingCount > 0
                    ? `<span class="amenity-more">+${remainingCount} more</span>`
                    : ""
                }
              </div>

              <div class="card-broker">
                <span>🏢 ${escapeHtml(prop.broker_agency)}</span>
                <span>${escapeHtml(prop.broker_name)}</span>
              </div>

              <div class="card-actions">
                <button
                  type="button"
                  class="btn btn-outline btn-sm compare-toggle-btn ${isSelected ? "active" : ""}"
                  data-action="compare"
                  data-id="${prop.id}"
                >
                  ${isSelected ? "✓ Added to Compare" : "+ Compare"}
                </button>
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  data-action="details"
                  data-id="${prop.id}"
                >
                  View Details
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderCompareTray() {
    // Keep only IDs that still exist
    selectedCompareIds = selectedCompareIds.filter((id) => propertyMap.has(id));
    compareCountBadge.textContent = String(selectedCompareIds.length);

    if (selectedCompareIds.length === 0) {
      compareTray.classList.add("hidden");
      return;
    }

    compareTray.classList.remove("hidden");
    openCompareModalBtn.disabled = selectedCompareIds.length < 2;

    compareTrayItems.innerHTML = selectedCompareIds
      .map((id) => {
        const p = propertyMap.get(id);
        return `
          <span class="tray-chip">
            <strong>${escapeHtml(p.title)}</strong> (${formatLakhs(p.price)})
            <button type="button" data-remove-compare="${p.id}" aria-label="Remove ${escapeHtml(p.title)}">&times;</button>
          </span>
        `;
      })
      .join("");
  }

  function toggleCompare(propId) {
    const idx = selectedCompareIds.indexOf(propId);
    if (idx >= 0) {
      selectedCompareIds.splice(idx, 1);
    } else {
      if (selectedCompareIds.length >= 4) {
        showToast("You can compare up to 4 properties side-by-side.", "error");
        return;
      }
      selectedCompareIds.push(propId);
    }
    renderCompareTray();
    renderResults();
  }

  function openPropertyDetails(propId) {
    const prop = propertyMap.get(propId);
    if (!prop) return;

    const amenityGridHtml = meta.amenities
      .map((amenity) => {
        const has = prop.amenities.includes(amenity);
        return `
          <div class="amenity-status ${has ? "amenity-yes" : "amenity-no"}">
            <span>${has ? "✓" : "✕"}</span>
            <span>${escapeHtml(amenity)}</span>
          </div>
        `;
      })
      .join("");

    detailsModalBody.innerHTML = `
      <div class="details-hero">
        <img class="details-img" src="${escapeHtml(prop.image_url)}" alt="${escapeHtml(prop.title)}" />
        <div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
            <span class="pill pill-primary">${escapeHtml(prop.property_type)}</span>
            <span class="pill pill-muted">${escapeHtml(prop.district)}</span>
            ${prop.isBestValue ? `<span class="pill pill-emerald">★ Best Value in Search</span>` : ""}
          </div>
          <h2 id="detailsModalTitle" style="margin:0 0 6px;">${escapeHtml(prop.title)}</h2>
          <p class="muted-text">📍 ${escapeHtml(prop.locality)}, ${escapeHtml(prop.district)}</p>

          <div class="details-metrics">
            <div class="metric-box">
              <small>Exact Price</small>
              <strong style="color:var(--primary);">${formatINR(prop.price)}</strong>
            </div>
            <div class="metric-box">
              <small>Rate / Sq. Ft.</small>
              <strong>${formatINR(prop.price_per_sqft)}/sq.ft</strong>
            </div>
            <div class="metric-box">
              <small>Area &amp; Config</small>
              <strong>${prop.area_sqft} sq.ft • ${escapeHtml(prop.configuration)}</strong>
            </div>
          </div>

          <div class="metric-box">
            <small>Smart Value Score (${prop.valueScore}/100)</small>
            <div style="font-size:0.84rem; color:var(--text-muted); margin-top:4px;">
              Rate Efficiency: <strong>${prop.scoreBreakdown.ppsfScore}%</strong> •
              Amenities: <strong>${prop.scoreBreakdown.amenityScore}%</strong> •
              Space Bonus: <strong>${prop.scoreBreakdown.areaScore}%</strong>
            </div>
          </div>
        </div>
      </div>

      <div>
        <h3 style="margin:0 0 6px;">Property Overview</h3>
        <p style="margin:0 0 16px; color:var(--text-muted);">${escapeHtml(prop.description)}</p>
      </div>

      <div>
        <h3 style="margin:0 0 6px;">Amenities Breakdown (${prop.amenities.length}/${meta.amenities.length})</h3>
        <div class="amenities-full-grid">${amenityGridHtml}</div>
      </div>

      <div class="broker-contact-card">
        <div>
          <div style="font-size:0.78rem; font-weight:700; color:var(--primary); text-transform:uppercase;">
            Listed By Verified Broker
          </div>
          <h3 style="margin:2px 0;">${escapeHtml(prop.broker_name)} — ${escapeHtml(prop.broker_agency)}</h3>
          <div style="font-size:0.9rem; color:var(--text-muted);">
            📞 ${escapeHtml(prop.broker_phone)} &nbsp;|&nbsp; ✉️ ${escapeHtml(prop.broker_email)}
          </div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" id="copyBrokerPhoneBtn" data-phone="${escapeHtml(prop.broker_phone)}">
            Copy Phone
          </button>
          <a class="btn btn-primary btn-sm" href="tel:${escapeHtml(prop.broker_phone)}">
            Contact Broker
          </a>
        </div>
      </div>
    `;

    const copyBtn = document.getElementById("copyBrokerPhoneBtn");
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(copyBtn.dataset.phone);
          showToast(`Copied ${copyBtn.dataset.phone}`, "success");
        } catch {
          showToast(`Broker Phone: ${copyBtn.dataset.phone}`, "success");
        }
      });
    }

    detailsModal.classList.remove("hidden");
  }

  function openComparisonModal() {
    if (selectedCompareIds.length < 2) {
      showToast("Select at least 2 properties to compare.", "error");
      return;
    }

    const items = selectedCompareIds
      .map((id) => propertyMap.get(id))
      .filter(Boolean);

    const minPrice = Math.min(...items.map((p) => p.price));
    const minPpsf = Math.min(...items.map((p) => p.price_per_sqft));
    const maxArea = Math.max(...items.map((p) => p.area_sqft));
    const maxScore = Math.max(...items.map((p) => p.valueScore));
    const maxAmenityCnt = Math.max(...items.map((p) => p.amenities.length));

    const headerCols = items
      .map(
        (p) => `
          <td>
            <div class="compare-prop-head">
              <img src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.title)}" />
              <strong>${escapeHtml(p.title)}</strong>
              ${p.isBestValue ? `<div style="margin-top:4px;"><span class="pill pill-emerald">★ Best Value</span></div>` : ""}
            </div>
          </td>
        `
      )
      .join("");

    const amenityRows = meta.amenities
      .map((amenity) => {
        const cells = items
          .map((p) => {
            const has = p.amenities.includes(amenity);
            return `<td class="${has ? "cell-winner" : ""}">${has ? "✓ Available" : "—"}</td>`;
          })
          .join("");
        return `<tr><th>${escapeHtml(amenity)}</th>${cells}</tr>`;
      })
      .join("");

    compareModalBody.innerHTML = `
      <table class="compare-table">
        <thead>
          <tr>
            <th>Property</th>
            ${headerCols}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>Exact Price</th>
            ${items
              .map(
                (p) =>
                  `<td class="${p.price === minPrice ? "cell-winner" : ""}">${formatINR(p.price)} (${formatLakhs(p.price)})</td>`
              )
              .join("")}
          </tr>
          <tr>
            <th>Price / Sq. Ft.</th>
            ${items
              .map(
                (p) =>
                  `<td class="${p.price_per_sqft === minPpsf ? "cell-winner" : ""}">${formatINR(p.price_per_sqft)} / sq. ft.</td>`
              )
              .join("")}
          </tr>
          <tr>
            <th>Area (Sq. Ft.)</th>
            ${items
              .map(
                (p) =>
                  `<td class="${p.area_sqft === maxArea ? "cell-winner" : ""}">${p.area_sqft} sq. ft.</td>`
              )
              .join("")}
          </tr>
          <tr>
            <th>Smart Value Score</th>
            ${items
              .map(
                (p) =>
                  `<td class="${p.valueScore === maxScore ? "cell-winner" : ""}">${p.valueScore} / 100</td>`
              )
              .join("")}
          </tr>
          <tr>
            <th>District &amp; Locality</th>
            ${items
              .map((p) => `<td>${escapeHtml(p.locality)}<br/><small>${escapeHtml(p.district)}</small></td>`)
              .join("")}
          </tr>
          <tr>
            <th>Type &amp; Config</th>
            ${items
              .map((p) => `<td>${escapeHtml(p.property_type)} • ${escapeHtml(p.configuration)}</td>`)
              .join("")}
          </tr>
          <tr>
            <th>Total Amenities</th>
            ${items
              .map(
                (p) =>
                  `<td class="${p.amenities.length === maxAmenityCnt ? "cell-winner" : ""}">${p.amenities.length} / ${meta.amenities.length}</td>`
              )
              .join("")}
          </tr>
          ${amenityRows}
          <tr>
            <th>Broker Details</th>
            ${items
              .map(
                (p) =>
                  `<td><strong>${escapeHtml(p.broker_name)}</strong><br/>${escapeHtml(p.broker_agency)}<br/><a href="tel:${escapeHtml(p.broker_phone)}">${escapeHtml(p.broker_phone)}</a></td>`
              )
              .join("")}
          </tr>
        </tbody>
      </table>
    `;

    compareModal.classList.remove("hidden");
  }

  function resetAllFilters() {
    filterDistrict.value = "All";
    filterType.value = "All";
    filterBudget.value = "";
    filterQuery.value = "";
    filterSort.value = "value_desc";
    syncPresetChips();
    refreshSearch();
  }

  // Event bindings
  filterForm.addEventListener("submit", (e) => {
    e.preventDefault();
    syncPresetChips();
    refreshSearch();
  });

  [filterDistrict, filterType, filterSort].forEach((el) => {
    el.addEventListener("change", refreshSearch);
  });

  filterBudget.addEventListener("input", () => {
    syncPresetChips();
  });

  presetChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      filterBudget.value = chip.dataset.budget;
      syncPresetChips();
      refreshSearch();
    });
  });

  resetFiltersBtn.addEventListener("click", resetAllFilters);
  emptyResetBtn.addEventListener("click", resetAllFilters);

  // Delegated clicks on Property Grid & Best Value Banner
  [propertyGrid, bestValueBanner].forEach((container) => {
    container.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const propId = Number(btn.dataset.id);
      if (btn.dataset.action === "compare") {
        toggleCompare(propId);
      } else if (btn.dataset.action === "details") {
        openPropertyDetails(propId);
      }
    });
  });

  // Compare Tray & Modal events
  compareTrayItems.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remove-compare]");
    if (!btn) return;
    toggleCompare(Number(btn.dataset.removeCompare));
  });

  clearCompareBtn.addEventListener("click", () => {
    selectedCompareIds = [];
    renderCompareTray();
    renderResults();
  });

  openCompareModalBtn.addEventListener("click", openComparisonModal);
  closeDetailsModal.addEventListener("click", () => detailsModal.classList.add("hidden"));
  closeCompareModal.addEventListener("click", () => compareModal.classList.add("hidden"));

  [detailsModal, compareModal].forEach((modal) => {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.classList.add("hidden");
    });
  });

  // Initial load
  refreshSearch();

  return {
    refreshSearch,
  };
}
