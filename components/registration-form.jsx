"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CheckCheck, LoaderCircle, LockKeyhole, Send } from "lucide-react";
import { MAX_UPLOAD_BYTES, MAX_VEHICLE_NUMBER_LENGTH, UPLOAD_LIMIT_LABEL, uploadFields, vehicleCategories, vehicleNumberPattern } from "../lib/registration-fields.js";
import ParticipantPrivacyNotice from "./participant-privacy-notice";

const initialValues = {
  fullName: "", email: "", phone: "", city: "",
  vehicleCategory: "", vehicleNumber: "", vehicleMake: "", vehicleModel: "", vehicleYear: "",
  vehiclePhoto: null, identityProof: null, optingForStay: false,
  experience: "", teamName: "", notes: "", website: "", consent: false,
};
const driverFields = ["fullName", "email", "phone", "city"];

export default function RegistrationForm() {
  const [step, setStep] = useState(1);
  const [values, setValues] = useState(initialValues);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [retryPending, setRetryPending] = useState(false);
  const idempotencyKey = useRef(null);
  const pendingPayload = useRef(null);
  const heading = useRef(null);
  const form = useRef(null);
  const focusAfterUpdate = useRef(null);

  useEffect(() => {
    if (!focusAfterUpdate.current) return;
    const target = focusAfterUpdate.current;
    focusAfterUpdate.current = null;
    const element = target === "heading" ? heading.current : form.current?.elements.namedItem(target);
    element?.focus();
  }, [step, receipt, fieldErrors]);

  function update(event) {
    const { name, value, type, checked, files } = event.target;
    const nextValue = type === "checkbox" ? checked : value;
    setValues(current => ({ ...current, [name]: files ? files[0] ?? null : nextValue }));
    if (fieldErrors[name]) setFieldErrors(current => ({ ...current, [name]: undefined }));
    if (error && !retryPending) setError("");
  }

  function fieldProps(name) {
    return {
      id: `registration-${name}`, name, onChange: update,
      ...(name in uploadFields ? {} : { value: values[name] }),
      disabled: submitting || retryPending,
      "aria-invalid": Boolean(fieldErrors[name]),
      "aria-describedby": fieldErrors[name] ? `registration-${name}-error` : undefined,
    };
  }

  function fieldError(name) {
    return fieldErrors[name]
      ? <span className="field-error" id={`registration-${name}-error`}>{fieldErrors[name]}</span>
      : null;
  }

  function uploadField(name, required) {
    const { label, types, formats } = uploadFields[name];
    const input = fieldProps(name);
    const hintId = `registration-${name}-hint`;
    return (
      <label className="full" htmlFor={input.id}>
        {label} {required ? "*" : <span>(optional)</span>}
        <input {...input} type="file" accept={types.join(",")} required={required}
          aria-describedby={[hintId, input["aria-describedby"]].filter(Boolean).join(" ")} />
        <small className="upload-hint" id={hintId}>{formats}. Up to {UPLOAD_LIMIT_LABEL}.</small>
        {fieldError(name)}
      </label>
    );
  }

  function changeStep(nextStep) {
    focusAfterUpdate.current = "heading";
    setStep(nextStep);
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting) return;
    if (step === 1) {
      if (form.current?.reportValidity()) changeStep(2);
      return;
    }
    const { identityProof, vehiclePhoto, ...details } = values;
    const oversized = Object.keys(uploadFields).filter(name => values[name]?.size > MAX_UPLOAD_BYTES);
    if (!retryPending && oversized.length) {
      focusAfterUpdate.current = oversized[0];
      setFieldErrors(Object.fromEntries(oversized.map(name => [name, `${uploadFields[name].label} must be ${UPLOAD_LIMIT_LABEL} or smaller.`])));
      return;
    }
    setSubmitting(true);
    setError("");
    setFieldErrors({});
    try {
      if (!idempotencyKey.current) idempotencyKey.current = crypto.randomUUID();
      if (!pendingPayload.current) {
        const payload = new FormData();
        payload.set("application", JSON.stringify({ ...details, idempotencyKey: idempotencyKey.current }));
        payload.set("identityProof", identityProof);
        if (vehiclePhoto) payload.set("vehiclePhoto", vehiclePhoto);
        pendingPayload.current = payload;
      }
      const response = await fetch("/api/registrations", {
        method: "POST", credentials: "same-origin",
        body: pendingPayload.current, signal: AbortSignal.timeout(60000),
      });
      const data = await response.json().catch(() => null);
      if (response.ok && typeof data?.reference === "string") {
        focusAfterUpdate.current = "heading";
        setReceipt(data);
        setRetryPending(false);
        return;
      }
      if (response.status >= 500 || response.ok) {
        setRetryPending(true);
        setError("We couldn't confirm receipt just yet. Your details are kept in this open form. Retry the same application below to avoid a duplicate.");
        return;
      }
      pendingPayload.current = null;
      setRetryPending(false);
      setError(data?.error || "Your application could not be submitted. Please check your details and try again.");
      if (data?.fieldErrors) {
        const errors = data.fieldErrors;
        setFieldErrors(errors);
        const firstDriverError = driverFields.find(name => errors[name]);
        const firstField = firstDriverError || Object.keys(errors).find(name => name in initialValues && name !== "website");
        if (firstDriverError) setStep(1);
        focusAfterUpdate.current = firstField || "heading";
      }
    } catch {
      setRetryPending(true);
      setError("The connection was interrupted. Keep this page open and retry below. We'll reuse your submission reference to avoid a duplicate application.");
    } finally {
      setSubmitting(false);
    }
  }

  if (receipt) {
    return (
      <div className="registration-card success-panel" role="status">
        <span className="success-icon"><CheckCheck size={32} aria-hidden="true" /></span>
        <p className="eyebrow">APPLICATION RECEIVED</p>
        <h3 ref={heading} tabIndex={-1}>YOU'RE ON OUR RADAR.</h3>
        <p>Thanks, {values.fullName.trim().split(" ")[0]}. Your ROVX–Bhaderwah 26 application has been received.</p>
        <div className="reference"><span>Your application reference</span><strong>{receipt.reference}</strong></div>
        <p>Save this reference. Your race entry is subject to organizer review. No payment has been collected.</p>
        <p className="form-note">13 December 2026 · Jai Valley, Bhaderwah</p>
      </div>
    );
  }

  const experienceOptions = [
    { value: "first-timer", label: "First-timer" },
    { value: "enthusiast", label: "Offroad enthusiast" },
    { value: "experienced", label: values.vehicleCategory === "2-wheeler" ? "Experienced rider" : "Experienced driver" },
  ];
  const isBike = values.vehicleCategory === "2-wheeler";

  return (
    <div className="registration-card" id="participant-registration">
      <div className="form-progress" aria-label={`Step ${step} of 2`}>
        <span className={step === 1 ? "active" : "complete"} aria-current={step === 1 ? "step" : undefined}>
          <b>{step > 1 ? <Check size={14} aria-hidden="true" /> : "01"}</b> THE DRIVER
        </span>
        <span className={step === 2 ? "active" : ""} aria-current={step === 2 ? "step" : undefined}>
          <b>02</b> THE MACHINE
        </span>
      </div>
      <div className="form-heading">
        <h3 ref={heading} tabIndex={-1}>{step === 1 ? "LET'S MEET THE DRIVER." : "TELL US ABOUT YOUR RIDE."}</h3>
        <p>{step === 1 ? "Your first step to the start line. All fields below are required." : "Select your vehicle category to continue. Fields marked * are required."}</p>
      </div>
      <form ref={form} onSubmit={submit} aria-busy={submitting}>
        {step === 1 && (
          <div className="form-grid">
            <label className="full" htmlFor="registration-fullName">Full name *<input {...fieldProps("fullName")} autoComplete="name" placeholder="Your name" minLength={2} maxLength={100} required />{fieldError("fullName")}</label>
            <label htmlFor="registration-email">Email address *<input {...fieldProps("email")} type="email" autoComplete="email" placeholder="you@example.com" maxLength={254} required />{fieldError("email")}</label>
            <label htmlFor="registration-phone">Phone number *<input {...fieldProps("phone")} type="tel" autoComplete="tel" placeholder="+91 98765 43210" pattern={"\\+?[0-9\\(\\) .\\-]{8,30}"} minLength={8} maxLength={30} required />{fieldError("phone")}</label>
            <label className="full" htmlFor="registration-city">City *<input {...fieldProps("city")} autoComplete="address-level2" placeholder="Where are you coming from?" minLength={2} maxLength={100} required />{fieldError("city")}</label>
          </div>
        )}
        <div hidden={step !== 2}>
          <fieldset className="form-grid ride-fields" disabled={step !== 2}>
            <label className="full" htmlFor="registration-vehicleCategory">Vehicle category *
              <select {...fieldProps("vehicleCategory")} required>
                <option value="" disabled>Select your vehicle category</option>
                {vehicleCategories.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
              {fieldError("vehicleCategory")}
            </label>
            {values.vehicleCategory && (
              <>
                <label className="full" htmlFor="registration-vehicleNumber">Vehicle number *
                  <input {...fieldProps("vehicleNumber")} autoComplete="off" autoCapitalize="characters" spellCheck={false}
                    placeholder="e.g. JK02 AB 1234" minLength={3} maxLength={MAX_VEHICLE_NUMBER_LENGTH} pattern={vehicleNumberPattern} required />
                  {fieldError("vehicleNumber")}
                </label>
                <label htmlFor="registration-vehicleMake">Vehicle make *<input {...fieldProps("vehicleMake")} autoComplete="off" placeholder={isBike ? "e.g. Hero" : "e.g. Mahindra"} maxLength={80} required />{fieldError("vehicleMake")}</label>
                <label htmlFor="registration-vehicleModel">Vehicle model *<input {...fieldProps("vehicleModel")} autoComplete="off" placeholder={isBike ? "e.g. Xpulse" : "e.g. Thar"} maxLength={80} required />{fieldError("vehicleModel")}</label>
                <label htmlFor="registration-vehicleYear">Model year *<input {...fieldProps("vehicleYear")} type="number" inputMode="numeric" placeholder="2024" min={1950} max={2027} step={1} required />{fieldError("vehicleYear")}</label>
                <label htmlFor="registration-experience">Offroad experience *
                  <select {...fieldProps("experience")} required>
                    <option value="" disabled>Select experience level</option>
                    {experienceOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                  </select>
                  {fieldError("experience")}
                </label>
                <label htmlFor="registration-teamName">Team / club <span>(optional)</span><input {...fieldProps("teamName")} autoComplete="organization" placeholder="Your crew" maxLength={100} />{fieldError("teamName")}</label>
                {uploadField("vehiclePhoto", false)}
                {uploadField("identityProof", true)}
                <label className="full" htmlFor="registration-notes">Anything we should know? <span>(optional)</span><textarea {...fieldProps("notes")} placeholder="Vehicle modifications, accessibility needs, or a question for the team…" maxLength={1200} rows={3} />{fieldError("notes")}</label>
                <label className="consent full" htmlFor="registration-optingForStay">
                  <input {...fieldProps("optingForStay")} value="yes" type="checkbox" checked={values.optingForStay} />
                  <span>I would like to request the two complimentary nights of accommodation. {fieldError("optingForStay")}</span>
                </label>
                <label className="consent full" htmlFor="registration-consent">
                  <input {...fieldProps("consent")} value="yes" type="checkbox" checked={values.consent} required />
                  <span>I agree to the <a href="#privacy" onClick={() => { document.getElementById("privacy").open = true; }}>privacy and participation notice</a> and consent to the use of my information to review my application. *{fieldError("consent")}</span>
                </label>
              </>
            )}
          </fieldset>
        </div>
        <div className="honeypot" hidden aria-hidden="true"><label htmlFor="registration-website">Leave this field empty<input id="registration-website" name="website" type="text" value={values.website} onChange={update} tabIndex={-1} autoComplete="off" /></label></div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          {step === 2 && <button type="button" className="back-button" onClick={() => changeStep(1)} disabled={submitting || retryPending}><ArrowLeft size={16} aria-hidden="true" /> Back</button>}
          {(step === 1 || values.vehicleCategory) && <button type="submit" className="button button-red submit-button" disabled={submitting}>
            {submitting ? <><LoaderCircle className="spin" size={18} aria-hidden="true" /> Sending application…</> : step === 1 ? <>NEXT: YOUR MACHINE <ArrowRight size={18} aria-hidden="true" /></> : retryPending ? <>RETRY APPLICATION <Send size={17} aria-hidden="true" /></> : <>SEND APPLICATION <ArrowRight size={18} aria-hidden="true" /></>}
          </button>}
        </div>
        <p className="form-note"><LockKeyhole size={13} aria-hidden="true" /> Your application goes to the event team for review.</p>
      </form>
      <ParticipantPrivacyNotice />
    </div>
  );
}
