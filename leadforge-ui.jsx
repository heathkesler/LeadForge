import { useState, useEffect, useCallback, useRef } from "react";

// ── API CLIENT ────────────────────────────────────────────────────────────────
const API_BASE = "http://localhost:3001/api";

const api = {
  _token: null,
  setToken(t) { this._token = t; if (t) localStorage.setItem("lf_token", t); else localStorage.removeItem("lf_token"); },
  loadToken() { this._token = localStorage.getItem("lf_token"); },
  headers() { return { "Content-Type": "application/json", ...(this._token ? { Authorization: `Bearer ${this._token}` } : {}) }; },

  async req(method, path, body) {
    const res = await fetch(`${API_BASE}${path}`, { method, headers: this.headers(), ...(body ? { body: JSON.stringify(body) } : {}) });
    const json = await res.json();
    if (!res.ok) {
      const err = new Error(json.error || `HTTP ${res.status}`);
      err.status = res.status;
      err.data = json;
      throw err;
    }
    return json;
  },
  get:    (path)       => api.req("GET",    path),
  post:   (path, body) => api.req("POST",   path, body),
  patch:  (path, body) => api.req("PATCH",  path, body),
  delete: (path)       => api.req("DELETE", path),

  billing: {
    status:   ()              => api.get("/billing/status"),
    plans:    ()              => api.get("/billing/plans"),
    checkout: (plan_id, interval) => api.post("/billing/checkout", { plan_id, interval }),
    portal:   ()              => api.post("/billing/portal"),
  },
};

// ── STATUS CONFIG ─────────────────────────────────────────────────────────────
const STATUS_CFG = {
  new:           { label: "New",           color: "#475569", bg: "#47556922" },
  qualified:     { label: "Qualified",     color: "#6366f1", bg: "#6366f122" },
  contacted:     { label: "Contacted",     color: "#f59e0b", bg: "#f59e0b22" },
  proposal:      { label: "Proposal",      color: "#22d3ee", bg: "#22d3ee22" },
  negotiation:   { label: "Negotiation",   color: "#a78bfa", bg: "#a78bfa22" },
  won:           { label: "Won",           color: "#22c55e", bg: "#22c55e22" },
  lost:          { label: "Lost",          color: "#ef4444", bg: "#ef444422" },
  disqualified:  { label: "Disqualified",  color: "#334155", bg: "#33415522" },
};
const PRIORITY_CFG = {
  hot:  { label: "Hot",  color: "#ef4444" },
  warm: { label: "Warm", color: "#f59e0b" },
  cold: { label: "Cold", color: "#64748b" },
};

// ── SHARED COMPONENTS ─────────────────────────────────────────────────────────
const Tag = ({ label, color = "#475569", size = 11 }) => (
  <span style={{ background: color + "20", color, border: `1px solid ${color}44`, borderRadius: 999, padding: "2px 9px", fontSize: size, fontWeight: 700, letterSpacing: 0.6, whiteSpace: "nowrap" }}>{label}</span>
);

function ScoreRing({ score, size = 42 }) {
  const c = score >= 85 ? "#22c55e" : score >= 65 ? "#f59e0b" : "#64748b";
  const r = size / 2 - 5, circ = 2 * Math.PI * r;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="#1e293b" strokeWidth={4}/>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={c} strokeWidth={4}
          strokeDasharray={`${(score/100)*circ} ${circ}`} strokeLinecap="round"
          style={{ filter: `drop-shadow(0 0 4px ${c}88)` }}/>
      </svg>
      <div style={{ position:"absolute", inset:0, display:"flex", alignItems:"center", justifyContent:"center", fontSize: size*0.22, fontWeight:800, color:c }}>{score}</div>
    </div>
  );
}

const StatCard = ({ label, value, sub, accent = "#6366f1", icon }) => (
  <div style={{ background: "#050d1a", border: "1px solid #0c1f35", borderRadius: 14, padding: "18px 20px", position: "relative", overflow: "hidden" }}>
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg, ${accent}, ${accent}44)` }}/>
    <div style={{ fontSize: 22, marginBottom: 8 }}>{icon}</div>
    <div style={{ color: accent, fontSize: 28, fontWeight: 900, letterSpacing: -1 }}>{value}</div>
    <div style={{ color: "#f1f5f9", fontSize: 13, fontWeight: 600, marginTop: 4 }}>{label}</div>
    {sub && <div style={{ color: "#475569", fontSize: 11, marginTop: 2 }}>{sub}</div>}
  </div>
);

const Spinner = () => (
  <div style={{ display:"flex", alignItems:"center", justifyContent:"center", padding: 40 }}>
    <div style={{ fontSize: 28, animation: "spin 0.8s linear infinite" }}>⚡</div>
  </div>
);

// ── AUTH SCREEN ───────────────────────────────────────────────────────────────
function AuthScreen({ onLogin }) {
  const [mode, setMode] = useState("signin");
  const [form, setForm] = useState({ email: "heath.kesler@leadforge.ai", password: "LeadForge2026!" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const submit = async () => {
    setLoading(true); setError("");
    try {
      const data = await api.post("/auth/login", { email: form.email, password: form.password });
      api.setToken(data.token);
      onLogin(data.user);
    } catch (e) { setError(e.message); }
    setLoading(false);
  };

  return (
    <div style={{ minHeight:"100vh", background:"#020810", display:"flex", fontFamily:"'DM Sans','Segoe UI',sans-serif" }}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}} @keyframes fadeUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}`}</style>

      {/* Brand panel */}
      <div style={{ width: 380, background: "#030c18", borderRight: "1px solid #0c1f35", padding: "48px 40px", display:"flex", flexDirection:"column", justifyContent:"space-between" }}>
        <div>
          <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:48 }}>
            <div style={{ width:38, height:38, borderRadius:10, background:"linear-gradient(135deg,#6366f1,#22d3ee)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:20 }}>⚡</div>
            <div>
              <span style={{ fontWeight:900, fontSize:20, color:"#f1f5f9", letterSpacing:-0.5 }}>LeadForge</span>
              <span style={{ color:"#6366f1", fontWeight:900, fontSize:20 }}> AI</span>
            </div>
          </div>
          <div style={{ color:"#f1f5f9", fontSize:26, fontWeight:900, lineHeight:1.25, marginBottom:14, letterSpacing:-0.5 }}>AI-powered leads for your specific niche</div>
          <div style={{ color:"#475569", fontSize:13, lineHeight:1.8, marginBottom:32 }}>Each client workspace is tuned to their exact industry — from AI consulting to federal RFPs. Powered by Claude AI + live SAM.gov data.</div>
          <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
            {["Multi-tenant, niche-isolated workspaces","PostgreSQL backend with full RLS","SAM.gov live federal solicitations","Tiered plans: 62–97% gross margin","Heath Kesler pre-loaded as first client"].map(f => (
              <div key={f} style={{ display:"flex", alignItems:"flex-start", gap:8 }}>
                <span style={{ color:"#22c55e", marginTop:1 }}>✓</span>
                <span style={{ color:"#64748b", fontSize:12 }}>{f}</span>
              </div>
            ))}
          </div>
        </div>
        <div style={{ background:"#07111e", border:"1px solid #6366f122", borderRadius:12, padding:"14px 16px" }}>
          <div style={{ color:"#6366f1", fontSize:10, letterSpacing:2, marginBottom:6 }}>DEMO CREDENTIALS</div>
          <div style={{ color:"#94a3b8", fontSize:12 }}>heath.kesler@leadforge.ai</div>
          <div style={{ color:"#475569", fontSize:12 }}>LeadForge2026!</div>
        </div>
      </div>

      {/* Form */}
      <div style={{ flex:1, display:"flex", alignItems:"center", justifyContent:"center", padding:40 }}>
        <div style={{ width:"100%", maxWidth:400, animation:"fadeUp 0.4s ease" }}>
          <h2 style={{ color:"#f1f5f9", fontSize:24, fontWeight:900, marginBottom:6, letterSpacing:-0.5 }}>Welcome back</h2>
          <p style={{ color:"#475569", fontSize:13, marginBottom:28 }}>Sign in to your LeadForge workspace</p>

          {["Email","Password"].map(field => (
            <div key={field} style={{ marginBottom:14 }}>
              <label style={{ color:"#475569", fontSize:10, letterSpacing:1.5, display:"block", marginBottom:5 }}>{field.toUpperCase()}</label>
              <input
                type={field === "Password" ? "password" : "email"}
                value={form[field.toLowerCase()]}
                onChange={e => set(field.toLowerCase(), e.target.value)}
                onKeyDown={e => e.key === "Enter" && submit()}
                style={{ width:"100%", boxSizing:"border-box", background:"#07111e", border:"1px solid #0c1f35", borderRadius:9, padding:"11px 14px", color:"#e2e8f0", fontSize:14, outline:"none", fontFamily:"inherit" }}
              />
            </div>
          ))}

          {error && <div style={{ background:"#450a0a", border:"1px solid #ef444444", borderRadius:8, padding:"10px 12px", color:"#fca5a5", fontSize:12, marginBottom:14 }}>{error}</div>}

          <button onClick={submit} disabled={loading} style={{ width:"100%", padding:"13px", background: loading ? "#0c1f35" : "linear-gradient(135deg,#6366f1cc,#6366f1)", border:"none", borderRadius:10, color: loading ? "#334155" : "#fff", fontWeight:800, fontSize:15, cursor: loading ? "not-allowed" : "pointer", boxShadow: loading ? "none" : "0 4px 24px #6366f144", transition:"all 0.2s", letterSpacing:0.3 }}>
            {loading ? "Signing in..." : "Sign In →"}
          </button>

          <div style={{ marginTop:16, background:"#07111e", border:"1px solid #1e3a5f", borderRadius:10, padding:"12px 14px", color:"#475569", fontSize:11, lineHeight:1.7 }}>
            <strong style={{ color:"#60a5fa" }}>Backend setup:</strong> Start the Express server (<code style={{ color:"#a78bfa" }}>npm run dev</code> in /backend), run the migration (<code style={{ color:"#a78bfa" }}>npm run migrate</code>) and seed (<code style={{ color:"#a78bfa" }}>npm run seed</code>). Heath Kesler's account is pre-seeded with 8 AI consulting leads.
          </div>
        </div>
      </div>
    </div>
  );
}

// ── LEAD CARD ─────────────────────────────────────────────────────────────────
function LeadCard({ lead, accent, onUpdate, index }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(lead.status);
  const [saving, setSaving] = useState(false);
  const sc = STATUS_CFG[status]   || STATUS_CFG.new;
  const pc = PRIORITY_CFG[lead.priority] || PRIORITY_CFG.warm;

  const updateStatus = async (newStatus) => {
    setSaving(true);
    try {
      const updated = await api.patch(`/leads/${lead.id}`, { status: newStatus });
      setStatus(newStatus);
      if (onUpdate) onUpdate(updated.lead);
    } catch(e) { console.error(e); }
    setSaving(false);
  };

  return (
    <div style={{ background:"#04090f", border:`1px solid ${open ? accent+"66" : "#0c1f35"}`, borderRadius:13, padding:"15px 18px", marginBottom:8, cursor:"pointer", transition:"all 0.2s", animation:`fadeUp 0.3s ease ${index*0.04}s both` }} onClick={() => setOpen(!open)}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
            <span style={{ color:"#f1f5f9", fontWeight:700, fontSize:14 }}>{lead.company_name}</span>
            <Tag label={pc.label} color={pc.color}/>
            <Tag label={sc.label} color={sc.color}/>
          </div>
          <div style={{ color:"#475569", fontSize:12, marginTop:3 }}>
            {[lead.contact_title, lead.industry, lead.location].filter(Boolean).join(" · ")}
          </div>
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:12, flexShrink:0 }}>
          {lead.estimated_value && (
            <div style={{ textAlign:"right" }}>
              <div style={{ color:"#22d3ee", fontWeight:800, fontSize:15 }}>${Number(lead.estimated_value).toLocaleString()}</div>
              <div style={{ color:"#334155", fontSize:10 }}>est. value</div>
            </div>
          )}
          <ScoreRing score={lead.score || 70}/>
        </div>
      </div>

      {open && (
        <div style={{ marginTop:14, paddingTop:14, borderTop:"1px solid #0c1f35", animation:"fadeUp 0.2s ease" }}>
          {lead.contact_name && <div style={{ color:"#60a5fa", fontSize:13, fontWeight:600, marginBottom:10 }}>👤 {lead.contact_name} · {lead.contact_title}</div>}

          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginBottom:12 }}>
            {[
              ["Pain Points", Array.isArray(lead.pain_points) ? lead.pain_points.join("; ") : (lead.pain_points || lead.ai_summary || "—")],
              ["Next Action", lead.next_action || "—"],
              ["Qualification Notes", lead.qualification_notes || "—"],
              ["AI Summary", lead.ai_summary || "—"],
            ].map(([k,v]) => (
              <div key={k} style={{ background:"#07111e", borderRadius:9, padding:"10px 12px" }}>
                <div style={{ color:"#334155", fontSize:10, letterSpacing:1, marginBottom:4 }}>{k.toUpperCase()}</div>
                <div style={{ color:"#94a3b8", fontSize:12, lineHeight:1.6 }}>{v}</div>
              </div>
            ))}
          </div>

          <div style={{ marginBottom:12 }}>
            <div style={{ color:"#334155", fontSize:10, letterSpacing:1, marginBottom:6 }}>UPDATE STATUS</div>
            <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
              {Object.entries(STATUS_CFG).map(([s, cfg]) => (
                <button key={s} disabled={saving} onClick={e=>{e.stopPropagation(); updateStatus(s);}} style={{
                  background: status===s ? cfg.color+"33" : "#07111e",
                  border: `1px solid ${status===s ? cfg.color : "#1e293b"}`,
                  color: status===s ? cfg.color : "#475569",
                  borderRadius:7, padding:"4px 10px", fontSize:11, cursor:"pointer", fontWeight:600,
                }}>{cfg.label}</button>
              ))}
            </div>
          </div>

          <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
            {["📧 Draft Email","📞 Call Script","🔗 LinkedIn"].map(a=>(
              <button key={a} onClick={e=>e.stopPropagation()} style={{ background:"#0c1f35", border:`1px solid ${accent}44`, color:accent, borderRadius:7, padding:"5px 12px", fontSize:11, cursor:"pointer", fontWeight:600 }}>{a}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── PRICING MODAL ─────────────────────────────────────────────────────────────
function PricingModal({ onClose, currentPlanName, currentSubscriptionStatus, stripeSubscriptionId }) {
  const [plans, setPlans] = useState([]);
  const [interval, setInterval] = useState("month");
  const [loading, setLoading] = useState(true);
  const [checkoutLoading, setCheckoutLoading] = useState(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.billing.plans().then(d => { setPlans(d.plans || []); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  const PLAN_COLORS = {
    starter:      { accent: "#6366f1", badge: "#6366f122", border: "#6366f144" },
    growth:       { accent: "#22d3ee", badge: "#22d3ee22", border: "#22d3ee44" },
    professional: { accent: "#a78bfa", badge: "#a78bfa22", border: "#a78bfa44" },
    enterprise:   { accent: "#f59e0b", badge: "#f59e0b22", border: "#f59e0b44" },
  };

  const handleCheckout = async (planId, planName) => {
    setCheckoutLoading(planId); setError("");
    try {
      const data = await api.billing.checkout(planId, interval);
      window.location.href = data.url;
    } catch (e) { setError(e.message); setCheckoutLoading(null); }
  };

  const handlePortal = async () => {
    setPortalLoading(true); setError("");
    try {
      const data = await api.billing.portal();
      window.location.href = data.url;
    } catch (e) { setError(e.message); setPortalLoading(false); }
  };

  return (
    <div style={{ position:"fixed", inset:0, background:"#00000099", zIndex:1000, display:"flex", alignItems:"center", justifyContent:"center", padding:20 }} onClick={e => e.target===e.currentTarget && onClose()}>
      <div style={{ background:"#030c18", border:"1px solid #0c1f35", borderRadius:20, width:"100%", maxWidth:860, maxHeight:"90vh", overflowY:"auto", padding:"32px 36px", position:"relative" }}>
        <button onClick={onClose} style={{ position:"absolute", top:16, right:16, background:"#07111e", border:"1px solid #0c1f35", color:"#475569", borderRadius:8, width:32, height:32, cursor:"pointer", fontSize:16 }}>✕</button>

        <div style={{ textAlign:"center", marginBottom:28 }}>
          <h2 style={{ color:"#f1f5f9", fontSize:26, fontWeight:900, margin:"0 0 8px", letterSpacing:-0.5 }}>Choose Your Plan</h2>
          <p style={{ color:"#475569", fontSize:13, margin:"0 0 20px" }}>Scale your lead generation with AI-powered prospecting</p>

          {/* Interval toggle */}
          <div style={{ display:"inline-flex", background:"#07111e", border:"1px solid #0c1f35", borderRadius:12, padding:4, gap:4 }}>
            {["month","year"].map(iv => (
              <button key={iv} onClick={() => setInterval(iv)} style={{
                padding:"7px 18px", borderRadius:9, border:"none", cursor:"pointer", fontSize:12, fontWeight:700, transition:"all 0.15s",
                background: interval===iv ? "#6366f1" : "transparent",
                color: interval===iv ? "#fff" : "#475569",
              }}>
                {iv==="month" ? "Monthly" : "Annual"}{iv==="year" && <span style={{ color:"#4ade80", fontSize:10, marginLeft:5 }}>Save 20%</span>}
              </button>
            ))}
          </div>
        </div>

        {error && <div style={{ background:"#450a0a", border:"1px solid #ef444444", borderRadius:8, padding:"10px 14px", color:"#fca5a5", fontSize:12, marginBottom:20, textAlign:"center" }}>{error}</div>}

        {loading ? <Spinner/> : (
          <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:14 }}>
            {plans.map(plan => {
              const c = PLAN_COLORS[plan.name] || PLAN_COLORS.starter;
              const isCurrent = plan.name === currentPlanName;
              const price = interval==="year" && plan.price_annual
                ? (plan.price_annual / 12).toFixed(0)
                : plan.price_monthly;
              const features = Array.isArray(plan.features) ? plan.features : JSON.parse(plan.features||"[]");

              return (
                <div key={plan.id} style={{ background:"#050d1a", border:`2px solid ${isCurrent ? c.accent : "#0c1f35"}`, borderRadius:14, padding:"20px 18px", display:"flex", flexDirection:"column", position:"relative" }}>
                  {isCurrent && (
                    <div style={{ position:"absolute", top:-11, left:"50%", transform:"translateX(-50%)", background:c.accent, color:"#fff", fontSize:10, fontWeight:800, letterSpacing:1, borderRadius:999, padding:"3px 12px" }}>CURRENT</div>
                  )}
                  <div style={{ marginBottom:4 }}>
                    <div style={{ color:c.accent, fontSize:11, fontWeight:800, letterSpacing:1.5, marginBottom:6 }}>{plan.display_name?.toUpperCase()}</div>
                    <div>
                      <span style={{ color:"#f1f5f9", fontSize:28, fontWeight:900 }}>${price}</span>
                      <span style={{ color:"#475569", fontSize:12 }}>/mo</span>
                    </div>
                    {interval==="year" && plan.price_annual && (
                      <div style={{ color:"#4ade80", fontSize:10, marginTop:2 }}>Billed ${plan.price_annual}/yr</div>
                    )}
                  </div>

                  <div style={{ flex:1, margin:"14px 0" }}>
                    {features.map((f,i) => (
                      <div key={i} style={{ display:"flex", gap:7, marginBottom:6, fontSize:11, color:"#64748b", alignItems:"flex-start" }}>
                        <span style={{ color:c.accent, marginTop:1, flexShrink:0 }}>✓</span>{f}
                      </div>
                    ))}
                  </div>

                  {isCurrent ? (
                    <div>
                      <div style={{ background:c.badge, border:`1px solid ${c.border}`, color:c.accent, borderRadius:9, padding:"8px", fontSize:12, fontWeight:700, textAlign:"center", marginBottom:stripeSubscriptionId ? 8 : 0 }}>
                        Current Plan
                      </div>
                      {stripeSubscriptionId && (
                        <button onClick={handlePortal} disabled={portalLoading} style={{ width:"100%", background:"transparent", border:`1px solid #0c1f35`, color:"#475569", borderRadius:9, padding:"6px", fontSize:11, cursor:"pointer" }}>
                          {portalLoading ? "Loading..." : "Manage billing →"}
                        </button>
                      )}
                    </div>
                  ) : (
                    <button onClick={() => handleCheckout(plan.id, plan.name)} disabled={!!checkoutLoading} style={{
                      width:"100%", padding:"9px", background: checkoutLoading===plan.id ? "#0c1f35" : `linear-gradient(135deg,${c.accent}cc,${c.accent})`,
                      border:"none", borderRadius:9, color: checkoutLoading===plan.id ? "#334155" : "#fff",
                      fontWeight:800, fontSize:12, cursor: checkoutLoading ? "not-allowed" : "pointer",
                      boxShadow: checkoutLoading ? "none" : `0 3px 14px ${c.accent}44`,
                    }}>
                      {checkoutLoading===plan.id ? "Loading..." : `Upgrade →`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <p style={{ color:"#1e3a5f", fontSize:11, textAlign:"center", marginTop:20 }}>Cancel anytime · Starter plans include a 14-day free trial · Billed via Stripe</p>
      </div>
    </div>
  );
}

// ── GENERATE PANEL ────────────────────────────────────────────────────────────
function GeneratePanel({ user, onLeadsGenerated, billing, onUpgrade }) {
  const niche = user;  // niche fields merged into user from backend
  const [filters, setFilters] = useState({
    targetType: "", location: "", budget: "", keywords: "", companySize: "any", count: 8,
    // gov
    agencyType:"Any", setAside:"Any", naicsCode:"", valueMin:"", valueMax:"",
  });
  const [loading, setLoading] = useState(false);
  const [leads, setLeads] = useState([]);
  const [error, setError] = useState("");
  const setF = (k, v) => setFilters(p => ({ ...p, [k]: v }));
  const isGov = user.is_gov_mode;
  const accent = user.accent_color || "#6366f1";

  const sub = billing?.subscription || {};
  const runsUsed  = sub.runs_used  ?? 0;
  const runsLimit = sub.runs_per_month ?? user.leads_per_run ?? 10;
  const runsLeft  = Math.max(0, runsLimit - runsUsed);
  const atLimit   = runsLeft === 0;

  const generate = async () => {
    if (atLimit) { onUpgrade?.(); return; }
    setLoading(true); setLeads([]); setError("");
    try {
      const res = await api.post("/generate", {
        count: filters.count,
        source: "ai",
        filters,
      });
      setLeads(res.leads || []);
      if (onLeadsGenerated) onLeadsGenerated();
    } catch(e) {
      if (e.status === 402 || e.status === 429) onUpgrade?.();
      else setError(e.message);
    }
    setLoading(false);
  };

  const saveLead = async (lead) => {
    try {
      await api.post("/leads", {
        company_name: lead.company || lead.company_name,
        contact_title: lead.contact,
        location: lead.location,
        company_size: lead.size,
        industry: user.niche_label,
        score: lead.score,
        status: lead.status?.toLowerCase() || "new",
        priority: lead.status === "Hot" ? "hot" : lead.status === "Cold" ? "cold" : "warm",
        estimated_value: parseFloat(String(lead.budget || "0").replace(/[$,K]/g,"")) * (String(lead.budget||"").includes("K") ? 1000 : 1) || null,
        pain_points: [lead.painPoint].filter(Boolean),
        next_action: lead.nextAction,
        ai_summary: lead.reason,
        raw_data: lead,
      });
      if (onLeadsGenerated) onLeadsGenerated();
    } catch(e) { setError("Save failed: "+e.message); }
  };

  const targetTypes = Array.isArray(user.target_types)
    ? user.target_types
    : JSON.parse(user.target_types || "[]");

  return (
    <div style={{ display:"grid", gridTemplateColumns:"280px 1fr", gap:0, height:"100%" }}>
      {/* Filter sidebar */}
      <div style={{ background:"#030c18", borderRight:"1px solid #0c1f35", padding:"20px 18px", overflowY:"auto" }}>
        <div style={{ fontSize:10, color:"#334155", letterSpacing:2, marginBottom:14 }}>LEAD CRITERIA</div>

        {!isGov && targetTypes.length > 0 && (
          <div style={{ marginBottom:13 }}>
            <label style={LS}>TARGET TYPE</label>
            <select value={filters.targetType} onChange={e=>setF("targetType",e.target.value)} style={IS}>
              <option value="">Any</option>
              {targetTypes.map(t=><option key={t}>{t}</option>)}
            </select>
          </div>
        )}

        {isGov && <>
          <div style={{ marginBottom:13 }}>
            <label style={LS}>AGENCY TYPE</label>
            <select value={filters.agencyType} onChange={e=>setF("agencyType",e.target.value)} style={IS}>
              {["Any","DoD / Military","VA","HHS / CMS","DHS / CISA","Civilian Federal","State & Local"].map(o=><option key={o}>{o}</option>)}
            </select>
          </div>
          <div style={{ marginBottom:13 }}>
            <label style={LS}>SET-ASIDE</label>
            <select value={filters.setAside} onChange={e=>setF("setAside",e.target.value)} style={IS}>
              {["Any","8(a)","SDVOSB","WOSB","HUBZone","Small Business","Full & Open"].map(o=><option key={o}>{o}</option>)}
            </select>
          </div>
          <div style={{ marginBottom:13 }}>
            <label style={LS}>NAICS CODES</label>
            <input value={filters.naicsCode} onChange={e=>setF("naicsCode",e.target.value)} placeholder="541511, 621999..." style={IS}/>
          </div>
        </>}

        {!isGov && <>
          <div style={{ marginBottom:13 }}>
            <label style={LS}>LOCATION</label>
            <input value={filters.location} onChange={e=>setF("location",e.target.value)} placeholder="City, State or nationwide" style={IS}/>
          </div>
          <div style={{ marginBottom:13 }}>
            <label style={LS}>BUDGET / DEAL SIZE</label>
            <input value={filters.budget} onChange={e=>setF("budget",e.target.value)} placeholder="e.g. $50K–$250K" style={IS}/>
          </div>
          <div style={{ marginBottom:13 }}>
            <label style={LS}>COMPANY SIZE</label>
            <select value={filters.companySize} onChange={e=>setF("companySize",e.target.value)} style={IS}>
              {["any","1-25","26-100","101-500","501-2000","2000+"].map(o=><option key={o}>{o}</option>)}
            </select>
          </div>
        </>}

        <div style={{ marginBottom:13 }}>
          <label style={LS}>KEYWORDS / SIGNALS</label>
          <input value={filters.keywords} onChange={e=>setF("keywords",e.target.value)} placeholder="digital transformation, cost reduction..." style={IS}/>
        </div>

        <div style={{ marginBottom:18 }}>
          <label style={LS}>COUNT: <span style={{ color:accent }}>{filters.count}</span></label>
          <input type="range" min="3" max={user.leads_per_run || 20} value={filters.count}
            onChange={e=>setF("count",parseInt(e.target.value))} style={{ width:"100%", accentColor:accent }}/>
          <div style={{ display:"flex", justifyContent:"space-between", fontSize:10, color:"#334155", marginTop:2 }}>
            <span>3</span><span>{user.leads_per_run || 20} (plan max)</span>
          </div>
        </div>

        {atLimit ? (
          <button onClick={() => onUpgrade?.()} style={{
            width:"100%", padding:"11px",
            background:"linear-gradient(135deg,#f59e0bcc,#f59e0b)",
            border:"none", borderRadius:10, color:"#fff",
            fontWeight:800, fontSize:13, cursor:"pointer",
            boxShadow:"0 4px 18px #f59e0b44",
          }}>
            ⚡ Upgrade to Generate More
          </button>
        ) : (
          <button onClick={generate} disabled={loading} style={{
            width:"100%", padding:"11px",
            background: loading ? "#0c1f35" : `linear-gradient(135deg,${accent}cc,${accent})`,
            border:"none", borderRadius:10, color: loading ? "#334155" : "#fff",
            fontWeight:800, fontSize:13, cursor: loading ? "not-allowed" : "pointer",
            boxShadow: loading ? "none" : `0 4px 18px ${accent}44`, transition:"all 0.2s",
          }}>
            {loading ? "⚡ Generating..." : "⚡ Generate Leads"}
          </button>
        )}

        {/* Usage bar — always visible */}
        <div style={{ marginTop:14, background:"#07111e", borderRadius:10, padding:12, border:"1px solid #0c1f35" }}>
          <div style={{ display:"flex", justifyContent:"space-between", fontSize:10, color:"#334155", letterSpacing:1, marginBottom:6 }}>
            <span>RUNS THIS MONTH</span>
            <span style={{ color: atLimit ? "#ef4444" : "#64748b" }}>{runsUsed} / {runsLimit}</span>
          </div>
          <div style={{ background:"#0a1628", borderRadius:999, height:4 }}>
            <div style={{ width:`${Math.min((runsUsed/runsLimit)*100,100)}%`, height:"100%", background: atLimit ? "#ef4444" : accent, borderRadius:999, transition:"width 0.4s" }}/>
          </div>
          <div style={{ color: atLimit ? "#ef444488" : "#334155", fontSize:10, marginTop:4 }}>
            {atLimit ? "Limit reached — upgrade for more runs" : `${runsLeft} run${runsLeft!==1?"s":""} remaining`}
          </div>
        </div>
      </div>

      {/* Results */}
      <div style={{ padding:"20px 22px", overflowY:"auto" }}>
        {error && <div style={{ background:"#450a0a", border:"1px solid #ef444444", borderRadius:8, padding:"10px 14px", color:"#fca5a5", fontSize:12, marginBottom:14 }}>{error}</div>}

        {loading && <div style={{ display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", height:"60%", gap:14 }}>
          <div style={{ fontSize:40, animation:"spin 0.8s linear infinite" }}>⚡</div>
          <div style={{ color:"#475569", fontSize:13 }}>Claude AI is researching and scoring prospects...</div>
        </div>}

        {!loading && leads.length === 0 && (
          <div style={{ display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", height:"70%", opacity:0.4 }}>
            <div style={{ fontSize:64 }}>{user.niche_icon || "🤖"}</div>
            <div style={{ color:"#1e3a5f", fontSize:16, fontWeight:700, marginTop:12 }}>Configure filters and generate leads</div>
            <div style={{ color:"#0c1f35", fontSize:12, marginTop:4 }}>Works across all verticals — B2B, B2C, government</div>
          </div>
        )}

        {leads.length > 0 && (
          <>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16 }}>
              <div>
                <span style={{ color:"#f1f5f9", fontWeight:700, fontSize:16 }}>{leads.length} Leads Generated</span>
                <span style={{ color:"#334155", fontSize:12, marginLeft:10 }}>
                  Avg score: {Math.round(leads.reduce((a,l)=>a+(l.score||0),0)/leads.length)}
                </span>
              </div>
              <div style={{ display:"flex", gap:8 }}>
                <button onClick={()=>leads.forEach(l=>saveLead(l))} style={{ background:"#07111e", border:"1px solid #16a34a44", color:"#4ade80", borderRadius:8, padding:"6px 14px", fontSize:12, cursor:"pointer", fontWeight:700 }}>💾 Save All to Pipeline</button>
              </div>
            </div>
            {leads.map((l,i) => (
              <div key={i} style={{ background:"#04090f", border:"1px solid #0c1f35", borderRadius:13, padding:"14px 18px", marginBottom:8, animation:`fadeUp 0.3s ease ${i*0.04}s both` }}>
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                  <div style={{ flex:1 }}>
                    <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                      <span style={{ color:"#f1f5f9", fontWeight:700, fontSize:14 }}>{l.company}</span>
                      <Tag label={l.status||"Warm"} color={l.status==="Hot"?"#ef4444":l.status==="Cold"?"#64748b":"#f59e0b"}/>
                    </div>
                    <div style={{ color:"#475569", fontSize:12, marginTop:2 }}>{[l.type,l.location,l.size].filter(Boolean).join(" · ")}</div>
                    <div style={{ color:"#64748b", fontSize:11, marginTop:4 }}>🎯 {l.painPoint}</div>
                  </div>
                  <div style={{ display:"flex", alignItems:"center", gap:12 }}>
                    <div style={{ textAlign:"right" }}>
                      <div style={{ color:"#22d3ee", fontWeight:800, fontSize:14 }}>{l.budget}</div>
                    </div>
                    <ScoreRing score={l.score||70}/>
                  </div>
                </div>
                <div style={{ display:"flex", gap:6, marginTop:10 }}>
                  <button onClick={()=>saveLead(l)} style={{ background:"#07111e", border:`1px solid ${accent}44`, color:accent, borderRadius:7, padding:"4px 10px", fontSize:11, cursor:"pointer", fontWeight:600 }}>💾 Save</button>
                  <span style={{ color:"#334155", fontSize:11, alignSelf:"center" }}>→ {l.nextAction}</span>
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

// ── DASHBOARD ─────────────────────────────────────────────────────────────────
function Dashboard({ user, refreshKey }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const accent = user.accent_color || "#6366f1";

  useEffect(() => {
    setLoading(true);
    api.get("/dashboard").then(d => { setData(d); setLoading(false); }).catch(() => setLoading(false));
  }, [refreshKey]);

  if (loading) return <Spinner/>;
  if (!data) return <div style={{ color:"#475569", padding:20 }}>Could not load dashboard. Is the backend running?</div>;

  const { stats, recentLeads, recentActivity, usage, plan } = data;

  return (
    <div style={{ padding:"24px 28px", overflowY:"auto", height:"100%" }}>
      <div style={{ marginBottom:24 }}>
        <h1 style={{ margin:0, color:"#f1f5f9", fontSize:24, fontWeight:900, letterSpacing:-0.5 }}>Good morning, {user.first_name} 👋</h1>
        <p style={{ color:"#475569", margin:"4px 0 0", fontSize:13 }}>{user.niche_label} · {plan?.name} Plan</p>
      </div>

      <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:14, marginBottom:24 }}>
        <StatCard icon="🎯" label="Total Leads"    value={stats.total_leads}    sub={`${stats.hot_leads} hot`}                    accent={accent}/>
        <StatCard icon="✅" label="Qualified"       value={stats.qualified}       sub="ready to pitch"                              accent="#22c55e"/>
        <StatCard icon="📋" label="Proposals Out"   value={stats.proposals}       sub={`${stats.won} won`}                          accent="#22d3ee"/>
        <StatCard icon="💰" label="Pipeline Value"  value={`$${(stats.total_pipeline_value/1000).toFixed(0)}K`} sub="est. total"  accent="#f59e0b"/>
      </div>

      <div style={{ display:"grid", gridTemplateColumns:"1fr 340px", gap:20 }}>
        {/* Recent leads */}
        <div>
          <div style={{ fontSize:11, color:"#334155", letterSpacing:2, marginBottom:12 }}>RECENT LEADS</div>
          {recentLeads?.length ? recentLeads.map((l,i) => (
            <div key={l.id} style={{ background:"#050d1a", border:"1px solid #0c1f35", borderRadius:12, padding:"13px 16px", marginBottom:8, display:"flex", alignItems:"center", justifyContent:"space-between", animation:`fadeUp 0.3s ease ${i*0.05}s both` }}>
              <div>
                <div style={{ display:"flex", gap:8, alignItems:"center" }}>
                  <span style={{ color:"#f1f5f9", fontWeight:700, fontSize:13 }}>{l.company_name}</span>
                  <Tag label={PRIORITY_CFG[l.priority]?.label||"Warm"} color={PRIORITY_CFG[l.priority]?.color||"#f59e0b"} size={10}/>
                </div>
                <div style={{ color:"#475569", fontSize:11, marginTop:2 }}>{l.contact_title} · {l.industry} · {l.location}</div>
              </div>
              <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                {l.estimated_value && <span style={{ color:"#22d3ee", fontWeight:700, fontSize:13 }}>${Number(l.estimated_value).toLocaleString()}</span>}
                <ScoreRing score={l.score} size={34}/>
              </div>
            </div>
          )) : <div style={{ color:"#1e3a5f", fontSize:13, textAlign:"center", padding:30 }}>No leads yet — generate some!</div>}
        </div>

        {/* Activity + Usage */}
        <div>
          <div style={{ fontSize:11, color:"#334155", letterSpacing:2, marginBottom:12 }}>RECENT ACTIVITY</div>
          <div style={{ background:"#050d1a", border:"1px solid #0c1f35", borderRadius:12, padding:"12px 14px", marginBottom:16 }}>
            {recentActivity?.length ? recentActivity.map((a,i) => (
              <div key={i} style={{ display:"flex", gap:10, padding:"8px 0", borderBottom: i<recentActivity.length-1?"1px solid #0c1f35":"none" }}>
                <span style={{ fontSize:14 }}>{a.type==="lead_saved"?"💾":a.type==="status_change"?"🔄":"📝"}</span>
                <div>
                  <div style={{ color:"#94a3b8", fontSize:12 }}>{a.title}</div>
                  <div style={{ color:"#334155", fontSize:10, marginTop:1 }}>{new Date(a.created_at).toLocaleDateString()}</div>
                </div>
              </div>
            )) : <div style={{ color:"#334155", fontSize:12, textAlign:"center", padding:10 }}>No activity yet</div>}
          </div>

          <div style={{ fontSize:11, color:"#334155", letterSpacing:2, marginBottom:12 }}>THIS MONTH</div>
          <div style={{ background:"#050d1a", border:"1px solid #0c1f35", borderRadius:12, padding:"14px 16px" }}>
            {[["Runs used", `${usage?.runs_used||0} / ${plan?.runs_per_month||10}`, accent],
              ["Tokens",    `${Number(usage?.tokens_used||0).toLocaleString()}`, "#a78bfa"],
              ["API cost",  `$${Number(usage?.cost_usd||0).toFixed(4)}`, "#22c55e"]].map(([k,v,c]) => (
              <div key={k} style={{ display:"flex", justifyContent:"space-between", padding:"6px 0", borderBottom:"1px solid #0c1f35" }}>
                <span style={{ color:"#475569", fontSize:12 }}>{k}</span>
                <span style={{ color:c, fontWeight:700, fontSize:12 }}>{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── PIPELINE VIEW ─────────────────────────────────────────────────────────────
function PipelineView({ user }) {
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const accent = user.accent_color || "#6366f1";

  const load = useCallback(async () => {
    setLoading(true);
    try { const d = await api.get("/leads?limit=100"); setLeads(d.leads || []); } catch(e){}
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const byStatus = Object.fromEntries(Object.keys(STATUS_CFG).map(s => [s, leads.filter(l => l.status === s)]));

  if (loading) return <Spinner/>;

  return (
    <div style={{ padding:"20px 24px", overflowY:"auto", height:"100%" }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20 }}>
        <h2 style={{ margin:0, color:"#f1f5f9", fontSize:20, fontWeight:900 }}>Pipeline</h2>
        <div style={{ color:"#475569", fontSize:12 }}>{leads.length} total leads · ${leads.reduce((a,l)=>a+Number(l.estimated_value||0),0).toLocaleString()} pipeline</div>
      </div>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:12 }}>
        {["new","qualified","contacted","proposal","negotiation","won"].slice(0,4).map(s => {
          const cfg = STATUS_CFG[s]; const sl = byStatus[s] || [];
          return (
            <div key={s} style={{ background:"#050d1a", border:`1px solid ${cfg.color}33`, borderRadius:12, padding:"14px 14px" }}>
              <div style={{ display:"flex", justifyContent:"space-between", marginBottom:12 }}>
                <span style={{ color:cfg.color, fontWeight:700, fontSize:11, letterSpacing:1 }}>{cfg.label.toUpperCase()}</span>
                <span style={{ background:cfg.color+"22", color:cfg.color, borderRadius:999, padding:"1px 8px", fontSize:11, fontWeight:700 }}>{sl.length}</span>
              </div>
              <div style={{ color:"#22d3ee", fontWeight:800, fontSize:16, marginBottom:12 }}>
                ${sl.reduce((a,l)=>a+Number(l.estimated_value||0),0).toLocaleString()}
              </div>
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                {sl.slice(0,4).map(l => (
                  <div key={l.id} style={{ background:"#07111e", borderRadius:8, padding:"8px 10px" }}>
                    <div style={{ color:"#f1f5f9", fontSize:12, fontWeight:600 }}>{l.company_name}</div>
                    <div style={{ color:"#475569", fontSize:10, marginTop:2 }}>{l.industry} · {l.score}/100</div>
                  </div>
                ))}
                {sl.length > 4 && <div style={{ color:"#334155", fontSize:11, textAlign:"center" }}>+{sl.length-4} more</div>}
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ marginTop:24 }}>
        <div style={{ fontSize:11, color:"#334155", letterSpacing:2, marginBottom:12 }}>ALL LEADS</div>
        {leads.map((l,i) => <LeadCard key={l.id} lead={l} accent={accent} onUpdate={load} index={i}/>)}
      </div>
    </div>
  );
}

// ── MAIN APP ──────────────────────────────────────────────────────────────────
const NAV = [
  { id:"dashboard", icon:"◉", label:"Dashboard" },
  { id:"generate",  icon:"⚡", label:"Generate Leads" },
  { id:"pipeline",  icon:"⬡", label:"Pipeline" },
];

const LS = { color:"#475569", fontSize:10, letterSpacing:1.5, display:"block", marginBottom:5 };
const IS = { width:"100%", boxSizing:"border-box", background:"#07111e", border:"1px solid #0c1f35", borderRadius:8, padding:"9px 12px", color:"#e2e8f0", fontSize:12, outline:"none", fontFamily:"inherit" };

export default function App() {
  const [user, setUser]           = useState(null);
  const [tab, setTab]             = useState("dashboard");
  const [refreshKey, setRefreshKey] = useState(0);
  const [billing, setBilling]     = useState(null);
  const [showPricing, setShowPricing] = useState(false);

  const loadBilling = useCallback(async () => {
    try { const d = await api.billing.status(); setBilling(d); } catch {}
  }, []);

  useEffect(() => {
    api.loadToken();
    if (api._token) {
      api.get("/auth/me").then(d => { setUser(d.user); loadBilling(); }).catch(() => api.setToken(null));
    }
  }, [loadBilling]);

  const handleLogin = (u) => { setUser(u); setTab("dashboard"); loadBilling(); };
  const handleLogout = () => { api.setToken(null); setUser(null); setBilling(null); };
  const refresh = () => { setRefreshKey(k => k+1); loadBilling(); };

  if (!user) return <AuthScreen onLogin={handleLogin}/>;

  const accent = user.accent_color || "#6366f1";

  return (
    <div style={{ display:"flex", height:"100vh", background:"#020810", fontFamily:"'DM Sans','Segoe UI',sans-serif", overflow:"hidden" }}>
      <style>{`
        @keyframes spin{to{transform:rotate(360deg)}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        ::-webkit-scrollbar{width:4px}::-webkit-scrollbar-track{background:#020810}::-webkit-scrollbar-thumb{background:#1e293b;border-radius:2px}
        select option{background:#07111e}
      `}</style>

      {/* Sidebar */}
      <div style={{ width:220, background:"#030c18", borderRight:"1px solid #0c1f35", display:"flex", flexDirection:"column", flexShrink:0 }}>
        {/* Logo */}
        <div style={{ padding:"20px 18px 16px", borderBottom:"1px solid #0c1f35" }}>
          <div style={{ display:"flex", alignItems:"center", gap:8 }}>
            <div style={{ width:30, height:30, borderRadius:8, background:"linear-gradient(135deg,#6366f1,#22d3ee)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:14 }}>⚡</div>
            <span style={{ fontWeight:900, fontSize:15, color:"#f1f5f9" }}>LeadForge <span style={{ color:"#6366f1" }}>AI</span></span>
          </div>
        </div>

        {/* User */}
        <div style={{ padding:"14px 18px", borderBottom:"1px solid #0c1f35" }}>
          <div style={{ display:"flex", alignItems:"center", gap:10 }}>
            <div style={{ width:34, height:34, borderRadius:10, background:accent+"33", border:`1px solid ${accent}55`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:16 }}>
              {user.niche_icon || "🤖"}
            </div>
            <div style={{ minWidth:0 }}>
              <div style={{ color:"#f1f5f9", fontWeight:700, fontSize:13, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{user.first_name} {user.last_name}</div>
              <div style={{ color:"#334155", fontSize:10, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{user.company_name}</div>
            </div>
          </div>
          <div style={{ marginTop:10, background:"#07111e", borderRadius:8, padding:"7px 10px", border:`1px solid ${accent}22` }}>
            <div style={{ color:accent, fontSize:10, fontWeight:700, letterSpacing:1 }}>{user.niche_label?.toUpperCase()}</div>
            <div style={{ color:"#334155", fontSize:10 }}>{billing?.subscription?.plan_display || user.plan_name} plan</div>
          </div>

          {/* Plan usage bar */}
          {billing?.subscription && (() => {
            const sub = billing.subscription;
            const used  = sub.runs_used  ?? 0;
            const limit = sub.runs_per_month ?? 10;
            const pct   = Math.min((used/limit)*100, 100);
            const warn  = pct >= 80;
            return (
              <div style={{ marginTop:10 }}>
                <div style={{ display:"flex", justifyContent:"space-between", fontSize:10, color:"#334155", marginBottom:4 }}>
                  <span>Runs this month</span>
                  <span style={{ color: warn ? "#ef4444" : "#475569" }}>{used}/{limit}</span>
                </div>
                <div style={{ background:"#0a1628", borderRadius:999, height:3 }}>
                  <div style={{ width:`${pct}%`, height:"100%", background: warn ? "#ef4444" : accent, borderRadius:999, transition:"width 0.4s" }}/>
                </div>
              </div>
            );
          })()}

          {/* Upgrade CTA */}
          <button onClick={() => setShowPricing(true)} style={{
            width:"100%", marginTop:10, padding:"7px", background:"linear-gradient(135deg,#6366f133,#6366f111)",
            border:"1px solid #6366f144", borderRadius:8, color:"#a5b4fc", fontSize:11, fontWeight:700,
            cursor:"pointer", letterSpacing:0.5,
          }}>
            ⚡ Upgrade Plan
          </button>
        </div>

        {/* Nav */}
        <nav style={{ padding:"12px 10px", flex:1 }}>
          {NAV.map(n => (
            <button key={n.id} onClick={()=>setTab(n.id)} style={{
              width:"100%", display:"flex", alignItems:"center", gap:10,
              background: tab===n.id ? accent+"22" : "transparent",
              border: `1px solid ${tab===n.id ? accent+"55" : "transparent"}`,
              color: tab===n.id ? accent : "#475569",
              borderRadius:9, padding:"9px 12px", cursor:"pointer",
              fontWeight:600, fontSize:13, marginBottom:4, transition:"all 0.15s", textAlign:"left",
            }}>
              <span style={{ fontSize:14 }}>{n.icon}</span>{n.label}
            </button>
          ))}
        </nav>

        {/* Logout */}
        <div style={{ padding:"12px 10px", borderTop:"1px solid #0c1f35" }}>
          {user.role==="admin" && (
            <div style={{ background:"#6366f122", border:"1px solid #6366f144", borderRadius:8, padding:"6px 10px", fontSize:10, color:"#a5b4fc", fontWeight:700, letterSpacing:1, marginBottom:8, textAlign:"center" }}>ADMIN</div>
          )}
          <button onClick={handleLogout} style={{ width:"100%", background:"#07111e", border:"1px solid #0c1f35", color:"#475569", borderRadius:9, padding:"8px", cursor:"pointer", fontSize:12, fontWeight:600 }}>Sign Out</button>
        </div>
      </div>

      {/* Main content */}
      <div style={{ flex:1, overflow:"hidden" }}>
        {tab==="dashboard" && <Dashboard user={user} refreshKey={refreshKey}/>}
        {tab==="generate"  && <GeneratePanel user={user} onLeadsGenerated={refresh} billing={billing} onUpgrade={() => setShowPricing(true)}/>}
        {tab==="pipeline"  && <PipelineView user={user}/>}
      </div>

      {/* Pricing modal */}
      {showPricing && (
        <PricingModal
          onClose={() => setShowPricing(false)}
          currentPlanName={billing?.subscription?.plan_name}
          currentSubscriptionStatus={billing?.subscription?.subscription_status}
          stripeSubscriptionId={billing?.subscription?.stripe_subscription_id}
        />
      )}
    </div>
  );
}
