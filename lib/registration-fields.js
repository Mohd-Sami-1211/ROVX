export const vehicleCategories = [
  { value: "2-wheeler", label: "2 Wheeler" },
  { value: "4-wheeler-4x2", label: "4 Wheeler 4x2" },
  { value: "4-wheeler-4x4", label: "4 Wheeler 4x4" },
];

export const MAX_UPLOAD_BYTES = 2_000_000;
export const UPLOAD_LIMIT_LABEL = "2 MB";
export const MAX_VEHICLE_NUMBER_LENGTH = 20;
export const vehicleNumberPattern = "[A-Za-z0-9]+(?:[ \\-][A-Za-z0-9]+)*";
export const imageTypes = ["image/jpeg", "image/png", "image/webp"];
export const uploadFields = {
  vehiclePhoto: { label: "Vehicle photograph", types: imageTypes, formats: "JPEG, PNG or WebP" },
  identityProof: { label: "Proof of identity", types: [...imageTypes, "application/pdf"], formats: "JPEG, PNG, WebP or PDF" },
};
