/**
 * Main Application Entry Point:
 * Connects Customer Portal, Broker Panel, Navigation, and Toast feedback.
 */

import { api } from "./api.js";
import { initBrokerPanel } from "./broker.js";
import { initCustomerPortal } from "./customer.js";
import { escapeHtml } from "./utils.js";

function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  const el = document.createElement("div");
  el.className = `toast ${
    type === "success" ? "toast-success" : type === "error" ? "toast-error" : ""
  }`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3400);
}

async function bootstrap() {
  const navCustomerBtn = document.getElementById("navCustomerBtn");
  const navBrokerBtn = document.getElementById("navBrokerBtn");
  const brandHomeLink = document.getElementById("brandHomeLink");
  const customerView = document.getElementById("customerView");
  const brokerView = document.getElementById("brokerView");
  const navBrokerStatus = document.getElementById("navBrokerStatus");
  const compareTray = document.getElementById("compareTray");

  function switchView(view) {
    const isCustomer = view === "customer";
    navCustomerBtn.classList.toggle("active", isCustomer);
    navBrokerBtn.classList.toggle("active", !isCustomer);
    customerView.classList.toggle("active", isCustomer);
    brokerView.classList.toggle("active", !isCustomer);
    if (!isCustomer) {
      compareTray.classList.add("hidden");
    }
  }

  navCustomerBtn.addEventListener("click", () => switchView("customer"));
  navBrokerBtn.addEventListener("click", () => switchView("broker"));
  brandHomeLink.addEventListener("click", (e) => {
    e.preventDefault();
    switchView("customer");
  });

  try {
    const meta = await api.getMeta();
    const customerController = initCustomerPortal({
      meta,
      showToast,
    });

    initBrokerPanel({
      meta,
      showToast,
      onAuthChange(broker) {
        if (broker) {
          navBrokerStatus.innerHTML = `<span class="pill pill-emerald">Broker: ${escapeHtml(
            broker.agency_name
          )}</span>`;
        } else {
          navBrokerStatus.innerHTML = `<span class="pill pill-muted">Guest Mode</span>`;
        }
      },
      onPropertiesChanged() {
        customerController.refreshSearch();
      },
    });
  } catch (err) {
    showToast(err.message || "Failed to initialize application", "error");
  }
}

document.addEventListener("DOMContentLoaded", bootstrap);
