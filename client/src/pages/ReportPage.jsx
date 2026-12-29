import { ArrowLeft, CheckCircle2, Info } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ErrorMessage, FormField, PageHeading, SuccessMessage } from "../components/common";
import { api, getErrorMessage } from "../services/api";
import { ITEM_CATEGORIES, isFutureDate } from "../utils/format";

const today = new Date().toISOString().slice(0, 10);

export default function ReportPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const initialType = ["lost", "found"].includes(searchParams.get("type")) ? searchParams.get("type") : "lost";
  const [form, setForm] = useState({
    type: initialType,
    title: "",
    description: "",
    category: "",
    location: "",
    incidentDate: today,
  });
  const [error, setError] = useState("");
  const [successItem, setSuccessItem] = useState(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSuccessItem(null);
    if (isFutureDate(form.incidentDate)) {
      setError("Incident date cannot be in the future.");
      return;
    }
    const body = {
      ...form,
      title: form.title.trim(),
      description: form.description.trim(),
      location: form.location.trim(),
    };
    if (!body.title || !body.description || !body.location) {
      setError("Please complete each required field.");
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post("/items", body);
      setSuccessItem(data.item);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "We couldn’t save your report."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="page-wrap">
      <div className="container form-page-container">
        <Link to="/dashboard" className="back-link"><ArrowLeft size={16} /> Back to dashboard</Link>
        <PageHeading
          eyebrow="New community report"
          title={form.type === "lost" ? "Report a lost item" : "Report a found item"}
          description="A few helpful details make reports easier to recognize and compare."
        />
        {successItem ? (
          <div className="success-panel">
            <span className="success-panel-icon"><CheckCircle2 size={25} /></span>
            <h2>Your report is live</h2>
            <p>Thanks for adding a real report to FindIt. You can view it now or continue managing your reports.</p>
            <div className="inline-actions centered-actions">
              <Link to={`/items/${successItem._id}`} className="button button-primary">View report</Link>
              <button type="button" className="button button-secondary" onClick={() => navigate("/reports")}>My reports</button>
            </div>
          </div>
        ) : (
          <form className="content-panel report-form" onSubmit={handleSubmit}>
            <ErrorMessage>{error}</ErrorMessage>
            <div className="form-section-heading">
              <span className="step-number">01</span><div><h2>What happened?</h2><p>Choose the report type and describe the item.</p></div>
            </div>
            <div className="type-choice-grid">
              <label className={`type-choice${form.type === "lost" ? " type-choice-selected" : ""}`}>
                <input type="radio" name="type" value="lost" checked={form.type === "lost"} onChange={() => setForm({ ...form, type: "lost" })} />
                <span className="type-choice-icon type-icon-lost">L</span><span><strong>I lost an item</strong><small>Share what you’re trying to find.</small></span>
              </label>
              <label className={`type-choice${form.type === "found" ? " type-choice-selected" : ""}`}>
                <input type="radio" name="type" value="found" checked={form.type === "found"} onChange={() => setForm({ ...form, type: "found" })} />
                <span className="type-choice-icon type-icon-found">F</span><span><strong>I found an item</strong><small>Help its owner discover it.</small></span>
              </label>
            </div>
            <div className="form-grid">
              <FormField label="Item title" id="report-title" hint="Use a clear, recognizable name.">
                <input id="report-title" required maxLength={120} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Blue canvas backpack" />
              </FormField>
              <FormField label="Category" id="report-category">
                <select id="report-category" required value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
                  <option value="" disabled>Select a category</option>
                  {ITEM_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                </select>
              </FormField>
              <FormField label="Description" id="report-description" hint="Avoid including private contact details.">
                <textarea id="report-description" required maxLength={2000} rows={5} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Describe details that could help someone recognize it." />
              </FormField>
            </div>
            <div className="form-section-heading form-section-spaced">
              <span className="step-number">02</span><div><h2>Where and when?</h2><p>Use the closest helpful location and the incident date.</p></div>
            </div>
            <div className="form-grid form-grid-two">
              <FormField label="Location" id="report-location" hint="The location is shown publicly on your report.">
                <input id="report-location" required maxLength={200} value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} placeholder="e.g. Central Library" />
              </FormField>
              <FormField label="Incident date" id="report-date">
                <input id="report-date" type="date" required max={today} value={form.incidentDate} onChange={(event) => setForm({ ...form, incidentDate: event.target.value })} />
              </FormField>
            </div>
            <div className="report-privacy-note"><Info size={17} /><span>Reports are public. Keep contact information and private identifying evidence out of the title, description, and location.</span></div>
            <div className="form-actions report-submit">
              <button className="button button-primary button-large" type="submit" disabled={busy}>{busy ? "Publishing..." : "Publish report"}</button>
              <SuccessMessage>{successItem ? "Report published." : ""}</SuccessMessage>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
