"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, ClipboardList, Image, LogOut, Mail, Plus, RefreshCw, Search } from "lucide-react";
import { MAX_SPONSOR_LOGO_BYTES, SPONSOR_LOGO_TYPES, socialNetworks } from "../lib/sponsor-fields";
import { prepareSponsorLogo } from "../lib/sponsor-logo";

const endpoint = "/api/admin";
const decisions = { pending: "Pending", accepted: "Accepted", rejected: "Rejected", waitlisted: "Waitlisted" };
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const blankSponsor = { id: "", name: "", tier: "normal", heading: "", about: "", address: "", email: "", phone: "", website: "", sortOrder: 0, socials: {} };

async function request(body, section) {
  const options = body instanceof FormData ? { method: "POST", body } : body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : { cache: "no-store" };
  const response = await fetch(section ? `${endpoint}?section=${section}` : endpoint, options);
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const fallback = response.status === 413 && body instanceof FormData
      ? "This sponsor logo is too large. Please choose a smaller image."
      : "The request could not be completed.";
    const error = new Error(data?.error || fallback);
    error.status = response.status;
    throw error;
  }
  if (!data) throw new Error("The dashboard returned an unexpected response.");
  return data;
}

function Applications({ applications, busy, run }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const search = query.trim().toLowerCase();
  const matching = applications.filter(application =>
    (filter === "all" || (filter === "unreviewed" ? !application.reviewedAt : application.decision === filter)) &&
    [application.fullName, application.reference, application.email, application.vehicleNumber]
      .some(value => value?.toLowerCase().includes(search))
  );
  return <>
    <div className="admin-metrics">
      {[["Applications", applications.length], ["Reviewed", applications.filter(a => a.reviewedAt).length],
        ["Accepted", applications.filter(a => a.decision === "accepted").length], ["Waitlisted", applications.filter(a => a.decision === "waitlisted").length]]
        .map(([label, count]) => <div key={label}><span>{label}</span><strong>{count}</strong></div>)}
    </div>
    <div className="admin-panel">
      <div className="admin-section-head"><div><h2>Applications</h2><p>Open an application to review details and documents.</p></div></div>
      <div className="admin-toolbar">
        <label className="admin-search"><Search size={17} aria-hidden="true"/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Name, reference, email or vehicle number" aria-label="Search applications"/></label>
        <select value={filter} onChange={event => setFilter(event.target.value)} aria-label="Application filter">
          <option value="all">All applications</option><option value="unreviewed">Unreviewed</option>
          {Object.entries(decisions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {!matching.length && <p className="admin-empty">{applications.length ? "No applications match this search." : "Applications will appear here as they come in."}</p>}
      <div className="admin-applications">
        {matching.map(application => <ApplicationRow key={application.id} application={application} busy={busy} run={run}/>)}
      </div>
    </div>
  </>;
}

function ApplicationRow({ application, busy, run }) {
  const [expanded, setExpanded] = useState(false);
  return <details className="admin-application" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary><span><strong>{application.fullName}</strong><small>{application.reference} · {application.vehicleMake} {application.vehicleModel}</small></span>
      <span className="admin-summary-tags">{application.reviewedAt && <span className="admin-tag">Reviewed</span>}<span className={`admin-tag ${application.decision}`}>{decisions[application.decision]}</span></span>
    </summary>
    {expanded && <div className="admin-application-body">
      <dl>{[
        ["Email", application.email], ["Phone", application.phone], ["City", application.city],
        ["Received", date.format(application.createdAt)], ["Vehicle number", application.vehicleNumber],
        ["Vehicle category", ({ "2-wheeler": "2 Wheeler", "4-wheeler-4x2": "4 Wheeler 4x2", "4-wheeler-4x4": "4 Wheeler 4x4" })[application.vehicleCategory] || application.driveType],
        ["Vehicle", `${application.vehicleMake} ${application.vehicleModel} (${application.vehicleYear})`],
        ["Experience", application.experience], ["Club or team", application.teamName], ["Accommodation", application.optingForStay ? "Requested" : "No request"],
        ["Consent", application.consent ? `Recorded (${application.consentVersion})` : "No record"],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>)}</dl>
      {application.notes && <p className="admin-notes">{application.notes}</p>}
      <div className="admin-files">
        {[[application.identityProofType, "identity_proof", "Download identity proof"], [application.vehiclePhotoType, "vehicle_photo", "Download vehicle photo"]]
          .filter(([type]) => type).map(([, kind, label]) => <a key={kind} href={`${endpoint}?id=${application.id}&attachment=${kind}`}>{label}<ArrowUpRight size={14} aria-hidden="true"/></a>)}
      </div>
      <div className="admin-action-row">
        <label className="admin-review"><input type="checkbox" checked={Boolean(application.reviewedAt)} disabled={busy}
          onChange={event => run({ action: "review", id: application.id, reviewed: event.target.checked }, "Review saved.")}/> Reviewed</label>
        <div>
          {[["accepted", "Accept"], ["rejected", "Reject"], ["waitlisted", "Waitlist"]].map(([decision, label]) =>
            <button type="button" key={decision} className={decision === "accepted" ? "admin-primary" : ""} disabled={busy || application.decision === decision}
              onClick={() => {
                if (window.confirm(`${label} ${application.fullName}’s application?`)) run({
                  action: "decision", id: application.id, decision, version: application.decisionVersion,
                }, `Decision saved: ${decisions[decision]}.`);
              }}>{label}</button>
          )}
        </div>
      </div>
    </div>}
  </details>;
}

function SponsorEditor({ sponsors, busy, run }) {
  const [editing, setEditing] = useState(null);
  const [tier, setTier] = useState("normal");
  const [preparingLogo, setPreparingLogo] = useState(false);
  function open(sponsor) {
    setEditing(sponsor);
    setTier(sponsor.tier);
  }
  async function save(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const fields = ["name", "heading", "about", "address", "email", "phone", "website", "sortOrder"];
    const body = new FormData();
    body.set("sponsor", JSON.stringify({
      id: editing.id, tier, ...Object.fromEntries(fields.map(key => [key, values.get(key) ?? ""])),
      socials: Object.fromEntries(Object.keys(socialNetworks).map(key => [key, values.get(key)])),
    }));
    const logo = values.get("logo");
    const saved = await run(async () => {
      if (logo?.size) {
        setPreparingLogo(logo.size > MAX_SPONSOR_LOGO_BYTES);
        try { body.set("logo", await prepareSponsorLogo(logo)); }
        finally { setPreparingLogo(false); }
      }
      return body;
    }, "Sponsor saved. The homepage now shows the update.");
    if (saved) setEditing(null);
  }
  return <div className="admin-panel">
    <div className="admin-section-head"><div><h2>Sponsors</h2><p>Main sponsors get featured cards. Normal sponsors appear in the moving logo band.</p></div>
      <button type="button" className="admin-primary" disabled={busy} onClick={() => open(blankSponsor)}><Plus size={16}/> Add sponsor</button>
    </div>
    {editing && <form key={editing.id || "new"} onSubmit={save} className="admin-sponsor-form">
      <h3>{editing.id ? `Edit ${editing.name}` : "New sponsor"}</h3>
      <div className="admin-form-grid">
        <label>Sponsor name<input name="name" defaultValue={editing.name} required minLength={2} maxLength={100}/></label>
        <label>Sponsor tier<select value={tier} onChange={event => setTier(event.target.value)}><option value="normal">Normal sponsor</option><option value="main">Main sponsor</option></select></label>
        {tier === "main" && <label className="admin-wide">Highlighted heading<input name="heading" defaultValue={editing.heading} placeholder="E.g. Title Sponsor" required maxLength={72}/></label>}
        <label>Logo<input name="logo" type="file" accept={SPONSOR_LOGO_TYPES.join(",")} required={!editing.id}/><small>JPEG, PNG or WebP. Larger logos are resized automatically.</small></label>
        <label>Display order<input name="sortOrder" type="number" min={0} max={999} defaultValue={editing.sortOrder} required/></label>
        <label className="admin-wide">About<textarea name="about" defaultValue={editing.about} required maxLength={1500} rows={4}/></label>
        <label className="admin-wide">Address<input name="address" defaultValue={editing.address} maxLength={300}/></label>
        <label>Contact email<input name="email" type="email" defaultValue={editing.email}/></label>
        <label>Contact phone<input name="phone" type="tel" defaultValue={editing.phone}/></label>
        <label className="admin-wide">Website<input name="website" type="url" defaultValue={editing.website} placeholder="https://"/></label>
        {Object.entries(socialNetworks).map(([key, { label }]) => <label key={key}>{label}<input name={key} defaultValue={editing.socials[key] || ""} placeholder="URL or @handle" maxLength={300}/></label>)}
      </div>
      <div className="admin-action-row"><button type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
        <button className="admin-primary" disabled={busy}>{preparingLogo ? "Optimizing logo…" : busy ? "Saving…" : "Save sponsor"}</button></div>
    </form>}
    {!sponsors.length && <p className="admin-empty">Add your first sponsor to publish its logo and details.</p>}
    <div className="admin-sponsor-list">{sponsors.map(sponsor => <div key={sponsor.id}>
      <img src={`/api/sponsors?logo=${sponsor.id}${sponsor.logoVersion ? `&v=${sponsor.logoVersion}` : ""}`} alt="" loading="lazy" decoding="async"/>
      <span><strong>{sponsor.name}</strong><small>{sponsor.tier === "main" ? sponsor.heading : "Normal sponsor"}</small></span>
      <div><button type="button" disabled={busy} onClick={() => open(sponsor)}>Edit</button>
        <button type="button" disabled={busy} onClick={() => {
          if (window.confirm(`Remove ${sponsor.name} from the homepage?`)) {
            if (editing?.id === sponsor.id) setEditing(null);
            run({ action: "delete-sponsor", id: sponsor.id }, "Sponsor removed.");
          }
        }}>Remove</button></div>
    </div>)}</div>
  </div>;
}

function EmailPanel({ data, busy, run }) {
  const pending = data.emails.filter(email => !email.sentAt && !email.superseded);
  return <div className="admin-panel">
    <div className="admin-section-head"><div><h2>Email delivery</h2><p>{data.emailConfigured ? "Sender: bagspackgo01@gmail.com" : "Gmail credentials are required to deliver queued emails."}</p></div>
      <button type="button" disabled={busy || !data.emailConfigured || !pending.length}
        onClick={() => run({ action: "retry-email" }, "Delivery requested. Refresh shortly for the latest status.")}>Retry pending ({pending.length})</button>
    </div>
    {!data.emails.length && <p className="admin-empty">Email activity will appear here.</p>}
    <div className="admin-email-list">{data.emails.map(email => <div key={email.id}><span><strong>{email.reference}</strong><small>{email.kind === "receipt" ? "Submission receipt" : `${decisions[email.kind]} decision`}</small></span>
      <span><strong>{email.sentAt ? "Sent" : email.superseded ? "Superseded" : email.lastError ? "Delivery failed" : "Queued"}</strong>
        {email.sentAt ? <small>{date.format(email.sentAt)}</small> : !email.superseded && email.lastError && <small>{email.lastError}</small>}</span>
    </div>)}</div>
  </div>;
}

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState("applications");

  useEffect(() => {
    let current = true;
    request(undefined, "applications").then(result => { if (current) setData({ applications: result.applications }); }).catch(failure => {
      if (current && failure.status !== 401) setError(failure.message);
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, []);

  async function loadSection(section) {
    const result = await request(undefined, section);
    setData(current => ({ ...current, [section]: section === "email" ? result : result[section] }));
  }

  async function run(source, message = "", section = tab) {
    if (busy) return false;
    setBusy(true);
    setError("");
    setNotice("");
    let body;
    try {
      body = typeof source === "function" ? await source() : source;
      if (!body) {
        await loadSection(section);
      } else {
        const result = await request(body);
        if (body.action === "logout") setData(null);
        if (body.action === "login") {
          setTab("applications");
          setData({ applications: result.applications });
        }
        if (body.action === "review" || body.action === "decision") {
          setData(current => ({
            ...current,
            applications: current.applications.map(application =>
              application.id === body.id ? { ...application, ...result } : application),
            email: body.action === "decision" ? undefined : current.email,
          }));
        }
        if (body instanceof FormData) {
          const logoVersion = body.has("logo") ? Date.now() : undefined;
          setData(current => {
            const previous = current.sponsors.find(sponsor => sponsor.id === result.id);
            const sponsors = [...current.sponsors.filter(sponsor => sponsor.id !== result.id),
              { ...result, logoVersion: logoVersion ?? previous?.logoVersion }];
            sponsors.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
            return { ...current, sponsors };
          });
        }
        if (body.action === "delete-sponsor") {
          setData(current => ({
            ...current,
            sponsors: current.sponsors.filter(sponsor => sponsor.id !== body.id),
          }));
        }
      }
      setNotice(message);
      return true;
    } catch (failure) {
      if (failure.status === 401) setData(null);
      if (failure.status === 409 && body?.action === "decision") await loadSection("applications").catch(() => {});
      setError(failure.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function openTab(section) {
    setTab(section);
    setNotice("");
    setError("");
    if (!data[section]) run(undefined, "", section);
  }

  return <main className="admin-site">
    <header className="admin-header"><div><a href="/" aria-label="ROVX homepage"><img src="/media/rovx-logo.png" alt="ROVX"/></a><span>Organizer dashboard</span></div>
      {data ? <div><button type="button" disabled={busy} onClick={() => run()}><RefreshCw size={16}/> Refresh</button>
        <button type="button" disabled={busy} onClick={() => run({ action: "logout" })}><LogOut size={16}/> Sign out</button></div>
        : <a href="/"><ArrowLeft size={15}/> Event website</a>}
    </header>
    {loading ? <div className="admin-login admin-panel"><p role="status">Opening dashboard…</p></div> :
      !data ? <div className="admin-login admin-panel"><h1>Organizer sign-in</h1>
        <form onSubmit={async event => {
          event.preventDefault();
          const form = event.currentTarget;
          const password = new FormData(form).get("password");
          if (await run({ action: "login", password })) form.reset();
        }}>
          <label>Administrator password<input type="password" name="password" autoComplete="current-password" maxLength={512} required/></label>
          {error && <p className="admin-error" role="alert">{error}</p>}
          <button className="admin-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form></div> :
      <div className="admin-workspace"><h1>Event management</h1>
        <nav className="admin-tabs" aria-label="Dashboard sections">{[
          ["applications", "Applications", ClipboardList], ["sponsors", "Sponsors", Image], ["email", "Email", Mail],
        ].map(([key, label, Icon]) => <button type="button" key={key} aria-pressed={tab === key} disabled={busy} onClick={() => openTab(key)}><Icon size={16}/>{label}</button>)}</nav>
        {error && <p className="admin-error" role="alert">{error}</p>}
        {notice && <p className="admin-notice" role="status">{notice}</p>}
        {!data[tab] && busy && <div className="admin-panel"><p role="status">Loading {tab}…</p></div>}
        {tab === "applications" && data.applications && <Applications applications={data.applications} busy={busy} run={run}/>}
        {tab === "sponsors" && data.sponsors && <SponsorEditor sponsors={data.sponsors} busy={busy} run={run}/>}
        {tab === "email" && data.email && <EmailPanel data={data.email} busy={busy} run={run}/>}
      </div>}
  </main>;
}
