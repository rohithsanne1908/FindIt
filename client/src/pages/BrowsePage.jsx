import { ListFilter, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { EmptyState, ErrorMessage, ItemCard, LoadingState, PageHeading, Pagination } from "../components/common";
import { api, getErrorMessage } from "../services/api";
import { ITEM_CATEGORIES } from "../utils/format";

const initialFilters = { type: "", category: "", status: "open", location: "" };

export default function BrowsePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState(() => ({
    ...initialFilters,
    type: searchParams.get("type") || "",
    category: searchParams.get("category") || "",
    location: searchParams.get("location") || "",
  }));
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const params = { page, limit: 12 };
    Object.entries(filters).forEach(([key, value]) => {
      if (value) {
        params[key] = value;
      }
    });
    api.get("/items", { params })
      .then(({ data: response }) => { if (active) setData(response); })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError, "We couldn’t load reports.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filters, page]);

  function applyFilters(event) {
    event.preventDefault();
    setPage(1);
    const next = new URLSearchParams();
    if (filters.type) next.set("type", filters.type);
    if (filters.category) next.set("category", filters.category);
    if (filters.location.trim()) next.set("location", filters.location.trim());
    setSearchParams(next, { replace: true });
  }

  function updateFilters(nextFilters) {
    setLoading(true);
    setError("");
    setFilters(nextFilters);
    setPage(1);
  }

  function clearFilters() {
    setLoading(true);
    setError("");
    setFilters(initialFilters);
    setPage(1);
    setSearchParams({}, { replace: true });
  }

  function changePage(nextPage) {
    setLoading(true);
    setError("");
    setPage(nextPage);
  }

  return (
    <section className="page-wrap">
      <div className="container">
        <PageHeading
          eyebrow="Community reports"
          title="Browse lost & found"
          description="Explore public reports and see whether something looks familiar."
        />
        <form className="filter-panel" onSubmit={applyFilters}>
          <div className="filter-panel-title"><span className="filter-icon"><ListFilter size={17} /></span><strong>Refine reports</strong></div>
          <div className="filter-grid">
            <label className="form-field"><span>Report type</span><select value={filters.type} onChange={(event) => updateFilters({ ...filters, type: event.target.value })}><option value="">Lost and found</option><option value="lost">Lost</option><option value="found">Found</option></select></label>
            <label className="form-field"><span>Category</span><select value={filters.category} onChange={(event) => updateFilters({ ...filters, category: event.target.value })}><option value="">All categories</option>{ITEM_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
            <label className="form-field"><span>Status</span><select value={filters.status} onChange={(event) => updateFilters({ ...filters, status: event.target.value })}><option value="">Any status</option><option value="open">Open</option><option value="resolved">Resolved</option></select></label>
            <label className="form-field"><span>Location</span><div className="input-with-icon"><Search size={16} /><input value={filters.location} maxLength={200} placeholder="Exact location" onChange={(event) => updateFilters({ ...filters, location: event.target.value })} /></div></label>
          </div>
          <div className="filter-actions">
            <button className="button button-primary button-small" type="submit">Apply filters</button>
            <button className="button button-quiet button-small" type="button" onClick={clearFilters}>Clear</button>
          </div>
        </form>

        <div className="results-heading">
          <div><h2>{data?.pagination?.total ?? "Reports"} <span>reports</span></h2><p>Public item details only; reporter identity stays private.</p></div>
        </div>
        <ErrorMessage>{error}</ErrorMessage>
        {loading ? <LoadingState label="Finding reports..." /> : data?.items?.length ? (
          <>
            <div className="item-grid">{data.items.map((item) => <ItemCard item={item} key={item._id} />)}</div>
            <Pagination pagination={data.pagination} onPageChange={changePage} />
          </>
        ) : (
          <EmptyState title="No reports match those filters" description="Try another category or location, or clear your filters to see more." action={{ label: "Clear filters", to: "/items" }} />
        )}
      </div>
    </section>
  );
}
