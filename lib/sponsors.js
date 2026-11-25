import { z } from "zod";
import { socialNetworks } from "./sponsor-fields.js";
const httpUrl = z.string().trim().max(300).refine(value => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}, "Enter a complete link starting with https://.");
const socialSchema = z.object(Object.fromEntries(Object.entries(socialNetworks).map(([key, { base }]) => [
  key,
  z.string().trim().transform(value => /^[\w.-]+$/.test(value.replace(/^@/, "")) ? base + value.replace(/^@/, "") : value).pipe(httpUrl),
])));

export const sponsorSchema = z.object({
  id: z.union([z.string().uuid(), z.literal("")]),
  name: z.string().trim().min(2, "Enter a sponsor name.").max(100),
  tier: z.enum(["main", "normal"]),
  heading: z.string().trim().max(72),
  about: z.string().trim().min(1, "Add a short description.").max(1500),
  address: z.string().trim().max(300),
  email: z.union([z.string().trim().email().max(254), z.literal("")]),
  phone: z.string().trim().max(40).regex(/^[+\d(). -]*$/, "Enter a valid contact number."),
  website: httpUrl,
  socials: socialSchema,
  sortOrder: z.coerce.number().int().min(0).max(999),
}).refine(sponsor => sponsor.tier !== "main" || sponsor.heading !== "", {
  path: ["heading"], message: "Add a display heading for this main sponsor.",
});
