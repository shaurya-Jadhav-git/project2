# NOVA GOODS — Modern E-Commerce Storefront

A responsive, standalone e-commerce storefront built with HTML5, CSS3, Bootstrap 5, and vanilla JavaScript.

## Features

- **Product Catalog & Live Filtering**: Filter by category (`Audio & Tech`, `Wearables`, `Home & Desk`, `Accessories`), max price slider, search input, and sort (`Featured`, `Price: Low to High`, `Price: High to Low`, `Top Rated`).
- **Color Swatches & Quick View Modal**: Switch product colors with color-reactive SVG product previews, choose quantity, and add directly to cart.
- **Slide-Over Shopping Cart & Promo Codes**: Add/remove items, adjust quantities, calculate shipping (free over $75), and apply promo codes (`WELCOME10` for 10% off, `SAVE20` for 20% off).
- **Wishlist & Order History**: Persistent `localStorage` wishlist (`Move to Cart`) and demo Express Checkout saving confirmed orders to Order History.

## How to Run

Open [index.html](index.html) directly in a browser, or serve locally via Python:

```bash
cd ecommerce-store
python -m http.server 8000
```

Then visit `http://127.0.0.1:8000`.
