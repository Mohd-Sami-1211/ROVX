"use client";

import { useEffect, useRef } from "react";
import { ArrowUpRight, Globe, Mail, MapPin, Phone, X } from "lucide-react";
import { socialNetworks } from "../lib/sponsor-fields";

function Logo({ sponsor, inDialog = false }) {
  return <img className="sponsor-logo" src={`/api/sponsors?logo=${sponsor.id}`}
    alt={inDialog ? `${sponsor.name} logo` : ""} loading={inDialog ? "eager" : "lazy"}/>;
}

export function SponsorBand({ sponsors, onSelect, detailsOpen }) {
  const repeats = Math.ceil(5 / sponsors.length);
  return <section className="sponsor-band" aria-labelledby="sponsor-band-title">
    <h2 id="sponsor-band-title">Event sponsors</h2>
    <div className="sponsor-lane">
      <div className="sponsor-track" data-paused={detailsOpen}
        style={{ animationDuration: `${sponsors.length * repeats * 5}s` }}>
        {[false, true].map(duplicate => <div className="sponsor-group" key={String(duplicate)} aria-hidden={duplicate || undefined}>
          {Array.from({ length: repeats }, (_, repeat) => sponsors.map(sponsor =>
            <button className="sponsor-logo-button" type="button" key={`${repeat}-${sponsor.id}`}
              aria-hidden={repeat > 0 || undefined} tabIndex={duplicate || repeat > 0 ? -1 : undefined}
              aria-label={`About ${sponsor.name}`} onClick={() => onSelect(sponsor)}>
              <Logo sponsor={sponsor}/>
            </button>
          ))}
        </div>)}
      </div>
    </div>
  </section>;
}

export function FeaturedSponsors({ sponsors, onSelect }) {
  if (!sponsors.length) return null;
  return <section className="featured-sponsors container" aria-label="Main sponsors">
    {sponsors.map(sponsor => <button type="button" className="featured-sponsor" key={sponsor.id} onClick={() => onSelect(sponsor)}>
      <span className="featured-sponsor-title">{sponsor.heading}</span><Logo sponsor={sponsor}/>
      <span className="featured-sponsor-name">{sponsor.name}<ArrowUpRight size={18}/></span>
    </button>)}
  </section>;
}

const marks = {
  facebook: "M14 21v-8h2.7l.5-3H14V8.2c0-.9.2-1.5 1.5-1.5H17V4a17 17 0 0 0-2.3-.2C12.4 3.8 11 5.2 11 8v2H8.5v3H11v8z",
  x: "M4 4h4.4l4.5 6.1L18.4 4H20l-6.3 7.4L20.5 20h-4.4l-4.8-6.5L5.7 20H4l6.5-7.7L4 4zm3.5 1.4H6.1l10.8 13.2h1.4z",
  youtube: "M4.8 5.5c-1 0-1.8.6-2 1.6a30 30 0 0 0 0 9.8c.2 1 1 1.6 2 1.6h14.4c1 0 1.8-.6 2-1.6a30 30 0 0 0 0-9.8c-.2-1-1-1.6-2-1.6H4.8zM10 9l6 3-6 3z",
  linkedin: "M4.5 7a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5zM3 9h3v12H3zM9 9h3v1.6a4 4 0 0 1 3.6-1.9c3.1 0 4.4 1.9 4.4 5V21h-3v-6.7c0-1.7-.6-2.7-2.1-2.7-1.7 0-2.9 1.2-2.9 2.9V21H9z",
};
function SocialMark({ network }) {
  return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    {network === "instagram" ? <g fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.4" cy="6.8" r=".7"/>
    </g> : <path d={marks[network]} fill="currentColor" fillRule="evenodd"/>}
  </svg>;
}

export function SponsorDialog({ sponsor, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    if (sponsor && !element.open) element.showModal();
  }, [sponsor]);
  return <dialog ref={dialog} className="sponsor-dialog" aria-labelledby="sponsor-dialog-name" onClose={onClose} onClick={event => {
    if (event.target === event.currentTarget) dialog.current.close();
  }}>
    {sponsor && <div className="sponsor-dialog-body">
      <button className="sponsor-dialog-close" type="button" aria-label="Close sponsor details" onClick={() => dialog.current.close()}><X size={21}/></button>
      <Logo sponsor={sponsor} inDialog/>
      <h2 id="sponsor-dialog-name">{sponsor.name}</h2>
      <p className="sponsor-about">{sponsor.about}</p>
      <div className="sponsor-contact">
        {sponsor.address && <span><MapPin size={17} aria-hidden="true"/>{sponsor.address}</span>}
        {sponsor.email && <a href={`mailto:${sponsor.email}`}><Mail size={17} aria-hidden="true"/>{sponsor.email}</a>}
        {sponsor.phone && <a href={`tel:${sponsor.phone}`}><Phone size={17} aria-hidden="true"/>{sponsor.phone}</a>}
        {sponsor.website && <a href={sponsor.website} target="_blank" rel="noreferrer"><Globe size={17} aria-hidden="true"/>Visit website<ArrowUpRight size={14} aria-hidden="true"/></a>}
      </div>
      <div className="sponsor-socials">
        {Object.entries(socialNetworks).filter(([key]) => sponsor.socials[key]).map(([key, { label }]) =>
          <a key={key} href={sponsor.socials[key]} aria-label={`${sponsor.name} on ${label}`} target="_blank" rel="noreferrer"><SocialMark network={key}/></a>
        )}
      </div>
    </div>}
  </dialog>;
}
