export function createAdminStore({ all, get, run, selectBytes = column => column, decodeBytes = value => new Uint8Array(value) }) {
  return {
    listApplications: () => all(`
      SELECT id, reference, full_name AS fullName, email, phone, city, vehicle_make AS vehicleMake,
        vehicle_model AS vehicleModel, vehicle_year AS vehicleYear, vehicle_category AS vehicleCategory,
        vehicle_number AS vehicleNumber, drive_type AS driveType, opting_for_stay AS optingForStay,
        experience, team_name AS teamName, notes, consent, consent_version AS consentVersion,
        identity_proof_type AS identityProofType, vehicle_photo_type AS vehiclePhotoType,
        reviewed_at AS reviewedAt, decision, decision_version AS decisionVersion, created_at AS createdAt
      FROM registrations ORDER BY created_at DESC, id`),
    async getAttachment(id, kind) {
      const proof = kind === "identity_proof";
      const [data, type] = proof ? ["identity_proof", "identity_proof_type"] : ["vehicle_photo", "vehicle_photo_type"];
      const registration = await get(`SELECT ${type} AS type, ${selectBytes(data)} AS data FROM registrations WHERE id = ?`, id);
      if (!registration?.type) return null;
      if (registration.data) return { type: registration.type, parts: [decodeBytes(registration.data)] };
      const rows = await all(
        `SELECT ${selectBytes("data")} AS data FROM registration_attachment_parts WHERE registration_id = ? AND kind = ? ORDER BY part`, id, kind,
      );
      return rows.length ? { type: registration.type, parts: rows.map(row => decodeBytes(row.data)) } : null;
    },
    setReviewed: (id, reviewed) => get(
      "UPDATE registrations SET reviewed_at = ? WHERE id = ? RETURNING reviewed_at AS reviewedAt", reviewed ? Date.now() : null, id,
    ),
    setDecision: (id, decision, version) => get(`
      UPDATE registrations SET decision_version = decision_version + (decision <> ?), decision = ?
      WHERE id = ? AND decision_version = ? RETURNING reference, decision, decision_version AS decisionVersion`,
    decision, decision, id, version),
    listEmails: () => all(`
      SELECT e.id, r.reference, e.kind, e.attempts, e.sent_at AS sentAt, e.last_error AS lastError,
        CASE WHEN e.kind <> 'receipt' AND e.decision_version <> r.decision_version THEN 1 ELSE 0 END AS superseded
      FROM registration_emails e JOIN registrations r ON r.id = e.registration_id ORDER BY e.created_at DESC, e.id`),
    pendingEmails: (reference, limit) => all(`
      SELECT e.id, e.kind, r.reference, r.full_name AS fullName, r.email
      FROM registration_emails e JOIN registrations r ON r.id = e.registration_id
      WHERE e.sent_at IS NULL AND COALESCE(e.lease_until, 0) <= ?
        AND (? IS NULL OR r.reference = ?)
        AND (e.kind = 'receipt' OR e.decision_version = r.decision_version)
      ORDER BY e.created_at, e.id LIMIT ?`, Date.now(), reference, reference, limit),
    claimEmail: (id, token) => {
      const now = Date.now();
      return get(`
        UPDATE registration_emails SET claim_token = ?, lease_until = ?, attempts = attempts + 1
        WHERE id = ? AND sent_at IS NULL AND COALESCE(lease_until, 0) <= ?
          AND (kind = 'receipt' OR decision_version = (SELECT decision_version FROM registrations WHERE id = registration_id))
        RETURNING id`, token, now + 120_000, id, now);
    },
    finishEmail: (id, token, error) => run(`
      UPDATE registration_emails SET sent_at = ?, last_error = ?, claim_token = NULL, lease_until = NULL
      WHERE id = ? AND claim_token = ?`, error ? null : Date.now(), error, id, token),
    async listSponsors() {
      const rows = await all(`
        SELECT id, name, tier, heading, about, address, email, phone, website, socials, sort_order AS sortOrder
        FROM sponsors ORDER BY sort_order, name, id`);
      return rows.map(row => ({ ...row, socials: JSON.parse(row.socials) }));
    },
    async sponsorLogo(id) {
      const row = await get(`SELECT ${selectBytes("logo")} AS data, logo_type AS type FROM sponsors WHERE id = ?`, id);
      return row && { ...row, data: decodeBytes(row.data) };
    },
    saveSponsor: (sponsor, logo) => {
      const fields = [sponsor.name, sponsor.tier, sponsor.heading, sponsor.about, sponsor.address, sponsor.email,
        sponsor.phone, sponsor.website, JSON.stringify(sponsor.socials), sponsor.sortOrder];
      if (!sponsor.id) {
        return get(`
          INSERT INTO sponsors (id, name, tier, heading, about, address, email, phone, website, socials, sort_order, logo, logo_type)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`, crypto.randomUUID(), ...fields, logo.data, logo.type);
      }
      return get(`
        UPDATE sponsors SET name = ?, tier = ?, heading = ?, about = ?, address = ?, email = ?, phone = ?,
          website = ?, socials = ?, sort_order = ?, logo = COALESCE(?, logo), logo_type = COALESCE(?, logo_type)
        WHERE id = ? RETURNING id`, ...fields, logo?.data ?? null, logo?.type ?? null, sponsor.id);
    },
    deleteSponsor: (id) => get("DELETE FROM sponsors WHERE id = ? RETURNING id", id),
  };
}
