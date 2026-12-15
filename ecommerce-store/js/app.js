/**
 * NOVA GOODS Storefront Controller
 * Handles Catalog Filtering, Search, Sorting, Quick View, Cart, Promo Codes,
 * Wishlist, Express Checkout (Demo), and Local Order History Persistence.
 */
(function () {
  document.addEventListener("DOMContentLoaded", () => {
    const products = window.NV_PRODUCTS || [];
    const productMap = new Map(products.map((p) => [p.id, p]));

    const state = {
      category: "all",
      maxPrice: 300,
      sort: "featured",
      search: "",
      selectedColorIdx: {},
      promoCode: "",
      cart: loadJson("nv_cart", []),
      wishlist: loadJson("nv_wishlist", []),
      orders: loadJson("nv_orders", [])
    };

    function loadJson(key, fallback) {
      try {
        const val = localStorage.getItem(key);
        return val ? JSON.parse(val) : fallback;
      } catch {
        return fallback;
      }
    }

    function saveJson(key, val) {
      try {
        localStorage.setItem(key, JSON.stringify(val));
      } catch {}
    }

    function money(n) {
      return `$${Number(n).toFixed(2)}`;
    }

    function escapeHtml(str) {
      return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function showToast(msg, variant = "primary") {
      const container = document.getElementById("nvToastContainer");
      if (!container) return;
      const el = document.createElement("div");
      el.className = `toast align-items-center text-bg-${variant} border-0`;
      el.setAttribute("role", "status");
      el.innerHTML = `
        <div class="d-flex">
          <div class="toast-body fw-medium">${escapeHtml(msg)}</div>
          <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
        </div>
      `;
      container.appendChild(el);
      if (window.bootstrap && window.bootstrap.Toast) {
        const t = new window.bootstrap.Toast(el, { delay: 2600 });
        t.show();
        el.addEventListener("hidden.bs.toast", () => el.remove());
      } else {
        setTimeout(() => el.remove(), 2600);
      }
    }

    // Hero Featured Artwork
    const heroProd = productMap.get("aura-anc") || products[0];
    const heroArt = document.getElementById("heroProductArtwork");
    if (heroArt && heroProd) {
      heroArt.innerHTML = `<div style="max-width:210px; margin:0 auto;">${window.renderProductSvg(heroProd.artType, "#38bdf8")}</div>`;
    }
    document.getElementById("heroAddCartBtn")?.addEventListener("click", () => {
      if (heroProd) addToCart(heroProd.id, 0, 1);
    });
    document.getElementById("heroQuickViewBtn")?.addEventListener("click", () => {
      if (heroProd) openQuickView(heroProd.id);
    });

    // Filtering & Rendering Products
    const productGrid = document.getElementById("productGrid");
    const catalogCountText = document.getElementById("catalogCountText");

    function getFilteredProducts() {
      const q = state.search.trim().toLowerCase();
      let list = products.filter((p) => {
        const catMatch = state.category === "all" || p.category === state.category;
        const priceMatch = p.price <= state.maxPrice;
        const searchMatch =
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q);
        return catMatch && priceMatch && searchMatch;
      });

      if (state.sort === "price-asc") list.sort((a, b) => a.price - b.price);
      else if (state.sort === "price-desc") list.sort((a, b) => b.price - a.price);
      else if (state.sort === "rating") list.sort((a, b) => b.rating - a.rating);
      else list.sort((a, b) => a.featuredOrder - b.featuredOrder);

      return list;
    }

    function renderCatalog() {
      if (!productGrid) return;
      const list = getFilteredProducts();
      if (catalogCountText) {
        catalogCountText.textContent = `Showing ${list.length} of ${products.length} products`;
      }

      if (!list.length) {
        productGrid.innerHTML = `
          <div class="col-12">
            <div class="bg-white border rounded-4 p-5 text-center">
              <i class="bi bi-search fs-1 text-secondary mb-2 d-block"></i>
              <h5 class="fw-bold">No matching products found</h5>
              <p class="text-secondary small mb-3">Try clearing your search or raising the price filter.</p>
              <button type="button" class="btn nv-btn-primary btn-sm" id="resetFiltersBtn">Reset Filters</button>
            </div>
          </div>
        `;
        document.getElementById("resetFiltersBtn")?.addEventListener("click", () => {
          state.category = "all";
          state.maxPrice = 300;
          state.search = "";
          document.getElementById("navSearchInput").value = "";
          document.getElementById("priceRangeFilter").value = 300;
          document.getElementById("priceRangeLabel").textContent = "$300";
          document.querySelectorAll("#categoryFilterBar .nv-cat-pill").forEach((b) => b.classList.toggle("active", b.dataset.cat === "all"));
          renderCatalog();
        });
        return;
      }

      productGrid.innerHTML = list
        .map((p) => {
          const cIdx = state.selectedColorIdx[p.id] || 0;
          const activeColor = p.colors[cIdx] || p.colors[0];
          const isWished = state.wishlist.includes(p.id);
          const badgeClass = p.badgeType === "sale" ? "is-sale" : p.badgeType === "new" ? "is-new" : "";
          const swatchesHtml = p.colors
            .map(
              (c, idx) =>
                `<span class="nv-swatch ${idx === cIdx ? "active" : ""}" style="background:${c.hex};" data-swatch-prod="${p.id}" data-swatch-idx="${idx}" title="${escapeHtml(c.name)}"></span>`
            )
            .join("");

          return `
            <div class="col-sm-6 col-lg-4 col-xl-3">
              <div class="nv-product-card">
                <div class="nv-product-media" data-quick-view="${p.id}">
                  <span class="nv-product-badge ${badgeClass}">${escapeHtml(p.badge)}</span>
                  <button type="button" class="nv-wish-btn ${isWished ? "active" : ""}" data-wish-toggle="${p.id}" aria-label="Toggle wishlist for ${escapeHtml(p.name)}">
                    <i class="bi ${isWished ? "bi-heart-fill" : "bi-heart"}"></i>
                  </button>
                  ${window.renderProductSvg(p.artType, activeColor.hex)}
                </div>
                <div class="p-3 d-flex flex-column flex-grow-1">
                  <div class="d-flex justify-content-between align-items-center mb-1">
                    <span class="small text-secondary fw-medium">${escapeHtml(p.category)}</span>
                    <span class="small fw-semibold text-warning"><i class="bi bi-star-fill me-1"></i>${p.rating}</span>
                  </div>
                  <h6 class="fw-bold mb-2">
                    <a href="#" class="text-dark text-decoration-none" data-quick-view="${p.id}">${escapeHtml(p.name)}</a>
                  </h6>
                  <div class="d-flex align-items-center gap-2 mb-3">${swatchesHtml}</div>
                  <div class="mt-auto d-flex justify-content-between align-items-center gap-2">
                    <div>
                      <span class="fs-5 fw-bold">${money(p.price)}</span>
                      ${p.oldPrice ? `<span class="small text-secondary text-decoration-line-through ms-1">${money(p.oldPrice)}</span>` : ""}
                    </div>
                    <button type="button" class="btn nv-btn-primary btn-sm px-3" data-add-cart="${p.id}">
                      <i class="bi bi-plus-lg me-1"></i>Add
                    </button>
                  </div>
                </div>
              </div>
            </div>
          `;
        })
        .join("");
    }

    // Event delegation on product grid
    productGrid?.addEventListener("click", (e) => {
      const wishBtn = e.target.closest("[data-wish-toggle]");
      if (wishBtn) {
        e.stopPropagation();
        toggleWishlist(wishBtn.dataset.wishToggle);
        return;
      }

      const swatch = e.target.closest("[data-swatch-prod]");
      if (swatch) {
        e.stopPropagation();
        state.selectedColorIdx[swatch.dataset.swatchProd] = Number(swatch.dataset.swatchIdx);
        renderCatalog();
        return;
      }

      const addBtn = e.target.closest("[data-add-cart]");
      if (addBtn) {
        const pid = addBtn.dataset.addCart;
        addToCart(pid, state.selectedColorIdx[pid] || 0, 1);
        return;
      }

      const qvTrigger = e.target.closest("[data-quick-view]");
      if (qvTrigger) {
        e.preventDefault();
        openQuickView(qvTrigger.dataset.quickView);
      }
    });

    // Category filter pills & jump cards
    document.querySelectorAll("#categoryFilterBar .nv-cat-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#categoryFilterBar .nv-cat-pill").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.category = btn.dataset.cat;
        renderCatalog();
      });
    });

    document.querySelectorAll("[data-jump-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.category = btn.dataset.jumpCat;
        document.querySelectorAll("#categoryFilterBar .nv-cat-pill").forEach((b) => {
          b.classList.toggle("active", b.dataset.cat === state.category);
        });
        renderCatalog();
        document.getElementById("shopSection")?.scrollIntoView({ behavior: "smooth" });
      });
    });

    document.getElementById("priceRangeFilter")?.addEventListener("input", (e) => {
      state.maxPrice = Number(e.target.value);
      document.getElementById("priceRangeLabel").textContent = `$${state.maxPrice}`;
      renderCatalog();
    });

    document.getElementById("sortSelect")?.addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderCatalog();
    });

    document.getElementById("navSearchInput")?.addEventListener("input", (e) => {
      state.search = e.target.value;
      renderCatalog();
    });

    // Quick View Modal
    const qvModalEl = document.getElementById("quickViewModal");
    const qvModal = qvModalEl && window.bootstrap ? new window.bootstrap.Modal(qvModalEl) : null;
    let qvActiveId = null;
    let qvColorIdx = 0;

    function openQuickView(productId) {
      const p = productMap.get(productId);
      if (!p || !qvModal) return;
      qvActiveId = p.id;
      qvColorIdx = state.selectedColorIdx[p.id] || 0;

      document.getElementById("qvCategory").textContent = p.category;
      document.getElementById("qvTitle").textContent = p.name;
      document.getElementById("qvRating").innerHTML = `<i class="bi bi-star-fill me-1"></i>${p.rating} (${p.reviews} reviews)`;
      document.getElementById("qvPrice").textContent = money(p.price);
      document.getElementById("qvDescription").textContent = p.description;
      document.getElementById("qvQtyInput").value = 1;

      renderQuickViewColors(p);
      qvModal.show();
    }

    function renderQuickViewColors(p) {
      const c = p.colors[qvColorIdx] || p.colors[0];
      document.getElementById("qvSelectedColorName").textContent = c.name;
      document.getElementById("qvArtwork").innerHTML = window.renderProductSvg(p.artType, c.hex);
      const colorsEl = document.getElementById("qvColors");
      colorsEl.innerHTML = p.colors
        .map(
          (col, idx) =>
            `<button type="button" class="nv-swatch ${idx === qvColorIdx ? "active" : ""}" style="width:24px; height:24px; background:${col.hex};" data-qv-cidx="${idx}" aria-label="${escapeHtml(col.name)}"></button>`
        )
        .join("");
      colorsEl.querySelectorAll("[data-qv-cidx]").forEach((b) => {
        b.addEventListener("click", () => {
          qvColorIdx = Number(b.dataset.qvCidx);
          renderQuickViewColors(p);
        });
      });
    }

    document.getElementById("qvQtyDec")?.addEventListener("click", () => {
      const inp = document.getElementById("qvQtyInput");
      inp.value = Math.max(1, Number(inp.value) - 1);
    });
    document.getElementById("qvQtyInc")?.addEventListener("click", () => {
      const inp = document.getElementById("qvQtyInput");
      inp.value = Math.min(20, Number(inp.value) + 1);
    });
    document.getElementById("qvAddToCartBtn")?.addEventListener("click", () => {
      if (!qvActiveId) return;
      const qty = Math.max(1, Number(document.getElementById("qvQtyInput").value));
      addToCart(qvActiveId, qvColorIdx, qty);
      qvModal && qvModal.hide();
    });

    // Wishlist Logic
    function toggleWishlist(productId) {
      const p = productMap.get(productId);
      if (!p) return;
      const idx = state.wishlist.indexOf(productId);
      if (idx >= 0) {
        state.wishlist.splice(idx, 1);
        showToast(`Removed ${p.name} from wishlist.`, "secondary");
      } else {
        state.wishlist.push(productId);
        showToast(`Saved ${p.name} to wishlist!`, "danger");
      }
      saveJson("nv_wishlist", state.wishlist);
      renderCatalog();
      renderWishlist();
    }

    function renderWishlist() {
      const badge = document.getElementById("wishlistCountBadge");
      const container = document.getElementById("wishlistItemsContainer");
      if (badge) {
        badge.textContent = state.wishlist.length;
        badge.classList.toggle("d-none", state.wishlist.length === 0);
      }
      if (!container) return;
      if (!state.wishlist.length) {
        container.innerHTML = `<div class="text-center text-secondary py-5"><i class="bi bi-heart fs-1 d-block mb-2"></i>Your wishlist is empty.</div>`;
        return;
      }
      container.innerHTML = state.wishlist
        .map((id) => {
          const p = productMap.get(id);
          if (!p) return "";
          return `
            <div class="d-flex align-items-center gap-3 p-3 border rounded-3 bg-light">
              <div style="width:56px; height:56px; flex-shrink:0;">${window.renderProductSvg(p.artType, p.colors[0].hex)}</div>
              <div class="flex-grow-1">
                <div class="fw-bold small">${escapeHtml(p.name)}</div>
                <div class="small text-primary fw-semibold">${money(p.price)}</div>
              </div>
              <div class="d-flex flex-column gap-1">
                <button type="button" class="btn btn-sm nv-btn-primary py-1 px-2" data-wl-move="${p.id}">Add to Cart</button>
                <button type="button" class="btn btn-sm btn-link text-danger p-0" data-wl-rem="${p.id}">Remove</button>
              </div>
            </div>
          `;
        })
        .join("");

      container.querySelectorAll("[data-wl-move]").forEach((btn) => {
        btn.addEventListener("click", () => {
          addToCart(btn.dataset.wlMove, 0, 1);
        });
      });
      container.querySelectorAll("[data-wl-rem]").forEach((btn) => {
        btn.addEventListener("click", () => toggleWishlist(btn.dataset.wlRem));
      });
    }

    // Cart & Promo Logic
    function addToCart(productId, colorIdx = 0, qty = 1) {
      const p = productMap.get(productId);
      if (!p) return;
      const color = (p.colors[colorIdx] || p.colors[0]).name;
      const existing = state.cart.find((item) => item.id === productId && item.color === color);
      if (existing) {
        existing.qty += qty;
      } else {
        state.cart.push({ id: productId, color, hex: (p.colors[colorIdx] || p.colors[0]).hex, qty });
      }
      saveJson("nv_cart", state.cart);
      renderCart();
      showToast(`Added ${p.name} (${color}) to cart!`, "success");
    }

    function getCartTotals() {
      const subtotal = state.cart.reduce((sum, item) => {
        const p = productMap.get(item.id);
        return sum + (p ? p.price * item.qty : 0);
      }, 0);
      let discountRate = 0;
      if (state.promoCode === "WELCOME10") discountRate = 0.1;
      else if (state.promoCode === "SAVE20") discountRate = 0.2;
      const discount = subtotal * discountRate;
      const discountedSub = Math.max(0, subtotal - discount);
      const shipping = subtotal === 0 || discountedSub >= 75 ? 0 : 9.95;
      const total = discountedSub + shipping;
      return { subtotal, discount, shipping, total };
    }

    function renderCart() {
      const totalCount = state.cart.reduce((s, i) => s + i.qty, 0);
      const badge = document.getElementById("cartCountBadge");
      if (badge) badge.textContent = totalCount;

      const container = document.getElementById("cartItemsContainer");
      const openChkBtn = document.getElementById("openCheckoutBtn");
      if (!container) return;

      if (!state.cart.length) {
        container.innerHTML = `<div class="text-center text-secondary py-5"><i class="bi bi-cart-x fs-1 d-block mb-2"></i>Your cart is currently empty.</div>`;
        if (openChkBtn) openChkBtn.disabled = true;
      } else {
        if (openChkBtn) openChkBtn.disabled = false;
        container.innerHTML = state.cart
          .map((item, idx) => {
            const p = productMap.get(item.id);
            if (!p) return "";
            return `
              <div class="d-flex align-items-center gap-3 p-3 border rounded-3">
                <div style="width:54px; height:54px; flex-shrink:0;">${window.renderProductSvg(p.artType, item.hex)}</div>
                <div class="flex-grow-1">
                  <div class="fw-bold small">${escapeHtml(p.name)}</div>
                  <div class="text-secondary" style="font-size:0.75rem;">${escapeHtml(item.color)} · ${money(p.price)}</div>
                  <div class="d-flex align-items-center gap-2 mt-2">
                    <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2" data-cart-dec="${idx}">-</button>
                    <span class="small fw-bold">${item.qty}</span>
                    <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2" data-cart-inc="${idx}">+</button>
                  </div>
                </div>
                <div class="text-end">
                  <div class="fw-bold small mb-2">${money(p.price * item.qty)}</div>
                  <button type="button" class="btn btn-sm btn-link text-danger p-0" data-cart-del="${idx}" aria-label="Remove item">
                    <i class="bi bi-trash"></i>
                  </button>
                </div>
              </div>
            `;
          })
          .join("");

        container.querySelectorAll("[data-cart-dec]").forEach((b) => {
          b.addEventListener("click", () => {
            const i = Number(b.dataset.cartDec);
            if (state.cart[i].qty > 1) state.cart[i].qty -= 1;
            else state.cart.splice(i, 1);
            saveJson("nv_cart", state.cart);
            renderCart();
          });
        });
        container.querySelectorAll("[data-cart-inc]").forEach((b) => {
          b.addEventListener("click", () => {
            const i = Number(b.dataset.cartInc);
            state.cart[i].qty += 1;
            saveJson("nv_cart", state.cart);
            renderCart();
          });
        });
        container.querySelectorAll("[data-cart-del]").forEach((b) => {
          b.addEventListener("click", () => {
            state.cart.splice(Number(b.dataset.cartDel), 1);
            saveJson("nv_cart", state.cart);
            renderCart();
          });
        });
      }

      const totals = getCartTotals();
      document.getElementById("cartSubtotal").textContent = money(totals.subtotal);
      document.getElementById("cartShipping").textContent = totals.shipping === 0 && totals.subtotal > 0 ? "FREE" : money(totals.shipping);
      document.getElementById("cartTotal").textContent = money(totals.total);

      const discRow = document.getElementById("cartDiscountRow");
      if (totals.discount > 0) {
        discRow.classList.remove("d-none");
        document.getElementById("cartPromoLabel").textContent = state.promoCode;
        document.getElementById("cartDiscountVal").textContent = `-${money(totals.discount)}`;
      } else {
        discRow.classList.add("d-none");
      }
    }

    document.getElementById("applyPromoBtn")?.addEventListener("click", () => {
      const code = (document.getElementById("promoCodeInput").value || "").trim().toUpperCase();
      if (code === "WELCOME10" || code === "SAVE20") {
        state.promoCode = code;
        renderCart();
        showToast(`Promo code ${code} applied!`, "success");
      } else {
        state.promoCode = "";
        renderCart();
        showToast("Invalid code. Try WELCOME10 or SAVE20.", "warning");
      }
    });

    document.getElementById("copyPromoBtn")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText("SAVE20");
      } catch {}
      document.getElementById("promoCodeInput").value = "SAVE20";
      state.promoCode = "SAVE20";
      renderCart();
      showToast("SAVE20 copied & applied to your cart!", "success");
    });

    // Checkout Flow (Demo)
    const chkModalEl = document.getElementById("checkoutModal");
    const chkModal = chkModalEl && window.bootstrap ? new window.bootstrap.Modal(chkModalEl) : null;
    const chkForm = document.getElementById("checkoutForm");
    const chkSuccess = document.getElementById("checkoutSuccessView");

    document.getElementById("openCheckoutBtn")?.addEventListener("click", () => {
      const cartOffcanvas = window.bootstrap?.Offcanvas.getInstance(document.getElementById("cartOffcanvas"));
      cartOffcanvas && cartOffcanvas.hide();
      chkForm.classList.remove("d-none");
      chkSuccess.classList.add("d-none");
      document.getElementById("checkoutTotalDisplay").textContent = money(getCartTotals().total);
      chkModal && chkModal.show();
    });

    chkForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      const totals = getCartTotals();
      const orderId = `NV-${Math.floor(100000 + Math.random() * 900000)}`;
      const order = {
        id: orderId,
        date: new Date().toISOString(),
        customer: document.getElementById("chkName").value.trim(),
        city: document.getElementById("chkCity").value.trim(),
        total: totals.total,
        items: state.cart.map((c) => {
          const p = productMap.get(c.id);
          return { name: p ? p.name : c.id, color: c.color, qty: c.qty, price: p ? p.price : 0 };
        })
      };
      state.orders.unshift(order);
      saveJson("nv_orders", state.orders.slice(0, 20));
      state.cart = [];
      state.promoCode = "";
      saveJson("nv_cart", []);
      renderCart();
      renderOrders();

      chkForm.classList.add("d-none");
      chkSuccess.classList.remove("d-none");
      document.getElementById("checkoutOrderRef").textContent =
        `Demo Order #${orderId} for ${money(totals.total)} has been saved to your local Order History.`;
      chkForm.reset();
    });

    function renderOrders() {
      const listEl = document.getElementById("ordersHistoryList");
      if (!listEl) return;
      if (!state.orders.length) {
        listEl.innerHTML = `<div class="text-center text-secondary py-4">No orders placed yet. Add items to your cart to try Express Checkout!</div>`;
        return;
      }
      listEl.innerHTML = state.orders
        .map(
          (o) => `
            <div class="p-3 border rounded-3 bg-light">
              <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="fw-bold">Order #${escapeHtml(o.id)}</span>
                <span class="badge text-bg-success">Confirmed · ${money(o.total)}</span>
              </div>
              <div class="small text-secondary mb-2">${escapeHtml(o.customer)} · ${escapeHtml(o.city)} · ${escapeHtml(o.date.slice(0, 10))}</div>
              <div class="small">${o.items.map((it) => `${escapeHtml(it.name)} (${escapeHtml(it.color)}) × ${it.qty}`).join(", ")}</div>
            </div>
          `
        )
        .join("");
    }

    document.getElementById("newsletterForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const inp = document.getElementById("newsletterEmail");
      showToast(`Subscribed ${inp.value} to NOVA GOODS updates!`, "success");
      inp.value = "";
    });

    renderCatalog();
    renderWishlist();
    renderCart();
    renderOrders();
  });
})();
