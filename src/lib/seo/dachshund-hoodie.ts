
const siteUrl = "https://taharb.com";

const productUrl = `${siteUrl}/shop/dachshund-field-notes-no-01-hoodie`;

const productTitle =
  "Graphic Dachshund Hoodie | Minimalist Dachshund Art";

const productDescription =
  "Meet Dachshund Field Notes No. 01, a black graphic hoodie celebrating the unmistakable personality of the dachshund. Part of the Dachshund Field Notes collection by TahaRb, this design brings a distinctive canine-inspired touch to everyday style. Printed on a black Unisex College Hoodie, it combines expressive graphic design with an individual point of view. Choose from sizes S, M, L, XL and 2XL. A TahaRb original. Wear your individuality.";

export const dachshundHoodieSEO = {
  title: productTitle,
  description: productDescription,
  canonical: productUrl,
  image: `${siteUrl}/images/hoodie.png.png`,
  openGraph: {
    type: "product",
    siteName: "TahaRb",
  },
  twitter: {
    card: "summary_large_image",
  },
  structuredData: {
    "@context": "https://schema.org",
    "@type": "Product",
    name: productTitle,
    description: productDescription,
    image: [`${siteUrl}/images/hoodie.png.png`],
    brand: {
      "@type": "Brand",
      name: "TahaRb",
    },
    sku: "dachshund-field-notes-no-01-hoodie",
    offers: [
      ...["S", "M", "L", "XL"].map((size) => ({
        "@type": "Offer",
        name: `Size ${size}`,
        price: "25.50",
        priceCurrency: "USD",
        url: productUrl,
      })),
      {
        "@type": "Offer",
        name: "Size 2XL",
        price: "28.00",
        priceCurrency: "USD",
        url: productUrl,
      },
    ],
  },
};
