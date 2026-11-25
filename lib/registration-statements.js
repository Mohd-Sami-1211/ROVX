export const findReceipt = "SELECT reference, payload_hash AS payloadHash FROM registrations WHERE idempotency_key = ? LIMIT 1";

export const insertRegistration = `
  INSERT INTO registrations (
    id, reference, idempotency_key, payload_hash, event, status, full_name, email, phone, city,
    vehicle_make, vehicle_model, vehicle_year, drive_type, vehicle_category, vehicle_number, opting_for_stay,
    identity_proof_type, vehicle_photo_type, experience, team_name, notes, consent, consent_version, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(idempotency_key) DO NOTHING RETURNING reference, payload_hash AS payloadHash`;

export function registrationValues(application) {
  return [
    application.id, application.reference, application.idempotencyKey, application.payloadHash,
    application.event, application.status, application.fullName, application.email, application.phone,
    application.city, application.vehicleMake, application.vehicleModel, application.vehicleYear,
    application.driveType, application.vehicleCategory, application.vehicleNumber, application.optingForStay ? 1 : 0,
    application.identityProofType, application.vehiclePhotoType, application.experience, application.teamName,
    application.notes, application.consent ? 1 : 0, application.consentVersion, application.createdAt,
  ];
}

export const expireRateBuckets = "DELETE FROM registration_rate_limits WHERE expires_at <= ?";
export const incrementRateBucket = `
  INSERT INTO registration_rate_limits (bucket, attempts, expires_at) VALUES (?, 1, ?)
  ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1 RETURNING attempts`;
