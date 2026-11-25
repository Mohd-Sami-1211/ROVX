export const proofBytes = Buffer.from("%PDF-1.4\n% ROVX test fixture\n%%EOF");
export const photoBytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=", "base64");

export function registrationBody(application, {
  identityProof = new File([proofBytes], "proof.pdf", { type: "application/pdf" }),
  vehiclePhoto,
} = {}) {
  const body = new FormData();
  body.set("application", JSON.stringify(application));
  if (identityProof) body.set("identityProof", identityProof);
  if (vehiclePhoto) body.set("vehiclePhoto", vehiclePhoto);
  return body;
}
