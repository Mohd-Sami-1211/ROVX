import { fileURLToPath } from "node:url";

const nodeStore = fileURLToPath(new URL("./lib/registration-store.node.js", import.meta.url));

export default {
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [{
      source: "/sam/nimda",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ],
    }];
  },
  webpack(config) {
    config.resolve.alias["@rovx/registration-store"] = nodeStore;
    return config;
  },
  turbopack: {
    resolveAlias: { "@rovx/registration-store": "./lib/registration-store.node.js" },
  },
};
