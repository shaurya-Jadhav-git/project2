import os
import re
import unittest

STORE_DIR = os.path.dirname(os.path.abspath(__file__))


class NovaGoodsStoreTestCase(unittest.TestCase):
    def test_required_files_exist(self):
        for rel in ["index.html", "css/styles.css", "js/products.js", "js/app.js", "README.md"]:
            path = os.path.join(STORE_DIR, rel)
            self.assertTrue(os.path.isfile(path), f"Missing {rel}")

    def test_html_references_and_sections(self):
        with open(os.path.join(STORE_DIR, "index.html"), encoding="utf-8") as f:
            html = f.read()

        for marker in [
            "NOVA GOODS",
            "css/styles.css",
            "js/products.js",
            "js/app.js",
            'id="productGrid"',
            'id="cartOffcanvas"',
            'id="wishlistOffcanvas"',
            'id="quickViewModal"',
            'id="checkoutModal"',
            'id="ordersModal"',
            "WELCOME10",
            "SAVE20",
        ]:
            self.assertIn(marker, html)

    def test_products_catalog_has_10_items(self):
        with open(os.path.join(STORE_DIR, "js/products.js"), encoding="utf-8") as f:
            js = f.read()
        ids = re.findall(r'id:\s*"([^"]+)"', js)
        self.assertEqual(len(ids), 10)


if __name__ == "__main__":
    unittest.main()
