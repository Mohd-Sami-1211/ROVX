// D1 caps a complete row at 2,000,000 bytes, including its metadata.
const PART_BYTES = 1_000_000;

export function splitAttachments(identityProof, vehiclePhoto, partBytes = PART_BYTES) {
  const parts = [];
  for (const [kind, bytes] of [["identity_proof", identityProof], ["vehicle_photo", vehiclePhoto]]) {
    if (!bytes) continue;
    for (let offset = 0; offset < bytes.byteLength; offset += partBytes) {
      parts.push({ kind, part: offset / partBytes, data: bytes.slice(offset, offset + partBytes) });
    }
  }
  return parts;
}
