import { MAX_SPONSOR_LOGO_BYTES, SPONSOR_LOGO_TYPES } from "./sponsor-fields.js";

export async function prepareSponsorLogo(file) {
  if (file.type && !SPONSOR_LOGO_TYPES.includes(file.type)) {
    throw new Error("Choose a JPEG, PNG or WebP sponsor logo.");
  }
  if (file.size <= MAX_SPONSOR_LOGO_BYTES) return file;

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try { await image.decode(); }
    catch { throw new Error("This logo could not be opened. Try exporting it again as JPEG, PNG or WebP."); }

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not resize the logo. Upload a logo of 500 KB or less.");
    const longestSide = Math.max(image.naturalWidth, image.naturalHeight);
    for (const side of [1200, 800, 512, 320]) {
      const scale = Math.min(1, side / longestSide);
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/webp", 0.88));
      if (blob?.size && blob.size <= MAX_SPONSOR_LOGO_BYTES && SPONSOR_LOGO_TYPES.includes(blob.type)) {
        const extension = blob.type === "image/webp" ? "webp" : "png";
        return new File([blob], `sponsor-logo.${extension}`, { type: blob.type });
      }
    }
    throw new Error("This logo could not be resized. Please upload a smaller JPEG, PNG or WebP image.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
