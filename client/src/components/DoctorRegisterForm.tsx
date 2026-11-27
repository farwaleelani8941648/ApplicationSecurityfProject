import { useState, type FormEvent } from "react";

export interface DoctorRegistrationDraft {
  email: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  organisation: string;
  specialisation: string;
  deviceName: string;
}

interface Props {
  onSubmit: (draft: DoctorRegistrationDraft) => void;
  busy?: boolean;
}

function browserDeviceName(): string {
  return navigator.userAgent.slice(0, 100);
}

export default function DoctorRegisterForm({ onSubmit, busy = false }: Props) {
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [organisation, setOrganisation] = useState("");
  const [specialisation, setSpecialisation] = useState("");
  const [deviceName, setDeviceName] = useState(browserDeviceName());

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit({ email, firstName, lastName, birthDate, organisation, specialisation, deviceName });
  };

  return (
    <form onSubmit={handleSubmit}>
      <fieldset className="form-fieldset">
        <legend>Identity</legend>

        <div className="form-group">
          <label className="form-label" htmlFor="dr-email">Email address</label>
          <input id="dr-email" className="form-input" type="email" value={email}
            onChange={(e) => setEmail(e.target.value)} disabled={busy} required />
        </div>

        <div className="flex gap-12">
          <div className="form-group" style={{ flex: 1 }}>
            <label className="form-label" htmlFor="dr-first">First name</label>
            <input id="dr-first" className="form-input" type="text" value={firstName}
              onChange={(e) => setFirstName(e.target.value)} disabled={busy} maxLength={255} required />
          </div>
          <div className="form-group" style={{ flex: 1 }}>
            <label className="form-label" htmlFor="dr-last">Last name</label>
            <input id="dr-last" className="form-input" type="text" value={lastName}
              onChange={(e) => setLastName(e.target.value)} disabled={busy} maxLength={255} required />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="dr-birth">Date of birth</label>
          <input id="dr-birth" className="form-input" type="date" value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)} disabled={busy} required />
        </div>
      </fieldset>

      <fieldset className="form-fieldset">
        <legend>Medical organisation</legend>

        <div className="form-group">
          <label className="form-label" htmlFor="dr-org">Organisation</label>
          <input id="dr-org" className="form-input" type="text" value={organisation}
            onChange={(e) => setOrganisation(e.target.value)} disabled={busy} maxLength={255} required />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="dr-spec">Specialisation</label>
          <input id="dr-spec" className="form-input" type="text" value={specialisation}
            onChange={(e) => setSpecialisation(e.target.value)} disabled={busy} maxLength={255} required />
        </div>
      </fieldset>

      <fieldset className="form-fieldset">
        <legend>Trust material</legend>
        <div className="form-group">
          <label className="form-label" htmlFor="dr-device">Device name</label>
          <input id="dr-device" className="form-input" type="text" value={deviceName}
            onChange={(e) => setDeviceName(e.target.value)} disabled={busy} maxLength={100} required />
        </div>
      </fieldset>

      <button className="btn btn-primary btn-full btn-lg mt-8" type="submit" disabled={busy}>
        {busy ? "Creating request…" : "Create doctor registration request"}
      </button>
    </form>
  );
}
