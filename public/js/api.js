/**
 * REST API client for PropCompare backend.
 */

const TOKEN_KEY = "propcompare_broker_token";

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setAuthToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getMeta() {
    return request("/api/meta");
  },

  listProperties(filters = {}) {
    const params = new URLSearchParams();
    if (filters.district && filters.district !== "All") {
      params.set("district", filters.district);
    }
    if (filters.property_type && filters.property_type !== "All") {
      params.set("property_type", filters.property_type);
    }
    if (filters.max_budget) {
      params.set("max_budget", String(filters.max_budget));
    }
    if (filters.broker_id) {
      params.set("broker_id", String(filters.broker_id));
    }
    if (filters.q) {
      params.set("q", filters.q);
    }
    const qs = params.toString();
    return request(`/api/properties${qs ? `?${qs}` : ""}`);
  },

  registerBroker(payload) {
    return request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  loginBroker(payload) {
    return request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  logoutBroker() {
    return request("/api/auth/logout", { method: "POST" });
  },

  getCurrentBroker() {
    return request("/api/auth/me");
  },

  createProperty(payload) {
    return request("/api/properties", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateProperty(id, payload) {
    return request(`/api/properties/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  deleteProperty(id) {
    return request(`/api/properties/${id}`, {
      method: "DELETE",
    });
  },

  uploadImageDataUrl(dataUrl) {
    return request("/api/upload", {
      method: "POST",
      body: JSON.stringify({ data_url: dataUrl }),
    });
  },
};
