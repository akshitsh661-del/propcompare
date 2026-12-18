/**
 * Broker Panel module:
 * - Broker Registration & Login (+ demo quick login)
 * - Dashboard stats & broker's own listings
 * - Add / Edit / Delete property form with image upload
 */

import { api, getAuthToken, setAuthToken } from "./api.js";
import { escapeHtml, formatINR, formatLakhs, scoreProperties } from "./utils.js";

export function initBrokerPanel({
  meta,
  showToast,
  onAuthChange,
  onPropertiesChanged,
}) {
  const brokerAuthPanel = document.getElementById("brokerAuthPanel");
  const brokerDashboard = document.getElementById("brokerDashboard");

  const showLoginTab = document.getElementById("showLoginTab");
  const showRegisterTab = document.getElementById("showRegisterTab");
  const brokerLoginForm = document.getElementById("brokerLoginForm");
  const brokerRegisterForm = document.getElementById("brokerRegisterForm");
  const demoLoginBtns = Array.from(document.querySelectorAll(".demo-login-btn"));

  const brokerWelcomeTitle = document.getElementById("brokerWelcomeTitle");
  const brokerWelcomeSub = document.getElementById("brokerWelcomeSub");
  const brokerStatsGrid = document.getElementById("brokerStatsGrid");
  const brokerListingsCount = document.getElementById("brokerListingsCount");
  const brokerListingsGrid = document.getElementById("brokerListingsGrid");

  const openNewPropertyBtn = document.getElementById("openNewPropertyBtn");
  const brokerLogoutBtn = document.getElementById("brokerLogoutBtn");

  const propertyFormCard = document.getElementById("propertyFormCard");
  const propertyFormTitle = document.getElementById("propertyFormTitle");
  const propertyForm = document.getElementById("propertyForm");
  const cancelPropertyFormBtn = document.getElementById("cancelPropertyFormBtn");
  const resetPropertyFormBtn = document.getElementById("resetPropertyFormBtn");
  const savePropertyBtn = document.getElementById("savePropertyBtn");

  const propId = document.getElementById("propId");
  const propTitle = document.getElementById("propTitle");
  const propType = document.getElementById("propType");
  const propDistrict = document.getElementById("propDistrict");
  const propLocality = document.getElementById("propLocality");
  const propPrice = document.getElementById("propPrice");
  const propArea = document.getElementById("propArea");
  const propConfig = document.getElementById("propConfig");
  const propImageUrl = document.getElementById("propImageUrl");
  const propImageFile = document.getElementById("propImageFile");
  const uploadStatusHint = document.getElementById("uploadStatusHint");
  const propDescription = document.getElementById("propDescription");
  const propBrokerName = document.getElementById("propBrokerName");
  const propBrokerPhone = document.getElementById("propBrokerPhone");
  const pricePreviewHint = document.getElementById("pricePreviewHint");
  const ppsfPreviewHint = document.getElementById("ppsfPreviewHint");
  const amenitiesCheckboxGroup = document.getElementById("amenitiesCheckboxGroup");

  let currentBroker = null;
  let brokerProperties = [];

  // Populate dropdowns & amenity checkboxes
  meta.property_types.forEach((t) => {
    const opt = document.createElement("option");
    opt.value = t;
    opt.textContent = t;
    propType.appendChild(opt);
  });

  meta.districts.forEach((d) => {
    const opt = document.createElement("option");
    opt.value = d;
    opt.textContent = d;
    propDistrict.appendChild(opt);
  });

  meta.configurations.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c;
    opt.textContent = c;
    propConfig.appendChild(opt);
  });

  amenitiesCheckboxGroup.innerHTML = meta.amenities
    .map(
      (a) => `
      <label class="checkbox-pill">
        <input type="checkbox" name="amenities" value="${escapeHtml(a)}" />
        <span>${escapeHtml(a)}</span>
      </label>
    `
    )
    .join("");

  function updateLivePriceHints() {
    const p = Number(propPrice.value);
    const a = Number(propArea.value);
    pricePreviewHint.textContent = p > 0 ? `Formatted: ${formatINR(p)} (${formatLakhs(p)})` : "";
    ppsfPreviewHint.textContent =
      p > 0 && a > 0 ? `Approx. Rate: ${formatINR(Math.round(p / a))} / sq. ft.` : "";
  }

  propPrice.addEventListener("input", updateLivePriceHints);
  propArea.addEventListener("input", updateLivePriceHints);

  // Auth Tabs
  showLoginTab.addEventListener("click", () => {
    showLoginTab.classList.add("active");
    showRegisterTab.classList.remove("active");
    brokerLoginForm.classList.remove("hidden");
    brokerRegisterForm.classList.add("hidden");
  });

  showRegisterTab.addEventListener("click", () => {
    showRegisterTab.classList.add("active");
    showLoginTab.classList.remove("active");
    brokerRegisterForm.classList.remove("hidden");
    brokerLoginForm.classList.add("hidden");
  });

  function setLoggedInBroker(broker) {
    currentBroker = broker;
    onAuthChange(broker);

    if (!broker) {
      brokerAuthPanel.classList.remove("hidden");
      brokerDashboard.classList.add("hidden");
      propertyFormCard.classList.add("hidden");
      return;
    }

    brokerAuthPanel.classList.add("hidden");
    brokerDashboard.classList.remove("hidden");
    brokerWelcomeTitle.textContent = `${broker.agency_name}`;
    brokerWelcomeSub.textContent = `Signed in as ${broker.name} (${broker.email} • ${broker.phone})`;

    loadBrokerListings();
  }

  async function loadBrokerListings() {
    if (!currentBroker) return;
    try {
      const data = await api.listProperties({ broker_id: currentBroker.id });
      brokerProperties = scoreProperties(data.properties, meta.amenities.length);
      renderBrokerDashboard();
    } catch (err) {
      showToast(err.message || "Failed to load your listings", "error");
    }
  }

  function renderBrokerDashboard() {
    const count = brokerProperties.length;
    brokerListingsCount.textContent = `${count} Listing${count === 1 ? "" : "s"}`;

    const avgPpsf = count
      ? Math.round(
          brokerProperties.reduce((acc, p) => acc + p.price_per_sqft, 0) / count
        )
      : 0;
    const districtCount = new Set(brokerProperties.map((p) => p.district)).size;
    const topScore = count
      ? Math.max(...brokerProperties.map((p) => p.valueScore))
      : 0;

    brokerStatsGrid.innerHTML = `
      <div class="stat-card">
        <small>Active Listings</small>
        <strong>${count}</strong>
      </div>
      <div class="stat-card">
        <small>Avg. Rate / Sq. Ft.</small>
        <strong>${count ? formatINR(avgPpsf) : "—"}</strong>
      </div>
      <div class="stat-card">
        <small>Districts Covered</small>
        <strong>${districtCount} / ${meta.districts.length}</strong>
      </div>
      <div class="stat-card">
        <small>Best Listing Value Score</small>
        <strong style="color:var(--emerald);">${count ? `${topScore}/100` : "—"}</strong>
      </div>
    `;

    if (count === 0) {
      brokerListingsGrid.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">📋</div>
          <h3>No properties listed yet</h3>
          <p>Click "+ Add New Property" to publish your first listing.</p>
        </div>
      `;
      return;
    }

    brokerListingsGrid.innerHTML = brokerProperties
      .map(
        (prop) => `
        <div class="broker-listing-row" data-id="${prop.id}">
          <img src="${escapeHtml(prop.image_url)}" alt="${escapeHtml(prop.title)}" />
          <div class="broker-row-info">
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
              <span class="pill pill-primary">${escapeHtml(prop.property_type)}</span>
              <span class="pill pill-muted">${escapeHtml(prop.district)}</span>
              <span class="pill pill-emerald">Value Score: ${prop.valueScore}/100</span>
            </div>
            <h4>${escapeHtml(prop.title)}</h4>
            <div class="broker-row-meta">
              <span><strong>${formatINR(prop.price)}</strong> (${formatLakhs(prop.price)})</span>
              <span>${prop.area_sqft} sq. ft. (${formatINR(prop.price_per_sqft)}/sq.ft)</span>
              <span>${escapeHtml(prop.configuration)}</span>
              <span>📍 ${escapeHtml(prop.locality)}</span>
              <span>${prop.amenities.length} Amenities</span>
            </div>
          </div>
          <div class="broker-row-actions">
            <button type="button" class="btn btn-outline btn-sm" data-broker-action="edit" data-id="${prop.id}">
              Edit
            </button>
            <button type="button" class="btn btn-danger-outline btn-sm" data-broker-action="delete" data-id="${prop.id}">
              Delete
            </button>
          </div>
        </div>
      `
      )
      .join("");
  }

  function resetPropertyForm(prefillBroker = true) {
    propertyForm.reset();
    propId.value = "";
    propertyFormTitle.textContent = "Add New Property Listing";
    savePropertyBtn.textContent = "Publish Listing";
    uploadStatusHint.textContent = "Optional: PNG, JPG, WEBP up to 4 MB";
    if (prefillBroker && currentBroker) {
      propBrokerName.value = currentBroker.name;
      propBrokerPhone.value = currentBroker.phone;
    }
    updateLivePriceHints();
  }

  function openEditForm(prop) {
    propId.value = String(prop.id);
    propTitle.value = prop.title;
    propType.value = prop.property_type;
    propDistrict.value = prop.district;
    propLocality.value = prop.locality;
    propPrice.value = String(prop.price);
    propArea.value = String(prop.area_sqft);
    propConfig.value = prop.configuration;
    propImageUrl.value = prop.image_url;
    propDescription.value = prop.description;
    propBrokerName.value = prop.broker_name;
    propBrokerPhone.value = prop.broker_phone;

    const checkboxes = amenitiesCheckboxGroup.querySelectorAll('input[name="amenities"]');
    checkboxes.forEach((cb) => {
      cb.checked = prop.amenities.includes(cb.value);
    });

    propertyFormTitle.textContent = `Edit Property: ${prop.title}`;
    savePropertyBtn.textContent = "Save Changes";
    propertyFormCard.classList.remove("hidden");
    updateLivePriceHints();
    propertyFormCard.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Handle Login
  brokerLoginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const email = document.getElementById("loginEmail").value.trim();
      const password = document.getElementById("loginPassword").value;
      const res = await api.loginBroker({ email, password });
      setAuthToken(res.token);
      setLoggedInBroker(res.broker);
      showToast(`Welcome back, ${res.broker.name}!`, "success");
    } catch (err) {
      showToast(err.message || "Login failed", "error");
    }
  });

  // Handle Register
  brokerRegisterForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const payload = {
        name: document.getElementById("regName").value.trim(),
        agency_name: document.getElementById("regAgency").value.trim(),
        email: document.getElementById("regEmail").value.trim(),
        phone: document.getElementById("regPhone").value.trim(),
        password: document.getElementById("regPassword").value,
      };
      const res = await api.registerBroker(payload);
      setAuthToken(res.token);
      setLoggedInBroker(res.broker);
      showToast("Broker account created successfully!", "success");
    } catch (err) {
      showToast(err.message || "Registration failed", "error");
    }
  });

  // Demo quick logins
  demoLoginBtns.forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        const res = await api.loginBroker({
          email: btn.dataset.email,
          password: "broker123",
        });
        setAuthToken(res.token);
        setLoggedInBroker(res.broker);
        showToast(`Logged in as ${res.broker.name}`, "success");
      } catch (err) {
        showToast(err.message || "Demo login failed", "error");
      }
    });
  });

  // Logout
  brokerLogoutBtn.addEventListener("click", async () => {
    try {
      await api.logoutBroker();
    } catch {
      // Ignore network error on logout
    }
    setAuthToken("");
    setLoggedInBroker(null);
    showToast("Logged out from Broker Panel", "success");
  });

  // Form open/close/reset
  openNewPropertyBtn.addEventListener("click", () => {
    resetPropertyForm(true);
    propertyFormCard.classList.remove("hidden");
    propertyFormCard.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  cancelPropertyFormBtn.addEventListener("click", () => {
    propertyFormCard.classList.add("hidden");
  });

  resetPropertyFormBtn.addEventListener("click", () => resetPropertyForm(true));

  // Image File Upload -> POST /api/upload
  propImageFile.addEventListener("change", () => {
    const file = propImageFile.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      showToast("Please choose an image smaller than 4 MB.", "error");
      propImageFile.value = "";
      return;
    }

    uploadStatusHint.textContent = "Uploading image...";
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api.uploadImageDataUrl(reader.result);
        propImageUrl.value = res.image_url;
        uploadStatusHint.textContent = `Uploaded: ${res.image_url}`;
        showToast("Property image uploaded!", "success");
      } catch (err) {
        uploadStatusHint.textContent = "Upload failed";
        showToast(err.message || "Image upload failed", "error");
      }
    };
    reader.readAsDataURL(file);
  });

  // Submit Add / Edit Property
  propertyForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const amenities = Array.from(
      amenitiesCheckboxGroup.querySelectorAll('input[name="amenities"]:checked')
    ).map((cb) => cb.value);

    const payload = {
      title: propTitle.value.trim(),
      property_type: propType.value,
      district: propDistrict.value,
      locality: propLocality.value.trim(),
      price: Number(propPrice.value),
      area_sqft: Number(propArea.value),
      configuration: propConfig.value,
      amenities,
      image_url: propImageUrl.value.trim(),
      description: propDescription.value.trim(),
      broker_name: propBrokerName.value.trim(),
      broker_phone: propBrokerPhone.value.trim(),
    };

    try {
      const editingId = propId.value ? Number(propId.value) : null;
      if (editingId) {
        await api.updateProperty(editingId, payload);
        showToast("Property updated successfully!", "success");
      } else {
        await api.createProperty(payload);
        showToast("New property published!", "success");
      }

      propertyFormCard.classList.add("hidden");
      resetPropertyForm(true);
      await loadBrokerListings();
      onPropertiesChanged();
    } catch (err) {
      showToast(err.message || "Failed to save property", "error");
    }
  });

  // Edit / Delete actions on Broker Listings
  brokerListingsGrid.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-broker-action]");
    if (!btn) return;
    const id = Number(btn.dataset.id);
    const prop = brokerProperties.find((p) => p.id === id);
    if (!prop) return;

    if (btn.dataset.brokerAction === "edit") {
      openEditForm(prop);
    } else if (btn.dataset.brokerAction === "delete") {
      if (!window.confirm(`Delete "${prop.title}" permanently?`)) return;
      try {
        await api.deleteProperty(id);
        showToast("Property deleted", "success");
        await loadBrokerListings();
        onPropertiesChanged();
      } catch (err) {
        showToast(err.message || "Delete failed", "error");
      }
    }
  });

  // Restore existing session on startup
  async function restoreSession() {
    if (!getAuthToken()) {
      setLoggedInBroker(null);
      return;
    }
    try {
      const res = await api.getCurrentBroker();
      setLoggedInBroker(res.broker);
    } catch {
      setAuthToken("");
      setLoggedInBroker(null);
    }
  }

  restoreSession();
}
