import { ChevronDown } from "lucide-react";

export default function ParticipantPrivacyNotice() {
  return (
    <details id="privacy" className="privacy-notice">
      <summary>Participant privacy and participation notice <ChevronDown size={13} aria-hidden="true" /></summary>
      <p>The ROVX organizing team uses the information and documents you submit to verify your identity, review your application, and contact you about the event. If you request accommodation, the team also uses your stay preference to coordinate it. Please use the designated upload field for your proof of identity. For questions about your application or personal data, contact bagspackgo through its official website and include your application reference.</p>
      <p>By submitting this application, you acknowledge that, if your entry is approved, you choose to participate voluntarily and accept the inherent risks of off-road motorsport, including accidents, injury, and property damage. To the extent permitted by applicable law, the event organizers will not be liable for injury, loss, or damage arising from those inherent risks.</p>
    </details>
  );
}
