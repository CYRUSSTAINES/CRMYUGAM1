import { useEffect, useMemo, useState } from "react";

type LegalType = "privacy" | "terms";
type AuthView = "login" | "register" | "forgot";
type AppView = "dashboard" | "new-leads" | "leads" | "pipeline" | "followups" | "revenue" | "sources" | "users";
type UserRole = "owner" | "admin" | "sales";
type AccessScope = "all" | "assigned" | "none";

type Tenant = {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  licenseStartDate: string;
  licenseEndDate: string;
  autoRenew: boolean;
  createdAt: string;
};

type UserAccount = {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  passwordHash?: string;
  password?: string;
  isBreakGlass?: boolean;
  role: UserRole;
  accessScope: AccessScope;
  isActive: boolean;
  licenseStartDate: string;
  licenseEndDate: string;
  autoRenew: boolean;
  mustChangePassword?: boolean;
  createdAt: string;
};

type ArchivedUser = UserAccount & {
  archivedAt: string;
  archivedBy: string;
  archiveReason: "expired" | "inactive" | "removed";
};

type RegistrationRequest = {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  passwordHash: string;
  requestedAt: string;
  status: "pending" | "approved" | "rejected";
};

type PasswordResetCode = {
  id: string;
  tenantId: string;
  email: string;
  code: string;
  expiresAt: string;
  usedAt?: string;
};

type BreakGlassSecret = {
  id: string;
  tenantId: string;
  email: string;
  password: string;
  generatedAt: string;
  acknowledged: boolean;
};

type Employee = {
  id: string;
  tenantId: string;
  name: string;
  isActive: boolean;
};

type LeadSource = "Website" | "WhatsApp" | "LinkedIn" | "Meta Ads" | "Referral" | "Cold Outreach" | "Others";
type ServiceType = "SEO" | "Performance Marketing" | "Social Media" | "Branding" | "Website Development" | "Others" | string;
type LeadStatus = "New" | "Contacted" | "Qualified" | "Proposal Sent" | "Negotiation" | "Won" | "Lost";
type LeadTemperature = "Hot" | "Warm" | "Cold";
type FollowupStatus = "Pending" | "Done";

type Lead = {
  id: string;
  tenantId: string;
  leadName: string;
  companyName: string;
  phoneNumber: string;
  emailId: string;
  leadSource: LeadSource;
  serviceInterested: ServiceType;
  leadStatus: LeadStatus;
  leadTemperature: LeadTemperature;
  dealValue: number;
  expectedClosingDate: string;
  assignedTo: string;
  dateAdded: string;
  nextFollowupDate: string;
  followupStatus: FollowupStatus;
  notes: string;
  lastContactedDate: string;
};

type LeadActivity = {
  id: string;
  tenantId: string;
  leadId: string;
  actor: string;
  action: string;
  changes: string[];
  createdAt: string;
};

type AppSettings = {
  autoMoveNewToContacted: boolean;
  promptExpectedClosingOnQualified: boolean;
};

const STORAGE_USERS = "sales-lead-tracker:v2:users";
const STORAGE_TENANTS = "sales-lead-tracker:v2:tenants";
const STORAGE_REQUESTS = "sales-lead-tracker:v2:registration-requests";
const STORAGE_CODES = "sales-lead-tracker:v2:reset-codes";
const STORAGE_SESSION = "sales-lead-tracker:v2:session";
const STORAGE_LEADS = "sales-lead-tracker:v2:leads";
const STORAGE_ACTIVITIES = "sales-lead-tracker:v2:lead-activities";
const STORAGE_EMPLOYEES = "sales-lead-tracker:v2:employees";
const STORAGE_SERVICES = "sales-lead-tracker:v2:services";
const STORAGE_SETTINGS = "sales-lead-tracker:v2:settings";
const STORAGE_BREAKGLASS = "sales-lead-tracker:v2:breakglass-secrets";
const STORAGE_OLD_USERS = "sales-lead-tracker:v2:old-users";

const LEAD_SOURCES: LeadSource[] = ["Website", "WhatsApp", "LinkedIn", "Meta Ads", "Referral", "Cold Outreach", "Others"];
const LEAD_STATUSES: LeadStatus[] = ["New", "Contacted", "Qualified", "Proposal Sent", "Negotiation", "Won", "Lost"];
const LEAD_TEMPS: LeadTemperature[] = ["Hot", "Warm", "Cold"];

const DEFAULT_SERVICES: ServiceType[] = [
  "SEO",
  "Performance Marketing",
  "Social Media",
  "Branding",
  "Website Development",
  "Others",
];

const DEFAULT_TENANT_ID = "tenant-yugam";

const makeId = () => Math.random().toString(36).slice(2, 10);

function generateRecoveryPassword(length = 24) {
  const charset = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*";
  let output = "";
  for (let i = 0; i < length; i += 1) {
    output += charset[Math.floor(Math.random() * charset.length)];
  }
  return output;
}

function oneYearFrom(dateISO: string) {
  const d = new Date(dateISO);
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString();
}

async function sha256(value: string) {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function loadServicesByTenant() {
  const loaded = loadJson<Record<string, ServiceType[]> | ServiceType[]>(STORAGE_SERVICES, {
    [DEFAULT_TENANT_ID]: DEFAULT_SERVICES,
  });
  if (Array.isArray(loaded)) {
    return { [DEFAULT_TENANT_ID]: loaded.length > 0 ? loaded : DEFAULT_SERVICES };
  }
  return { ...loaded, [DEFAULT_TENANT_ID]: loaded[DEFAULT_TENANT_ID] ?? DEFAULT_SERVICES };
}

function loadSettingsByTenant(): Record<string, AppSettings> {
  const loaded = loadJson<Record<string, AppSettings> | AppSettings>(
    STORAGE_SETTINGS,
    { [DEFAULT_TENANT_ID]: { autoMoveNewToContacted: false, promptExpectedClosingOnQualified: true } },
  );
  if (typeof loaded === "object" && loaded !== null && "autoMoveNewToContacted" in loaded) {
    const legacySettings = loaded as AppSettings;
    return {
      [DEFAULT_TENANT_ID]: {
        autoMoveNewToContacted: legacySettings.autoMoveNewToContacted,
        promptExpectedClosingOnQualified: legacySettings.promptExpectedClosingOnQualified ?? true,
      },
    };
  }
  const scoped = loaded as Record<string, AppSettings>;
  return {
    ...Object.fromEntries(
      Object.entries(scoped).map(([tenantId, settings]) => [
        tenantId,
        {
          autoMoveNewToContacted: settings.autoMoveNewToContacted,
          promptExpectedClosingOnQualified: settings.promptExpectedClosingOnQualified ?? true,
        },
      ]),
    ),
    [DEFAULT_TENANT_ID]: scoped[DEFAULT_TENANT_ID]
      ? {
          autoMoveNewToContacted: scoped[DEFAULT_TENANT_ID].autoMoveNewToContacted,
          promptExpectedClosingOnQualified: scoped[DEFAULT_TENANT_ID].promptExpectedClosingOnQualified ?? true,
        }
      : { autoMoveNewToContacted: false, promptExpectedClosingOnQualified: true },
  };
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson<T>(key: string, value: T) {
  localStorage.setItem(key, JSON.stringify(value));
}

function todayISODate() {
  return new Date().toISOString().slice(0, 10);
}

function dateTag(lead: Lead): "Overdue" | "Due Today" | "Upcoming" | "Done" {
  if (lead.followupStatus === "Done") return "Done";
  if (!lead.nextFollowupDate) return "Upcoming";
  const today = todayISODate();
  if (lead.nextFollowupDate < today) return "Overdue";
  if (lead.nextFollowupDate === today) return "Due Today";
  return "Upcoming";
}

function BrandLogo({ className = "h-11" }: { className?: string }) {
  const [hasError, setHasError] = useState(false);
  if (hasError) {
    return (
      <div className="flex items-center gap-2">
        <div className="h-8 w-8 rounded-full bg-[#788023]" />
        <span className="text-lg font-semibold text-slate-900">Yugam Consulting</span>
      </div>
    );
  }
  return <img src="/images/yugam-logo.png" alt="Yugam Consulting" className={className} onError={() => setHasError(true)} />;
}

function LegalModal({ type, onClose }: { type: LegalType; onClose: () => void }) {
  const title = type === "privacy" ? "Privacy Policy" : "Terms and Conditions";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
            Close
          </button>
        </div>
        <p className="text-sm leading-6 text-slate-600">
          This section is ready for your final legal copy. Share your approved Privacy Policy and Terms content and it can be inserted as-is.
        </p>
      </div>
    </div>
  );
}

function Footer({ onOpenLegal }: { onOpenLegal: (type: LegalType) => void }) {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <BrandLogo className="h-8 w-auto" />
          <p className="text-sm text-slate-600">Copyright 2026 Yugam Consulting. All rights reserved.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => onOpenLegal("privacy")} className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
            Privacy Policy
          </button>
          <button type="button" onClick={() => onOpenLegal("terms")} className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
            Terms and Conditions
          </button>
          <a href="mailto:info@oruyugam.com" className="rounded-md bg-[#788023] px-3 py-2 text-sm font-medium text-white hover:bg-[#646b1d]">
            Contact Us
          </a>
        </div>
      </div>
    </footer>
  );
}

export default function App() {
  const now = new Date().toISOString();
  const defaultTenant: Tenant = {
    id: DEFAULT_TENANT_ID,
    name: "Yugam Consulting",
    slug: "yugam",
    isActive: true,
    licenseStartDate: now,
    licenseEndDate: oneYearFrom(now),
    autoRenew: true,
    createdAt: now,
  };
  const adminDefault: UserAccount = {
    id: "admin-1",
    tenantId: DEFAULT_TENANT_ID,
    name: "Admin",
    email: "admin@oruyugam.com",
    password: "Admin@123",
    role: "owner",
    accessScope: "all",
    isActive: true,
    licenseStartDate: now,
    licenseEndDate: oneYearFrom(now),
    autoRenew: true,
    mustChangePassword: false,
    createdAt: now,
  };

  const [legalOpen, setLegalOpen] = useState<LegalType | null>(null);
  const [tenants, setTenants] = useState<Tenant[]>(() => {
    const loaded = loadJson<Tenant[]>(STORAGE_TENANTS, [defaultTenant]);
    if (loaded.length === 0) return [defaultTenant];
    return loaded.map((tenant) => ({
      ...tenant,
      isActive: tenant.isActive ?? true,
      licenseStartDate: tenant.licenseStartDate ?? tenant.createdAt ?? now,
      licenseEndDate: tenant.licenseEndDate ?? oneYearFrom(tenant.createdAt ?? now),
      autoRenew: tenant.autoRenew ?? true,
    }));
  });
  const [users, setUsers] = useState<UserAccount[]>(() => {
    const loaded = loadJson<UserAccount[]>(STORAGE_USERS, [adminDefault]);
    return loaded.map((u) => ({
      ...u,
      tenantId: u.tenantId ?? DEFAULT_TENANT_ID,
      isBreakGlass: u.isBreakGlass ?? false,
      accessScope: (u.accessScope ?? (u.role === "admin" || u.role === "owner" ? "all" : "assigned")) as AccessScope,
      licenseStartDate: u.licenseStartDate ?? u.createdAt ?? now,
      licenseEndDate: u.licenseEndDate ?? oneYearFrom(u.createdAt ?? now),
      autoRenew: u.autoRenew ?? true,
      mustChangePassword: u.mustChangePassword ?? false,
    }));
  });
  const [breakGlassSecrets, setBreakGlassSecrets] = useState<BreakGlassSecret[]>(() => loadJson<BreakGlassSecret[]>(STORAGE_BREAKGLASS, []));
  const [oldUsers, setOldUsers] = useState<ArchivedUser[]>(() => {
    const loaded = loadJson<ArchivedUser[]>(STORAGE_OLD_USERS, []);
    return loaded.map((user) => ({ ...user, tenantId: user.tenantId ?? DEFAULT_TENANT_ID }));
  });
  const [requests, setRequests] = useState<RegistrationRequest[]>(() => {
    const loaded = loadJson<RegistrationRequest[]>(STORAGE_REQUESTS, []);
    return loaded.map((request) => ({ ...request, tenantId: request.tenantId ?? DEFAULT_TENANT_ID }));
  });
  const [resetCodes, setResetCodes] = useState<PasswordResetCode[]>(() => {
    const loaded = loadJson<PasswordResetCode[]>(STORAGE_CODES, []);
    return loaded.map((code) => ({ ...code, tenantId: code.tenantId ?? DEFAULT_TENANT_ID }));
  });
  const [sessionUserId, setSessionUserId] = useState<string | null>(() => loadJson(STORAGE_SESSION, null));
  const [leads, setLeads] = useState<Lead[]>(() => {
    const loaded = loadJson<Lead[]>(STORAGE_LEADS, []);
    return loaded.map((lead) => ({ ...lead, tenantId: lead.tenantId ?? DEFAULT_TENANT_ID }));
  });
  const [activities, setActivities] = useState<LeadActivity[]>(() => {
    const loaded = loadJson<LeadActivity[]>(STORAGE_ACTIVITIES, []);
    return loaded.map((activity) => ({ ...activity, tenantId: activity.tenantId ?? DEFAULT_TENANT_ID }));
  });
  const [employees, setEmployees] = useState<Employee[]>(() => {
    const loaded = loadJson<Employee[]>(STORAGE_EMPLOYEES, []);
    return loaded.map((employee) => ({ ...employee, tenantId: employee.tenantId ?? DEFAULT_TENANT_ID }));
  });
  const [servicesByTenant, setServicesByTenant] = useState<Record<string, ServiceType[]>>(() => loadServicesByTenant());
  const [settingsByTenant, setSettingsByTenant] = useState<Record<string, AppSettings>>(() => loadSettingsByTenant());

  const [view, setView] = useState<AuthView>("login");
  const [appView, setAppView] = useState<AppView>("dashboard");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [fpEmail, setFpEmail] = useState("");
  const [fpCode, setFpCode] = useState("");
  const [fpPassword, setFpPassword] = useState("");
  const [generatedCode, setGeneratedCode] = useState("");

  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState<UserRole>("sales");
  const [newUserScope, setNewUserScope] = useState<AccessScope>("assigned");
  const [newUserTenantId, setNewUserTenantId] = useState(DEFAULT_TENANT_ID);

  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const [newWorkspaceSlug, setNewWorkspaceSlug] = useState("");
  const [workspaceAdminName, setWorkspaceAdminName] = useState("");
  const [workspaceAdminEmail, setWorkspaceAdminEmail] = useState("");
  const [workspaceAdminPassword, setWorkspaceAdminPassword] = useState("");

  const [newEmployeeName, setNewEmployeeName] = useState("");
  const [newServiceName, setNewServiceName] = useState("");

  const [searchText, setSearchText] = useState("");
  const [filterStatus, setFilterStatus] = useState<LeadStatus | "All">("All");
  const [filterSource, setFilterSource] = useState<LeadSource | "All">("All");
  const [filterAssignee, setFilterAssignee] = useState<string>("All");
  const [filterTemp, setFilterTemp] = useState<LeadTemperature | "All">("All");
  const [quickFilter, setQuickFilter] = useState<"all" | "today-followups" | "hot">("all");

  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [loginViewFilter, setLoginViewFilter] = useState<"active" | "expired" | "inactive" | "old">("active");
  const [closingDatePrompt, setClosingDatePrompt] = useState<{ leadId: string; nextStatus: LeadStatus } | null>(null);
  const [closingDateDraft, setClosingDateDraft] = useState("");

  const [intake, setIntake] = useState<Omit<Lead, "id" | "tenantId">>({
    leadName: "",
    companyName: "",
    phoneNumber: "",
    emailId: "",
    leadSource: "Website",
    serviceInterested: "SEO",
    leadStatus: "New",
    leadTemperature: "Warm",
    dealValue: 0,
    expectedClosingDate: "",
    assignedTo: "",
    dateAdded: todayISODate(),
    nextFollowupDate: todayISODate(),
    followupStatus: "Pending",
    notes: "",
    lastContactedDate: "",
  });

  useEffect(() => saveJson(STORAGE_TENANTS, tenants), [tenants]);
  useEffect(() => saveJson(STORAGE_USERS, users), [users]);
  useEffect(() => saveJson(STORAGE_REQUESTS, requests), [requests]);
  useEffect(() => saveJson(STORAGE_CODES, resetCodes), [resetCodes]);
  useEffect(() => saveJson(STORAGE_SESSION, sessionUserId), [sessionUserId]);
  useEffect(() => saveJson(STORAGE_LEADS, leads), [leads]);
  useEffect(() => saveJson(STORAGE_ACTIVITIES, activities), [activities]);
  useEffect(() => saveJson(STORAGE_EMPLOYEES, employees), [employees]);
  useEffect(() => saveJson(STORAGE_SERVICES, servicesByTenant), [servicesByTenant]);
  useEffect(() => saveJson(STORAGE_SETTINGS, settingsByTenant), [settingsByTenant]);
  useEffect(() => saveJson(STORAGE_BREAKGLASS, breakGlassSecrets), [breakGlassSecrets]);
  useEffect(() => saveJson(STORAGE_OLD_USERS, oldUsers), [oldUsers]);

  useEffect(() => {
    const missingTenants = tenants.filter((tenant) => !users.some((user) => user.tenantId === tenant.id && user.isBreakGlass));
    if (missingTenants.length === 0) return;
    const createdAt = new Date().toISOString();
    const newUsers: UserAccount[] = [];
    const newSecrets: BreakGlassSecret[] = [];

    missingTenants.forEach((tenant) => {
      const email = `recovery.${tenant.slug}@oruyugam.com`;
      const password = generateRecoveryPassword();
      newUsers.push({
        id: makeId(),
        tenantId: tenant.id,
        name: `${tenant.name} Recovery Owner`,
        email,
        password,
        isBreakGlass: true,
        role: "owner",
        accessScope: "all",
        isActive: true,
        licenseStartDate: createdAt,
        licenseEndDate: oneYearFrom(createdAt),
        autoRenew: true,
        mustChangePassword: false,
        createdAt,
      });
      newSecrets.push({
        id: makeId(),
        tenantId: tenant.id,
        email,
        password,
        generatedAt: createdAt,
        acknowledged: false,
      });
    });

    setUsers((prev) => [...newUsers, ...prev]);
    setBreakGlassSecrets((prev) => {
      const untouched = prev.filter((secret) => !missingTenants.some((tenant) => tenant.id === secret.tenantId));
      return [...newSecrets, ...untouched];
    });
  }, [tenants, users]);

  const currentUser = useMemo(() => users.find((u) => u.id === sessionUserId) ?? null, [users, sessionUserId]);
  const currentTenantId = currentUser?.tenantId ?? DEFAULT_TENANT_ID;
  const currentTenant = useMemo(() => tenants.find((tenant) => tenant.id === currentTenantId) ?? null, [tenants, currentTenantId]);
  const isOwner = currentUser?.role === "owner";
  const pendingRequests = useMemo(
    () => requests.filter((request) => request.status === "pending" && (isOwner || request.tenantId === currentTenantId)),
    [requests, isOwner, currentTenantId],
  );

  const services = useMemo(() => servicesByTenant[currentTenantId] ?? DEFAULT_SERVICES, [servicesByTenant, currentTenantId]);
  const settings = useMemo(
    () => settingsByTenant[currentTenantId] ?? { autoMoveNewToContacted: false, promptExpectedClosingOnQualified: true },
    [settingsByTenant, currentTenantId],
  );

  const renewLicenseIfNeeded = (user: UserAccount) => {
    if (!user.autoRenew) return user;
    let end = new Date(user.licenseEndDate);
    while (end.getTime() < Date.now()) {
      end.setFullYear(end.getFullYear() + 1);
    }
    if (end.toISOString() !== user.licenseEndDate) {
      return { ...user, licenseEndDate: end.toISOString() };
    }
    return user;
  };

  useEffect(() => {
    setUsers((prev) => prev.map((u) => renewLicenseIfNeeded(u)));
  }, []);

  const activeUserNames = useMemo(
    () => users.filter((user) => user.isActive && !user.isBreakGlass && (isOwner || user.tenantId === currentTenantId)).map((user) => user.name),
    [users, isOwner, currentTenantId],
  );
  const activeEmployeeNames = useMemo(
    () => employees.filter((employee) => employee.isActive && (isOwner || employee.tenantId === currentTenantId)).map((employee) => employee.name),
    [employees, isOwner, currentTenantId],
  );
  const assigneeOptions = useMemo(() => Array.from(new Set([...activeUserNames, ...activeEmployeeNames])).sort(), [activeUserNames, activeEmployeeNames]);

  useEffect(() => {
    if (!intake.assignedTo && assigneeOptions.length > 0) {
      setIntake((prev) => ({ ...prev, assignedTo: assigneeOptions[0] }));
    }
  }, [assigneeOptions, intake.assignedTo]);

  const resetMessages = () => {
    setError("");
    setNotice("");
  };

  const renewTenantIfNeeded = (tenant: Tenant) => {
    if (!tenant.autoRenew) return tenant;
    let end = new Date(tenant.licenseEndDate);
    while (end.getTime() < Date.now()) {
      end.setFullYear(end.getFullYear() + 1);
    }
    if (end.toISOString() !== tenant.licenseEndDate) {
      return { ...tenant, licenseEndDate: end.toISOString() };
    }
    return tenant;
  };

  const isExpired = (user: UserAccount) => new Date(user.licenseEndDate).getTime() < Date.now();
  const isWorkspaceBlocked = (tenant: Tenant | null) => !tenant || !tenant.isActive || new Date(tenant.licenseEndDate).getTime() < Date.now();

  const verifyPassword = async (user: UserAccount, inputPassword: string) => {
    if (user.passwordHash) {
      const hash = await sha256(inputPassword);
      return hash === user.passwordHash;
    }
    return user.password === inputPassword;
  };

  const maybeMigratePassword = async (user: UserAccount, plainPassword: string) => {
    if (user.passwordHash) return;
    const hash = await sha256(plainPassword);
    setUsers((prev) => prev.map((row) => (row.id === user.id ? { ...row, passwordHash: hash, password: undefined } : row)));
  };

  const sendResetCodeEmail = async (email: string, code: string, tenantName: string) => {
    const webhook = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.VITE_RESET_EMAIL_WEBHOOK_URL;
    if (!webhook) return false;
    try {
      const response = await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code, tenantName }),
      });
      return response.ok;
    } catch {
      return false;
    }
  };

  const issueResetForUser = async (user: UserAccount, triggeredByAdmin = false) => {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    setResetCodes((prev) => [
      { id: makeId(), tenantId: user.tenantId, email: user.email.toLowerCase(), code, expiresAt },
      ...prev.filter((row) => row.email !== user.email.toLowerCase() || !!row.usedAt),
    ]);
    if (triggeredByAdmin) {
      setUsers((prev) => prev.map((row) => (row.id === user.id ? { ...row, mustChangePassword: true } : row)));
    }
    const tenant = tenants.find((row) => row.id === user.tenantId);
    const mailed = await sendResetCodeEmail(user.email, code, tenant?.name ?? "Yugam Consulting");
    setGeneratedCode(mailed ? "" : code);
    setNotice(
      mailed
        ? `Reset code sent to ${user.email}.`
        : `Demo mode: reset code for ${user.email} is ${code}. Configure webhook for real emails.`,
    );
  };

  const setUserPasswordDirectly = async (user: UserAccount) => {
    resetMessages();
    if (!isOwner) {
      setError("Only owner can set passwords directly.");
      return;
    }
    if (user.isBreakGlass) {
      setError("Break-glass owner password must be rotated from Recovery Safeguards.");
      return;
    }
    const nextPassword = window.prompt(`Set a new password for ${user.email} (minimum 8 characters):`, "");
    if (nextPassword === null) return;
    if (nextPassword.trim().length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    const confirmPassword = window.prompt("Confirm the new password:", "");
    if (confirmPassword === null) return;
    if (nextPassword !== confirmPassword) {
      setError("Password confirmation does not match.");
      return;
    }
    const hash = await sha256(nextPassword);
    setUsers((prev) =>
      prev.map((row) =>
        row.id === user.id
          ? { ...row, passwordHash: hash, password: undefined, mustChangePassword: false }
          : row,
      ),
    );
    setResetCodes((prev) => prev.filter((row) => row.email !== user.email.toLowerCase() || !!row.usedAt));
    setNotice(`Password updated for ${user.email}.`);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    const email = loginEmail.trim().toLowerCase();
    const found = users.find((u) => u.email.toLowerCase() === email);
    if (!found) {
      setError("Invalid email or password.");
      return;
    }
    const passwordOk = await verifyPassword(found, loginPassword);
    if (!passwordOk) {
      setError("Invalid email or password.");
      return;
    }
    await maybeMigratePassword(found, loginPassword);
    if (!found.isActive) {
      setError("This login is disabled. Please contact admin.");
      return;
    }
    if (found.mustChangePassword) {
      setFpEmail(found.email);
      setView("forgot");
      setError("Password reset required by admin. Enter your email, reset code, and a new password.");
      return;
    }
    const renewed = renewLicenseIfNeeded(found);
    if (renewed.licenseEndDate !== found.licenseEndDate) {
      setUsers((prev) => prev.map((u) => (u.id === found.id ? renewed : u)));
    }
    const workspace = tenants.find((tenant) => tenant.id === renewed.tenantId) ?? null;
    const renewedWorkspace = workspace ? renewTenantIfNeeded(workspace) : null;
    if (workspace && renewedWorkspace && renewedWorkspace.licenseEndDate !== workspace.licenseEndDate) {
      setTenants((prev) => prev.map((tenant) => (tenant.id === workspace.id ? renewedWorkspace : tenant)));
    }
    if (isWorkspaceBlocked(renewedWorkspace ?? workspace)) {
      setError("Workspace license expired. Please contact Yugam Consulting.");
      return;
    }
    if (isExpired(renewed)) {
      setError("License expired for this login. Please contact admin.");
      return;
    }
    setSessionUserId(renewed.id);
    setAppView("dashboard");
    setLoginPassword("");
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    const email = regEmail.trim().toLowerCase();
    if (!regName.trim() || !email || !regPassword.trim()) {
      setError("Name, email and password are required.");
      return;
    }
    const existsUser = users.some((u) => u.email.toLowerCase() === email);
    const existsRequest = requests.some((r) => r.email.toLowerCase() === email && r.status === "pending");
    if (existsUser || existsRequest) {
      setError("This email is already registered or pending approval.");
      return;
    }
    const passwordHash = await sha256(regPassword);
    setRequests((prev) => [
      {
        id: makeId(),
        tenantId: DEFAULT_TENANT_ID,
        name: regName.trim(),
        email,
        passwordHash,
        requestedAt: new Date().toISOString(),
        status: "pending",
      },
      ...prev,
    ]);
    setRegName("");
    setRegEmail("");
    setRegPassword("");
    setNotice("Registration submitted. Admin approval is required before login.");
    setView("login");
  };

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    const email = fpEmail.trim().toLowerCase();
    const user = users.find((u) => u.email.toLowerCase() === email && u.isActive);
    if (!user) {
      setError("No active account found for this email.");
      return;
    }
    await issueResetForUser(user);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    const email = fpEmail.trim().toLowerCase();
    const record = resetCodes.find(
      (r) => r.email === email && r.code === fpCode.trim() && !r.usedAt && new Date(r.expiresAt).getTime() > Date.now(),
    );
    if (!record) {
      setError("Invalid or expired reset code.");
      return;
    }
    if (!fpPassword.trim()) {
      setError("Please enter a new password.");
      return;
    }
    const newHash = await sha256(fpPassword);
    setUsers((prev) =>
      prev.map((u) =>
        u.email.toLowerCase() === email ? { ...u, passwordHash: newHash, password: undefined, mustChangePassword: false } : u,
      ),
    );
    setResetCodes((prev) => prev.map((r) => (r.id === record.id ? { ...r, usedAt: new Date().toISOString() } : r)));
    setFpCode("");
    setFpPassword("");
    setGeneratedCode("");
    setNotice("Password updated successfully. You can now log in.");
    setView("login");
  };

  const approveRequest = (request: RegistrationRequest) => {
    const start = new Date().toISOString();
    const newUser: UserAccount = {
      id: makeId(),
      tenantId: request.tenantId,
      name: request.name,
      email: request.email,
      passwordHash: request.passwordHash,
      role: "sales",
      accessScope: "assigned",
      isActive: true,
      licenseStartDate: start,
      licenseEndDate: oneYearFrom(start),
      autoRenew: true,
      mustChangePassword: false,
      createdAt: start,
    };
    setUsers((prev) => [newUser, ...prev]);
    setRequests((prev) => prev.map((r) => (r.id === request.id ? { ...r, status: "approved" } : r)));
  };

  const logout = () => {
    setSessionUserId(null);
    setView("login");
    setGeneratedCode("");
  };

  const canViewLeads = !!currentUser && currentUser.accessScope !== "none";
  const canEditAll = !!currentUser && (currentUser.role === "owner" || currentUser.role === "admin" || currentUser.accessScope === "all");

  const visibleLeads = useMemo(() => {
    if (!currentUser) return [] as Lead[];
    const tenantScoped = currentUser.role === "owner" ? leads : leads.filter((lead) => lead.tenantId === currentUser.tenantId);
    if (currentUser.role === "owner" || currentUser.role === "admin" || currentUser.accessScope === "all") return tenantScoped;
    if (currentUser.accessScope === "assigned") return tenantScoped.filter((l) => l.assignedTo === currentUser.name);
    return [] as Lead[];
  }, [currentUser, leads]);

  const filteredLeads = useMemo(() => {
    return visibleLeads.filter((lead) => {
      const hay = `${lead.leadName} ${lead.companyName} ${lead.phoneNumber} ${lead.emailId}`.toLowerCase();
      const searchOk = !searchText.trim() || hay.includes(searchText.trim().toLowerCase());
      const statusOk = filterStatus === "All" || lead.leadStatus === filterStatus;
      const sourceOk = filterSource === "All" || lead.leadSource === filterSource;
      const assigneeOk = filterAssignee === "All" || lead.assignedTo === filterAssignee;
      const tempOk = filterTemp === "All" || lead.leadTemperature === filterTemp;
      const quickOk =
        quickFilter === "all" ||
        (quickFilter === "hot" && lead.leadTemperature === "Hot") ||
        (quickFilter === "today-followups" && lead.followupStatus === "Pending" && lead.nextFollowupDate === todayISODate());
      return searchOk && statusOk && sourceOk && assigneeOk && tempOk && quickOk;
    });
  }, [visibleLeads, searchText, filterStatus, filterSource, filterAssignee, filterTemp, quickFilter]);

  const newLeads = useMemo(() => visibleLeads.filter((l) => l.leadStatus === "New"), [visibleLeads]);

  const metrics = useMemo(() => {
    const total = visibleLeads.length;
    const won = visibleLeads.filter((l) => l.leadStatus === "Won").length;
    const lost = visibleLeads.filter((l) => l.leadStatus === "Lost").length;
    const pending = visibleLeads.filter((l) => l.followupStatus === "Pending").length;
    const pipelineValue = visibleLeads.filter((l) => l.leadStatus !== "Lost").reduce((sum, l) => sum + (Number.isFinite(l.dealValue) ? l.dealValue : 0), 0);
    const wonValue = visibleLeads.filter((l) => l.leadStatus === "Won").reduce((sum, l) => sum + (Number.isFinite(l.dealValue) ? l.dealValue : 0), 0);
    const conversionRate = total ? (won / total) * 100 : 0;
    const lostRate = total ? (lost / total) * 100 : 0;
    const motivationScore = Math.round(Math.max(0, Math.min(100, 100 - lostRate + conversionRate / 2)));
    const today = todayISODate();
    const currentMonthKey = today.slice(0, 7);
    const plusThirty = new Date();
    plusThirty.setDate(plusThirty.getDate() + 30);
    const thirtyDayLimit = plusThirty.toISOString().slice(0, 10);
    const nowMs = Date.now();

    const openLeads = visibleLeads.filter((lead) => lead.leadStatus !== "Won" && lead.leadStatus !== "Lost");
    const overdueFollowups = visibleLeads.filter((lead) => lead.followupStatus === "Pending" && lead.nextFollowupDate && lead.nextFollowupDate < today).length;
    const dueTodayFollowups = visibleLeads.filter((lead) => lead.followupStatus === "Pending" && lead.nextFollowupDate === today).length;
    const upcomingFollowups = visibleLeads.filter((lead) => lead.followupStatus === "Pending" && lead.nextFollowupDate && lead.nextFollowupDate > today).length;
    const doneFollowups = visibleLeads.filter((lead) => lead.followupStatus === "Done").length;
    const followupCompletionRate = total ? (doneFollowups / total) * 100 : 0;
    const overdueRate = pending ? (overdueFollowups / pending) * 100 : 0;

    const toDays = (dateValue: string) => {
      if (!dateValue) return 0;
      const stamp = new Date(dateValue).getTime();
      if (Number.isNaN(stamp)) return 0;
      return Math.max(0, (nowMs - stamp) / (1000 * 60 * 60 * 24));
    };

    const avgPipelineAgeDays = openLeads.length
      ? openLeads.reduce((sum, lead) => sum + toDays(lead.dateAdded), 0) / openLeads.length
      : 0;
    const staleLeads7d = openLeads.filter((lead) => {
      const reference = lead.lastContactedDate || lead.dateAdded;
      return reference ? toDays(reference) >= 7 : false;
    }).length;
    const stuckLeads10d = openLeads.filter((lead) => toDays(lead.dateAdded) >= 10).length;

    const expectedRevenue30d = visibleLeads
      .filter((lead) => lead.leadStatus !== "Lost" && lead.expectedClosingDate && lead.expectedClosingDate >= today && lead.expectedClosingDate <= thirtyDayLimit)
      .reduce((sum, lead) => sum + (Number.isFinite(lead.dealValue) ? lead.dealValue : 0), 0);
    const expectedRevenueThisMonth = visibleLeads
      .filter((lead) => lead.leadStatus !== "Lost" && lead.expectedClosingDate && lead.expectedClosingDate.startsWith(currentMonthKey))
      .reduce((sum, lead) => sum + (Number.isFinite(lead.dealValue) ? lead.dealValue : 0), 0);

    const firstResponseHours = visibleLeads.flatMap((lead) => {
      if (!lead.dateAdded || !lead.lastContactedDate) return [] as number[];
      const created = new Date(lead.dateAdded).getTime();
      const contacted = new Date(lead.lastContactedDate).getTime();
      if (Number.isNaN(created) || Number.isNaN(contacted) || contacted < created) return [] as number[];
      return [(contacted - created) / (1000 * 60 * 60)];
    });
    const avgFirstResponseHours = firstResponseHours.length
      ? firstResponseHours.reduce((sum, value) => sum + value, 0) / firstResponseHours.length
      : 0;
    const within24hCount = firstResponseHours.filter((value) => value <= 24).length;
    const responseWithin24hRate = firstResponseHours.length ? (within24hCount / firstResponseHours.length) * 100 : 0;

    const visibleLeadIds = new Set(visibleLeads.map((lead) => lead.id));
    const activity7d = activities.filter((entry) => {
      if (!visibleLeadIds.has(entry.leadId)) return false;
      const stamp = new Date(entry.createdAt).getTime();
      return !Number.isNaN(stamp) && nowMs - stamp <= 7 * 24 * 60 * 60 * 1000;
    }).length;

    const stageCounts = LEAD_STATUSES.map((status) => {
      const count = visibleLeads.filter((lead) => lead.leadStatus === status).length;
      return { status, count, share: total ? (count / total) * 100 : 0 };
    });
    const bottleneckStage = stageCounts
      .filter((stage) => !["Won", "Lost", "New"].includes(stage.status))
      .reduce((worst, current) => (current.count > worst.count ? current : worst), { status: "Contacted" as LeadStatus, count: 0, share: 0 });

    const sourcePerformance = LEAD_SOURCES.map((source) => {
      const sourceLeads = visibleLeads.filter((lead) => lead.leadSource === source);
      const sourceWon = sourceLeads.filter((lead) => lead.leadStatus === "Won").length;
      const sourceValue = sourceLeads.reduce((sum, lead) => sum + (Number.isFinite(lead.dealValue) ? lead.dealValue : 0), 0);
      return {
        source,
        count: sourceLeads.length,
        won: sourceWon,
        conversionRate: sourceLeads.length ? (sourceWon / sourceLeads.length) * 100 : 0,
        value: sourceValue,
      };
    })
      .filter((entry) => entry.count > 0)
      .sort((a, b) => b.count - a.count);

    const serviceCounter = new Map<string, { count: number; won: number; value: number }>();
    visibleLeads.forEach((lead) => {
      const current = serviceCounter.get(lead.serviceInterested) ?? { count: 0, won: 0, value: 0 };
      current.count += 1;
      if (lead.leadStatus === "Won") current.won += 1;
      current.value += Number.isFinite(lead.dealValue) ? lead.dealValue : 0;
      serviceCounter.set(lead.serviceInterested, current);
    });
    const servicePerformance = Array.from(serviceCounter.entries())
      .map(([service, data]) => ({
        service,
        count: data.count,
        won: data.won,
        value: data.value,
        conversionRate: data.count ? (data.won / data.count) * 100 : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const stageAging = LEAD_STATUSES.map((status) => {
      const stageLeads = visibleLeads.filter((lead) => lead.leadStatus === status);
      const avgDays = stageLeads.length
        ? stageLeads.reduce((sum, lead) => sum + toDays(lead.dateAdded), 0) / stageLeads.length
        : 0;
      return { status, avgDays, count: stageLeads.length };
    });
    const slowestStage = stageAging
      .filter((stage) => stage.count > 0 && !["Won", "Lost"].includes(stage.status))
      .reduce((slowest, current) => (current.avgDays > slowest.avgDays ? current : slowest), { status: "New" as LeadStatus, avgDays: 0, count: 0 });

    // Team performance blends conversion quality and follow-up discipline per assignee.
    const assigneeBuckets = new Map<string, Lead[]>();
    visibleLeads.forEach((lead) => {
      const owner = lead.assignedTo.trim();
      if (!owner) return;
      const bucket = assigneeBuckets.get(owner) ?? [];
      bucket.push(lead);
      assigneeBuckets.set(owner, bucket);
    });

    const memberScores = Array.from(assigneeBuckets.entries()).map(([name, memberLeads]) => {
      const memberTotal = memberLeads.length;
      const memberWon = memberLeads.filter((lead) => lead.leadStatus === "Won").length;
      const memberPending = memberLeads.filter((lead) => lead.followupStatus === "Pending").length;
      const memberConversion = memberTotal ? (memberWon / memberTotal) * 100 : 0;
      const memberFollowupCompletion = memberTotal ? ((memberTotal - memberPending) / memberTotal) * 100 : 0;
      const score = memberConversion * 0.6 + memberFollowupCompletion * 0.4;
      return { name, score, total: memberTotal, won: memberWon, pending: memberPending, revenue: memberLeads.reduce((sum, lead) => sum + lead.dealValue, 0) };
    });

    const teamPerformance = memberScores.length
      ? memberScores.reduce((sum, member) => sum + member.score, 0) / memberScores.length
      : 0;
    const topPerformer = memberScores.length
      ? memberScores.reduce((best, current) => (current.score > best.score ? current : best))
      : null;
    const teamLeaderboard = [...memberScores].sort((a, b) => b.score - a.score);

    return {
      total,
      won,
      lost,
      pending,
      openLeads: openLeads.length,
      pipelineValue,
      wonValue,
      conversionRate,
      lostRate,
      motivationScore,
      overdueFollowups,
      dueTodayFollowups,
      upcomingFollowups,
      doneFollowups,
      followupCompletionRate,
      overdueRate,
      avgPipelineAgeDays,
      staleLeads7d,
      stuckLeads10d,
      expectedRevenue30d,
      expectedRevenueThisMonth,
      avgFirstResponseHours,
      responseWithin24hRate,
      firstResponseSamples: firstResponseHours.length,
      activity7d,
      stageCounts,
      stageAging,
      bottleneckStage,
      slowestStage,
      sourcePerformance,
      servicePerformance,
      teamPerformance,
      teamLeaderboard,
      activeMembers: memberScores.length,
      topPerformerName: topPerformer?.name ?? "-",
      topPerformerScore: topPerformer?.score ?? 0,
    };
  }, [visibleLeads, activities]);

  const leadActivities = useMemo(() => {
    if (!selectedLeadId) return [] as LeadActivity[];
    return activities
      .filter((a) => a.leadId === selectedLeadId && (isOwner || a.tenantId === currentTenantId))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [activities, selectedLeadId, isOwner, currentTenantId]);

  const logActivity = (leadId: string, action: string, changes: string[] = []) => {
    const actor = currentUser?.name ?? "System";
    const entry: LeadActivity = {
      id: makeId(),
      tenantId: currentTenantId,
      leadId,
      actor,
      action,
      changes,
      createdAt: new Date().toISOString(),
    };
    setActivities((prev) => [entry, ...prev]);
  };

  const upsertLead = (leadId: string, updater: (lead: Lead) => Lead, action: string) => {
    setLeads((prev) => {
      const old = prev.find((l) => l.id === leadId);
      if (!old) return prev;
      const updated = updater(old);
      const diffs: string[] = [];
      if (old.leadStatus !== updated.leadStatus) diffs.push(`Lead Status: ${old.leadStatus} -> ${updated.leadStatus}`);
      if (old.assignedTo !== updated.assignedTo) diffs.push(`Assigned To: ${old.assignedTo} -> ${updated.assignedTo}`);
      if (old.followupStatus !== updated.followupStatus) diffs.push(`Follow-up Status: ${old.followupStatus} -> ${updated.followupStatus}`);
      if (old.nextFollowupDate !== updated.nextFollowupDate) diffs.push(`Next Follow-up Date: ${old.nextFollowupDate || "-"} -> ${updated.nextFollowupDate || "-"}`);
      if (old.expectedClosingDate !== updated.expectedClosingDate) diffs.push(`Expected Closing Date: ${old.expectedClosingDate || "-"} -> ${updated.expectedClosingDate || "-"}`);
      if (old.lastContactedDate !== updated.lastContactedDate) diffs.push(`Last Contacted Date: ${old.lastContactedDate || "-"} -> ${updated.lastContactedDate || "-"}`);
      if (old.notes !== updated.notes) diffs.push("Notes updated");
      if (diffs.length > 0) logActivity(leadId, action, diffs);
      return prev.map((l) => (l.id === leadId ? updated : l));
    });
  };

  const handleLeadStatusChange = (lead: Lead, nextStatus: LeadStatus, action: string) => {
    if (lead.leadStatus === nextStatus) return;
    const needsClosingDatePrompt =
      settings.promptExpectedClosingOnQualified &&
      (nextStatus === "Qualified" || nextStatus === "Proposal Sent") &&
      !lead.expectedClosingDate;
    if (needsClosingDatePrompt) {
      setClosingDatePrompt({ leadId: lead.id, nextStatus });
      setClosingDateDraft(todayISODate());
      return;
    }
    upsertLead(lead.id, (l) => ({ ...l, leadStatus: nextStatus }), action);
  };

  const submitStatusWithClosingDate = (skipClosingDate: boolean) => {
    if (!closingDatePrompt) return;
    const nextDate = skipClosingDate ? "" : closingDateDraft;
    if (!skipClosingDate && !nextDate) {
      setError("Please select expected closing date or use Skip.");
      return;
    }
    const leadId = closingDatePrompt.leadId;
    const nextStatus = closingDatePrompt.nextStatus;
    upsertLead(
      leadId,
      (lead) => ({
        ...lead,
        leadStatus: nextStatus,
        expectedClosingDate: lead.expectedClosingDate || nextDate,
      }),
      `Status updated to ${nextStatus}`,
    );
    setClosingDatePrompt(null);
    setClosingDateDraft("");
  };

  const createLead = (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!canViewLeads) {
      setError("You do not have permission to create leads.");
      return;
    }
    if (!intake.leadName.trim() || !intake.companyName.trim()) {
      setError("Lead name and company name are required.");
      return;
    }
    const forcedAssignee = currentUser?.accessScope === "assigned" ? currentUser.name : intake.assignedTo;
    if (!forcedAssignee) {
      setError("Please select an assignee.");
      return;
    }
    const status: LeadStatus = settings.autoMoveNewToContacted ? "Contacted" : "New";
    const lead: Lead = {
      ...intake,
      id: makeId(),
      tenantId: currentTenantId,
      leadStatus: status,
      assignedTo: forcedAssignee,
      followupStatus: "Pending",
      dateAdded: intake.dateAdded || todayISODate(),
    };
    setLeads((prev) => [lead, ...prev]);
    logActivity(lead.id, "Lead created", [
      `Status: ${lead.leadStatus}`,
      `Assigned To: ${lead.assignedTo}`,
      `Source: ${lead.leadSource}`,
      `Service: ${lead.serviceInterested}`,
    ]);
    setNotice("Lead added successfully.");
    setIntake((prev) => ({
      ...prev,
      leadName: "",
      companyName: "",
      phoneNumber: "",
      emailId: "",
      notes: "",
      dealValue: 0,
      expectedClosingDate: "",
    }));
  };

  const resetFilters = () => {
    setSearchText("");
    setFilterStatus("All");
    setFilterSource("All");
    setFilterAssignee("All");
    setFilterTemp("All");
    setQuickFilter("all");
  };

  const sourceRows = useMemo(() => {
    return LEAD_SOURCES.map((source) => {
      const rows = visibleLeads.filter((l) => l.leadSource === source);
      const won = rows.filter((l) => l.leadStatus === "Won").length;
      const conversion = rows.length ? (won / rows.length) * 100 : 0;
      return { source, count: rows.length, won, conversion };
    });
  }, [visibleLeads]);

  const manageableUsers = useMemo(
    () => (isOwner ? users : users.filter((user) => user.tenantId === currentTenantId)),
    [users, isOwner, currentTenantId],
  );
  const manageableOldUsers = useMemo(
    () => (isOwner ? oldUsers : oldUsers.filter((user) => user.tenantId === currentTenantId)),
    [oldUsers, isOwner, currentTenantId],
  );
  const activeManageableUsers = useMemo(
    () => manageableUsers.filter((user) => user.isActive && !isExpired(user)),
    [manageableUsers],
  );
  const expiredManageableUsers = useMemo(
    () => manageableUsers.filter((user) => isExpired(user)),
    [manageableUsers],
  );
  const inactiveManageableUsers = useMemo(
    () => manageableUsers.filter((user) => !user.isActive && !isExpired(user)),
    [manageableUsers],
  );
  const loginRows = useMemo(() => {
    if (loginViewFilter === "expired") return expiredManageableUsers;
    if (loginViewFilter === "inactive") return inactiveManageableUsers;
    if (loginViewFilter === "old") return [];
    return activeManageableUsers;
  }, [loginViewFilter, activeManageableUsers, expiredManageableUsers, inactiveManageableUsers]);
  const manageableEmployees = useMemo(
    () => employees.filter((employee) => isOwner || employee.tenantId === currentTenantId),
    [employees, isOwner, currentTenantId],
  );
  const manageableTenants = useMemo(
    () => (isOwner ? tenants : tenants.filter((tenant) => tenant.id === currentTenantId)),
    [tenants, isOwner, currentTenantId],
  );
  const breakGlassSecretByTenant = useMemo(
    () => Object.fromEntries(breakGlassSecrets.map((secret) => [secret.tenantId, secret])),
    [breakGlassSecrets],
  );

  const activeAdminCount = (candidateUsers: UserAccount[], tenantId: string) =>
    candidateUsers.filter((user) => user.tenantId === tenantId && user.isActive && (user.role === "owner" || user.role === "admin")).length;

  const hasMinimumActiveAdmins = (candidateUsers: UserAccount[], tenantId: string) => activeAdminCount(candidateUsers, tenantId) >= 2;

  const rotateBreakGlassCredentials = (tenant: Tenant) => {
    const password = generateRecoveryPassword();
    const generatedAt = new Date().toISOString();
    setUsers((prev) =>
      prev.map((user) =>
        user.tenantId === tenant.id && user.isBreakGlass
          ? { ...user, password, passwordHash: undefined, role: "owner", accessScope: "all", isActive: true }
          : user,
      ),
    );
    setBreakGlassSecrets((prev) => [
      {
        id: makeId(),
        tenantId: tenant.id,
        email: `recovery.${tenant.slug}@oruyugam.com`,
        password,
        generatedAt,
        acknowledged: false,
      },
      ...prev.filter((secret) => secret.tenantId !== tenant.id),
    ]);
    setNotice(`Recovery credentials regenerated for ${tenant.name}. Store them offline immediately.`);
  };

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!newUserName.trim() || !newUserEmail.trim() || !newUserPassword.trim()) {
      setError("Name, email and password are required.");
      return;
    }
    const email = newUserEmail.trim().toLowerCase();
    if (users.some((u) => u.email.toLowerCase() === email)) {
      setError("Email already exists.");
      return;
    }
    const start = new Date().toISOString();
    const passwordHash = await sha256(newUserPassword);
    const targetTenantId = isOwner ? newUserTenantId : currentTenantId;
    const user: UserAccount = {
      id: makeId(),
      tenantId: targetTenantId,
      name: newUserName.trim(),
      email,
      passwordHash,
      role: newUserRole,
      accessScope: newUserRole === "owner" || newUserRole === "admin" ? "all" : newUserScope,
      isActive: true,
      licenseStartDate: start,
      licenseEndDate: oneYearFrom(start),
      autoRenew: true,
      mustChangePassword: false,
      createdAt: start,
    };
    setUsers((prev) => [user, ...prev]);
    setNewUserName("");
    setNewUserEmail("");
    setNewUserPassword("");
    setNewUserTenantId(currentTenantId);
    setNotice("Login created with 1-year auto-renew license.");
  };

  const createWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!isOwner) {
      setError("Only owner accounts can create workspaces.");
      return;
    }
    const name = newWorkspaceName.trim();
    const slug = newWorkspaceSlug.trim().toLowerCase();
    const adminEmail = workspaceAdminEmail.trim().toLowerCase();
    if (!name || !slug || !workspaceAdminName.trim() || !adminEmail || !workspaceAdminPassword.trim()) {
      setError("Workspace name, slug, and admin credentials are required.");
      return;
    }
    if (!/^[a-z0-9-]+$/.test(slug)) {
      setError("Workspace slug must contain only lowercase letters, numbers, and hyphen.");
      return;
    }
    if (tenants.some((tenant) => tenant.slug === slug)) {
      setError("Workspace slug already exists.");
      return;
    }
    if (users.some((user) => user.email.toLowerCase() === adminEmail)) {
      setError("Admin email already exists.");
      return;
    }

    const start = new Date().toISOString();
    const tenantId = `tenant-${makeId()}`;
    const passwordHash = await sha256(workspaceAdminPassword);

    const tenant: Tenant = {
      id: tenantId,
      name,
      slug,
      isActive: true,
      licenseStartDate: start,
      licenseEndDate: oneYearFrom(start),
      autoRenew: true,
      createdAt: start,
    };
    const adminUser: UserAccount = {
      id: makeId(),
      tenantId,
      name: workspaceAdminName.trim(),
      email: adminEmail,
      passwordHash,
      role: "admin",
      accessScope: "all",
      isActive: true,
      licenseStartDate: start,
      licenseEndDate: oneYearFrom(start),
      autoRenew: true,
      mustChangePassword: false,
      createdAt: start,
    };

    setTenants((prev) => [tenant, ...prev]);
    setUsers((prev) => [adminUser, ...prev]);
    setServicesByTenant((prev) => ({ ...prev, [tenantId]: [...DEFAULT_SERVICES] }));
    setSettingsByTenant((prev) => ({
      ...prev,
      [tenantId]: { autoMoveNewToContacted: false, promptExpectedClosingOnQualified: true },
    }));
    setNewWorkspaceName("");
    setNewWorkspaceSlug("");
    setWorkspaceAdminName("");
    setWorkspaceAdminEmail("");
    setWorkspaceAdminPassword("");
    setNotice("Workspace created with a 1-year license and tenant admin account.");
  };

  const updateUser = (userId: string, patch: Partial<UserAccount>) => {
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, ...patch } : u)));
  };

  const archiveUser = (user: UserAccount) => {
    resetMessages();
    if (user.isBreakGlass) {
      setError("Break-glass owner cannot be moved to old users.");
      return;
    }
    if (user.id === currentUser?.id) {
      setError("You cannot move your own login to old users.");
      return;
    }
    const nextUsers = users.filter((row) => row.id !== user.id);
    if (!hasMinimumActiveAdmins(nextUsers, user.tenantId)) {
      setError("Each workspace must retain at least 2 active Admin/Owner logins.");
      return;
    }
    const reason: ArchivedUser["archiveReason"] = isExpired(user) ? "expired" : user.isActive ? "removed" : "inactive";
    setUsers(nextUsers);
    setOldUsers((prev) => [
      {
        ...user,
        archivedAt: new Date().toISOString(),
        archivedBy: currentUser?.name ?? "Admin",
        archiveReason: reason,
      },
      ...prev,
    ]);
    setNotice(`${user.name} moved to Old Users.`);
  };

  const restoreOldUser = (user: ArchivedUser) => {
    resetMessages();
    if (users.some((row) => row.email.toLowerCase() === user.email.toLowerCase())) {
      setError("Cannot restore: another active login already uses this email.");
      return;
    }
    const { archivedAt: _archivedAt, archivedBy: _archivedBy, archiveReason: _archiveReason, ...restored } = user;
    setUsers((prev) => [restored, ...prev]);
    setOldUsers((prev) => prev.filter((row) => row.id !== user.id));
    setNotice(`${user.name} restored to Manage Logins.`);
  };

  const renameAssigneeEverywhere = (oldName: string, newName: string) => {
    if (!oldName || !newName || oldName === newName) return;
    setLeads((prev) => prev.map((l) => (l.assignedTo === oldName ? { ...l, assignedTo: newName } : l)));
    setActivities((prev) => [
      {
        id: makeId(),
        tenantId: currentTenantId,
        leadId: "system",
        actor: currentUser?.name ?? "Admin",
        action: "Assignee renamed",
        changes: [`${oldName} -> ${newName}`],
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f8ef] text-slate-900">
      <header className="border-b border-[#dce0bd] bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-4">
          <BrandLogo className="h-11 w-auto" />
          {currentUser ? (
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#e9edcf] px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#59601a]">
                {currentUser.role}
              </span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">{currentUser.name}</span>
              <span className="hidden rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700 md:inline">{currentTenant?.name ?? "Workspace"}</span>
              <button type="button" onClick={logout} className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700">
                Logout
              </button>
            </div>
          ) : (
            <span className="rounded-full bg-[#e9edcf] px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#59601a]">Secure Portal</span>
          )}
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 px-6 py-8">
        {!currentUser ? (
          <section className="mx-auto w-full max-w-md">
            <div className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
              <div className="mb-5 flex rounded-xl bg-slate-100 p-1 text-sm">
                {[
                  ["login", "Login"],
                  ["register", "Register"],
                  ["forgot", "Forgot Password"],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setView(key as AuthView);
                      resetMessages();
                    }}
                    className={`flex-1 rounded-lg px-3 py-2 font-medium transition ${view === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-800"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {error && <p className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
              {notice && <p className="mb-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>}

              {view === "login" && (
                <form className="space-y-3" onSubmit={handleLogin}>
                  <label className="block text-sm font-medium text-slate-700">
                    Email
                    <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#788023] focus:outline-none" type="email" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} placeholder="you@company.com" />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Password
                    <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#788023] focus:outline-none" type="password" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} placeholder="Enter password" />
                  </label>
                  <button type="submit" className="w-full rounded-lg bg-[#788023] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#646b1d]">
                    Sign In
                  </button>
                </form>
              )}

              {view === "register" && (
                <form className="space-y-3" onSubmit={handleRegister}>
                  <label className="block text-sm font-medium text-slate-700">
                    Full Name
                    <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#788023] focus:outline-none" value={regName} onChange={(e) => setRegName(e.target.value)} placeholder="Employee name" />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Email
                    <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#788023] focus:outline-none" type="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} placeholder="employee@company.com" />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Create Password
                    <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#788023] focus:outline-none" type="password" value={regPassword} onChange={(e) => setRegPassword(e.target.value)} placeholder="Minimum 8 characters" />
                  </label>
                  <button type="submit" className="w-full rounded-lg bg-[#1c7f7b] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#176864]">
                    Submit Registration
                  </button>
                </form>
              )}

              {view === "forgot" && (
                <div className="space-y-4">
                  <form className="space-y-3" onSubmit={handleSendCode}>
                    <label className="block text-sm font-medium text-slate-700">
                      Registered Email
                      <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#788023] focus:outline-none" type="email" value={fpEmail} onChange={(e) => setFpEmail(e.target.value)} placeholder="you@company.com" />
                    </label>
                    <button type="submit" className="w-full rounded-lg bg-[#5f56d3] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#4f47b9]">
                      Send Reset Code
                    </button>
                  </form>

                  <form className="space-y-3 border-t border-slate-200 pt-4" onSubmit={handleResetPassword}>
                    <label className="block text-sm font-medium text-slate-700">
                      Reset Code
                      <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#788023] focus:outline-none" value={fpCode} onChange={(e) => setFpCode(e.target.value)} placeholder="6-digit code" />
                    </label>
                    <label className="block text-sm font-medium text-slate-700">
                      New Password
                      <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#788023] focus:outline-none" type="password" value={fpPassword} onChange={(e) => setFpPassword(e.target.value)} placeholder="Enter new password" />
                    </label>
                    <button type="submit" className="w-full rounded-lg bg-[#788023] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#646b1d]">
                      Reset Password
                    </button>
                  </form>

                  {generatedCode && (
                    <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      Demo mode: reset code is <span className="font-semibold">{generatedCode}</span>
                    </p>
                  )}
                </div>
              )}

              <p className="mt-5 text-xs text-slate-500">Default admin login: admin@oruyugam.com / Admin@123</p>
            </div>
          </section>
        ) : (
          <section className="w-full space-y-5">
            <div className="overflow-x-auto rounded-2xl bg-white p-2 shadow-sm ring-1 ring-slate-100">
              <div className="flex min-w-max gap-2">
                {[
                  ["dashboard", "Dashboard"],
                  ["new-leads", "New Leads"],
                  ["leads", "Leads"],
                  ["pipeline", "Pipeline"],
                  ["followups", "Follow-ups"],
                  ["revenue", "Revenue"],
                  ["sources", "Sources"],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAppView(key as AppView)}
                    className={`rounded-lg px-3 py-2 text-sm font-medium ${appView === key ? "bg-[#788023] text-white" : "text-slate-700 hover:bg-slate-100"}`}
                  >
                    {label}
                  </button>
                ))}
                {(currentUser.role === "admin" || currentUser.role === "owner") && (
                  <button
                    type="button"
                    onClick={() => setAppView("users")}
                    className={`rounded-lg px-3 py-2 text-sm font-medium ${appView === "users" ? "bg-[#5f56d3] text-white" : "text-slate-700 hover:bg-slate-100"}`}
                  >
                    Users
                  </button>
                )}
              </div>
            </div>

            {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            {notice && <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>}

            {appView === "dashboard" && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <p className="text-sm text-slate-500">Pending Activities</p>
                    <p className="mt-2 text-3xl font-bold text-[#788023]">{metrics.pending}</p>
                  </div>
                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <p className="text-sm text-slate-500">Converted Leads</p>
                    <p className="mt-2 text-3xl font-bold text-emerald-600">{metrics.won}</p>
                  </div>
                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <p className="text-sm text-slate-500">Lost Leads</p>
                    <p className="mt-2 text-3xl font-bold text-rose-600">{metrics.lost}</p>
                    <p className="text-xs text-slate-500">{metrics.lostRate.toFixed(1)}% of total leads</p>
                  </div>
                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <p className="text-sm text-slate-500">Motivation Score</p>
                    <p className="mt-2 text-3xl font-bold text-violet-600">{metrics.motivationScore}%</p>
                  </div>
                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <p className="text-sm text-slate-500">Team Performance</p>
                    <p className="mt-2 text-3xl font-bold text-sky-600">{metrics.teamPerformance.toFixed(1)}%</p>
                    <p className="text-xs text-slate-500">{metrics.activeMembers} active assignees</p>
                    <p className="mt-1 text-xs text-slate-500">Top: {metrics.topPerformerName} ({metrics.topPerformerScore.toFixed(1)}%)</p>
                  </div>
                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <p className="text-sm text-slate-500">Live Pipeline</p>
                    <p className="mt-2 text-3xl font-bold text-amber-600">{metrics.openLeads}</p>
                    <p className="text-xs text-slate-500">{metrics.total} total visible leads</p>
                  </div>
                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <p className="text-sm text-slate-500">Pipeline Value</p>
                    <p className="mt-2 text-2xl font-bold text-slate-900">INR {metrics.pipelineValue.toLocaleString()}</p>
                  </div>
                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <p className="text-sm text-slate-500">Closed Revenue</p>
                    <p className="mt-2 text-2xl font-bold text-emerald-600">INR {metrics.wonValue.toLocaleString()}</p>
                  </div>
                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <p className="text-sm text-slate-500">Overdue Follow-ups</p>
                    <p className="mt-2 text-3xl font-bold text-rose-600">{metrics.overdueFollowups}</p>
                    <p className="text-xs text-slate-500">{metrics.overdueRate.toFixed(1)}% of pending</p>
                  </div>
                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <p className="text-sm text-slate-500">Due Today</p>
                    <p className="mt-2 text-3xl font-bold text-amber-600">{metrics.dueTodayFollowups}</p>
                    <p className="text-xs text-slate-500">Upcoming: {metrics.upcomingFollowups}</p>
                  </div>
                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <p className="text-sm text-slate-500">Recent Activity (7d)</p>
                    <p className="mt-2 text-3xl font-bold text-indigo-600">{metrics.activity7d}</p>
                    <p className="text-xs text-slate-500">Timeline updates in last 7 days</p>
                  </div>
                </div>
                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="rounded-2xl bg-white p-6 ring-1 ring-slate-100">
                    <p className="text-sm font-medium text-slate-700">Performance Snapshot</p>
                    <div className="mt-4 space-y-3">
                      <div>
                        <div className="mb-1 flex justify-between text-xs text-slate-600"><span>Conversion Rate</span><span>{metrics.conversionRate.toFixed(1)}%</span></div>
                        <div className="h-2 rounded bg-slate-100"><div className="h-2 rounded bg-[#788023]" style={{ width: `${Math.min(metrics.conversionRate, 100)}%` }} /></div>
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between text-xs text-slate-600"><span>Follow-up Completion</span><span>{metrics.followupCompletionRate.toFixed(1)}%</span></div>
                        <div className="h-2 rounded bg-slate-100"><div className="h-2 rounded bg-[#5f56d3]" style={{ width: `${Math.min(metrics.followupCompletionRate, 100)}%` }} /></div>
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between text-xs text-slate-600"><span>Response within 24h</span><span>{metrics.responseWithin24hRate.toFixed(1)}%</span></div>
                        <div className="h-2 rounded bg-slate-100"><div className="h-2 rounded bg-teal-600" style={{ width: `${Math.min(metrics.responseWithin24hRate, 100)}%` }} /></div>
                      </div>
                    </div>
                    <div className="mt-4 grid gap-2 text-xs text-slate-600">
                      <p>Average first response: <span className="font-medium text-slate-900">{metrics.avgFirstResponseHours.toFixed(1)} hours</span></p>
                      <p>Overdue follow-up risk: <span className="font-medium text-slate-900">{metrics.overdueRate.toFixed(1)}%</span></p>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-white p-6 ring-1 ring-slate-100">
                    <p className="text-sm font-medium text-slate-700">Aging and Discipline</p>
                    <div className="mt-4 space-y-3 text-sm text-slate-600">
                      <p>Average open lead age: <span className="font-semibold text-slate-900">{metrics.avgPipelineAgeDays.toFixed(1)} days</span></p>
                      <p>Stale (no contact in 7+ days): <span className="font-semibold text-rose-600">{metrics.staleLeads7d}</span></p>
                      <p>Stuck for 10+ days: <span className="font-semibold text-amber-600">{metrics.stuckLeads10d}</span></p>
                      <p>Bottleneck stage: <span className="font-semibold text-slate-900">{metrics.bottleneckStage.status}</span></p>
                      <p>Slowest stage aging: <span className="font-semibold text-slate-900">{metrics.slowestStage.status} ({metrics.slowestStage.avgDays.toFixed(1)}d)</span></p>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-white p-6 ring-1 ring-slate-100">
                    <p className="text-sm font-medium text-slate-700">Forecast and Coverage</p>
                    <div className="mt-4 space-y-3 text-sm text-slate-600">
                      <p>Expected this month: <span className="font-semibold text-slate-900">INR {metrics.expectedRevenueThisMonth.toLocaleString()}</span></p>
                      <p>Expected next 30 days: <span className="font-semibold text-slate-900">INR {metrics.expectedRevenue30d.toLocaleString()}</span></p>
                      <p>Open pipeline to closed ratio: <span className="font-semibold text-slate-900">{metrics.wonValue > 0 ? (metrics.pipelineValue / metrics.wonValue).toFixed(2) : "-"}</span></p>
                      <p>First response sample size: <span className="font-semibold text-slate-900">{metrics.firstResponseSamples} leads</span></p>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl bg-white p-6 ring-1 ring-slate-100">
                    <p className="text-sm font-medium text-slate-700">Pipeline Stage Distribution</p>
                    <div className="mt-4 space-y-3">
                      {metrics.stageCounts.map((stage) => (
                        <div key={stage.status}>
                          <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
                            <span>{stage.status}</span>
                            <span>{stage.count} leads ({stage.share.toFixed(1)}%)</span>
                          </div>
                          <div className="h-2 rounded bg-slate-100">
                            <div className="h-2 rounded bg-[#788023]" style={{ width: `${Math.min(stage.share, 100)}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-white p-6 ring-1 ring-slate-100">
                    <p className="text-sm font-medium text-slate-700">Team Leaderboard</p>
                    <div className="mt-4 overflow-x-auto">
                      <table className="min-w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="px-2 py-2">Member</th>
                            <th className="px-2 py-2">Score</th>
                            <th className="px-2 py-2">Won/Total</th>
                            <th className="px-2 py-2">Pending</th>
                            <th className="px-2 py-2">Revenue</th>
                          </tr>
                        </thead>
                        <tbody>
                          {metrics.teamLeaderboard.slice(0, 8).map((member) => (
                            <tr key={member.name} className="border-b border-slate-100">
                              <td className="px-2 py-2 font-medium text-slate-700">{member.name}</td>
                              <td className="px-2 py-2 text-sky-700">{member.score.toFixed(1)}%</td>
                              <td className="px-2 py-2">{member.won}/{member.total}</td>
                              <td className="px-2 py-2">{member.pending}</td>
                              <td className="px-2 py-2">INR {member.revenue.toLocaleString()}</td>
                            </tr>
                          ))}
                          {metrics.teamLeaderboard.length === 0 && (
                            <tr>
                              <td className="px-2 py-2 text-slate-500" colSpan={5}>No assigned team data yet.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl bg-white p-6 ring-1 ring-slate-100">
                    <p className="text-sm font-medium text-slate-700">Top Sources</p>
                    <div className="mt-4 overflow-x-auto">
                      <table className="min-w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="px-2 py-2">Source</th>
                            <th className="px-2 py-2">Leads</th>
                            <th className="px-2 py-2">Won</th>
                            <th className="px-2 py-2">Conv %</th>
                            <th className="px-2 py-2">Value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {metrics.sourcePerformance.slice(0, 6).map((row) => (
                            <tr key={row.source} className="border-b border-slate-100">
                              <td className="px-2 py-2">{row.source}</td>
                              <td className="px-2 py-2">{row.count}</td>
                              <td className="px-2 py-2">{row.won}</td>
                              <td className="px-2 py-2">{row.conversionRate.toFixed(1)}%</td>
                              <td className="px-2 py-2">INR {row.value.toLocaleString()}</td>
                            </tr>
                          ))}
                          {metrics.sourcePerformance.length === 0 && (
                            <tr>
                              <td className="px-2 py-2 text-slate-500" colSpan={5}>No source data available yet.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-white p-6 ring-1 ring-slate-100">
                    <p className="text-sm font-medium text-slate-700">Top Services</p>
                    <div className="mt-4 overflow-x-auto">
                      <table className="min-w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="px-2 py-2">Service</th>
                            <th className="px-2 py-2">Leads</th>
                            <th className="px-2 py-2">Won</th>
                            <th className="px-2 py-2">Conv %</th>
                            <th className="px-2 py-2">Value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {metrics.servicePerformance.slice(0, 6).map((row) => (
                            <tr key={row.service} className="border-b border-slate-100">
                              <td className="px-2 py-2">{row.service}</td>
                              <td className="px-2 py-2">{row.count}</td>
                              <td className="px-2 py-2">{row.won}</td>
                              <td className="px-2 py-2">{row.conversionRate.toFixed(1)}%</td>
                              <td className="px-2 py-2">INR {row.value.toLocaleString()}</td>
                            </tr>
                          ))}
                          {metrics.servicePerformance.length === 0 && (
                            <tr>
                              <td className="px-2 py-2 text-slate-500" colSpan={5}>No service data available yet.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {appView !== "users" && !canViewLeads && (
              <div className="rounded-2xl bg-white p-6 ring-1 ring-slate-100">
                <h3 className="text-lg font-semibold">Lead Access Restricted</h3>
                <p className="mt-2 text-sm text-slate-600">Your account currently has no lead visibility. Please ask admin to grant access.</p>
              </div>
            )}

            {canViewLeads && appView === "new-leads" && (
              <div className="space-y-4">
                <div className="rounded-xl border border-[#dce0bd] bg-[#f4f6e7] px-4 py-3 text-sm text-[#4b5218]">
                  {settings.autoMoveNewToContacted
                    ? "Auto flow is ON: newly created leads are sent directly to Contacted in Pipeline."
                    : "Auto flow is OFF: newly created leads remain in New Leads intake until moved to Contacted."}
                </div>
                <form onSubmit={createLead} className="grid gap-3 rounded-2xl bg-white p-5 ring-1 ring-slate-100 md:grid-cols-2 xl:grid-cols-4">
                  <label className="text-sm font-medium text-slate-700">Lead Name<input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" value={intake.leadName} onChange={(e) => setIntake((p) => ({ ...p, leadName: e.target.value }))} /></label>
                  <label className="text-sm font-medium text-slate-700">Company Name<input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" value={intake.companyName} onChange={(e) => setIntake((p) => ({ ...p, companyName: e.target.value }))} /></label>
                  <label className="text-sm font-medium text-slate-700">Phone Number<input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" value={intake.phoneNumber} onChange={(e) => setIntake((p) => ({ ...p, phoneNumber: e.target.value }))} /></label>
                  <label className="text-sm font-medium text-slate-700">Email ID<input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" type="email" value={intake.emailId} onChange={(e) => setIntake((p) => ({ ...p, emailId: e.target.value }))} /></label>
                  <label className="text-sm font-medium text-slate-700">Lead Source<select className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" value={intake.leadSource} onChange={(e) => setIntake((p) => ({ ...p, leadSource: e.target.value as LeadSource }))}>{LEAD_SOURCES.map((s) => <option key={s}>{s}</option>)}</select></label>
                  <label className="text-sm font-medium text-slate-700">Service Interested<select className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" value={intake.serviceInterested} onChange={(e) => setIntake((p) => ({ ...p, serviceInterested: e.target.value }))}>{services.map((s) => <option key={s}>{s}</option>)}</select></label>
                  <label className="text-sm font-medium text-slate-700">Lead Temperature<select className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" value={intake.leadTemperature} onChange={(e) => setIntake((p) => ({ ...p, leadTemperature: e.target.value as LeadTemperature }))}>{LEAD_TEMPS.map((t) => <option key={t}>{t}</option>)}</select></label>
                  <label className="text-sm font-medium text-slate-700">Assigned To<select className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" value={currentUser.accessScope === "assigned" ? currentUser.name : intake.assignedTo} onChange={(e) => setIntake((p) => ({ ...p, assignedTo: e.target.value }))} disabled={currentUser.accessScope === "assigned"}>{(currentUser.accessScope === "assigned" ? [currentUser.name] : assigneeOptions).map((n) => <option key={n}>{n}</option>)}</select></label>
                  <label className="text-sm font-medium text-slate-700">Deal Value (INR)<input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" type="number" value={intake.dealValue} onChange={(e) => setIntake((p) => ({ ...p, dealValue: Number(e.target.value) }))} /></label>
                  <label className="text-sm font-medium text-slate-700">Date Added<input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" type="date" value={intake.dateAdded} onChange={(e) => setIntake((p) => ({ ...p, dateAdded: e.target.value }))} /></label>
                  <label className="text-sm font-medium text-slate-700">Next Follow-up Date<input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" type="date" value={intake.nextFollowupDate} onChange={(e) => setIntake((p) => ({ ...p, nextFollowupDate: e.target.value }))} /></label>
                  <label className="text-sm font-medium text-slate-700">Last Contacted Date<input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" type="date" value={intake.lastContactedDate} onChange={(e) => setIntake((p) => ({ ...p, lastContactedDate: e.target.value }))} /></label>
                  <label className="text-sm font-medium text-slate-700 md:col-span-2 xl:col-span-4">Notes<textarea className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" rows={3} value={intake.notes} onChange={(e) => setIntake((p) => ({ ...p, notes: e.target.value }))} /></label>
                  <div className="md:col-span-2 xl:col-span-4">
                    <button type="submit" className="rounded-lg bg-[#788023] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#646b1d]">Add Lead</button>
                  </div>
                </form>

                <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                  <h3 className="text-lg font-semibold">New Leads Queue</h3>
                  <div className="mt-3 overflow-x-auto">
                    <table className="min-w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="px-2 py-2">Lead</th><th className="px-2 py-2">Company</th><th className="px-2 py-2">Assignee</th><th className="px-2 py-2">Follow-up</th><th className="px-2 py-2">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {newLeads.map((lead) => (
                          <tr key={lead.id} className="border-b border-slate-100">
                            <td className="px-2 py-2">{lead.leadName}</td>
                            <td className="px-2 py-2">{lead.companyName}</td>
                            <td className="px-2 py-2">{lead.assignedTo}</td>
                            <td className="px-2 py-2">{lead.nextFollowupDate || "-"}</td>
                            <td className="px-2 py-2">
                              <button type="button" onClick={() => upsertLead(lead.id, (l) => ({ ...l, leadStatus: "Contacted" }), "Moved from New to Contacted")} className="rounded-md bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-200">
                                Move to Contacted
                              </button>
                            </td>
                          </tr>
                        ))}
                        {newLeads.length === 0 && <tr><td className="px-2 py-3 text-slate-500" colSpan={5}>No new leads in queue.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {canViewLeads && appView === "leads" && (
              <div className="space-y-4">
                <div className="grid gap-2 rounded-2xl bg-white p-4 ring-1 ring-slate-100 md:grid-cols-2 xl:grid-cols-7">
                  <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Search leads" value={searchText} onChange={(e) => setSearchText(e.target.value)} />
                  <select className="rounded-lg border border-slate-300 px-3 py-2 text-sm" value={quickFilter} onChange={(e) => setQuickFilter(e.target.value as "all" | "today-followups" | "hot")}>
                    <option value="all">All Leads</option>
                    <option value="today-followups">Today&apos;s Follow-ups</option>
                    <option value="hot">Hot Leads</option>
                  </select>
                  <select className="rounded-lg border border-slate-300 px-3 py-2 text-sm" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as LeadStatus | "All")}><option>All</option>{LEAD_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
                  <select className="rounded-lg border border-slate-300 px-3 py-2 text-sm" value={filterSource} onChange={(e) => setFilterSource(e.target.value as LeadSource | "All")}><option>All</option>{LEAD_SOURCES.map((s) => <option key={s}>{s}</option>)}</select>
                  <select className="rounded-lg border border-slate-300 px-3 py-2 text-sm" value={filterAssignee} onChange={(e) => setFilterAssignee(e.target.value)}><option>All</option>{assigneeOptions.map((a) => <option key={a}>{a}</option>)}</select>
                  <select className="rounded-lg border border-slate-300 px-3 py-2 text-sm" value={filterTemp} onChange={(e) => setFilterTemp(e.target.value as LeadTemperature | "All")}><option>All</option>{LEAD_TEMPS.map((t) => <option key={t}>{t}</option>)}</select>
                  <button type="button" onClick={resetFilters} className="rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-100">Reset Filters</button>
                </div>

                <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-100">
                  <div className="overflow-x-auto">
                    <table className="min-w-[1200px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="px-2 py-2">Lead</th><th className="px-2 py-2">Company</th><th className="px-2 py-2">Source</th><th className="px-2 py-2">Service</th><th className="px-2 py-2">Status</th><th className="px-2 py-2">Temperature</th><th className="px-2 py-2">Assignee</th><th className="px-2 py-2">Deal Value</th><th className="px-2 py-2">Expected Closing</th><th className="px-2 py-2">Next Follow-up</th><th className="px-2 py-2">Tag</th><th className="px-2 py-2">Activity</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredLeads.map((lead) => {
                          const latest = activities.find((a) => a.leadId === lead.id);
                          const tag = dateTag(lead);
                          const tagClass = tag === "Overdue" ? "bg-rose-100 text-rose-700" : tag === "Due Today" ? "bg-amber-100 text-amber-700" : tag === "Done" ? "bg-emerald-100 text-emerald-700" : "bg-sky-100 text-sky-700";
                          return (
                            <tr key={lead.id} className="border-b border-slate-100">
                              <td className="px-2 py-2">{lead.leadName}<div className="text-xs text-slate-500">{lead.phoneNumber}</div></td>
                              <td className="px-2 py-2">{lead.companyName}</td>
                              <td className="px-2 py-2">{lead.leadSource}</td>
                              <td className="px-2 py-2">{lead.serviceInterested}</td>
                              <td className="px-2 py-2"><select className="rounded border border-slate-300 px-2 py-1" value={lead.leadStatus} onChange={(e) => handleLeadStatusChange(lead, e.target.value as LeadStatus, "Status updated")}>{LEAD_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></td>
                              <td className="px-2 py-2">{lead.leadTemperature}</td>
                              <td className="px-2 py-2"><select className="rounded border border-slate-300 px-2 py-1" value={lead.assignedTo} onChange={(e) => upsertLead(lead.id, (l) => ({ ...l, assignedTo: e.target.value }), "Lead reassigned")} disabled={!canEditAll}>{assigneeOptions.map((a) => <option key={a}>{a}</option>)}</select></td>
                              <td className="px-2 py-2">INR {lead.dealValue.toLocaleString()}</td>
                              <td className="px-2 py-2"><input className="rounded border border-slate-300 px-2 py-1" type="date" value={lead.expectedClosingDate} onChange={(e) => upsertLead(lead.id, (l) => ({ ...l, expectedClosingDate: e.target.value }), "Expected closing date updated")} /></td>
                              <td className="px-2 py-2">{lead.nextFollowupDate || "-"}</td>
                              <td className="px-2 py-2"><span className={`rounded-full px-2 py-1 text-xs font-medium ${tagClass}`}>{tag}</span></td>
                              <td className="px-2 py-2">
                                <button type="button" onClick={() => setSelectedLeadId(lead.id)} className="rounded bg-slate-100 px-2 py-1 text-xs hover:bg-slate-200">View Timeline</button>
                                <div className="mt-1 text-[11px] text-slate-500">{latest ? new Date(latest.createdAt).toLocaleString() : "No logs"}</div>
                              </td>
                            </tr>
                          );
                        })}
                        {filteredLeads.length === 0 && <tr><td className="px-2 py-3 text-slate-500" colSpan={12}>No leads found for current filters.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </div>

                {selectedLeadId && (
                  <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-100">
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-lg font-semibold">Lead Activity Timeline</h3>
                      <button type="button" onClick={() => setSelectedLeadId(null)} className="rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">Close</button>
                    </div>
                    <div className="space-y-3">
                      {leadActivities.map((a) => (
                        <div key={a.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                          <p className="font-medium text-slate-800">{a.action}</p>
                          <p className="text-xs text-slate-500">{a.actor} | {new Date(a.createdAt).toLocaleString()}</p>
                          {a.changes.length > 0 && <p className="mt-1 text-xs text-slate-600">{a.changes.join(" | ")}</p>}
                        </div>
                      ))}
                      {leadActivities.length === 0 && <p className="text-sm text-slate-500">No activity recorded yet.</p>}
                    </div>
                  </div>
                )}
              </div>
            )}

            {canViewLeads && appView === "pipeline" && (
              <div className="overflow-x-auto">
                <div className="flex min-w-max gap-3">
                  {LEAD_STATUSES.map((status) => (
                    <div
                      key={status}
                      className="w-72 rounded-2xl bg-white p-3 ring-1 ring-slate-100"
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        const leadId = e.dataTransfer.getData("text/plain");
                        if (!leadId) return;
                        const lead = visibleLeads.find((row) => row.id === leadId);
                        if (!lead) return;
                        handleLeadStatusChange(lead, status, "Pipeline stage moved");
                      }}
                    >
                      <h3 className="mb-3 text-sm font-semibold text-slate-700">{status}</h3>
                      <div className="space-y-2">
                        {filteredLeads.filter((l) => l.leadStatus === status).map((lead) => (
                          <div key={lead.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", lead.id)} className="cursor-grab rounded-xl border border-slate-200 p-3">
                            <p className="text-sm font-semibold">{lead.leadName}</p>
                            <p className="text-xs text-slate-500">{lead.companyName}</p>
                            <p className="mt-1 text-xs text-slate-600">INR {lead.dealValue.toLocaleString()}</p>
                            <div className="mt-2">
                              <p className="text-[11px] text-slate-500">Expected Closing</p>
                              <input
                                className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                type="date"
                                value={lead.expectedClosingDate}
                                onChange={(e) => upsertLead(lead.id, (l) => ({ ...l, expectedClosingDate: e.target.value }), "Expected closing date updated from pipeline")}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {canViewLeads && appView === "followups" && (
              <div className="grid gap-4 xl:grid-cols-2">
                <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-100">
                  <h3 className="text-lg font-semibold">Today&apos;s Follow-ups</h3>
                  <div className="mt-3 space-y-2">
                    {visibleLeads.filter((l) => l.followupStatus === "Pending" && l.nextFollowupDate === todayISODate()).map((lead) => (
                      <div key={lead.id} className="rounded-xl border border-slate-200 p-3">
                        <p className="font-medium">{lead.leadName} - {lead.companyName}</p>
                        <p className="text-xs text-slate-500">Assigned to: {lead.assignedTo || "Unassigned"}</p>
                        <div className="mt-2 flex gap-2">
                          <button type="button" onClick={() => upsertLead(lead.id, (l) => ({ ...l, followupStatus: "Done", lastContactedDate: todayISODate() }), "Follow-up marked done")} className="rounded bg-emerald-600 px-2 py-1 text-xs text-white">Mark Done</button>
                          <button type="button" onClick={() => upsertLead(lead.id, (l) => ({ ...l, nextFollowupDate: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10) }), "Follow-up snoozed +2 days")} className="rounded bg-slate-200 px-2 py-1 text-xs">Snooze +2d</button>
                        </div>
                      </div>
                    ))}
                    {visibleLeads.filter((l) => l.followupStatus === "Pending" && l.nextFollowupDate === todayISODate()).length === 0 && <p className="text-sm text-slate-500">No follow-ups due today.</p>}
                  </div>
                </div>
                <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-100">
                  <h3 className="text-lg font-semibold">Overdue Follow-ups</h3>
                  <div className="mt-3 space-y-2">
                    {visibleLeads.filter((l) => l.followupStatus === "Pending" && l.nextFollowupDate < todayISODate()).map((lead) => (
                      <div key={lead.id} className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                        <p className="font-medium">{lead.leadName} - {lead.companyName}</p>
                        <p className="text-xs text-rose-700">Assigned to: {lead.assignedTo || "Unassigned"}</p>
                        <p className="text-xs text-rose-700">Due {lead.nextFollowupDate}</p>
                        <div className="mt-2 flex gap-2">
                          <button type="button" onClick={() => upsertLead(lead.id, (l) => ({ ...l, nextFollowupDate: todayISODate() }), "Overdue follow-up moved to today")} className="rounded bg-[#788023] px-2 py-1 text-xs text-white">Move to Today</button>
                          <button type="button" onClick={() => upsertLead(lead.id, (l) => ({ ...l, followupStatus: "Done", lastContactedDate: todayISODate() }), "Overdue follow-up marked done")} className="rounded bg-emerald-600 px-2 py-1 text-xs text-white">Mark Done</button>
                        </div>
                      </div>
                    ))}
                    {visibleLeads.filter((l) => l.followupStatus === "Pending" && l.nextFollowupDate < todayISODate()).length === 0 && <p className="text-sm text-slate-500">No overdue follow-ups.</p>}
                  </div>
                </div>
              </div>
            )}

            {canViewLeads && appView === "revenue" && (
              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100"><p className="text-sm text-slate-500">Total Pipeline Value</p><p className="mt-2 text-2xl font-bold text-[#788023]">INR {metrics.pipelineValue.toLocaleString()}</p></div>
                <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100"><p className="text-sm text-slate-500">Total Closed Revenue</p><p className="mt-2 text-2xl font-bold text-emerald-600">INR {metrics.wonValue.toLocaleString()}</p></div>
                <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100"><p className="text-sm text-slate-500">Conversion Rate</p><p className="mt-2 text-2xl font-bold text-violet-600">{metrics.conversionRate.toFixed(1)}%</p></div>
              </div>
            )}

            {canViewLeads && appView === "sources" && (
              <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-100">
                <h3 className="text-lg font-semibold">Source Performance</h3>
                <div className="mt-3 overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead><tr className="border-b border-slate-200 text-slate-500"><th className="px-2 py-2">Source</th><th className="px-2 py-2">Leads</th><th className="px-2 py-2">Won</th><th className="px-2 py-2">Conversion</th></tr></thead>
                    <tbody>
                      {sourceRows.map((row) => (
                        <tr key={row.source} className="border-b border-slate-100"><td className="px-2 py-2">{row.source}</td><td className="px-2 py-2">{row.count}</td><td className="px-2 py-2">{row.won}</td><td className="px-2 py-2">{row.conversion.toFixed(1)}%</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {(currentUser.role === "admin" || currentUser.role === "owner") && appView === "users" && (
              <div className="space-y-4">
                {isOwner && (
                  <div className="grid gap-4 xl:grid-cols-2">
                    <form onSubmit={createWorkspace} className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                      <h3 className="text-lg font-semibold">Create Client Workspace</h3>
                      <p className="mt-1 text-xs text-slate-500">Creates tenant license + dedicated client admin login.</p>
                      <div className="mt-3 grid gap-3">
                        <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Workspace Name" value={newWorkspaceName} onChange={(e) => setNewWorkspaceName(e.target.value)} />
                        <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Workspace Slug (example: acme-marketing)" value={newWorkspaceSlug} onChange={(e) => setNewWorkspaceSlug(e.target.value)} />
                        <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Admin Name" value={workspaceAdminName} onChange={(e) => setWorkspaceAdminName(e.target.value)} />
                        <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Admin Email" type="email" value={workspaceAdminEmail} onChange={(e) => setWorkspaceAdminEmail(e.target.value)} />
                        <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Admin Password" type="password" value={workspaceAdminPassword} onChange={(e) => setWorkspaceAdminPassword(e.target.value)} />
                        <button type="submit" className="rounded-lg bg-[#5f56d3] px-4 py-2 text-sm font-medium text-white hover:bg-[#4f47b9]">Create Workspace</button>
                      </div>
                    </form>

                    <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                      <h3 className="text-lg font-semibold">Workspace Licenses</h3>
                      <div className="mt-3 overflow-x-auto">
                        <table className="min-w-full text-left text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500"><th className="px-2 py-2">Workspace</th><th className="px-2 py-2">Slug</th><th className="px-2 py-2">License End</th><th className="px-2 py-2">Actions</th></tr>
                          </thead>
                          <tbody>
                            {manageableTenants.map((tenant) => (
                              <tr key={tenant.id} className="border-b border-slate-100">
                                <td className="px-2 py-2">{tenant.name}</td>
                                <td className="px-2 py-2">{tenant.slug}</td>
                                <td className="px-2 py-2">{new Date(tenant.licenseEndDate).toLocaleDateString()}</td>
                                <td className="px-2 py-2">
                                  <div className="flex flex-wrap gap-1">
                                    <button type="button" onClick={() => setTenants((prev) => prev.map((row) => (row.id === tenant.id ? { ...row, licenseEndDate: oneYearFrom(row.licenseEndDate) } : row)))} className="rounded bg-slate-200 px-2 py-1 text-xs">+1Y</button>
                                    <button type="button" onClick={() => setTenants((prev) => prev.map((row) => (row.id === tenant.id ? { ...row, autoRenew: !row.autoRenew } : row)))} className={`rounded px-2 py-1 text-xs ${tenant.autoRenew ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{tenant.autoRenew ? "Auto ON" : "Auto OFF"}</button>
                                    <button type="button" onClick={() => setTenants((prev) => prev.map((row) => (row.id === tenant.id ? { ...row, isActive: !row.isActive } : row)))} className={`rounded px-2 py-1 text-xs ${tenant.isActive ? "bg-rose-100 text-rose-700" : "bg-slate-200 text-slate-700"}`}>{tenant.isActive ? "Disable" : "Enable"}</button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                  <h3 className="text-lg font-semibold">Lead Intake Flow</h3>
                  <label className="mt-2 inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={settings.autoMoveNewToContacted}
                      onChange={(e) =>
                        setSettingsByTenant((prev) => ({
                          ...prev,
                          [currentTenantId]: {
                            ...(prev[currentTenantId] ?? { autoMoveNewToContacted: false, promptExpectedClosingOnQualified: true }),
                            autoMoveNewToContacted: e.target.checked,
                          },
                        }))
                      }
                    />
                    Auto-move new leads to Contacted
                  </label>
                  <label className="mt-2 inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={settings.promptExpectedClosingOnQualified}
                      onChange={(e) =>
                        setSettingsByTenant((prev) => ({
                          ...prev,
                          [currentTenantId]: {
                            ...(prev[currentTenantId] ?? { autoMoveNewToContacted: false, promptExpectedClosingOnQualified: true }),
                            promptExpectedClosingOnQualified: e.target.checked,
                          },
                        }))
                      }
                    />
                    Prompt expected closing date when status moves to Qualified/Proposal Sent
                  </label>
                </div>

                <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                  <h3 className="text-lg font-semibold">Recovery Safeguards</h3>
                  <p className="mt-1 text-xs text-slate-500">Every workspace must keep at least 2 active Admin/Owner logins and 1 protected break-glass owner for emergency access.</p>
                  <div className="mt-3 overflow-x-auto">
                    <table className="min-w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="px-2 py-2">Workspace</th>
                          <th className="px-2 py-2">Active Admins</th>
                          <th className="px-2 py-2">Recovery Login</th>
                          <th className="px-2 py-2">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {manageableTenants.map((tenant) => {
                          const adminCount = activeAdminCount(users, tenant.id);
                          const recovery = breakGlassSecretByTenant[tenant.id];
                          return (
                            <tr key={tenant.id} className="border-b border-slate-100">
                              <td className="px-2 py-2">{tenant.name}</td>
                              <td className="px-2 py-2">
                                <span className={`rounded px-2 py-1 text-xs ${adminCount >= 2 ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>
                                  {adminCount} active
                                </span>
                              </td>
                              <td className="px-2 py-2 text-xs text-slate-600">
                                {recovery ? (
                                  <div>
                                    <p>{recovery.email}</p>
                                    {!recovery.acknowledged && <p className="mt-1 font-medium text-amber-700">Password: {recovery.password}</p>}
                                    <p className="mt-1 text-[11px] text-slate-500">Generated: {new Date(recovery.generatedAt).toLocaleString()}</p>
                                  </div>
                                ) : (
                                  "Provisioning..."
                                )}
                              </td>
                              <td className="px-2 py-2">
                                <div className="flex flex-wrap gap-1">
                                  <button type="button" onClick={() => rotateBreakGlassCredentials(tenant)} className="rounded bg-[#788023] px-2 py-1 text-xs text-white hover:bg-[#646b1d]">Regenerate</button>
                                  {recovery && !recovery.acknowledged && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setBreakGlassSecrets((prev) =>
                                          prev.map((secret) => (secret.tenantId === tenant.id ? { ...secret, acknowledged: true } : secret)),
                                        )
                                      }
                                      className="rounded bg-slate-200 px-2 py-1 text-xs"
                                    >
                                      Mark Stored Offline
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <form onSubmit={createUser} className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <h3 className="text-lg font-semibold">Create Login</h3>
                    <div className="mt-3 grid gap-3">
                      <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Name" value={newUserName} onChange={(e) => setNewUserName(e.target.value)} />
                      <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Email" type="email" value={newUserEmail} onChange={(e) => setNewUserEmail(e.target.value)} />
                      <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Password" value={newUserPassword} onChange={(e) => setNewUserPassword(e.target.value)} />
                      {isOwner && (
                        <select className="rounded-lg border border-slate-300 px-3 py-2 text-sm" value={newUserTenantId} onChange={(e) => setNewUserTenantId(e.target.value)}>
                          {tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
                        </select>
                      )}
                      <select className="rounded-lg border border-slate-300 px-3 py-2 text-sm" value={newUserRole} onChange={(e) => setNewUserRole(e.target.value as UserRole)}><option value="sales">Sales</option><option value="admin">Admin</option>{isOwner && <option value="owner">Owner</option>}</select>
                      <select className="rounded-lg border border-slate-300 px-3 py-2 text-sm" value={newUserScope} onChange={(e) => setNewUserScope(e.target.value as AccessScope)} disabled={newUserRole === "admin" || newUserRole === "owner"}>
                        <option value="assigned">Assigned Leads Only</option>
                        <option value="all">All Leads</option>
                        <option value="none">No Lead Access</option>
                      </select>
                      <button type="submit" className="rounded-lg bg-[#788023] px-4 py-2 text-sm font-medium text-white hover:bg-[#646b1d]">Create Login (1Y Auto)</button>
                    </div>
                  </form>

                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <h3 className="text-lg font-semibold">Pending Registrations</h3>
                    <div className="mt-3 space-y-2">
                      {pendingRequests.map((request) => (
                        <div key={request.id} className="rounded-xl border border-slate-200 p-3">
                          <p className="font-medium">{request.name}</p>
                          <p className="text-xs text-slate-500">{request.email}</p>
                          <div className="mt-2 flex gap-2">
                            <button type="button" onClick={() => approveRequest(request)} className="rounded bg-[#788023] px-3 py-1.5 text-xs text-white">Approve</button>
                            <button type="button" onClick={() => setRequests((prev) => prev.map((r) => (r.id === request.id ? { ...r, status: "rejected" } : r)))} className="rounded bg-slate-200 px-3 py-1.5 text-xs">Reject</button>
                          </div>
                        </div>
                      ))}
                      {pendingRequests.length === 0 && <p className="text-sm text-slate-500">No pending requests.</p>}
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                  <h3 className="text-lg font-semibold">Manage Logins</h3>
                  <p className="mt-1 text-xs text-slate-500">Password reset and direct password changes are owner-only actions.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setLoginViewFilter("active")}
                      className={`rounded-full px-3 py-1 text-xs font-medium ${loginViewFilter === "active" ? "bg-[#788023] text-white" : "bg-slate-100 text-slate-700"}`}
                    >
                      Active ({activeManageableUsers.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setLoginViewFilter("expired")}
                      className={`rounded-full px-3 py-1 text-xs font-medium ${loginViewFilter === "expired" ? "bg-[#788023] text-white" : "bg-slate-100 text-slate-700"}`}
                    >
                      Expired ({expiredManageableUsers.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setLoginViewFilter("inactive")}
                      className={`rounded-full px-3 py-1 text-xs font-medium ${loginViewFilter === "inactive" ? "bg-[#788023] text-white" : "bg-slate-100 text-slate-700"}`}
                    >
                      Inactive ({inactiveManageableUsers.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setLoginViewFilter("old")}
                      className={`rounded-full px-3 py-1 text-xs font-medium ${loginViewFilter === "old" ? "bg-[#788023] text-white" : "bg-slate-100 text-slate-700"}`}
                    >
                      Old Users ({manageableOldUsers.length})
                    </button>
                  </div>
                  <div className="mt-3 overflow-x-auto">
                    {loginViewFilter !== "old" ? (
                      <table className="min-w-full text-left text-sm">
                        <thead><tr className="border-b border-slate-200 text-slate-500">{isOwner && <th className="px-2 py-2">Workspace</th>}<th className="px-2 py-2">Name</th><th className="px-2 py-2">Email</th><th className="px-2 py-2">Role</th><th className="px-2 py-2">Access</th><th className="px-2 py-2">License End</th><th className="px-2 py-2">Actions</th></tr></thead>
                        <tbody>
                          {loginRows.map((u) => (
                            <tr key={u.id} className="border-b border-slate-100">
                              {isOwner && <td className="px-2 py-2 text-xs text-slate-500">{tenants.find((tenant) => tenant.id === u.tenantId)?.name ?? "-"}</td>}
                              <td className="px-2 py-2"><input className="w-full rounded border border-slate-300 px-2 py-1 disabled:bg-slate-100" value={u.name} disabled={u.isBreakGlass} onChange={(e) => { const next = e.target.value; const old = u.name; updateUser(u.id, { name: next }); renameAssigneeEverywhere(old, next); }} /></td>
                              <td className="px-2 py-2"><input className="w-full rounded border border-slate-300 px-2 py-1 disabled:bg-slate-100" value={u.email} disabled={u.isBreakGlass} onChange={(e) => updateUser(u.id, { email: e.target.value.toLowerCase() })} /></td>
                              <td className="px-2 py-2"><select className="rounded border border-slate-300 px-2 py-1 disabled:bg-slate-100" value={u.role} disabled={!!u.isBreakGlass} onChange={(e) => {
                                const nextRole = e.target.value as UserRole;
                                const nextUsers = users.map((row) => (row.id === u.id ? { ...row, role: nextRole, accessScope: nextRole === "admin" || nextRole === "owner" ? "all" : row.accessScope } : row));
                                if (!hasMinimumActiveAdmins(nextUsers, u.tenantId)) {
                                  setError("Each workspace must retain at least 2 active Admin/Owner logins.");
                                  return;
                                }
                                setUsers(nextUsers);
                              }}><option value="sales">Sales</option><option value="admin">Admin</option>{isOwner && <option value="owner">Owner</option>}</select></td>
                              <td className="px-2 py-2"><select className="rounded border border-slate-300 px-2 py-1 disabled:bg-slate-100" value={u.accessScope} onChange={(e) => updateUser(u.id, { accessScope: e.target.value as AccessScope })} disabled={u.role === "admin" || u.role === "owner" || !!u.isBreakGlass}><option value="assigned">Assigned</option><option value="all">All</option><option value="none">None</option></select></td>
                              <td className="px-2 py-2">{new Date(u.licenseEndDate).toLocaleDateString()}</td>
                              <td className="px-2 py-2">
                                <div className="flex flex-wrap gap-1">
                                  {u.mustChangePassword && <span className="rounded bg-amber-100 px-2 py-1 text-xs text-amber-800">Reset Pending</span>}
                                  <button type="button" onClick={() => updateUser(u.id, { licenseEndDate: oneYearFrom(u.licenseEndDate) })} className="rounded bg-slate-200 px-2 py-1 text-xs">+1Y</button>
                                  <button type="button" onClick={() => updateUser(u.id, { autoRenew: !u.autoRenew })} className={`rounded px-2 py-1 text-xs ${u.autoRenew ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{u.autoRenew ? "Auto ON" : "Auto OFF"}</button>
                                  {isOwner && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        resetMessages();
                                        if (u.isBreakGlass) {
                                          setError("Break-glass owner password must be rotated from Recovery Safeguards.");
                                          return;
                                        }
                                        await issueResetForUser(u, true);
                                      }}
                                      className="rounded bg-indigo-100 px-2 py-1 text-xs text-indigo-700"
                                    >
                                      Send Reset Code
                                    </button>
                                  )}
                                  {isOwner && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void setUserPasswordDirectly(u);
                                      }}
                                      className="rounded bg-violet-100 px-2 py-1 text-xs text-violet-700"
                                    >
                                      Set Password
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (u.isBreakGlass) {
                                        setError("Break-glass owner cannot be disabled.");
                                        return;
                                      }
                                      const nextUsers = users.map((row) => (row.id === u.id ? { ...row, isActive: !row.isActive } : row));
                                      if (!hasMinimumActiveAdmins(nextUsers, u.tenantId)) {
                                        setError("Each workspace must retain at least 2 active Admin/Owner logins.");
                                        return;
                                      }
                                      if (u.id === currentUser.id && u.isActive) {
                                        setError("You cannot disable your own active login.");
                                        return;
                                      }
                                      setUsers(nextUsers);
                                    }}
                                    className={`rounded px-2 py-1 text-xs ${u.isActive ? "bg-rose-100 text-rose-700" : "bg-slate-200 text-slate-700"}`}
                                  >
                                    {u.isBreakGlass ? "Protected" : u.isActive ? "Disable" : "Enable"}
                                  </button>
                                  <button type="button" onClick={() => archiveUser(u)} className="rounded bg-slate-900 px-2 py-1 text-xs text-white hover:bg-slate-700">Move to Old</button>
                                </div>
                              </td>
                            </tr>
                          ))}
                          {loginRows.length === 0 && (
                            <tr>
                              <td className="px-2 py-3 text-slate-500" colSpan={isOwner ? 7 : 6}>No users found in this category.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    ) : (
                      <table className="min-w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            {isOwner && <th className="px-2 py-2">Workspace</th>}
                            <th className="px-2 py-2">Name</th>
                            <th className="px-2 py-2">Email</th>
                            <th className="px-2 py-2">Reason</th>
                            <th className="px-2 py-2">Archived At</th>
                            <th className="px-2 py-2">Archived By</th>
                            <th className="px-2 py-2">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {manageableOldUsers.map((u) => (
                            <tr key={u.id} className="border-b border-slate-100">
                              {isOwner && <td className="px-2 py-2 text-xs text-slate-500">{tenants.find((tenant) => tenant.id === u.tenantId)?.name ?? "-"}</td>}
                              <td className="px-2 py-2">{u.name}</td>
                              <td className="px-2 py-2">{u.email}</td>
                              <td className="px-2 py-2 capitalize">{u.archiveReason}</td>
                              <td className="px-2 py-2">{new Date(u.archivedAt).toLocaleString()}</td>
                              <td className="px-2 py-2">{u.archivedBy}</td>
                              <td className="px-2 py-2">
                                <div className="flex flex-wrap gap-1">
                                  <button type="button" onClick={() => restoreOldUser(u)} className="rounded bg-[#788023] px-2 py-1 text-xs text-white hover:bg-[#646b1d]">Restore</button>
                                  <button type="button" onClick={() => setOldUsers((prev) => prev.filter((row) => row.id !== u.id))} className="rounded bg-rose-100 px-2 py-1 text-xs text-rose-700">Delete Permanently</button>
                                </div>
                              </td>
                            </tr>
                          ))}
                          {manageableOldUsers.length === 0 && (
                            <tr>
                              <td className="px-2 py-3 text-slate-500" colSpan={isOwner ? 7 : 6}>No old users yet.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <h3 className="text-lg font-semibold">Employees</h3>
                    <div className="mt-3 flex gap-2">
                      <input className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="New employee" value={newEmployeeName} onChange={(e) => setNewEmployeeName(e.target.value)} />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newEmployeeName.trim()) return;
                          setEmployees((prev) => [{ id: makeId(), tenantId: currentTenantId, name: newEmployeeName.trim(), isActive: true }, ...prev]);
                          setNewEmployeeName("");
                        }}
                        className="rounded-lg bg-[#788023] px-3 py-2 text-sm text-white"
                      >
                        Add
                      </button>
                    </div>
                    <div className="mt-3 space-y-2">
                       {manageableEmployees.map((emp) => (
                        <div key={emp.id} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2">
                          <input className="flex-1 rounded border border-slate-300 px-2 py-1" value={emp.name} onChange={(e) => { const old = emp.name; const next = e.target.value; setEmployees((prev) => prev.map((row) => (row.id === emp.id ? { ...row, name: next } : row))); renameAssigneeEverywhere(old, next); }} />
                          <button type="button" onClick={() => setEmployees((prev) => prev.map((row) => (row.id === emp.id ? { ...row, isActive: !row.isActive } : row)))} className={`rounded px-2 py-1 text-xs ${emp.isActive ? "bg-slate-100" : "bg-slate-200 text-slate-500"}`}>{emp.isActive ? "Active" : "Inactive"}</button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-100">
                    <h3 className="text-lg font-semibold">Services</h3>
                    <div className="mt-3 flex gap-2">
                      <input className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="New service" value={newServiceName} onChange={(e) => setNewServiceName(e.target.value)} />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newServiceName.trim()) return;
                          setServicesByTenant((prev) => ({
                            ...prev,
                            [currentTenantId]: Array.from(new Set([...(prev[currentTenantId] ?? DEFAULT_SERVICES), newServiceName.trim()])),
                          }));
                          setNewServiceName("");
                        }}
                        className="rounded-lg bg-[#788023] px-3 py-2 text-sm text-white"
                      >
                        Add
                      </button>
                    </div>
                    <div className="mt-3 space-y-2">
                      {services.map((srv, idx) => (
                        <div key={`${srv}-${idx}`} className="rounded-lg border border-slate-200 p-2">
                          <input
                            className="w-full rounded border border-slate-300 px-2 py-1"
                            value={srv}
                            onChange={(e) => {
                              const nextName = e.target.value;
                              setServicesByTenant((prev) => ({
                                ...prev,
                                [currentTenantId]: (prev[currentTenantId] ?? DEFAULT_SERVICES).map((row, i) => (i === idx ? nextName : row)),
                              }));
                              setLeads((prev) => prev.map((l) => (l.serviceInterested === srv ? { ...l, serviceInterested: nextName } : l)));
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {closingDatePrompt && (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
              <h3 className="text-lg font-semibold text-slate-900">Set Expected Closing Date</h3>
              <p className="mt-1 text-sm text-slate-600">
                This lead is moving to {closingDatePrompt.nextStatus}. Add expected closing date now for better forecasting.
              </p>
              <label className="mt-4 block text-sm font-medium text-slate-700">
                Expected Closing Date
                <input
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  type="date"
                  value={closingDateDraft}
                  onChange={(e) => setClosingDateDraft(e.target.value)}
                />
              </label>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => { setClosingDatePrompt(null); setClosingDateDraft(""); }} className="rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
                  Cancel
                </button>
                <button type="button" onClick={() => submitStatusWithClosingDate(true)} className="rounded-md bg-slate-200 px-3 py-2 text-sm text-slate-800 hover:bg-slate-300">
                  Skip for now
                </button>
                <button type="button" onClick={() => submitStatusWithClosingDate(false)} className="rounded-md bg-[#788023] px-3 py-2 text-sm font-medium text-white hover:bg-[#646b1d]">
                  Save and Continue
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      <Footer onOpenLegal={setLegalOpen} />
      {legalOpen && <LegalModal type={legalOpen} onClose={() => setLegalOpen(null)} />}
    </div>
  );
}